import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCommand, initialState, type State} from '../lib/pos';
import {mergeSnapshot, validateSnapshot, type LoggroSnapshot} from '../lib/loggro';
import {closingRows, customerRows, expenseCategory, mergeExtra, supplierRows, validateExtra, type LoggroExtraFile} from '../lib/loggro-extra';
import {outstanding, report} from '../lib/admin';
import {salesRecords, topProducts} from '../lib/performance';
import {visibleState} from '../lib/permissions';

const BUSINESS = "D'Neyla Repostería - Centro Histórico";
function snapshot(): LoggroSnapshot {
  const doc = (n: string, date: string, total: number, customer: string, method: string, status: 'Pagada' | 'Anulada' = 'Pagada') => ({id: `doc-${n}`, number: n, date, operator: 'Sary', status, paymentLabel: method, total, customer, payments: [{method, amount: total, date}], tax: null, taxBase: null});
  const docs = [doc('1', '2026-11-20T10:00:00-05:00', 30000, 'CLIENTE FINAL', 'Efectivo'), doc('2', '2026-11-20T15:00:00-05:00', 50000, 'SEVEN COMPANY S.A.S', 'Transferencia bancaria'), doc('3', '2026-11-21T11:00:00-05:00', 12000, 'CLIENTE FINAL', 'Tarjeta (Datafono)')];
  return {batchId: 'a'.repeat(64), source: 'Loggro POS Tienda', business: BUSINESS, capturedAt: '2026-12-02T22:00:00Z', queryStart: '2026-09-01T00:00:00-05:00', queryEnd: '2026-12-03T00:00:00-05:00',
    products: [{id: 'loggro-p1', sourceId: '1', code: 'LG001', source: 'loggro', name: 'Pudín Naranja 1/2 Lb', category: 'Pudines', price: 30000, cost: 15000, stock: 3, stockKnown: true, min: 0, active: true, sourceUnit: 'Unidad'}],
    documents: docs, inventory: [], issues: [],
    summary: {products: 1, inventoryRecords: 0, documents: 3, paidDocuments: 3, voidDocuments: 0, paidTotal: 92000, voidTotal: 0, firstDate: docs[0].date, lastDate: docs[2].date, detailIncluded: false}};
}
const base = (): State => mergeSnapshot(initialState(), validateSnapshot(snapshot()));

function extra(over: Partial<LoggroExtraFile> = {}): LoggroExtraFile {
  const x: LoggroExtraFile = {
    kind: 'complemento', batchId: 'b'.repeat(64), source: 'Loggro POS Tienda', business: BUSINESS, capturedAt: '2026-12-03T13:00:00Z',
    customers: [
      {id: 'c1', name: 'SEVEN COMPANY S.A.S', docType: 'NIT', document: '9005810671', email: 'tesoreria@pactemos.co', phone: '6056601479', address: 'Centro', city: 'Cartagena', notes: '', points: 310, createdAt: '2026-11-04'},
      {id: 'c2', name: 'CLIENTE FINAL', docType: 'Cédula de ciudadanía', document: '222', email: 'no-reply@loggro.com', phone: '', address: '', city: '', notes: '', points: 23737, createdAt: '2026-09-23'},
      {id: 'c3', name: 'ADORA SAS', docType: 'NIT', document: '9017633331', email: 'no-reply@loggro.com', phone: '', address: '', city: '', notes: '', points: 50, createdAt: '2026-11-28'},
    ],
    suppliers: [{id: 's1', name: 'DAN DAN MULTIVARIEDADES', tradeName: 'EL IMPERIO DEL BLUMER', document: '900786981-8', email: '', phone: '', address: ''}],
    expenses: [
      {id: 'loggro-gasto-1', receipt: '1', date: '2026-11-20', type: 'Administrativos', supplier: 'DAN DAN MULTIVARIEDADES', invoice: '1COA', method: 'EFECTIVO', concept: 'VELA VOLCAN', subtotal: 20790, tax: 0, total: 20790, responsible: 'Sary', fromCash: true},
      {id: 'loggro-gasto-2', receipt: '2', date: '2026-11-21', type: 'Administrativos', supplier: '', invoice: '', method: 'EFECTIVO', concept: 'TRANSPORTE REMISION', subtotal: 40000, tax: 0, total: 40000, responsible: 'Sary', fromCash: false},
    ],
    cashClosings: [{id: 'k1', opened: '2026-11-20T09:00:00-05:00', closed: '2026-11-20T18:00:00-05:00', register: 'Caja Principal', responsible: 'Sary', base: 189800}],
    documentLines: [
      {number: '2', date: '2026-11-20T15:00:00-05:00', category: 'Pudines', code: 'LG001', product: 'Pudín Naranja 1/2 Lb', qty: 1, price: 30000, discount: 0, net: 30000, tax: 0, total: 30000},
      {number: '2', date: '2026-11-20T15:00:00-05:00', category: 'Bebidas', code: '', product: 'Gaseosa', qty: 4, price: 5000, discount: 0, net: 20000, tax: 0, total: 20000},
    ],
    purchases: [
      {number: '20672', date: '2026-11-20T08:00:00-05:00', createdAt: '2026-11-20T08:05:00-05:00', supplier: 'DNEYLA REPOSTERIA', supplierDoc: '900656744', note: '', item: 'Pudín Naranja 1/2 Lb', unitCost: 15000, qty: 3, total: 45000, paid: 45000},
      {number: '20672', date: '2026-11-20T08:00:00-05:00', createdAt: '2026-11-20T08:05:00-05:00', supplier: 'DNEYLA REPOSTERIA', supplierDoc: '900656744', note: '', item: 'Producto viejo', unitCost: 1000, qty: 2, total: 2000, paid: 2000},
    ],
    movements: [{date: '2026-11-20T15:00:00-05:00', item: 'Pudín Naranja 1/2 Lb', base: 'Pudín Naranja 1/2 Lb', type: 'Facturación', before: 4, qty: 1, after: 3}],
    summary: {customers: 3, suppliers: 1, expenses: 2, expensesTotal: 60790, cashClosings: 1, documentLines: 2, documentLinesTotal: 50000, purchases: 2, purchasesTotal: 47000, movements: 1},
  };
  return {...x, ...over};
}

test('valida conteos y totales del complemento', () => {
  assert.doesNotThrow(() => validateExtra(extra()));
  assert.throws(() => validateExtra({...extra(), summary: {...extra().summary, expenses: 3}}), /conteo de gastos/);
  assert.throws(() => validateExtra({...extra(), summary: {...extra().summary, expensesTotal: 1}}), /total de gastos/);
  assert.throws(() => validateExtra({...extra(), business: 'Otra tienda'}));
  const onlyCustomers = extra({suppliers: undefined, expenses: undefined, cashClosings: undefined, documentLines: undefined, purchases: undefined, movements: undefined, summary: {customers: 3}});
  assert.equal(validateExtra(onlyCustomers).customers?.length, 3);
});

test('requiere la copia principal y no toca caja ni existencias', () => {
  assert.throws(() => mergeExtra(initialState(), extra()), /copia principal/);
  const before = applyCommand(base(), {type: 'open', operator: 'Prueba', base: 100000}, crypto.randomUUID()).state;
  const s = mergeExtra(before, validateExtra(extra()));
  assert.deepEqual(s.shifts, before.shifts);
  assert.deepEqual(s.movements, before.movements);
  assert.equal(s.products.find(p => p.id === 'loggro-p1')?.stock, 3);
  assert.equal(s.sales.length, 0);
});

test('gastos quedan pagados en Administración y cuentan en el informe del mes', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  const bills = s.admin!.bills.filter(b => b.origin?.startsWith('loggro:gasto:'));
  assert.equal(bills.length, 2);
  assert.ok(bills.every(b => outstanding(s.admin!, b) === 0));
  assert.equal(report(s, '2026-11', 'loggro').expenses, 60790);
  assert.equal(report(s, '2026-11', 'loggro').pending, 0);
  assert.equal(bills.find(b => b.reference === '1COA')?.category, 'Insumos de operación');
  assert.equal(expenseCategory({type: 'Administrativos', concept: 'PAGO TRANSPORTE REMISION'}), 'Transporte');
  assert.throws(() => applyCommand(s, {type: 'admin-cancel', id: bills[0].id, reason: 'x'}, crypto.randomUUID()), /viene de Loggro/);
});

test('es idempotente por lote y un lote nuevo reemplaza la sección sin duplicar', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  assert.equal(mergeExtra(s, validateExtra(extra())), s);
  const again = mergeExtra(s, validateExtra(extra({batchId: 'c'.repeat(64)})));
  assert.equal(again.admin!.bills.filter(b => b.origin?.startsWith('loggro:gasto:')).length, 2);
  assert.equal(again.purchases!.filter(p => p.origin === 'loggro').length, 1);
  assert.equal(again.loggroExtra!.batches.length, 2);
});

test('detalle de facturas alimenta el historial y los productos más vendidos', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  const d = s.loggro!.documents.find(x => x.number === '2')!;
  assert.equal(d.lines?.length, 2);
  assert.equal(d.lines?.[0].productId, 'loggro-p1');
  assert.equal(s.loggro!.summary.detailIncluded, true);
  assert.deepEqual(s.loggroExtra!.issues, []);
  const top = topProducts(salesRecords(s));
  assert.equal(top[0].name, 'Pudín Naranja 1/2 Lb');
  assert.equal(top.find(t => t.name === 'Gaseosa')?.qty, 4);
});

test('compras históricas: sin sumar unidades y sin anulación', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  const p = s.purchases!.find(x => x.origin === 'loggro')!;
  assert.equal(p.total, 47000);
  assert.equal(p.lines.length, 2);
  assert.equal(p.lines[0].productId, 'loggro-p1');
  assert.equal(p.lines[1].productId, '');
  assert.equal(s.products.find(x => x.id === 'loggro-p1')?.stock, 3);
  assert.throws(() => applyCommand(s, {type: 'purchase-cancel', id: p.id, reason: 'x'}, crypto.randomUUID()), /histórica de Loggro/);
});

test('clientes, proveedores y cuadres combinan Loggro con lo registrado', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  const c = customerRows(s);
  assert.ok(!c.some(r => /cliente final/i.test(r.name)));
  const seven = c.find(r => r.name === 'SEVEN COMPANY S.A.S')!;
  assert.equal(seven.count, 1);
  assert.equal(seven.total, 50000);
  assert.equal(seven.source, 'Loggro');
  assert.equal(c.find(r => r.name === 'ADORA SAS')?.email, '');
  const sup = supplierRows(s);
  assert.equal(sup.find(r => r.name === 'DAN DAN MULTIVARIEDADES')?.expensesTotal, 20790);
  assert.equal(sup.find(r => r.name === 'DNEYLA REPOSTERIA')?.purchasesTotal, 47000);
  const [k] = closingRows(s);
  assert.equal(k.documents, 2);
  assert.deepEqual(k.sales, {cash: 30000, card: 0, transfer: 50000, other: 0, total: 80000});
  assert.equal(k.cashExpenses, 20790);
  assert.equal(k.expectedCash, 189800 + 30000 - 20790);
});

test('el usuario comercial no recibe clientes ni gastos de Loggro', () => {
  const s = mergeExtra(base(), validateExtra(extra()));
  const v = visibleState(s, 'comercial');
  assert.equal(v.loggroExtra, undefined);
  assert.equal(v.admin, undefined);
});

test('ventas nuevas de Loggro se suman al historial y actualizan el resumen', () => {
  const s0 = mergeExtra(base(), validateExtra(extra()));
  const d = {id: 'doc-FVDN391', number: 'FVDN391', date: '2026-12-03T09:40:45-05:00', operator: 'Sary', status: 'Pagada' as const, paymentLabel: 'Efectivo', total: 47000, customer: 'CLIENTE FINAL', payments: [{method: 'Efectivo', amount: 47000, date: '2026-12-03T09:40:45-05:00'}], tax: null, taxBase: null};
  const x = validateExtra({kind: 'complemento', batchId: 'd'.repeat(64), source: 'Loggro POS Tienda', business: BUSINESS, capturedAt: '2026-12-03T23:00:00Z', documents: [d],
    documentLines: [{number: 'FVDN391', date: d.date, category: 'Pudines', code: 'LG001', product: 'Pudín Naranja 1/2 Lb', qty: 1, price: 47000, discount: 0, net: 47000, tax: 0, total: 47000}],
    summary: {documents: 1, documentsTotal: 47000, documentLines: 1, documentLinesTotal: 47000}});
  const s = mergeExtra(s0, x);
  assert.equal(s.loggro!.documents.length, 4);
  assert.equal(s.loggro!.summary.paidTotal, 92000 + 47000);
  assert.equal(s.loggro!.documents.at(-1)?.lines?.[0].productId, 'loggro-p1');
  assert.equal(s.sales.length, 0);
});

test('movimientos de hoy: se aplican una vez, solo después de la copia y sin repetir remisiones del POS', () => {
  let s = mergeExtra(base(), validateExtra(extra()));
  // Remisión 20700 ya digitada en el POS y también en Loggro.
  s.purchases!.push({id: 'pos-1', vendor: 'DNEYLA REPOSTERIA', taxId: '900656744', invoice: '20700', date: '2026-12-03', receivedAt: '2026-12-03T15:00:00Z', actor: 'centro', notes: '', lines: [], total: 0});
  const mv = (date: string, type: string, before: number, qty: number, after: number) => ({date, item: 'Pudín Naranja 1/2 Lb', base: 'Pudín Naranja 1/2 Lb', type, before, qty, after});
  const live = [
    mv('2026-12-02T10:00:00-05:00', 'Facturación', 4, 1, 3), // anterior a la copia: ya está en el saldo
    mv('2026-12-03T09:40:45-05:00', 'Facturación', 3, 1, 2),
    mv('2026-12-03T11:00:00-05:00', 'Entrada - Compra', 2, 5, 7),
    mv('2026-12-03T12:00:00-05:00', 'Entrada - Compra', 7, 2, 9), // es la remisión 20700
  ];
  const purchases = [{number: '20700', date: '2026-12-03T12:00:00-05:00', createdAt: '2026-12-03T12:00:00.500-05:00', supplier: 'DNEYLA REPOSTERIA', supplierDoc: '900656744', note: '', item: 'Pudín Naranja 1/2 Lb', unitCost: 15000, qty: 2, total: 30000, paid: 30000},
    {number: '20699', date: '2026-12-03T11:00:00-05:00', createdAt: '2026-12-03T11:00:00-05:00', supplier: 'DNEYLA REPOSTERIA', supplierDoc: '900656744', note: '', item: 'Pudín Naranja 1/2 Lb', unitCost: 15000, qty: 5, total: 75000, paid: 75000}];
  const file = (id: string) => validateExtra({kind: 'complemento', batchId: id.repeat(64), source: 'Loggro POS Tienda', business: BUSINESS, capturedAt: '2026-12-03T23:00:00Z', purchases, liveMovements: live, summary: {purchases: 2, purchasesTotal: 105000, liveMovements: 4}});
  s.loggro!.capturedAt = '2026-12-02T21:03:43-05:00';
  const before = s.products.find(p => p.id === 'loggro-p1')!.stock;
  s = mergeExtra(s, file('e'));
  assert.equal(s.products.find(p => p.id === 'loggro-p1')!.stock, before - 1 + 5);
  assert.ok(s.loggroExtra!.issues.some(i => /20700/.test(i)));
  s = mergeExtra(s, file('f'));
  assert.equal(s.products.find(p => p.id === 'loggro-p1')!.stock, before - 1 + 5, 'no se aplica dos veces');
});

test('una factura de compra acepta el mismo producto en dos renglones', () => {
  const s0 = base();
  const id = s0.products.find(p => p.source === 'loggro')!.id;
  const s = applyCommand(s0, {type: 'purchase', vendor: 'DNEYLA REPOSTERIA', taxId: '', invoice: 'R-1', date: '2026-12-03', notes: '', lines: [{productId: id, qty: 2, unitCost: 15000}, {productId: id, qty: 1, unitCost: 14000}]} as never, crypto.randomUUID()).state;
  assert.equal(s.products.find(p => p.id === id)!.stock, 3 + 3);
  assert.equal(s.purchases!.find(p => p.invoice === 'R-1')?.total, 44000);
});

test('un ajuste manual en el POS reemplaza los movimientos de Loggro anteriores a él', () => {
  let s = mergeExtra(base(), validateExtra(extra()));
  s.loggro!.capturedAt = '2026-12-02T21:03:43-05:00';
  const p = s.products.find(x => x.id === 'loggro-p1')!;
  s = applyCommand(s, {type: 'product', product: {...p, stock: 10}, reason: 'ajuste de conteo'} as never, crypto.randomUUID()).state;
  const adjustedAt = Date.parse(s.audit[0].date);
  const iso = (ms: number) => new Date(ms).toISOString();
  const mv = (date: string, before: number, after: number) => ({date, item: 'Pudín Naranja 1/2 Lb', base: 'Pudín Naranja 1/2 Lb', type: 'Facturación', before, qty: Math.abs(after - before), after});
  const x = validateExtra({kind: 'complemento', batchId: '9'.repeat(64), source: 'Loggro POS Tienda', business: BUSINESS, capturedAt: iso(adjustedAt + 120000),
    liveMovements: [mv(iso(adjustedAt - 60000), 3, 2), mv(iso(adjustedAt + 60000), 2, 1)], summary: {liveMovements: 2}});
  s = mergeExtra(s, x);
  assert.equal(s.products.find(x => x.id === 'loggro-p1')!.stock, 9);
  assert.ok(s.loggroExtra!.issues.some(i => /ajustó a mano/.test(i)));
});
