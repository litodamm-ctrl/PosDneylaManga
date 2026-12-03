import test from 'node:test';
import assert from 'node:assert/strict';
import {temporaryPassword, validTemporary} from '../lib/users';
import {resolveSede, sedesFor, type PosUser} from '../lib/pos-auth';

test('clave temporal: larga, sin caracteres confusos y distinta cada vez', () => {
  const all = new Set(Array.from({length: 200}, temporaryPassword));
  assert.equal(all.size, 200);
  for (const p of all) assert.match(p, /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
});

test('administrativo con sede solo ve esa sede; el general ve todas', () => {
  const u = (sede: PosUser['sede']): PosUser => ({usuario: 'x', email: 'x@pos.dneyla.local', rol: 'administrativo', sede, debe_cambiar: false, activo: true});
  assert.deepEqual(sedesFor(u('manga')).map(s => s.id), ['manga']);
  assert.equal(resolveSede(u('manga'), 'centro'), 'manga');
  assert.deepEqual(sedesFor(u(null)).map(s => s.id), ['manga', 'centro']);
  assert.equal(resolveSede(u(null), 'centro'), 'centro');
});

test('clave temporal escrita por el administrativo', () => {
  assert.equal(validTemporary('Angel2026'), true);
  assert.equal(validTemporary('corta'), false);
  assert.equal(validTemporary(' conespacio'), false);
});
