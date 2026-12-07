import type {Shift, State} from './pos';

// Informe del cierre de caja (la tirilla que se imprime al cerrar el turno).

export type ShiftReport = {
  shiftId: string;
  number: string; // consecutivo del cierre por sede: CC-00001
  operator: string;
  opened: string;
  closed: string;
  base: number;
  receipts: number; // ventas pagadas (sin anuladas)
  firstNumber?: string;
  lastNumber?: string;
  voided: {count: number; total: number};
  voidedSales?: {number: string; total: number; reason: string; authorizedBy?: string}[]; // detalle para quien revisa el cierre
  subtotal: number;
  discount: number;
  total: number;
  payments: {cash: number; card: number; transfer: number; rappi?: number};
  rappiOrders?: {number: string; reference: string; total: number}[]; // para cruzar con el reporte de Rappi
  movements: {date: string; type: 'entrada' | 'salida'; amount: number; reason: string}[];
  inflow: number;
  outflow: number;
  expected: number;
  counted: number;
  baseLeft?: number;
  salesCash?: number;
  difference: number;
  correction?: Shift['correction'];
  products: {name: string; qty: number; total: number}[];
  offlineSales?: number; // ventas hechas sin conexión en el turno
};

/** Consecutivo del cierre. Los cierres anteriores al consecutivo se numeran por fecha de cierre. */
export function closingNumber(state: State, sh: Shift): string {
  if (sh.number) return sh.number;
  const closed = state.shifts.filter(x => x.closed).sort((a, b) => a.closed!.localeCompare(b.closed!));
  return `CC-${String(closed.findIndex(x => x.id === sh.id) + 1).padStart(5, '0')}`;
}

export function shiftReport(state: State, shiftId: string): ShiftReport | null {
  const sh = state.shifts.find(x => x.id === shiftId && x.closed);
  if (!sh) return null;
  const all = state.sales.filter(x => x.shiftId === sh.id).sort((a, b) => a.date.localeCompare(b.date));
  const paid = all.filter(x => !x.voided);
  const voided = all.filter(x => x.voided);
  const movements = state.movements.filter(m => m.shiftId === sh.id).sort((a, b) => a.date.localeCompare(b.date))
    .map(({date, type, amount, reason}) => ({date, type, amount, reason}));
  const products = new Map<string, {name: string; qty: number; total: number}>();
  for (const sale of paid) for (const l of sale.lines) {
    const key = l.productId || l.name;
    const p = products.get(key) ?? {name: l.name, qty: 0, total: 0};
    p.qty += l.qty; p.total += l.price * l.qty;
    products.set(key, p);
  }
  const sum = (f: (s: typeof paid[number]) => number) => paid.reduce((n, s) => n + f(s), 0);
  const inflow = movements.filter(m => m.type === 'entrada').reduce((n, m) => n + m.amount, 0);
  const outflow = movements.filter(m => m.type === 'salida').reduce((n, m) => n + m.amount, 0);
  const payments = {cash: sum(s => s.payments.cash), card: sum(s => s.payments.card), transfer: sum(s => s.payments.transfer), rappi: sum(s => s.payments.rappi ?? 0)};
  const rappiOrders = paid.filter(s => s.payments.rappi).map(s => ({number: s.number, reference: s.reference ?? '', total: s.total}));
  const expected = sh.expected ?? sh.base + payments.cash + inflow - outflow;
  const counted = sh.counted ?? 0;
  return {
    shiftId: sh.id, number: closingNumber(state, sh), operator: sh.operator, opened: sh.opened, closed: sh.closed!, base: sh.base,
    receipts: paid.length, firstNumber: all[0]?.number, lastNumber: all[all.length - 1]?.number,
    voided: {count: voided.length, total: voided.reduce((n, s) => n + s.total, 0)},
    voidedSales: voided.map(s => ({number: s.number, total: s.total, reason: s.voidReason ?? '', ...(s.voidAuthorizedBy ? {authorizedBy: s.voidAuthorizedBy} : {})})),
    subtotal: sum(s => s.subtotal), discount: sum(s => s.discount), total: sum(s => s.total),
    payments, movements, inflow, outflow, expected, counted,
    baseLeft: sh.baseLeft, salesCash: sh.salesCash,
    difference: sh.difference ?? counted - expected,
    correction: sh.correction,
    products: [...products.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'es')),
    offlineSales: paid.filter(x => x.offline).length,
    rappiOrders,
  };
}

/** Cierres de las últimas 24 horas: la cajera los ve para imprimir o reimprimir la tirilla. */
export function recentClosings(state: State, now = new Date().toISOString(), hours = 24, limit = 4): ShiftReport[] {
  const since = Date.parse(now) - hours * 3600e3;
  return state.shifts
    .filter(sh => sh.closed && Date.parse(sh.closed) >= since)
    .sort((a, b) => b.closed!.localeCompare(a.closed!))
    .slice(0, limit)
    .map(sh => shiftReport(state, sh.id)!)
    .filter(Boolean);
}

/** Cierres para la vista de Caja: los que envía el servidor a la cajera o, para administración, los calculados. */
export function closingsFor(state: State, limit = 8): ShiftReport[] {
  if (state.closingReports) {
    // A la cajera le llegan los cierres resumidos; los cerrados en este equipo sin conexión se calculan aquí.
    const local = state.shifts.filter(sh => sh.closed && !state.closingReports!.some(r => r.shiftId === sh.id)).map(sh => shiftReport(state, sh.id)!).filter(Boolean);
    return [...local, ...state.closingReports];
  }
  return state.shifts.filter(sh => sh.closed)
    .sort((a, b) => b.closed!.localeCompare(a.closed!))
    .slice(0, limit)
    .map(sh => shiftReport(state, sh.id)!)
    .filter(Boolean);
}
