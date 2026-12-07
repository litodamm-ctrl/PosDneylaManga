import {z} from 'zod';
import {resolveSede, sameOrigin, session} from '../../../lib/pos-auth';
import {ensureClosings, getClosing, latestClosing, listClosings, recordPrint, unprintedClosing} from '../../../lib/closings';
import {check, db, DatabaseNotConfiguredError, DbError} from '../../../lib/supabase';
import type {State} from '../../../lib/pos';
import type {SedeId} from '../../../lib/sedes';

export const dynamic = 'force-dynamic';

const json = (data: unknown, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
const DAY = 864e5;
const CASHIER_WINDOW = DAY; // la cajera ve los cierres de las últimas 24 horas

function failure(e: unknown) {
  if (e instanceof DatabaseNotConfiguredError) return json({error: e.message}, 503);
  if (e instanceof DbError) { console.error('Closings database error', e.detail); return json({error: 'No pudimos cargar los cierres.'}, 503); }
  if (e instanceof z.ZodError || e instanceof SyntaxError) return json({error: 'Solicitud inválida.'}, 400);
  console.error('Closings request failed', e);
  return json({error: 'No pudimos cargar los cierres.'}, 503);
}

async function readState(sede: SedeId) {
  const row = check(await db().from('pos_state').select('payload').eq('sede', sede).maybeSingle()) as {payload: string} | null;
  return row ? JSON.parse(row.payload) as State : null;
}

/** Día local de Colombia (YYYY-MM-DD) → instante UTC de su medianoche. */
const localMidnight = (day: string) => new Date(`${day}T00:00:00-05:00`).toISOString();
const dayParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function GET(req: Request) {
  try {
    const user = await session(req);
    if (!user || user.debe_cambiar) return json({error: 'Ingresa con tu usuario del POS.', posLogin: true}, 401);
    const params = new URL(req.url).searchParams;
    const sede = resolveSede(user, params.get('sede'));
    if (!sede) return json({error: 'Tu usuario no tiene una sede asignada.'}, 403);
    const state = await readState(sede);
    // Antes de abrir la caja: ¿falta imprimir la tirilla del último cierre?
    if (params.get('pending')) return json({pending: await unprintedClosing(sede, state)});
    if (state) await ensureClosings(sede, state);
    if (user.rol !== 'administrativo') {
      return json({closings: await listClosings(sede, {from: new Date(Date.now() - CASHIER_WINDOW).toISOString(), limit: 4})});
    }
    const from = params.get('from'), to = params.get('to');
    return json({closings: await listClosings(sede, {
      from: from ? localMidnight(dayParam.parse(from)) : undefined,
      to: to ? new Date(Date.parse(localMidnight(dayParam.parse(to))) + DAY).toISOString() : undefined,
    })});
  } catch (e) {
    return failure(e);
  }
}

/** Registra que la tirilla del cierre se imprimió (la cajera confirma que salió). */
export async function POST(req: Request) {
  try {
    if (!sameOrigin(req, true)) return json({error: 'Origen no autorizado.'}, 403);
    const user = await session(req);
    if (!user || user.debe_cambiar) return json({error: 'Ingresa con tu usuario del POS.', posLogin: true}, 401);
    const body = z.object({sede: z.string().optional(), shiftId: z.string().min(1).max(80), action: z.literal('printed'), at: z.string().datetime().optional()}).parse(JSON.parse(await req.text()));
    const sede = resolveSede(user, body.sede);
    if (!sede || (body.sede && body.sede !== sede)) return json({error: 'No tienes acceso a esa sede.'}, 403);
    const closing = await getClosing(sede, body.shiftId);
    if (!closing) return json({error: 'Cierre no encontrado.'}, 404);
    // La caja puede imprimir los cierres del último día y, siempre, el último cierre de la sede
    // (sin esa tirilla no puede abrir).
    if (user.rol !== 'administrativo' && Date.now() - Date.parse(closing.closedAt) > CASHIER_WINDOW && (await latestClosing(sede))?.shiftId !== closing.shiftId) return json({error: 'Este cierre ya no está disponible para la caja.'}, 403);
    // Impresión hecha sin conexión: se anota con su hora real (entre el cierre y ahora).
    const now = Date.now(), at = body.at ? Math.min(Math.max(Date.parse(body.at), Date.parse(closing.closedAt)), now) : now;
    return json({prints: await recordPrint(sede, body.shiftId, user.usuario, new Date(at).toISOString())});
  } catch (e) {
    return failure(e);
  }
}
