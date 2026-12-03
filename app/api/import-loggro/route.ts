import {validateSnapshot} from '../../../lib/loggro';
import {check, db, DatabaseNotConfiguredError, DbError} from '../../../lib/supabase';
import {isSede, type SedeId} from '../../../lib/sedes';
import {resolveSede, sameOrigin, session} from '../../../lib/pos-auth';

export const dynamic = 'force-dynamic';

const json = (data: unknown, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

function keyAuthorized(req: Request) {
  const key = process.env.LOGGRO_IMPORT_KEY;
  return !!key && key.length >= 32 && req.headers.get('X-Import-Key') === key;
}

/**
 * Acceso: el usuario administrativo con sesión en el POS (desde la pantalla de Configuración),
 * o un script con la clave LOGGRO_IMPORT_KEY. Sede: ?sede=manga|centro (por defecto, manga).
 */
async function access(req: Request): Promise<{sede: SedeId} | {error: string; status: number}> {
  const requested = new URL(req.url).searchParams.get('sede') ?? 'manga';
  if (!isSede(requested)) return {error: 'Sede inválida.', status: 400};
  if (keyAuthorized(req)) return {sede: requested};
  if (!sameOrigin(req)) return {error: 'No autorizado.', status: 401};
  const user = await session(req);
  if (!user || user.debe_cambiar || user.rol !== 'administrativo') return {error: 'Solo el usuario administrativo puede importar datos de Loggro.', status: 403};
  if (resolveSede(user, requested) !== requested) return {error: 'No tienes acceso a esa sede.', status: 403};
  return {sede: requested};
}

function failure(e: unknown) {
  if (e instanceof DatabaseNotConfiguredError) return json({error: e.message}, 503);
  if (e instanceof DbError) {
    console.error('Loggro import database error', e.detail);
    return json({error: 'No pudimos conectar con la base de datos.'}, 503);
  }
  return json({error: e instanceof Error ? e.message : 'Error al importar.'}, 400);
}

export async function POST(req: Request) {
  try {
    const a = await access(req);
    if ('error' in a) return json({error: a.error}, a.status);
    const body = await req.text();
    if (body.length > 1500000) return json({error: 'Archivo demasiado grande.'}, 413);
    const s = validateSnapshot(JSON.parse(body));
    if (a.sede !== 'centro') return json({error: `Este archivo es de «${s.business}». Cámbiate a la sede Centro Histórico para importarlo.`}, 400);
    const state = check(await db().from('pos_state').select('payload').eq('sede', a.sede).maybeSingle()) as {payload: string} | null;
    if (state && JSON.parse(state.payload).loggro) return json({error: 'Esta sede ya tiene una copia de Loggro importada.'}, 409);
    check(await db().from('loggro_imports').upsert({batch_id: s.batchId, sede: a.sede, payload: JSON.stringify(s), imported_at: new Date().toISOString()}, {onConflict: 'batch_id', ignoreDuplicates: true}));
    return json({ok: true, sede: a.sede, batchId: s.batchId, summary: s.summary, issues: s.issues.length});
  } catch (e) {
    return failure(e);
  }
}

export async function GET(req: Request) {
  try {
    const a = await access(req);
    if ('error' in a) return json({error: a.error}, a.status);
    const row = check(await db().from('loggro_imports').select('payload').eq('sede', a.sede).order('imported_at', {ascending: false}).limit(1).maybeSingle()) as {payload: string} | null;
    if (!row) return json({imported: false, sede: a.sede});
    const s = validateSnapshot(JSON.parse(row.payload));
    return json({imported: true, sede: a.sede, batchId: s.batchId, summary: s.summary, issues: s.issues, inventoryUnits: s.inventory.reduce((n, p) => n + p.stock, 0)});
  } catch (e) {
    return failure(e);
  }
}
