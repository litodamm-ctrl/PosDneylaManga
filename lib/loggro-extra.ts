import {z} from 'zod';
import {day, type State} from './pos';
import {loggroDocumentSchema} from './loggro';
import {emptyAdmin, type Bill} from './admin';
import type {Purchase} from './purchases';
import {mergeLoggroSuppliers, supplierDirectory} from './suppliers';

// Complemento de la copia de Loggro: clientes, proveedores, gastos, cuadres de caja,
// detalle de facturas, compras y movimientos de inventario. Se suma a la copia principal
// (productos, inventario y documentos) sin tocar la caja ni las existencias actuales.

const BUSINESS = "D'Neyla Repostería - Centro Histórico";
const iso = z.string().refine(v => Number.isFinite(Date.parse(v)), 'Fecha inválida');
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max = 300) => z.string().trim().max(max);
const amount = z.number().finite().min(0).max(1e9);
const signed = z.number().finite().min(-1e9).max(1e9);

const customer = z.object({id: text(80).min(1), name: text(200).min(1), docType: text(60), document: text(40), email: text(200), phone: text(60), address: text(200), city: text(80), notes: text(300), points: z.number().finite().min(0).max(1e9), createdAt: ymd});
const supplier = z.object({id: text(80).min(1), name: text(200).min(1), tradeName: text(200), document: text(40), email: text(200), phone: text(60), address: text(200)});
const expense = z.object({id: text(80).min(1), receipt: text(40), date: ymd, type: text(60), supplier: text(200), invoice: text(100), method: text(60), concept: text(300).min(1), subtotal: amount, tax: amount, total: amount, responsible: text(120), fromCash: z.boolean()});
const closing = z.object({id: text(80).min(1), opened: iso, closed: iso.nullable(), register: text(80), responsible: text(120), base: amount});
const line = z.object({number: text(40).min(1), date: iso, category: text(80), code: text(60), product: text(200).min(1), qty: signed, price: signed, discount: signed, net: signed, tax: signed, total: signed});
const purchaseLine = z.object({number: text(60), date: iso, createdAt: iso, supplier: text(200), supplierDoc: text(60), note: text(300), item: text(200).min(1), unitCost: signed, qty: signed, total: signed, paid: signed});
const movement = z.object({date: iso, item: text(200).min(1), base: text(200), type: text(80).min(1), before: signed, qty: signed, after: signed});
const count = z.number().int().min(0);

export const extraSchema = z.object({
  kind: z.literal('complemento'),
  batchId: z.string().regex(/^[a-f0-9]{64}$/),
  source: z.literal('Loggro POS Tienda'),
  business: z.literal(BUSINESS),
  capturedAt: iso,
  customers: z.array(customer).max(5000).optional(),
  suppliers: z.array(supplier).max(1000).optional(),
  expenses: z.array(expense).max(10000).optional(),
  cashClosings: z.array(closing).max(5000).optional(),
  documentLines: z.array(line).max(30000).optional(),
  purchases: z.array(purchaseLine).max(20000).optional(),
  movements: z.array(movement).max(30000).optional(),
  documents: z.array(loggroDocumentSchema).max(5000).optional(),
  liveMovements: z.array(movement).max(5000).optional(),
  summary: z.object({documents: count, documentsTotal: signed, liveMovements: count, customers: count, suppliers: count, expenses: count, expensesTotal: amount, cashClosings: count, documentLines: count, documentLinesTotal: signed, purchases: count, purchasesTotal: signed, movements: count}).partial(),
});
export type LoggroExtraFile = z.infer<typeof extraSchema>;
export type LoggroCustomer = z.infer<typeof customer>;
export type LoggroSupplier = z.infer<typeof supplier>;
export type LoggroExpense = z.infer<typeof expense>;
export type LoggroClosing = z.infer<typeof closing>;
export type LoggroLine = z.infer<typeof line>;
export type LoggroMovement = z.infer<typeof movement>;
export type LoggroExtra = {batches: string[]; capturedAt: string; customers: LoggroCustomer[]; suppliers: LoggroSupplier[]; expenses: LoggroExpense[]; cashClosings: LoggroClosing[]; movements: LoggroMovement[]; lines: number; purchases: number; issues: string[]; appliedMoves?: string[]};

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

export function validateExtra(value: unknown): LoggroExtraFile {
  const x = extraSchema.parse(value);
  const s = x.summary;
  const checks: [unknown[] | undefined, number | undefined, string][] = [
    [x.customers, s.customers, 'clientes'], [x.suppliers, s.suppliers, 'proveedores'], [x.expenses, s.expenses, 'gastos'], [x.cashClosings, s.cashClosings, 'cuadres de caja'],
    [x.documentLines, s.documentLines, 'líneas de factura'], [x.purchases, s.purchases, 'líneas de compra'], [x.movements, s.movements, 'movimientos de inventario'],
    [x.documents, s.documents, 'ventas'], [x.liveMovements, s.liveMovements, 'movimientos de hoy'],
  ];
  for (const [list, n, label] of checks) if (list && list.length !== n) throw new Error(`El conteo de ${label} no coincide con el resumen del archivo.`);
  if (x.expenses && !near(x.expenses.reduce((n, e) => n + e.total, 0), s.expensesTotal ?? NaN)) throw new Error('El total de gastos no coincide.');
  if (x.documentLines && !near(x.documentLines.reduce((n, l) => n + l.total, 0), s.documentLinesTotal ?? NaN)) throw new Error('El total de las líneas de factura no coincide.');
  if (x.purchases && !near(x.purchases.reduce((n, l) => n + l.total, 0), s.purchasesTotal ?? NaN)) throw new Error('El total de compras no coincide.');
  if (x.documents && !near(x.documents.reduce((n, d) => n + d.total, 0), s.documentsTotal ?? NaN)) throw new Error('El total de las ventas no coincide.');
  if (x.documents && new Set(x.documents.map(d => d.number)).size !== x.documents.length) throw new Error('El archivo repite números de venta.');
  for (const [list, label] of [[x.customers, 'clientes'], [x.suppliers, 'proveedores'], [x.expenses, 'gastos'], [x.cashClosings, 'cuadres']] as const)
    if (list && new Set(list.map(v => v.id)).size !== list.length) throw new Error(`El archivo repite identificadores de ${label}.`);
  if (!Object.keys(s).length) throw new Error('El archivo no trae ninguna sección.');
  return x;
}

export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/·/g, ' ').replace(/\blibras?\b/g, 'lb').replace(/\s+/g, ' ').trim();

/** Categoría administrativa a partir del concepto del gasto de Loggro. */
export function expenseCategory(e: Pick<LoggroExpense, 'type' | 'concept'>) {
  const t = normalize(`${e.type} ${e.concept}`);
  if (/nomina/.test(t)) return 'Nómina';
  if (/^administrativos decoracion/.test(t)) return 'Otros';
  if (/transporte|trasporte|remision|domicilio/.test(t)) return 'Transporte';
  if (/impresion|qr|publicidad/.test(t)) return 'Publicidad';
  if (/luces|vitrina|reparacion|mantenimiento/.test(t)) return 'Mantenimiento';
  if (/desechable|servilleta|bolsa|cuchar|vela|cuchillo|gancho|dispensador|insumo/.test(t)) return 'Insumos de operación';
  return 'Otros';
}

export function expenseBill(e: LoggroExpense): Bill {
  return {
    id: e.id, date: e.date, due: e.date, category: expenseCategory(e), vendor: e.supplier || 'Sin proveedor en Loggro', reference: e.invoice,
    description: `${e.concept} · recibo Loggro ${e.receipt}`, amount: Math.round(e.total), origin: `loggro:gasto:${e.receipt}`,
    paidOutside: `Pagado en Loggro (${e.method.toLowerCase()}${e.fromCash ? ', salió de la caja' : ''})`,
  };
}

const emptyExtra = (): LoggroExtra => ({batches: [], capturedAt: '', customers: [], suppliers: [], expenses: [], cashClosings: [], movements: [], lines: 0, purchases: 0, issues: []});

export function mergeExtra(state: State, x: LoggroExtraFile): State {
  if (!state.loggro) throw new Error('Primero importa la copia principal de Loggro en esta sede.');
  if (state.loggroExtra?.batches.includes(x.batchId)) return state;
  const next = structuredClone(state);
  const e = next.loggroExtra ?? emptyExtra();
  const done: string[] = [];
  if (x.customers) { e.customers = x.customers; done.push(`${x.customers.length} clientes`); }
  if (x.suppliers) { e.suppliers = x.suppliers; mergeLoggroSuppliers(next, x.suppliers, x.capturedAt); done.push(`${x.suppliers.length} proveedores`); }
  if (x.cashClosings) { e.cashClosings = x.cashClosings; done.push(`${x.cashClosings.length} cuadres de caja`); }
  if (x.movements) { e.movements = [...x.movements].sort((a, b) => b.date.localeCompare(a.date)); done.push(`${x.movements.length} movimientos de inventario`); }
  if (x.expenses) {
    // Los gastos quedan en Administración como pagados por fuera: no mueven cuentas ni la caja del POS.
    const admin = next.admin ??= emptyAdmin();
    admin.bills = admin.bills.filter(b => !b.origin?.startsWith('loggro:gasto:'));
    admin.bills.push(...x.expenses.map(expenseBill));
    admin.bills.sort((a, b) => b.date.localeCompare(a.date));
    e.expenses = x.expenses;
    done.push(`${x.expenses.length} gastos`);
  }
  if (x.documents) {
    // Ventas nuevas (o con cambios) en Loggro desde la copia principal: se suman al historial por número.
    const docs = next.loggro!.documents;
    const at = new Map(docs.map((d, i) => [d.number, i]));
    let added = 0, updated = 0;
    for (const d of x.documents) {
      const i = at.get(d.number);
      if (i === undefined) { docs.push({...d}); at.set(d.number, docs.length - 1); added++; }
      else { docs[i] = {...d, lines: d.lines ?? docs[i].lines}; updated++; }
    }
    docs.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const paid = docs.filter(d => d.status === 'Pagada'), voids = docs.filter(d => d.status === 'Anulada');
    Object.assign(next.loggro!.summary, {documents: docs.length, paidDocuments: paid.length, voidDocuments: voids.length, paidTotal: paid.reduce((n, d) => n + d.total, 0), voidTotal: voids.reduce((n, d) => n + d.total, 0), firstDate: docs[0]?.date ?? next.loggro!.summary.firstDate, lastDate: docs[docs.length - 1]?.date ?? next.loggro!.summary.lastDate});
    e.issues = e.issues.filter(i => !/facturas del detalle no aparecen/.test(i));
    done.push(`${added} ventas nuevas${updated ? ` y ${updated} actualizadas` : ''}`);
  }
  const products = new Map(next.products.filter(p => p.source === 'loggro').map(p => [normalize(p.name), p]));
  if (x.documentLines) {
    const byNumber = new Map<string, LoggroLine[]>();
    for (const l of x.documentLines) byNumber.set(l.number, [...(byNumber.get(l.number) ?? []), l]);
    let matched = 0;
    for (const d of next.loggro!.documents) {
      const lines = byNumber.get(d.number);
      if (!lines) continue;
      d.lines = lines.map(l => ({name: l.product, code: l.code, category: l.category, productId: products.get(normalize(l.product))?.id ?? null, qty: l.qty, price: l.price, discount: l.discount, total: l.total}));
      matched++;
      byNumber.delete(d.number);
      const sum = lines.reduce((n, l) => n + l.total, 0);
      if (d.status !== 'Anulada' && Math.abs(sum - d.total) > 1) e.issues.push(`Factura ${d.number}: los productos suman ${Math.round(sum)} y el documento ${Math.round(d.total)}.`);
    }
    if (byNumber.size) e.issues.push(`${byNumber.size} facturas del detalle no aparecen en la copia principal: ${[...byNumber.keys()].slice(0, 15).join(', ')}.`);
    next.loggro!.summary.detailIncluded = true;
    e.lines = next.loggro!.documents.reduce((n, d) => n + (d.lines?.length ?? 0), 0);
    done.push(`detalle de ${matched} facturas`);
  }
  if (x.purchases) {
    // Compras históricas: se muestran en Compras, pero no suman unidades (el saldo ya viene de Loggro).
    next.purchases = (next.purchases ?? []).filter(p => p.origin !== 'loggro');
    const groups = new Map<string, typeof x.purchases>();
    for (const l of x.purchases) { const k = `${l.createdAt}|${l.number}|${l.supplier}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
    const imported: Purchase[] = [...groups.values()].map((lines, i) => {
      const h = lines[0];
      return {
        id: `loggro-compra-${i + 1}`, origin: 'loggro' as const, vendor: h.supplier || 'Sin proveedor en Loggro', taxId: h.supplierDoc, invoice: h.number || 'Sin número', date: day(h.date), receivedAt: h.createdAt, actor: 'Loggro', notes: h.note,
        lines: lines.map(l => {const p = products.get(normalize(l.item)); return {productId: p?.id ?? '', name: l.item, code: p?.code ?? '', qty: l.qty, unitCost: l.unitCost};}),
        total: lines.reduce((n, l) => n + l.total, 0), paidTotal: lines.reduce((n, l) => n + l.paid, 0),
      };
    }).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    next.purchases.push(...imported);
    next.purchases.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    e.purchases = imported.length;
    done.push(`${imported.length} compras`);
  }
  if (x.liveMovements) {
    // Movimientos de Loggro posteriores a la copia principal. Cada producto queda con el saldo final que muestra
    // Loggro (el «después» de su último movimiento): así no se cuentan dos veces los cuadres hechos en ambos sistemas.
    // Si el producto tuvo movimientos en el POS después de ese último movimiento de Loggro, no se toca y queda para revisar.
    const key = (m: LoggroMovement) => `${m.date.slice(0, 19)}|${normalize(m.item)}|${m.type}|${m.before}|${m.after}`;
    const applied = new Set(e.appliedMoves ?? []), known = new Set(e.movements.map(key));
    const since = Date.parse(next.loggro!.capturedAt);
    const byName = new Map(next.products.map(p => [normalize(p.name), p]));
    const latest = new Map<string, LoggroMovement>();
    for (const m of x.liveMovements) {
      const k = key(m);
      if (!known.has(k)) { e.movements.push(m); known.add(k); }
      if (Date.parse(m.date) <= since) continue;
      const prev = latest.get(normalize(m.item));
      if (!prev || Date.parse(m.date) > Date.parse(prev.date)) latest.set(normalize(m.item), m);
    }
    const posTouched = (code: string, id: string, after: number) =>
      next.audit.some(a => Date.parse(a.date) > after && (a.action === 'Producto actualizado' || a.action === 'Entrada de inventario') && a.detail.startsWith(`${code} · `)) ||
      next.sales.some(v => !v.voided && Date.parse(v.date) > after && v.lines.some(l => l.productId === id)) ||
      (next.purchases ?? []).some(v => v.origin !== 'loggro' && !v.cancelledAt && Date.parse(v.receivedAt) > after && v.lines.some(l => l.productId === id));
    const changes: string[] = [], review: string[] = [], missing: string[] = [];
    for (const [name, m] of latest) {
      const k = key(m);
      if (applied.has(k)) continue;
      const p = byName.get(name);
      if (!p) { missing.push(m.item); continue; }
      if (posTouched(p.code, p.id, Date.parse(m.date))) { review.push(`${p.name} (POS ${p.stock}, Loggro ${m.after})`); continue; }
      if (p.stock !== m.after) changes.push(`${p.code} ${p.stock} → ${m.after}`);
      p.stock = m.after;
      p.stockKnown = true;
      applied.add(k);
    }
    e.appliedMoves = [...applied];
    e.movements.sort((a, b) => b.date.localeCompare(a.date));
    if (missing.length) e.issues.push(`Movimientos sin producto en el POS (no se aplicaron): ${missing.join(', ')}.`);
    if (review.length) e.issues.push(`Productos movidos en el POS después de Loggro, revisar a mano: ${review.join('; ')}.`);
    if (changes.length) next.audit.unshift({id: `loggro-stock-${x.batchId}`, date: new Date().toISOString(), action: 'Existencias igualadas a Loggro', detail: changes.join(' · ')});
    done.push(`${latest.size - missing.length - review.length} productos con el saldo final de Loggro`);
  }
  e.batches.push(x.batchId);
  e.capturedAt = x.capturedAt;
  next.loggroExtra = e;
  next.audit.unshift({id: `loggro-extra-${x.batchId}`, date: new Date().toISOString(), action: 'Complemento de Loggro importado', detail: `${done.join(' · ')}. ${x.liveMovements ? 'Los productos que se movieron en Loggro quedaron con su saldo final de Loggro; sin movimientos de caja.' : 'Sin movimientos de caja ni cambios de existencias.'}`});
  return next;
}

/* ---------- Consultas para las pantallas ---------- */

export type CustomerRow = {key: string; name: string; document: string; docType: string; email: string; phone: string; address: string; city: string; points: number; since: string; count: number; total: number; last: string; source: 'Loggro' | 'POS' | 'Loggro y POS'};

const realEmail = (v: string) => (/no-reply@loggro\.com/i.test(v) ? '' : v);
const generic = (name: string) => ['cliente final', 'consumidor final', ''].includes(normalize(name));

/** Clientes de Loggro más los nombres usados en ventas y pedidos del POS, con sus compras. */
export function customerRows(state: State): CustomerRow[] {
  const rows = new Map<string, CustomerRow & {loggro: boolean; pos: boolean}>();
  const get = (name: string) => {
    const key = normalize(name);
    let r = rows.get(key);
    if (!r) { r = {key, name: name.trim(), document: '', docType: '', email: '', phone: '', address: '', city: '', points: 0, since: '', count: 0, total: 0, last: '', source: 'POS', loggro: false, pos: false}; rows.set(key, r); }
    return r;
  };
  for (const c of state.loggroExtra?.customers ?? []) {
    if (generic(c.name)) continue;
    Object.assign(get(c.name), {name: c.name, document: c.document, docType: c.docType, email: realEmail(c.email), phone: c.phone, address: c.address, city: c.city, points: c.points, since: c.createdAt, loggro: true});
  }
  for (const c of state.customers ?? []) {
    const r = get(`${c.firstName} ${c.lastName}`.replace(/\s+/g, ' ').trim());
    Object.assign(r, {email: c.email || r.email, phone: c.phone || r.phone, since: r.since || c.createdAt, pos: true});
  }
  const add = (name: string, date: string, total: number, pos: boolean) => {
    if (generic(name)) return;
    const r = get(name);
    r.count++; r.total += total; if (date > r.last) r.last = date;
    if (pos) r.pos = true; else r.loggro = true;
  };
  for (const d of state.loggro?.documents ?? []) if (d.status !== 'Anulada') add(d.customer, d.date, d.total, false);
  for (const s of state.sales) if (!s.voided) add(s.customer, s.date, s.total, true);
  for (const o of state.orders) if (o.status !== 'Cancelado' && !o.saleId) add(o.customer, o.date, 0, true);
  return [...rows.values()].map(({loggro, pos, ...r}) => ({...r, source: loggro && pos ? 'Loggro y POS' as const : pos ? 'POS' as const : 'Loggro' as const})).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export type SupplierRow = {key: string; name: string; tradeName: string; document: string; email: string; phone: string; address: string; purchases: number; purchasesTotal: number; expenses: number; expensesTotal: number; last: string};

export function supplierRows(state: State): SupplierRow[] {
  const rows = new Map<string, SupplierRow>();
  const get = (name: string) => {
    const key = normalize(name);
    let r = rows.get(key);
    if (!r) { r = {key, name: name.trim(), tradeName: '', document: '', email: '', phone: '', address: '', purchases: 0, purchasesTotal: 0, expenses: 0, expensesTotal: 0, last: ''}; rows.set(key, r); }
    return r;
  };
  for (const s of supplierDirectory(state)) Object.assign(get(s.name), {name: s.name, tradeName: s.tradeName, document: s.document, email: s.email, phone: s.phone, address: s.address});
  for (const p of state.purchases ?? []) {
    if (p.cancelledAt || !p.vendor || p.vendor.startsWith('Sin proveedor')) continue;
    const r = get(p.vendor); r.purchases++; r.purchasesTotal += p.total; if (p.date > r.last) r.last = p.date; if (!r.document && p.taxId) r.document = p.taxId;
  }
  for (const b of state.admin?.bills ?? []) {
    if (b.cancelled || b.category === 'Nómina' || b.vendor.startsWith('Sin proveedor')) continue;
    const r = get(b.vendor); r.expenses++; r.expensesTotal += b.amount; if (b.date > r.last) r.last = b.date;
  }
  return [...rows.values()].sort((a, b) => b.purchasesTotal + b.expensesTotal - (a.purchasesTotal + a.expensesTotal) || a.name.localeCompare(b.name));
}

export type ClosingRow = LoggroClosing & {sales: {cash: number; card: number; transfer: number; other: number; total: number}; documents: number; cashExpenses: number; expectedCash: number};

/** Cuadres de Loggro con las ventas y los gastos de caja que caen dentro de cada turno. */
export function closingRows(state: State): ClosingRow[] {
  const docs = (state.loggro?.documents ?? []).filter(d => d.status !== 'Anulada');
  const expenses = state.loggroExtra?.expenses ?? [];
  return (state.loggroExtra?.cashClosings ?? []).map(c => {
    const from = Date.parse(c.opened), to = c.closed ? Date.parse(c.closed) : from + 864e5;
    const sales = {cash: 0, card: 0, transfer: 0, other: 0, total: 0};
    let documents = 0;
    for (const d of docs) {
      const t = Date.parse(d.date);
      if (t < from || t > to) continue;
      documents++;
      sales.total += d.total;
      for (const p of d.payments) {
        const m = p.method.toLowerCase();
        if (m.includes('efectivo')) sales.cash += p.amount; else if (m.includes('tarjeta') || m.includes('dat')) sales.card += p.amount; else if (/transfer|nequi|daviplata/.test(m)) sales.transfer += p.amount; else sales.other += p.amount;
      }
    }
    const days = new Set([day(c.opened), day(new Date(to).toISOString())]);
    const cashExpenses = expenses.filter(e => e.fromCash && days.has(e.date)).reduce((n, e) => n + e.total, 0);
    return {...c, sales, documents, cashExpenses, expectedCash: c.base + sales.cash - cashExpenses};
  }).sort((a, b) => b.opened.localeCompare(a.opened));
}
