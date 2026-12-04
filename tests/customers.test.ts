import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyCommand, type Command, type State} from '../lib/pos';
import {age, daysToBirthday, normalizePhone, splitName} from '../lib/customers';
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

test('pasa clientes de Loggro con celular o correo, sin autorización y sin repetir', () => {
  const x = setup();
  x.do(ana);
  const lc = (id: string, name: string, phone: string, email: string, docType = 'NIT') => ({id, name, docType, document: '900', email, phone, address: '', city: '', notes: '', points: 0, createdAt: '2026-10-01'});
  x.s.loggroExtra = {batches: [], capturedAt: '', suppliers: [], expenses: [], cashClosings: [], movements: [], lines: 0, purchases: 0, issues: [], customers: [
    lc('1', 'CONSUMIDOR FINAL', '', ''),
    lc('2', 'PEREZ DE LA HOZ Juan CARLOS', '', 'juan@gmail.com', 'Cédula de ciudadanía'),
    lc('3', 'SEGUROS DEL ESTADO S.A.', '6053334444', 'pagos@segurosdelestado.com'),
    lc('7', 'Caribeean Group Ctg', '', 'eventos@caribe.co'),
    lc('4', 'Luisa Gómez', '+57 310 555 1234', 'no-reply@loggro.com'),
    lc('5', 'PEDRO SIN CONTACTO', '', 'no-reply@loggro.com'),
    lc('6', 'ANA REPETIDA', '3001234567', ''),
  ]};
  const n = x.do({type: 'customer-import-loggro'});
  assert.equal(n, '4');
  const by = (id: string) => x.s.customers!.find(c => c.loggroId === id)!;
  assert.equal(by('7').company, true);
  assert.deepEqual([by('2').firstName, by('2').lastName, by('2').phone, by('2').email], ['Juan Carlos', 'Perez de la Hoz', '', 'juan@gmail.com']);
  assert.deepEqual(splitName('Cano Restrepo Valentin', true), {firstName: 'Valentin', lastName: 'Cano Restrepo'});
  assert.deepEqual(splitName('ANA MARIA DE LA CRUZ GOMEZ'), {firstName: 'Ana Maria', lastName: 'de la Cruz Gomez'});
  assert.deepEqual([by('3').firstName, by('3').lastName, by('3').company, by('3').phone], ['SEGUROS DEL ESTADO S.A.', '', true, '']);
  assert.deepEqual([by('4').firstName, by('4').lastName, by('4').phone, by('4').email], ['Luisa', 'Gómez', '3105551234', '']);
  assert.ok(x.s.customers!.every(c => c.origin !== 'loggro' || (!c.marketing && !c.consentAt)));
  assert.match(x.s.audit[0].detail, /4 clientes.*2 sin contacto o repetidos/);
  assert.throws(() => x.do({type: 'customer-import-loggro'}), /No hay clientes de Loggro nuevos/);
  assert.equal(canCommand('comercial', 'customer-import-loggro'), false);
  // Completar una empresa: no pide apellido, sí celular.
  x.do({type: 'customer', id: by('3').id, firstName: 'SEGUROS DEL ESTADO S.A.', lastName: '', phone: '3201112233', email: 'pagos@segurosdelestado.com', birthDate: '', marketing: true});
  assert.equal(by('3').phone, '3201112233');
  assert.throws(() => x.do({type: 'customer', id: by('2').id, firstName: 'Juan Carlos', lastName: '', phone: '3201112244', email: 'juan@gmail.com', birthDate: '', marketing: false}), /apellido/);
});

test('datos del recibo por sede, solo el administrativo los cambia', async () => {
  const {receiptInfo, receiptDate, paymentMethods} = await import('../lib/receipt');
  const x = setup();
  assert.equal(receiptInfo(x.s, 'centro').nit, '1143396417');
  assert.equal(receiptInfo(x.s, 'manga').nit, '1128054478-4');
  assert.equal(receiptInfo(x.s, 'manga').web, 'dneylamanga.netlify.app');
  assert.equal(canCommand('comercial', 'receipt-info'), false);
  x.do({type: 'receipt-info', name: " D'Neyla  Manga ", nit: '1128054478-4', address: 'Calle 29 #18B-29, Manga', phone: '3012703340', web: '', seller: 'Laura', footer: ''});
  assert.equal(receiptInfo(x.s, 'manga').name, "D'Neyla Manga");
  assert.equal(receiptInfo(x.s, 'manga').seller, 'Laura');
  assert.equal(visibleState(x.s, 'comercial').receiptInfo?.seller, 'Laura');
  assert.throws(() => x.do({type: 'receipt-info', name: '', nit: '1', address: 'a', phone: '1', web: '', seller: '', footer: ''}), /nombre/);
  assert.equal(receiptDate('2026-11-25T22:07:56Z'), '25/11/2026 05:07:56 p. m.');
  assert.equal(receiptDate('2026-12-04T05:30:00Z'), '04/12/2026 12:30:00 a. m.');
  const m = (n: number) => '$' + n;
  assert.equal(paymentMethods({payments: {cash: 0, card: 0, transfer: 100}}, m), 'Transferencia bancaria');
  assert.equal(paymentMethods({payments: {cash: 50, card: 0, transfer: 50}}, m), 'Efectivo $50 · Transferencia bancaria $50');
});
