import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, type Command, type State} from '../lib/pos';
import {age, daysToBirthday, normalizePhone} from '../lib/customers';
import {canCommand, visibleState} from '../lib/permissions';

const now = '2026-12-04T03:00:00Z'; // 3 dic, 10 p. m. en Colombia
function setup() {
  let s: State = initialState();
  return {get s() {return s;}, do(c: Command) {const r = applyCommand(s, {actor: 'centro', ...c}, crypto.randomUUID(), now); s = r.state; return r.entityId!;}};
}
const ana = {type: 'customer', firstName: ' Ana  María ', lastName: 'Pérez', birthDate: '1990-12-10', phone: '+57 300 123 4567', email: 'Ana@Correo.com', marketing: true};

test('registra cliente normalizando celular, correo y autorización', () => {
  const x = setup();
  const id = x.do(ana);
  const c = x.s.customers![0];
  assert.equal(c.id, id);
  assert.equal(c.firstName, 'Ana María');
  assert.equal(c.phone, '3001234567');
  assert.equal(c.email, 'ana@correo.com');
  assert.equal(c.consentAt, now);
  assert.equal(c.createdBy, 'centro');
  assert.match(x.s.audit[0].detail, /terminado en 4567/);
  assert.doesNotMatch(x.s.audit[0].detail, /3001234567|correo/);
});

test('rechaza datos inválidos y duplicados', () => {
  const x = setup();
  x.do(ana);
  assert.throws(() => x.do({...ana, email: 'otro@correo.com'}), /celular ya está registrado/);
  assert.throws(() => x.do({...ana, phone: '3109998888', email: 'ANA@correo.com'}), /correo ya está registrado/);
  assert.throws(() => x.do({...ana, phone: '6051234567', email: ''}), /10 dígitos/);
  assert.throws(() => x.do({...ana, phone: '3109998888', email: 'no-es-correo'}), /correo/);
  assert.throws(() => x.do({...ana, phone: '3109998888', email: '', birthDate: '2027-01-01'}), /nacimiento/);
  assert.throws(() => x.do({...ana, phone: '3109998888', email: '', firstName: ''}), /nombre/);
  x.do({...ana, phone: '3109998888', email: '', birthDate: '', marketing: false});
  assert.equal(x.s.customers!.length, 2);
  assert.equal(x.s.customers![0].consentAt, undefined);
});

test('edita sin perder la fecha de autorización', () => {
  const x = setup();
  const id = x.do(ana);
  x.do({...ana, id, lastName: 'Pérez Gómez'});
  assert.equal(x.s.customers![0].lastName, 'Pérez Gómez');
  assert.equal(x.s.customers![0].consentAt, now);
  x.do({...ana, id, marketing: false});
  assert.equal(x.s.customers![0].consentAt, undefined);
  assert.equal(x.s.customers!.length, 1);
});

test('el comercial puede registrar y ver clientes', () => {
  const x = setup();
  x.do(ana);
  assert.equal(canCommand('comercial', 'customer'), true);
  assert.equal(visibleState(x.s, 'comercial').customers?.length, 1);
});

test('cumpleaños y edad', () => {
  assert.equal(normalizePhone('573001234567'), '3001234567');
  assert.equal(daysToBirthday('1990-12-10', '2026-12-03'), 7);
  assert.equal(daysToBirthday('1990-12-03', '2026-12-03'), 0);
  assert.equal(daysToBirthday('1990-01-02', '2026-12-31'), 2);
  assert.equal(daysToBirthday('2000-02-29', '2027-02-27'), 1);
  assert.equal(age('1990-12-10', '2026-12-03'), 35);
  assert.equal(age('1990-12-03', '2026-12-03'), 36);
});
