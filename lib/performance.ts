import type {State} from './pos';

// Rendimiento de ventas: une las ventas del POS con el histórico importado de Loggro
// y las agrupa por día, semana o mes en hora de Colombia (UTC-5, sin horario de verano).

export type Granularity = 'day' | 'week' | 'month';
export type Method = 'cash' | 'card' | 'transfer' | 'other';
export type SaleRecord = {date: string; total: number; payments: Record<Method, number>; source: 'pos' | 'loggro'; lines?: {name: string; qty: number; total: number}[]};
export type Bucket = {key: string; label: string; start: string; total: number; count: number; average: number; change: number | null};

const OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Fecha y hora locales de Colombia, como Date leída con getUTC*. */
export function local(iso: string | number | Date) {
  const ms = typeof iso === 'number' ? iso : new Date(iso).getTime();
  return new Date(ms - OFFSET_MS);
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const fromYmd = (s: string) => new Date(s + 'T00:00:00Z');

function methodOf(label: string): Method {
  const t = label.toLowerCase();
  if (t.includes('efectivo')) return 'cash';
  if (t.includes('tarjeta') || t.includes('datafono') || t.includes('datáfono')) return 'card';
  if (t.includes('transfer') || t.includes('nequi') || t.includes('daviplata')) return 'transfer';
  return 'other';
}

export function salesRecords(state: State): SaleRecord[] {
  const out: SaleRecord[] = [];
  for (const s of state.sales) {
    if (s.voided) continue;
    const paid = s.payments.cash + s.payments.card + s.payments.transfer;
    // El efectivo recibido puede incluir el cambio: se reparte el total según lo pagado.
    const k = paid > 0 ? s.total / paid : 0;
    out.push({
      date: s.date,
      total: s.total,
      payments: {cash: s.payments.cash * k, card: s.payments.card * k, transfer: s.payments.transfer * k, other: paid > 0 ? 0 : s.total},
      source: 'pos',
      lines: s.lines.map(l => ({name: l.name, qty: l.qty, total: l.price * l.qty})),
    });
  }
  for (const d of state.loggro?.documents ?? []) {
    if (d.status === 'Anulada') continue;
    const payments: Record<Method, number> = {cash: 0, card: 0, transfer: 0, other: 0};
    for (const p of d.payments) payments[methodOf(p.method)] += p.amount;
    out.push({date: d.date, total: d.total, payments, source: 'loggro', lines: d.lines?.map(l => ({name: l.name, qty: l.qty, total: l.total}))});
  }
  return out;
}

export function bucketKey(iso: string, g: Granularity) {
  const d = local(iso);
  if (g === 'month') return ymd(d).slice(0, 7);
  if (g === 'week') {
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS);
    return ymd(monday);
  }
  return ymd(d);
}

function label(key: string, g: Granularity) {
  if (g === 'month') {
    const [y, m] = key.split('-');
    return `${MONTHS[Number(m) - 1]} ${y}`;
  }
  const d = fromYmd(key);
  const text = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return g === 'week' ? `Sem. ${text}` : text;
}

function previousKey(key: string, g: Granularity) {
  if (g === 'month') {
    const [y, m] = key.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  }
  return ymd(new Date(fromYmd(key).getTime() - (g === 'week' ? 7 : 1) * DAY_MS));
}

/** Las últimas `count` unidades (días, semanas o meses) hasta `now`, incluidas las vacías. */
export function series(records: SaleRecord[], g: Granularity, count: number, now = new Date()): Bucket[] {
  const sums = new Map<string, {total: number; count: number}>();
  for (const r of records) {
    const k = bucketKey(r.date, g);
    const v = sums.get(k) ?? {total: 0, count: 0};
    v.total += r.total;
    v.count += 1;
    sums.set(k, v);
  }
  const keys: string[] = [];
  let k = bucketKey(now.toISOString(), g);
  for (let i = 0; i < count + 1; i++) {
    keys.unshift(k);
    k = previousKey(k, g);
  }
  const out: Bucket[] = [];
  for (let i = 1; i < keys.length; i++) {
    const cur = sums.get(keys[i]) ?? {total: 0, count: 0};
    const prev = sums.get(keys[i - 1]) ?? {total: 0, count: 0};
    out.push({
      key: keys[i],
      label: label(keys[i], g),
      start: g === 'month' ? keys[i] + '-01' : keys[i],
      total: cur.total,
      count: cur.count,
      average: cur.count ? cur.total / cur.count : 0,
      change: prev.total > 0 ? (cur.total - prev.total) / prev.total : null,
    });
  }
  return out;
}

/** Registros entre dos instantes [from, to). */
export function between(records: SaleRecord[], from: number, to: number) {
  return records.filter(r => {
    const t = new Date(r.date).getTime();
    return t >= from && t < to;
  });
}

export function sum(records: SaleRecord[]) {
  const total = records.reduce((n, r) => n + r.total, 0);
  return {total, count: records.length, average: records.length ? total / records.length : 0};
}

/** Inicio del día local (Colombia) de `now`, en milisegundos UTC. */
export function startOfToday(now = new Date()) {
  return fromYmd(ymd(local(now))).getTime() + OFFSET_MS;
}

/** Tarjetas: hoy, últimos 7 días, últimos 30 días y año actual, contra el período anterior equivalente. */
export function kpis(records: SaleRecord[], now = new Date()) {
  const end = now.getTime();
  const today = startOfToday(now);
  const yearStart = fromYmd(`${local(now).getUTCFullYear()}-01-01`).getTime() + OFFSET_MS;
  const prevYearStart = fromYmd(`${local(now).getUTCFullYear() - 1}-01-01`).getTime() + OFFSET_MS;
  const card = (label: string, from: number, prevFrom: number, prevTo: number) => {
    const cur = sum(between(records, from, end));
    const prev = sum(between(records, prevFrom, prevTo));
    return {label, ...cur, previous: prev.total, change: prev.total > 0 ? (cur.total - prev.total) / prev.total : null};
  };
  return [
    card('Hoy', today, today - DAY_MS, end - DAY_MS),
    card('Últimos 7 días', end - 7 * DAY_MS, end - 14 * DAY_MS, end - 7 * DAY_MS),
    card('Últimos 30 días', end - 30 * DAY_MS, end - 60 * DAY_MS, end - 30 * DAY_MS),
    card('Año actual', yearStart, prevYearStart, end - (yearStart - prevYearStart)),
  ];
}

/** Número de ventas por hora del día (0–23). */
export function byHour(records: SaleRecord[]) {
  const hours = Array.from({length: 24}, (_, h) => ({hour: h, count: 0, total: 0}));
  for (const r of records) {
    const h = local(r.date).getUTCHours();
    hours[h].count += 1;
    hours[h].total += r.total;
  }
  return hours;
}

/** Promedio vendido por día de la semana (lunes a domingo). */
export function byWeekday(records: SaleRecord[]) {
  const totals = WEEKDAYS.map(() => 0), days = WEEKDAYS.map(() => new Set<string>());
  for (const r of records) {
    const d = local(r.date), i = (d.getUTCDay() + 6) % 7;
    totals[i] += r.total;
    days[i].add(ymd(d));
  }
  return WEEKDAYS.map((name, i) => ({name, total: totals[i], days: days[i].size, average: days[i].size ? totals[i] / days[i].size : 0}));
}

export function byMethod(records: SaleRecord[]) {
  const t: Record<Method, number> = {cash: 0, card: 0, transfer: 0, other: 0};
  for (const r of records) for (const m of Object.keys(t) as Method[]) t[m] += r.payments[m];
  return t;
}

export function topProducts(records: SaleRecord[], limit = 10) {
  const map = new Map<string, {name: string; qty: number; total: number}>();
  for (const r of records) for (const l of r.lines ?? []) {
    const v = map.get(l.name) ?? {name: l.name, qty: 0, total: 0};
    v.qty += l.qty;
    v.total += l.total;
    map.set(l.name, v);
  }
  return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}
