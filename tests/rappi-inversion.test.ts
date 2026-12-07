import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, expectedCash, shiftSalesTotals, openShift, type Command, type State} from '../lib/pos';
import {shiftReport} from '../lib/shift-report';
import {paymentMethods} from '../lib/receipt';
import {byMethod, salesRecords} from '../lib/performance';
import {rangeReport} from '../lib/admin';

const T = '2026-12-07T15:00:00.000Z';
const money = (n: number) => `$ ${n}`;

function withShift() {
  let s: State = initialState();
  const run = (c: Command, at = T) => { const r = applyCommand(s, {actor: 'centro', ...c}, crypto.randomUUID(), at); s = r.state; return r.entityId!; };
  run({type: 'open', operator: 'LAURA VANESSA', base: 100000});
  const [a, b] = s.products.filter(p => p.active && p.price > 0);
  return {get s() { return s; }, run, a, b};
}

test('Rappi sale needs a reference code and the whole total', () => {
  const t = withShift();
  const sale = (payments: Record<string, number>, reference?: string) => t.run({type: 'sale', items: [{productId: t.a.id, qty: 1}], discount: 0, payments, received: payments.cash, ...(reference !== undefined ? {reference} : {})});
  const p = t.a.price;
  assert.throws(() => sale({cash: 0, card: 0, transfer: 0, rappi: p}), /código de referencia/);
  assert.throws(() => sale({cash: 0, card: 0, transfer: 0, rappi: p}, 'ab'), /código de referencia/);
  assert.throws(() => sale({cash: 1000, card: 0, transfer: 0, rappi: p - 1000}, 'R-123'), /total de la venta/);
  const id = sale({cash: 0, card: 0, transfer: 0, rappi: p}, ' rp 7781-a ');
  const s = t.s.sales.find(x => x.id === id)!;
  assert.equal(s.reference, 'RP7781-A');
  assert.deepEqual(s.payments, {cash: 0, card: 0, transfer: 0, rappi: p});
  assert.match(t.s.audit[0].detail, /Rappi RP7781-A/);
  assert.throws(() => sale({cash: 0, card: 0, transfer: 0, rappi: p}, 'rp7781-a'), /Ya hay una venta registrada con el código de Rappi RP7781-A/);
  // Las ventas sin Rappi no guardan código.
  const cashId = sale({cash: p, card: 0, transfer: 0}, 'IGNORADO');
  assert.equal(t.s.sales.find(x => x.id === cashId)!.reference, undefined);
  assert.equal(t.s.sales.find(x => x.id === cashId)!.payments.rappi, undefined);
});

test('Rappi shows on receipt, closing and reports, and does not touch the cash drawer', () => {
  const t = withShift();
  const p = t.a.price;
  t.run({type: 'sale', items: [{productId: t.a.id, qty: 2}], discount: 0, payments: {cash: 0, card: 0, transfer: 0, rappi: p * 2}, received: 0, reference: '998877'});
  t.run({type: 'sale', items: [{productId: t.b.id, qty: 1}], discount: 0, payments: {cash: t.b.price, card: 0, transfer: 0}, received: t.b.price});
  const sh = openShift(t.s)!;
  assert.equal(expectedCash(t.s, sh), 100000 + t.b.price);
  assert.equal(shiftSalesTotals(t.s, sh.id).rappi, p * 2);
  assert.equal(paymentMethods(t.s.sales[1], money), 'Rappi');
  const closeId = t.run({type: 'close', counted: 100000 + t.b.price, baseLeft: 100000, salesCash: t.b.price}, '2026-12-07T23:00:00.000Z');
  const r = shiftReport(t.s, closeId)!;
  assert.equal(r.payments.rappi, p * 2);
  assert.equal(r.difference, 0);
  assert.deepEqual(r.rappiOrders, [{number: t.s.sales[1].number, reference: '998877', total: p * 2}]);
  assert.equal(byMethod(salesRecords(t.s)).rappi, p * 2);
});

test('investment expenses are shown apart from operating expenses', () => {
  let s: State = initialState();
  const run = (c: Command) => { s = applyCommand(s, {actor: 'centro', ...c}, crypto.randomUUID(), T).state; };
  run({type: 'expense', date: '2026-12-07', category: 'Insumos de operación', vendor: 'Tienda', reference: '', description: 'Hielo', amount: 20000, paid: 'pendiente'});
  run({type: 'expense', date: '2026-12-07', category: 'Inversión', vendor: 'Almacén', reference: 'F-1', description: 'Nevera vertical', amount: 2500000, paid: 'pendiente'});
  const r = rangeReport(s, {from: '2026-12-01', to: '2026-12-07'}, 'all', '2026-12-07');
  assert.equal(r.expenses, 20000);
  assert.equal(r.investments, 2500000);
  assert.equal(r.result, r.grossProfit - 20000 - r.losses);
});
