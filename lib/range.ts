// Periodos de análisis en hora de Colombia (UTC-5, sin horario de verano).
// Fechas YYYY-MM-DD; los dos extremos se incluyen.

export type Range = {from: string; to: string};
export type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'week' | 'lastWeek' | 'month' | 'lastMonth' | 'year' | 'all' | 'custom';

export const PRESETS: {id: Preset; name: string}[] = [
  {id: 'today', name: 'Hoy'},
  {id: 'yesterday', name: 'Ayer'},
  {id: '7d', name: 'Últimos 7 días'},
  {id: '30d', name: 'Últimos 30 días'},
  {id: 'week', name: 'Esta semana'},
  {id: 'lastWeek', name: 'Semana pasada'},
  {id: 'month', name: 'Este mes'},
  {id: 'lastMonth', name: 'Mes pasado'},
  {id: 'year', name: 'Este año'},
  {id: 'all', name: 'Todo el historial'},
  {id: 'custom', name: 'Personalizado'},
];

const DAY = 864e5;
const OFFSET = 5 * 3600e3;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Día local de Colombia (YYYY-MM-DD) de un instante. */
export const localDay = (d: Date | string | number = new Date()) => new Date(new Date(d).getTime() - OFFSET).toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m en 1..12
const parts = (ymd: string) => ymd.split('-').map(Number) as [number, number, number];
const isLastDay = (ymd: string) => {const [y, m, d] = parts(ymd); return d === lastDayOf(y, m);};
const pad = (n: number) => String(n).padStart(2, '0');

const realDay = (ymd: string) => {const t = Date.parse(ymd + 'T12:00:00Z'); return YMD.test(ymd) && Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === ymd;};
export function validRange(r: Range) {
  return realDay(r.from) && realDay(r.to) && r.from <= r.to;
}

export function presetRange(p: Preset, now = new Date(), first?: string): Range {
  const t = localDay(now);
  const [y, m] = parts(t);
  const monday = addDays(t, -((new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7));
  switch (p) {
    case 'yesterday': return {from: addDays(t, -1), to: addDays(t, -1)};
    case '7d': return {from: addDays(t, -6), to: t};
    case '30d': return {from: addDays(t, -29), to: t};
    case 'week': return {from: monday, to: t};
    case 'lastWeek': return {from: addDays(monday, -7), to: addDays(monday, -1)};
    case 'month': return {from: t.slice(0, 7) + '-01', to: t};
    case 'lastMonth': {
      const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
      return {from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(lastDayOf(py, pm))}`};
    }
    case 'year': return {from: `${y}-01-01`, to: t};
    case 'all': return {from: first && first < t ? first : t, to: t};
    default: return {from: t, to: t};
  }
}

export const days = (r: Range) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY) + 1;

/** Instantes [desde, hasta) en milisegundos UTC. */
export function bounds(r: Range): [number, number] {
  return [Date.parse(r.from + 'T00:00:00-05:00'), Date.parse(addDays(r.to, 1) + 'T00:00:00-05:00')];
}

export function inRange(r: Range, date: string) {
  const d = date.length === 10 ? date : localDay(date);
  return d >= r.from && d <= r.to;
}

function shiftMonths(ymd: string, n: number, keepEnd: boolean) {
  const [y, m, d] = parts(ymd);
  const idx = y * 12 + (m - 1) - n, ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
  const last = lastDayOf(ny, nm);
  return `${ny}-${pad(nm)}-${pad(keepEnd ? last : Math.min(d, last))}`;
}

/**
 * Periodo con el que se compara. Si arranca el día 1 de un mes (este mes, mes pasado, este año,
 * meses completos), es el mismo tramo de calendario tantos meses antes como abarca; si no, son
 * los mismos días inmediatamente anteriores.
 */
export function previous(r: Range): Range {
  if (r.from.endsWith('-01')) {
    const [fy, fm] = parts(r.from), [ty, tm] = parts(r.to);
    const n = (ty * 12 + tm) - (fy * 12 + fm) + 1;
    return {from: shiftMonths(r.from, n, false), to: shiftMonths(r.to, n, isLastDay(r.to))};
  }
  const n = days(r);
  return {from: addDays(r.from, -n), to: addDays(r.from, -1)};
}

/** Meses YYYY-MM del periodo cuando cubre meses enteros (el último puede ir hasta hoy). */
export function wholeMonths(r: Range, today: string): string[] | null {
  if (!r.from.endsWith('-01')) return null;
  if (!isLastDay(r.to) && !(r.to === today)) return null;
  const out: string[] = [];
  let k = r.from.slice(0, 7);
  const end = r.to.slice(0, 7);
  while (k <= end && out.length < 600) {
    out.push(k);
    const [y, m] = k.split('-').map(Number);
    k = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
  }
  return out;
}

const fmt = (ymd: string, year: boolean) => {const [y, m, d] = parts(ymd); return `${d} ${MONTHS[m - 1]}${year ? ' ' + y : ''}`;};

/** «3 dic 2026», «1 – 3 dic 2026», «23 sep – 3 dic 2026», «15 dic 2025 – 3 ene 2026». */
export function rangeLabel(r: Range) {
  if (r.from === r.to) return fmt(r.from, true);
  const sameYear = r.from.slice(0, 4) === r.to.slice(0, 4);
  if (sameYear && r.from.slice(0, 7) === r.to.slice(0, 7)) return `${parts(r.from)[2]} – ${fmt(r.to, true)}`;
  return `${fmt(r.from, !sameYear)} – ${fmt(r.to, true)}`;
}

export function granularityFor(r: Range): 'day' | 'week' | 'month' {
  const n = days(r);
  return n <= 62 ? 'day' : n <= 200 ? 'week' : 'month';
}
