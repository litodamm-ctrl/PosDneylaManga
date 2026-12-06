import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, openShift, type State} from '../lib/pos';
import {withQueue, queuedCommand, canQueue, type QueueItem} from '../lib/offline';
import {shiftReport} from '../lib/shift-report';
import {visibleState} from '../lib/permissions';

const T0 = '2026-12-06T13:00:00.000Z';
const at = (min: number) => new Date(Date.parse(T0) + min * 60e3).toISOString();

function queueFor(s: State) {
  const [a, b] = s.products.filter(p => p.active && p.price > 0);
  const shiftId = crypto.randomUUID();
  const items: QueueItem[] = [
    {requestId: crypto.randomUUID(), at: at(0), status: 'pending', command: {type: 'open', id: shiftId, operator: 'KATIA MARCELA', base: 100000}},
    {requestId: crypto.randomUUID(), at: at(10), status: 'pending', ref: 'SC-K7Q-0001', command: {type: 'sale', shiftId, items: [{productId: a.id, qty: 2}], discount: 0, payments: {cash: a.price * 2, card: 0, transfer: 0}, received: a.price * 2, customer: '', notes: ''}},
    {requestId: crypto.randomUUID(), at: at(20), status: 'pending', ref: 'SC-K7Q-0002', command: {type: 'sale', shiftId, items: [{productId: b.id, qty: 1}], discount: 0, payments: {cash: 0, card: b.price, transfer: 0}, received: 0, customer: '', notes: ''}},
  ];
  return {items, shiftId, a, b};
}

test('offline queue applies on top of the last data with provisional numbers', () => {
  const server = initialState();
  const {items, shiftId, a} = queueFor(server);
  const close: QueueItem = {requestId: crypto.randomUUID(), at: at(30), status: 'pending', command: {type: 'close', shiftId, counted: 100000 + a.price * 2, baseLeft: 100000, salesCash: a.price * 2}};
  const {state, problems} = withQueue(visibleState(server, 'comercial', at(0)), [...items, close]);
  assert.deepEqual(problems, {});
  assert.deepEqual(state.sales.map(x => [x.id, x.number, x.date]), [[items[2].requestId, 'SC-K7Q-0002', at(20)], [items[1].requestId, 'SC-K7Q-0001', at(10)]]);
  const sh = state.shifts.find(x => x.id === shiftId)!;
  assert.equal(sh.closed, at(30));
  assert.equal(sh.difference, 0);
  assert.equal(shiftReport(state, shiftId)!.number, 'Provisional');
  assert.equal(shiftReport(state, shiftId)!.offlineSales, 2);
  assert.ok(state.products.find(p => p.id === a.id)!.stock === server.products.find(p => p.id === a.id)!.stock - 2);
});

test('syncing keeps the original time, the provisional number and does not duplicate', () => {
  let s = initialState();
  const {items, shiftId} = queueFor(s);
  const serverNow = at(90);
  const ids: (string | undefined)[] = [];
  for (const item of items) { const r = applyCommand(s, {...queuedCommand(item), actor: 'manga'}, item.requestId, serverNow); s = r.state; ids.push(r.entityId); }
  assert.equal(openShift(s)?.id, shiftId);
  assert.equal(openShift(s)?.opened, at(0));
  assert.equal(openShift(s)?.offline, true);
  const sale = s.sales.find(x => x.id === ids[1])!;
  assert.equal(sale.date, at(10));
  assert.deepEqual(sale.offline, {ref: 'SC-K7Q-0001', at: at(10), syncedAt: serverNow});
  assert.equal(sale.number, 'PR-00001');
  assert.match(s.audit.find(x => x.action === 'Venta registrada' && x.detail.includes('SC-K7Q-0001'))!.detail, /sin conexión/);
  // Reenviar la misma operación (respuesta perdida) no crea otra venta.
  const again = applyCommand(s, {...queuedCommand(items[1]), actor: 'manga'}, items[1].requestId, at(95));
  assert.equal(again.state.sales.length, 2);
  assert.equal(again.entityId, ids[1]);
  const closed = applyCommand(s, {...queuedCommand({requestId: 'r-close', at: at(60), status: 'pending', command: {type: 'close', shiftId, counted: 100000 + sale.payments.cash}}), actor: 'manga'}, 'r-close', serverNow);
  const sh = closed.state.shifts.find(x => x.id === shiftId)!;
  assert.equal(sh.closed, at(60));
  assert.equal(sh.number, 'CC-00001');
  assert.equal(shiftReport(closed.state, shiftId)!.offlineSales, 2);
});

test('offline operations are checked', () => {
  const s = initialState();
  const {items, shiftId, a} = queueFor(s);
  const run = (state: State, item: QueueItem, now = at(60)) => applyCommand(state, queuedCommand(item), item.requestId, now).state;
  assert.throws(() => run(s, {...items[0], at: '2026-11-20T10:00:00Z'}), /no es válida/);
  assert.throws(() => run(s, {...items[0], at: at(80)}), /no es válida/);
  assert.throws(() => applyCommand(s, {type: 'movement', amount: 1, direction: 'salida', reason: 'Prueba', offlineAt: at(0)}, 'x', at(1)), /sin conexión/);
  const opened = run(s, items[0]);
  assert.throws(() => run(opened, {...items[1], command: {...items[1].command, shiftId: crypto.randomUUID()}}), /ya no está abierta/);
  assert.throws(() => run(opened, {...items[1], command: {...items[1].command, orderId: 'x'}}), /con conexión/);
  // Si el reloj del equipo quedó antes de la apertura, la venta toma la hora de apertura.
  const early = run(opened, {...items[1], at: at(-5)});
  assert.equal(early.sales[0].date, at(0));
  assert.throws(() => run(opened, {...items[0], requestId: 'other'}), /Ya hay una caja abierta/);
  assert.ok(canQueue({type: 'sale', items: [{productId: a.id, qty: 1}]}));
  assert.ok(!canQueue({type: 'sale', orderId: 'x'}));
  assert.ok(!canQueue({type: 'expense'}));
  assert.equal(shiftId.length, 36);
});
