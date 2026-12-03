import {validateSnapshot} from '../../../lib/loggro';
import {mergeExtra, validateExtra} from '../../../lib/loggro-extra';
import type {State} from '../../../lib/pos';
import {z} from 'zod';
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
  if (e instanceof z.ZodError) {
    const i = e.issues[0];
    return json({error: `El archivo no tiene el formato esperado (${i?.path.join('.') || 'raíz'}: ${i?.message}).`}, 400);
  }
  if (e instanceof SyntaxError) return json({error: 'El archivo no es un JSON válido.'}, 400);
  return json({error: e instanceof Error ? e.message : 'Error al importar.'}, 400);
}

/** Lotes complementarios: se guardan con este prefijo para no confundirlos con la copia principal. */
const EXTRA_PREFIX = 'complemento-';

async function importExtra(sede: SedeId, raw: unknown) {
  const x = validateExtra(raw);
  if (sede !== 'centro') return json({error: `Este archivo es de «${x.business}». Cámbiate a la sede Centro Histórico para importarlo.`}, 400);
  // Dos intentos por si otra pestaña guardó una venta al mismo tiempo.
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = check(await db().from('pos_state').select('revision,payload').eq('sede', sede).maybeSingle()) as {revision: number; payload: string} | null;
    const state = row ? (JSON.parse(row.payload) as State) : null;
    if (!row || !state?.loggro) return json({error: 'Primero importa la copia principal de Loggro y abre el POS de esta sede.'}, 409);
    if (state.loggroExtra?.batches.includes(x.batchId)) return json({error: 'Este complemento ya fue importado.'}, 409);
    const next = mergeExtra(state, x);
    const saved = check(await db().from('pos_state').update({payload: JSON.stringify(next), revision: row.revision + 1, updated_at: new Date().toISOString()}).eq('sede', sede).eq('revision', row.revision).select('revision')) as unknown[];
    if (!saved.length) continue;
    check(await db().from('loggro_imports').upsert({batch_id: EXTRA_PREFIX + x.batchId, sede, payload: JSON.stringify(x), imported_at: new Date().toISOString()}, {onConflict: 'batch_id', ignoreDuplicates: true}));
    const done = next.audit[0]?.detail.split('. ')[0].split(' · ') ?? [];
    return json({ok: true, kind: 'complemento', sede, batchId: x.batchId, done, issues: next.loggroExtra?.issues.length ?? 0});
  }
  return json({error: 'La caja cambió mientras importábamos. Vuelve a intentar.'}, 409);
}

export async function POST(req: Request) {
  try {
    const a = await access(req);
    if ('error' in a) return json({error: a.error}, a.status);
    const body = await req.text();
    if (body.length > 3000000) return json({error: 'Archivo demasiado grande.'}, 413);
    const raw = JSON.parse(body) as {kind?: unknown};
    if (raw && raw.kind === 'complemento') return await importExtra(a.sede, raw);
    const s = validateSnapshot(raw);
    if (a.sede !== 'centro') return json({error: `Este archivo es de «${s.business}». Cámbiate a la sede Centro Histórico para importarlo.`}, 400);
    const state = check(await db().from('pos_state').select('payload').eq('sede', a.sede).maybeSingle()) as {payload: string} | null;
    if (state && JSON.parse(state.payload).loggro) return json({error: 'Esta sede ya tiene una copia de Loggro importada. Para clientes, gastos o movimientos, carga un complemento.'}, 409);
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
    const row = check(await db().from('loggro_imports').select('payload').eq('sede', a.sede).not('batch_id', 'like', EXTRA_PREFIX + '%').order('imported_at', {ascending: false}).limit(1).maybeSingle()) as {payload: string} | null;
    if (!row) return json({imported: false, sede: a.sede});
    const s = validateSnapshot(JSON.parse(row.payload));
    return json({imported: true, sede: a.sede, batchId: s.batchId, summary: s.summary, issues: s.issues, inventoryUnits: s.inventory.reduce((n, p) => n + p.stock, 0)});
  } catch (e) {
    return failure(e);
  }
}
