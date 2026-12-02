import {validateSnapshot} from '../../../lib/loggro';
import {check, db} from '../../../lib/supabase';
import {isSede} from '../../../lib/sedes';

export const dynamic = 'force-dynamic';

function authorized(req: Request) {
  const key = process.env.LOGGRO_IMPORT_KEY;
  return !!key && key.length >= 32 && req.headers.get('X-Import-Key') === key;
}

/** Sede del import: ?sede=manga|centro (por defecto, manga). */
function sedeOf(req: Request) {
  const sede = new URL(req.url).searchParams.get('sede') ?? 'manga';
  return isSede(sede) ? sede : null;
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({error: 'No autorizado.'}, {status: 401});
  const sede = sedeOf(req);
  if (!sede) return Response.json({error: 'Sede inválida.'}, {status: 400});
  try {
    const body = await req.text();
    if (body.length > 1500000) return Response.json({error: 'Archivo demasiado grande.'}, {status: 413});
    const s = validateSnapshot(JSON.parse(body));
    check(await db().from('loggro_imports').upsert({batch_id: s.batchId, sede, payload: JSON.stringify(s), imported_at: new Date().toISOString()}, {onConflict: 'batch_id', ignoreDuplicates: true}));
    return Response.json({ok: true, sede, batchId: s.batchId, summary: s.summary, issues: s.issues.length}, {headers: {'Cache-Control': 'no-store'}});
  } catch (e) {
    return Response.json({error: e instanceof Error ? e.message : 'Error al importar.'}, {status: 400});
  }
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({error: 'No autorizado.'}, {status: 401});
  const sede = sedeOf(req);
  if (!sede) return Response.json({error: 'Sede inválida.'}, {status: 400});
  const row = check(await db().from('loggro_imports').select('payload').eq('sede', sede).order('imported_at', {ascending: false}).limit(1).maybeSingle()) as {payload: string} | null;
  if (!row) return Response.json({imported: false, sede});
  const s = validateSnapshot(JSON.parse(row.payload));
  return Response.json({imported: true, sede, batchId: s.batchId, summary: s.summary, issues: s.issues, inventoryUnits: s.inventory.reduce((n, p) => n + p.stock, 0)}, {headers: {'Cache-Control': 'no-store'}});
}
