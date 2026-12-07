import {check, db} from './supabase';
import {shiftReport, type ShiftReport} from './shift-report';
import type {State} from './pos';
import type {SedeId} from './sedes';

// Soporte de cada cierre de caja: el informe tal como quedó al cerrar, guardado aparte
// en `pos_cierres` (la base de datos no deja cambiarlo; solo se suman las impresiones).

export type ClosingPrint = {at: string; by: string};
export type ClosingRecord = {shiftId: string; number: string; closedAt: string; report: ShiftReport; prints: ClosingPrint[]};

type Row = {shift_id: string; number: string; closed_at: string; report: ShiftReport; prints: ClosingPrint[] | null};

const toRow = (sede: SedeId, r: ShiftReport) => ({
  shift_id: r.shiftId, sede, number: r.number, operator: r.operator, opened_at: r.opened, closed_at: r.closed,
  total: r.total, expected: r.expected, counted: r.counted, difference: r.difference, report: r,
});
const fromRow = (r: Row): ClosingRecord => ({shiftId: r.shift_id, number: r.number, closedAt: r.closed_at, report: r.report, prints: r.prints ?? []});

/** Guarda el soporte de un cierre. Si ya existe, se conserva el primero. */
export async function saveClosing(sede: SedeId, report: ShiftReport) {
  check(await db().from('pos_cierres').upsert(toRow(sede, report), {onConflict: 'shift_id', ignoreDuplicates: true}));
}

/** Guarda los cierres que aún no tienen soporte (los anteriores a esta función, o si falló el guardado). */
export async function ensureClosings(sede: SedeId, state: State) {
  const closed = state.shifts.filter(sh => sh.closed);
  if (!closed.length) return;
  const have = new Set((check(await db().from('pos_cierres').select('shift_id').eq('sede', sede)) as {shift_id: string}[]).map(r => r.shift_id));
  for (const sh of closed) if (!have.has(sh.id)) { const r = shiftReport(state, sh.id); if (r) await saveClosing(sede, r); }
}

export async function listClosings(sede: SedeId, opts: {from?: string; to?: string; limit?: number}) {
  let q = db().from('pos_cierres').select('shift_id,number,closed_at,report,prints').eq('sede', sede);
  if (opts.from) q = q.gte('closed_at', opts.from);
  if (opts.to) q = q.lt('closed_at', opts.to);
  const rows = check(await q.order('closed_at', {ascending: false}).limit(opts.limit ?? 400)) as Row[];
  return rows.map(fromRow);
}

export async function getClosing(sede: SedeId, shiftId: string) {
  const row = check(await db().from('pos_cierres').select('shift_id,number,closed_at,report,prints').eq('sede', sede).eq('shift_id', shiftId).maybeSingle()) as Row | null;
  return row ? fromRow(row) : null;
}

/** Último cierre de la sede. */
export async function latestClosing(sede: SedeId) {
  const rows = check(await db().from('pos_cierres').select('shift_id,number,closed_at,report,prints').eq('sede', sede).order('closed_at', {ascending: false}).limit(1)) as Row[];
  return rows[0] ? fromRow(rows[0]) : null;
}

/** El cuadre de caja se imprime siempre: si el último cierre no tiene tirilla impresa, no se abre otra caja. */
export async function unprintedClosing(sede: SedeId, state: State | null) {
  if (state) await ensureClosings(sede, state);
  const last = await latestClosing(sede);
  return last && !last.prints.length ? last : null;
}

const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase());
const shortDay = (iso: string) => new Intl.DateTimeFormat('es-CO', {timeZone: 'America/Bogota', day: 'numeric', month: 'short'}).format(new Date(iso)).replace('.', '');

export const unprintedMessage = (c: Pick<ClosingRecord, 'number' | 'closedAt' | 'report'>) =>
  `Antes de abrir la caja, imprime la tirilla del cierre ${c.number} de ${titleCase(c.report.operator)} (${shortDay(c.closedAt)}).`;

/** Anota que la tirilla del cierre se imprimió (fecha y usuario). */
export async function recordPrint(sede: SedeId, shiftId: string, by: string, at = new Date().toISOString()) {
  const current = await getClosing(sede, shiftId);
  if (!current) return null;
  const prints = [...current.prints, {at, by}].slice(-50);
  check(await db().from('pos_cierres').update({prints}).eq('sede', sede).eq('shift_id', shiftId));
  return prints;
}
