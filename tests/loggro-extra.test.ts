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
