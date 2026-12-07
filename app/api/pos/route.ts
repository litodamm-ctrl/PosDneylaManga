import {z} from 'zod';
import {initialMangaState as initialState} from '../../../lib/manga';
import {resolveSede, sameOrigin, session, sedesFor} from '../../../lib/pos-auth';
import {canCommand, visibleState} from '../../../lib/permissions';
import {applyCommand, type Command, type State} from '../../../lib/pos';
import {mergeSnapshot, validateSnapshot} from '../../../lib/loggro';
import {check, db, DatabaseNotConfiguredError, DbError} from '../../../lib/supabase';
import {saveClosing, unprintedClosing, unprintedMessage} from '../../../lib/closings';
import {shiftReport} from '../../../lib/shift-report';
import type {SedeId} from '../../../lib/sedes';

export const dynamic = 'force-dynamic';

const json = (data: unknown, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
type StateRow = {revision: number; payload: string};

async function readState(sede: SedeId) {
  return check(await db().from('pos_state').select('revision,payload').eq('sede', sede).maybeSingle()) as StateRow | null;
}

/** Guarda solo si nadie más cambió la caja (control de revisión). */
async function saveState(sede: SedeId, state: State, revision: number) {
  const saved = check(
    await db()
      .from('pos_state')
      .update({payload: JSON.stringify(state), revision: revision + 1, updated_at: new Date().toISOString()})
      .eq('sede', sede)
      .eq('revision', revision)
      .select('revision'),
  ) as unknown[];
  return saved.length > 0;
}

function failure(e: unknown, fallbackStatus: number) {
  if (e instanceof DatabaseNotConfiguredError) return json({error: e.message}, 503);
  if (e instanceof DbError) {
    console.error('POS database error', e.detail);
    return json({error: 'No pudimos conectar con la caja. Vuelve a intentar.'}, 503);
  }
  if (e instanceof z.ZodError) return json({error: 'Revisa los campos: usa nombres completos, montos enteros positivos y cantidades válidas.'}, 400);
  if (e instanceof SyntaxError) return json({error: 'Formato inválido.'}, 400);
  console.error('POS request failed', e);
  return json({error: e instanceof Error ? e.message : 'No pudimos guardar el cambio.'}, fallbackStatus);
}

export async function GET(req: Request) {
  try {
    const user = await session(req);
    if (!user) return json({error: 'Ingresa con tu usuario del POS.', posLogin: true}, 401);
    if (user.debe_cambiar) return json({error: 'Cambia tu clave temporal.', mustChange: true}, 403);
    const sede = resolveSede(user, new URL(req.url).searchParams.get('sede'));
    if (!sede) return json({error: 'Tu usuario no tiene una sede asignada. Pide al administrador que la configure.'}, 403);

    let row = await readState(sede);
    if (!row) {
      check(await db().from('pos_state').upsert({sede, revision: 0, payload: JSON.stringify(initialState()), updated_at: new Date().toISOString()}, {onConflict: 'sede', ignoreDuplicates: true}));
      row = await readState(sede);
      if (!row) return json({error: 'No se pudo cargar la caja.'}, 503);
    }
    const current: State = JSON.parse(row.payload);
    if (!current.loggro) {
      const imported = check(await db().from('loggro_imports').select('payload').eq('sede', sede).not('batch_id', 'like', 'complemento-%').order('imported_at', {ascending: false}).limit(1).maybeSingle()) as {payload: string} | null;
      if (imported) {
        await saveState(sede, mergeSnapshot(current, validateSnapshot(JSON.parse(imported.payload))), row.revision);
        row = await readState(sede);
        if (!row) return json({error: 'No se pudo cargar la importación.'}, 503);
      }
    }
    return json({state: visibleState(JSON.parse(row.payload), user.rol), revision: row.revision, user: user.usuario, role: user.rol, sede, sedes: sedesFor(user)});
  } catch (e) {
    return failure(e, 503);
  }
}

export async function POST(req: Request) {
  try {
    if (!sameOrigin(req, true)) return json({error: 'Origen no autorizado.'}, 403);
    const user = await session(req);
    if (!user || user.debe_cambiar) return json({error: 'Inicia sesión y actualiza tu clave.', posLogin: true}, 401);
    const raw = await req.text();
    if (raw.length > 300000) return json({error: 'El archivo supera el tamaño permitido.'}, 413);
    const body = z.object({sede: z.string().optional(), revision: z.number().int().min(0), requestId: z.string().uuid(), command: z.object({type: z.string()}).passthrough()}).parse(JSON.parse(raw));
    const sede = resolveSede(user, body.sede);
    if (!sede || (body.sede && body.sede !== sede)) return json({error: 'No tienes acceso a esa sede.'}, 403);
    if (!canCommand(user.rol, body.command.type)) return json({error: 'Esta operación requiere el usuario administrativo.'}, 403);

    const command: Command = {...body.command};
    delete command.authorization; // campo de versiones anteriores, no se guarda
    // El cajero escribe el nombre de quien autoriza la anulación; si anula el administrativo, queda él.
    if (command.type === 'void' && user.rol === 'administrativo') command.authorizedBy = user.usuario;

    const row = await readState(sede);
    if (!row) return json({error: 'Primero carga el punto de venta.'}, 409);
    const state: State = JSON.parse(row.payload);
    if (state.processed[body.requestId]) return json({state: visibleState(state, user.rol), revision: row.revision, ...state.processed[body.requestId]});
    // Lo guardado sin conexión ya ocurrió: se aplica sobre el estado más reciente, sin exigir la misma revisión.
    const offline = command.offlineAt !== undefined;
    if (!offline && row.revision !== body.revision) return json({error: 'La caja cambió en otra pestaña. Actualizamos los datos; revisa y vuelve a intentar.', state: visibleState(state, user.rol), revision: row.revision}, 409);

    // El cuadre de caja se imprime siempre: sin la tirilla del cierre anterior no se abre otra caja.
    // (Una apertura hecha sin conexión ya ocurrió y no se bloquea.)
    if (command.type === 'open' && !offline && !state.shifts.some(sh => !sh.closed)) {
      const unprinted = await unprintedClosing(sede, state);
      if (unprinted) return json({error: unprintedMessage(unprinted), pendingClosing: unprinted}, 428);
    }
    const result = applyCommand(state, {...command, actor: user.usuario}, body.requestId);
    if (!(await saveState(sede, result.state, row.revision))) return json({error: 'Otro movimiento se guardó primero. Actualiza antes de reintentar.'}, 409);
    if (command.type === 'close' && result.entityId) {
      const report = shiftReport(result.state, result.entityId);
      // Si falla, el soporte se guarda la próxima vez que se consulten los cierres.
      if (report) await saveClosing(sede, report).catch(e => console.error('Closing support not saved', e));
    }
    return json({state: visibleState(result.state, user.rol), revision: row.revision + 1, entityId: result.entityId});
  } catch (e) {
    return failure(e, 400);
  }
}
