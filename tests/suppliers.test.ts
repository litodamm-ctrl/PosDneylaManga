import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCommand, initialState, type State} from '../lib/pos';
import {supplierDirectory} from '../lib/suppliers';
import {canCommand, visibleState} from '../lib/permissions';

const run = (s: State, c: Record<string, unknown>) => applyCommand(s, {actor: 'centro', ...c} as never, crypto.randomUUID()).state;

function withLoggro(): State {
  const s = initialState();
  s.loggroExtra = {batches: ['x'], capturedAt: '2026-12-03T13:00:00Z', customers: [], expenses: [], cashClosings: [], movements: [], lines: 0, purchases: 0, issues: [],
    suppliers: [{id: 'loggro-proveedor-1', name: 'DNEYLA REPOSTERIA', tradeName: 'DNEYLA REPOSTERIA', document: '900656744', email: 'dneylaclientes@gmail.com', phone: '312-698-7789', address: ''},
      {id: 'loggro-proveedor-2', name: 'CHISTIAN ORTIZ', tradeName: 'MALI CHOCOLATES', document: '700467366', email: '', phone: '', address: ''}]};
  s.purchases = [{id: 'p1', vendor: 'Sin proveedor en Loggro', taxId: '', invoice: '1', date: '2026-11-01', receivedAt: '2026-11-01T10:00:00Z', actor: 'Loggro', notes: '', lines: [], total: 0, origin: 'loggro'},
    {id: 'p2', vendor: 'Distribuidora Andina', taxId: '800', invoice: '2', date: '2026-11-02', receivedAt: '2026-11-02T10:00:00Z', actor: 'x', notes: '', lines: [], total: 0}];
  return s;
}

test('el directorio arranca con Loggro y con los proveedores de Compras', () => {
  const d = supplierDirectory(withLoggro());
  assert.deepEqual(d.map(x => x.name), ['CHISTIAN ORTIZ', 'Distribuidora Andina', 'DNEYLA REPOSTERIA']);
  assert.equal(d.find(x => x.name === 'CHISTIAN ORTIZ')?.origin, 'loggro');
});

test('el comercial ve los proveedores y puede crearlos', () => {
  const s = withLoggro();
  const v = visibleState(s, 'comercial');
  assert.equal(v.suppliers?.length, 3);
  assert.equal(v.loggroExtra, undefined);
  assert.equal(canCommand('comercial', 'supplier'), true);
  const next = run(s, {type: 'supplier', name: 'Empaques del Caribe', document: '901.234.567-1', phone: '3001234567'});
  assert.equal(supplierDirectory(next).length, 4);
  assert.throws(() => run(next, {type: 'supplier', name: 'empaques  del caribe'}), /Ya existe/);
  assert.throws(() => run(next, {type: 'supplier', name: 'Otro', document: '9012345671'}), /NIT ya está registrado/);
});

test('editar y desactivar un proveedor', () => {
  let s = withLoggro();
  const id = supplierDirectory(s).find(x => x.name === 'CHISTIAN ORTIZ')!.id;
  s = run(s, {type: 'supplier', id, name: 'CHISTIAN ORTIZ', tradeName: 'MALI CHOCOLATES', document: '700467366', phone: '3110000000', active: false});
  const x = supplierDirectory(s).find(y => y.id === id)!;
  assert.equal(x.phone, '3110000000');
  assert.equal(x.active, false);
  assert.equal(supplierDirectory(s).at(-1)?.id, id);
});

test('una compra con proveedor nuevo lo agrega al directorio', () => {
  let s = withLoggro();
  s.products.push({id: 'p', sourceId: 'p', code: 'P1', source: 'web', name: 'Pudín', category: 'Pudines', price: 1000, cost: 500, stock: 0, stockKnown: true, min: 0, active: true} as never);
  s = run(s, {type: 'purchase', vendor: 'Lácteos La Costa', taxId: '123', invoice: 'A-1', date: '2026-12-01', notes: '', lines: [{productId: 'p', qty: 2, unitCost: 500}]});
  const d = supplierDirectory(s);
  assert.equal(d.find(x => x.name === 'Lácteos La Costa')?.document, '123');
  assert.equal(d.length, 4);
});
