import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, expectedCash, shiftSalesTotals, openShift, type Command, type State} from '../lib/pos';
import {shiftReport} from '../lib/shift-report';
import {paymentMethods} from '../lib/receipt';
import {byMethod, salesRecords} from '../lib/performance';
import {rangeReport, outstanding} from '../lib/admin';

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
  run({type: 'expense', date: '2026-12-07', category: 'Inversión', vendor: 'Almacén', reference: 'F-1', description: 'Nevera vertical', amount: 2500000, paid: 'accionista', investor: '  David  '});
  run({type: 'admin-bill', date: '2026-12-06', due: '2026-12-20', category: 'Inversión', vendor: 'Carpintería', reference: '', description: 'Mesa de trabajo', amount: 800000, paidBy: 'pendiente', investor: 'Sary'});
  const r = rangeReport(s, {from: '2026-12-01', to: '2026-12-07'}, 'all', '2026-12-07');
  assert.equal(r.expenses, 20000);
  assert.equal(r.investments, 3300000);
  assert.deepEqual(r.investors, [{name: 'David', amount: 2500000}, {name: 'Sary', amount: 800000}]);
  assert.equal(r.result, r.grossProfit - 20000 - r.losses);
  const a = s.admin!, nevera = a.bills.find(b => b.description === 'Nevera vertical')!, mesa = a.bills.find(b => b.description === 'Mesa de trabajo')!;
  assert.equal(nevera.investor, 'David');
  assert.equal(nevera.paidByInvestor, true);
  assert.equal(outstanding(a, nevera), 0);
  assert.equal(mesa.paidByInvestor, undefined);
  assert.equal(outstanding(a, mesa), 800000);
  // El gasto de operación no guarda accionista.
  assert.equal(a.bills.find(b => b.description === 'Hielo')!.investor, undefined);
});

test('an investment needs the shareholder and cannot come out of the cash drawer', () => {
  let s: State = initialState();
  s = applyCommand(s, {actor: 'centro', type: 'open', operator: 'LAURA', base: 100000}, 'o', T).state;
  const exp = (extra: Record<string, unknown>) => applyCommand(s, {actor: 'centro', type: 'expense', date: '2026-12-07', category: 'Inversión', vendor: 'Almacén', reference: '', description: 'Horno', amount: 900000, paid: 'accionista', ...extra}, crypto.randomUUID(), T);
  assert.throws(() => exp({}), /accionista que puso el dinero/);
  assert.throws(() => exp({investor: 'D'}), /accionista que puso el dinero/);
  assert.throws(() => exp({investor: 'David', paid: 'caja'}), /no sale del efectivo de la caja/);
  assert.throws(() => applyCommand(s, {actor: 'centro', type: 'expense', date: '2026-12-07', category: 'Mantenimiento', vendor: 'X', reference: '', description: 'Arreglo', amount: 1000, paid: 'accionista'}, 'm', T), /Solo una inversión/);
  assert.throws(() => applyCommand(s, {type: 'admin-bill', date: '2026-12-07', due: '2026-12-07', category: 'Inversión', vendor: 'X', reference: '', description: 'Vitrina', amount: 1000}, 'b', T), /accionista que puso el dinero/);
  const ok = exp({investor: 'David'}).state;
  assert.equal(ok.movements.length, 0); // no tocó la caja
});

test('two shareholders can pay parts of the same investment invoice, but not twice the same one', () => {
  let s: State = initialState();
  const bill = (extra: Record<string, unknown>) => { s = applyCommand(s, {type: 'admin-bill', date: '2026-12-07', due: '2026-12-07', category: 'Inversión', vendor: 'tercero', reference: '1', description: 'Inversion socio', amount: 4125000, paidBy: 'accionista', ...extra}, crypto.randomUUID(), T).state; };
  bill({investor: 'Angel Arrieta'});
  bill({investor: 'david marrugo', amount: 4030000});
  assert.equal(s.admin!.bills[0].investor, 'David Marrugo');
  assert.equal(s.admin!.bills.filter(b => b.reference === '1').length, 2);
  assert.throws(() => bill({investor: 'DAVID MARRUGO'}), /Ya registraste la factura 1 de tercero como inversión de David Marrugo/);
  // Un gasto de operación con la misma factura sigue bloqueado.
  assert.throws(() => bill({category: 'Mantenimiento', paidBy: undefined}), /Ya existe un gasto con este tercero y número de factura/);
});
