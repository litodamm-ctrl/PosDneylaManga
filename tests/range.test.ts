import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, type State} from '../lib/pos';
import {presetRange, previous, rangeLabel, wholeMonths, validRange, days, inRange} from '../lib/range';
import {costIndex} from '../lib/costs';
import {costOfSales, rangeKpis, salesRecords, seriesRange} from '../lib/performance';
import {rangeReport} from '../lib/admin';

const now = new Date('2026-12-03T21:00:00-05:00'); // jueves 3 dic, 9 p. m. en Colombia (4 dic en UTC)

test('atajos en hora de Colombia', () => {
  assert.deepEqual(presetRange('today', now), {from: '2026-12-03', to: '2026-12-03'});
  assert.deepEqual(presetRange('7d', now), {from: '2026-11-27', to: '2026-12-03'});
  assert.deepEqual(presetRange('week', now), {from: '2026-11-30', to: '2026-12-03'});
  assert.deepEqual(presetRange('lastWeek', now), {from: '2026-11-23', to: '2026-11-29'});
  assert.deepEqual(presetRange('month', now), {from: '2026-12-01', to: '2026-12-03'});
  assert.deepEqual(presetRange('lastMonth', now), {from: '2026-11-01', to: '2026-11-30'});
  assert.deepEqual(presetRange('lastMonth', new Date('2026-01-10T12:00:00-05:00')), {from: '2025-12-01', to: '2025-12-31'});
  assert.deepEqual(presetRange('all', now, '2026-09-23'), {from: '2026-09-23', to: '2026-12-03'});
});

test('periodo de comparación', () => {
  assert.deepEqual(previous({from: '2026-12-01', to: '2026-12-03'}), {from: '2026-11-01', to: '2026-11-03'});
  assert.deepEqual(previous({from: '2026-11-01', to: '2026-11-30'}), {from: '2026-10-01', to: '2026-10-31'});
  assert.deepEqual(previous({from: '2026-03-01', to: '2026-03-31'}), {from: '2026-02-01', to: '2026-02-28'});
  assert.deepEqual(previous({from: '2026-01-01', to: '2026-12-03'}), {from: '2025-01-01', to: '2025-12-03'});
  assert.deepEqual(previous({from: '2026-11-27', to: '2026-12-03'}), {from: '2026-11-20', to: '2026-11-26'});
  assert.equal(days({from: '2026-11-27', to: '2026-12-03'}), 7);
});

test('meses completos, etiquetas y validación', () => {
  assert.deepEqual(wholeMonths({from: '2026-11-01', to: '2026-12-03'}, '2026-12-03'), ['2026-11', '2026-12']);
  assert.equal(wholeMonths({from: '2026-11-02', to: '2026-11-30'}, '2026-12-03'), null);
  assert.equal(wholeMonths({from: '2026-11-01', to: '2026-11-20'}, '2026-12-03'), null);
  assert.equal(rangeLabel({from: '2026-12-01', to: '2026-12-03'}), '1 – 3 dic 2026');
  assert.equal(rangeLabel({from: '2026-09-23', to: '2026-12-03'}), '23 sep – 3 dic 2026');
  assert.equal(rangeLabel({from: '2025-12-15', to: '2026-01-03'}), '15 dic 2025 – 3 ene 2026');
  assert.equal(validRange({from: '2026-02-30', to: '2026-03-01'}), false);
  assert.equal(validRange({from: '2026-12-03', to: '2026-12-01'}), false);
  assert.equal(inRange({from: '2026-12-01', to: '2026-12-03'}, '2026-12-04T02:00:00Z'), true); // 3 dic 9 p. m.
  assert.equal(inRange({from: '2026-12-01', to: '2026-12-03'}, '2026-12-04T06:00:00Z'), false);
});

function shop(): State {
  const s = initialState();
  s.products = [
    {id: 'a', code: 'A', name: 'Pudín Oreo', category: 'Postres', price: 10000, stock: 5, min: 0, active: true, cost: 9999},
    {id: 'b', code: 'B', name: 'Porción pudín', category: 'Postres', price: 5000, stock: 5, min: 0, active: true},
  ];
  const purchase = (id: string, date: string, qty: number, unitCost: number, name = 'Pudín Oreo', productId = 'a') =>
    ({id, vendor: 'DNEYLA', taxId: '', invoice: id, date, receivedAt: date + 'T10:00:00-05:00', actor: 't', notes: '', lines: [{productId, name, code: 'A', qty, unitCost}], total: qty * unitCost});
  s.purchases = [purchase('p1', '2026-11-10', 10, 4000), purchase('p2', '2026-11-20', 10, 6000), {...purchase('p3', '2026-11-21', 10, 100000), cancelledAt: '2026-11-21T11:00:00Z'}];
  const sale = (id: string, date: string, lines: {productId: string; name: string; price: number; qty: number}[], discount = 0) => {
    const subtotal = lines.reduce((n, l) => n + l.price * l.qty, 0);
    return {id, number: id, date, shiftId: 'x', customer: '', notes: '', lines: lines.map(l => ({...l, code: ''})), subtotal, discount, total: subtotal - discount, payments: {cash: subtotal - discount, card: 0, transfer: 0}, received: subtotal - discount, change: 0};
  };
  s.sales = [
    sale('v1', '2026-11-05T10:00:00-05:00', [{productId: 'a', name: 'Pudín Oreo', price: 10000, qty: 1}]),
    sale('v2', '2026-11-15T10:00:00-05:00', [{productId: 'a', name: 'Pudín Oreo', price: 10000, qty: 2}]),
    sale('v3', '2026-11-25T10:00:00-05:00', [{productId: 'a', name: 'Pudín Oreo', price: 10000, qty: 1}, {productId: 'b', name: 'Porción pudín', price: 5000, qty: 2}], 2000),
  ];
  return s;
}

test('costo de venta con el promedio de las compras hasta la fecha de la venta', () => {
  const s = shop(), cost = costIndex(s);
  assert.deepEqual(cost({productId: 'a', name: 'Pudín Oreo'}, '2026-11-05'), {unit: 4000, source: 'compras'}); // antes de la primera compra
  assert.deepEqual(cost({productId: 'a', name: 'Pudín Oreo'}, '2026-11-15'), {unit: 4000, source: 'compras'});
  assert.deepEqual(cost({productId: 'a', name: 'Pudín Oreo'}, '2026-11-25'), {unit: 5000, source: 'compras'}); // anulada no cuenta
  assert.deepEqual(cost({productId: null, name: 'PUDIN  OREO'}, '2026-11-25'), {unit: 5000, source: 'compras'}); // por nombre (Loggro)
  assert.equal(cost({productId: 'b', name: 'Porción pudín'}, '2026-11-25'), null);
  const c = costOfSales(salesRecords(s), cost);
  assert.equal(c.cost, 4000 + 8000 + 5000);
  assert.equal(c.revenue, 10000 + 20000 + 18000);
  // v3: 20.000 en renglones, cobrado 18.000 → la porción sin costo pesa 9.000
  assert.equal(c.uncovered, 9000);
  assert.deepEqual(c.uncoveredProducts, [{name: 'Porción pudín', qty: 2, total: 9000}]);
  assert.equal(c.fromPurchases, 39000);
});

test('catálogo solo cuando el producto no tiene compras', () => {
  const s = shop();
  s.products[1].cost = 1500;
  const cost = costIndex(s);
  assert.deepEqual(cost({productId: 'b', name: 'Porción pudín'}, '2026-11-25'), {unit: 1500, source: 'catalogo'});
  assert.equal(cost({productId: 'a', name: 'Pudín Oreo'}, '2026-11-25')?.source, 'compras');
});

test('tarjetas, serie y Panorama por periodo', () => {
  const s = shop();
  s.admin = {bills: [{id: 'g1', date: '2026-11-12', due: '2026-11-12', category: 'Arriendo', vendor: 'X', reference: '', description: 'Arriendo', amount: 7000}, {id: 'g2', date: '2026-10-12', due: '2026-10-12', category: 'Arriendo', vendor: 'X', reference: '', description: 'Arriendo', amount: 5000}], accounts: [], entries: [], recurring: [], payroll: [], budgets: {}, costs: {}};
  const r = {from: '2026-11-11', to: '2026-11-30'};
  const k = rangeKpis(salesRecords(s), r);
  assert.equal(k.cards[0].value, 38000);
  assert.equal(k.cards[1].value, 2);
  assert.equal(k.cards[0].previous, 10000); // 22 oct – 10 nov
  const days = seriesRange(salesRecords(s), 'day', r);
  assert.equal(days.length, 20);
  assert.equal(days.find(b => b.key === '2026-11-15')?.total, 20000);
  assert.equal(seriesRange(salesRecords(s), 'week', r)[0].key, '2026-11-09');
  const p = rangeReport(s, r, 'all', '2026-12-03');
  assert.equal(p.revenue, 38000);
  assert.equal(p.cost, 8000 + 5000);
  assert.equal(p.expenses, 7000);
  assert.equal(p.result, 38000 - 13000 - 7000);
  assert.equal(p.purchasesTotal, 60000); // p1 es del 10 nov (fuera del periodo) y p3 está anulada
  assert.equal(p.purchasesCount, 1);
  assert.equal(p.prevExpenses, 0);
  assert.equal(p.verifiedResult, null);
});

test('las porciones toman el costo de la torta de la que salieron', () => {
  const s = shop();
  s.products.push({id: 'c', code: 'C', name: 'PORCION PUDIN', category: 'Postres', price: 5000, stock: 0, min: 0, active: true});
  const mv = (date: string, item: string, type: string, qty: number) => ({date, item, base: '', type, before: 0, qty, after: 0});
  s.loggroExtra = {batches: [], capturedAt: '', customers: [], suppliers: [], expenses: [], cashClosings: [], lines: 0, purchases: 0, issues: [], movements: [
    mv('2026-11-21T15:00:00-05:00', 'Pudín Oreo', 'Salida - Ajuste', -1),
    mv('2026-11-21T15:02:00-05:00', 'PORCION PUDIN', 'Entrada - Ajuste', 10),
    mv('2026-11-24T10:00:00-05:00', 'Pudín Oreo', 'Salida - Ajuste', -1),
    mv('2026-11-24T10:20:00-05:00', 'PORCION PUDIN', 'Entrada - Ajuste', 8), // 20 min después: no se empareja
  ]};
  const cost = costIndex(s);
  assert.deepEqual(cost({productId: 'c', name: 'PORCION PUDIN'}, '2026-11-25'), {unit: 625, source: 'porciones'}); // torta $5.000 ÷ 8 (aunque se registraron 10)
  assert.deepEqual(cost({productId: 'c', name: 'PORCION PUDIN'}, '2026-11-01'), {unit: 625, source: 'porciones'});
  assert.equal(cost({name: 'PORCION TRUFA'}, '2026-11-25'), null); // porción sin torta registrada
});
