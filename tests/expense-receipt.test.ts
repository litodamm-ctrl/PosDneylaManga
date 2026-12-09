import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, type Command, type State} from '../lib/pos';
import {expenseNumber} from '../lib/admin';
import {visibleState} from '../lib/permissions';

const T = '2026-12-09T16:00:00.000Z';
const expense = (extra: Record<string, unknown> = {}): Command => ({type: 'expense', date: '2026-12-09', category: 'Insumos de operación', vendor: 'Tienda La 30', reference: '', description: 'Hielo y vasos', amount: 18000, paid: 'pendiente', ...extra});

function withShift() {
  let s: State = initialState();
  const run = (c: Command, at = T) => { const r = applyCommand(s, {actor: 'manga', ...c}, crypto.randomUUID(), at); s = r.state; return r.entityId!; };
  run({type: 'open', operator: 'KATIA MARCELA', base: 100000});
  return {get s() { return s; }, run};
}

test('each expense from the caja gets a consecutive voucher number, time and cashier', () => {
  const t = withShift();
  const first = t.run(expense({paid: 'caja', reference: 'F-88'}));
  const second = t.run(expense({description: 'Domicilio', amount: 7000}), '2026-12-09T17:30:00.000Z');
  const bills = t.s.admin!.bills;
  const a = bills.find(b => b.id === first)!, b = bills.find(b => b.id === second)!;
  assert.equal(a.number, 'CE-00001');
  assert.equal(a.createdAt, T);
  assert.equal(a.cashier, 'KATIA MARCELA'); // pagado con el efectivo de la caja abierta
  assert.equal(b.number, 'CE-00002');
  assert.equal(b.createdAt, '2026-12-09T17:30:00.000Z');
  assert.equal(b.cashier, undefined); // quedó pendiente: no salió de la caja
});

test('expenses registered before numbering keep their place in the sequence', () => {
  const t = withShift();
  t.run(expense());
  t.run(expense({description: 'Bolsas'}));
  // Simula dos gastos viejos, sin número
  for (const b of t.s.admin!.bills) { delete b.number; }
  const next = t.run(expense({description: 'Servilletas'}));
  const bills = t.s.admin!.bills;
  assert.equal(bills.find(b => b.id === next)!.number, 'CE-00003');
  assert.deepEqual(bills.map(b => expenseNumber(bills, b)), ['CE-00003', 'CE-00002', 'CE-00001']);
  // Un gasto anulado conserva su número y no se reutiliza
  t.run({type: 'admin-cancel', id: bills[0].id, reason: 'Duplicado'});
  const cafe = t.run(expense({description: 'Café'}));
  assert.equal(t.s.admin!.bills.find(b => b.id === cafe)!.number, 'CE-00004');
});

test('the cashier sees the voucher number of each expense', () => {
  const t = withShift();
  t.run(expense());
  const id = t.run(expense({paid: 'caja', description: 'Hielo'}));
  const v = visibleState(t.s, 'comercial', T);
  const row = v.posExpenses!.find(b => b.id === id)!;
  assert.equal(row.number, 'CE-00002');
  assert.equal(row.cashier, 'KATIA MARCELA');
  assert.equal(row.pending, 0);
});
