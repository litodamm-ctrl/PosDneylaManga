import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, type Command, type State} from '../lib/pos';
import {shiftReport, recentClosings, closingsFor} from '../lib/shift-report';
import {visibleState} from '../lib/permissions';

const opened = '2026-12-05T13:00:00Z'; // 8 a. m. en Colombia
const closed = '2026-12-06T01:30:00Z'; // 8:30 p. m.

function shiftWithSales() {
  let s: State = initialState();
  const run = (c: Command, at: string) => {const r = applyCommand(s, {actor: 'centro', ...c}, crypto.randomUUID(), at); s = r.state; return r.entityId!;};
  const [a, b] = s.products.filter(p => p.active && p.stock > 3);
  run({type: 'open', operator: 'LAURA VANESSA', base: 100000}, opened);
  run({type: 'sale', items: [{productId: a.id, qty: 2}], discount: 0, payments: {cash: a.price * 2, card: 0, transfer: 0}, received: a.price * 2}, '2026-12-05T14:00:00Z');
  run({type: 'sale', items: [{productId: b.id, qty: 1}], discount: 1000, payments: {cash: 0, card: b.price - 1000, transfer: 0}, received: 0}, '2026-12-05T15:00:00Z');
  run({type: 'sale', items: [{productId: a.id, qty: 1}], discount: 0, payments: {cash: 0, card: 0, transfer: a.price}, received: 0}, '2026-12-05T16:00:00Z');
  const voided = run({type: 'sale', items: [{productId: b.id, qty: 1}], discount: 0, payments: {cash: b.price, card: 0, transfer: 0}, received: b.price}, '2026-12-05T17:00:00Z');
  run({type: 'void', saleId: voided, reason: 'Cliente se arrepintió', authorizedBy: 'angel'}, '2026-12-05T17:05:00Z');
  run({type: 'movement', amount: 20000, direction: 'salida', reason: 'Hielo'}, '2026-12-05T18:00:00Z');
  const expected = 100000 + a.price * 2 - 20000;
  const id = run({type: 'close', counted: expected - 5000, baseLeft: 80000, salesCash: expected - 85000}, closed);
  return {s, id, a, b, expected};
}

test('closing report adds up sales, cash, count and products', () => {
  const {s, id, a, b, expected} = shiftWithSales();
  const r = shiftReport(s, id)!;
  assert.equal(r.operator, 'LAURA VANESSA');
  assert.equal(r.receipts, 3);
  assert.deepEqual(r.voided, {count: 1, total: b.price});
  assert.deepEqual(r.voidedSales, [{number: r.lastNumber, total: b.price, reason: 'Cliente se arrepintió', authorizedBy: 'angel'}]);
  assert.deepEqual(r.payments, {cash: a.price * 2, card: b.price - 1000, transfer: a.price, rappi: 0});
  assert.equal(r.subtotal, a.price * 3 + b.price);
  assert.equal(r.discount, 1000);
  assert.equal(r.total, a.price * 3 + b.price - 1000);
  assert.equal(r.outflow, 20000);
  assert.equal(r.movements.length, 1);
  assert.equal(r.expected, expected);
  assert.equal(r.counted, expected - 5000);
  assert.equal(r.difference, -5000);
  assert.equal(r.baseLeft, 80000);
  assert.deepEqual(r.products.map(p => [p.name, p.qty, p.total]), [[a.name, 3, a.price * 3], [b.name, 1, b.price]]);
  assert.equal(shiftReport(s, 'missing'), null);
});

test('cashier sees the closings of the last 24 hours, and the sales only that same day', () => {
  const {s, id} = shiftWithSales();
  const v = visibleState(s, 'comercial', '2026-12-06T02:00:00Z');
  assert.equal(v.sales.length, 4); // 9 p. m. en Colombia: aún puede revisar las facturas del día
  assert.equal(visibleState(s, 'comercial', '2026-12-06T12:00:00Z').sales.length, 0); // al día siguiente, no
  assert.equal(v.shifts.length, 0);
  assert.deepEqual(v.closingReports?.map(r => r.shiftId), [id]);
  assert.equal(closingsFor(v)[0].shiftId, id);
  assert.equal(visibleState(s, 'comercial', '2026-12-07T03:00:00Z').closingReports?.length, 0);
  assert.equal(recentClosings(s, '2026-12-06T02:00:00Z')[0].total, shiftReport(s, id)!.total);
  assert.equal(closingsFor(s)[0].shiftId, id); // administración lo calcula de su estado completo
});
