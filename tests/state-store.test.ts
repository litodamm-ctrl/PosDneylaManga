import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState, type State} from '../lib/pos';
import {responseState, splitState} from '../lib/state-store';

const withHistory = (): State => ({...initialState(), loggro: {documents: [{id: 'd1'}]} as unknown as State['loggro'], loggroExtra: {movements: [{id: 'm1'}]} as unknown as State['loggroExtra']});

test('el historial de Loggro se guarda aparte y el estado vivo queda sin él', () => {
  const s = withHistory();
  const {live, history} = splitState(s);
  assert.equal(live.loggro, undefined);
  assert.equal(live.loggroExtra, undefined);
  assert.deepEqual(JSON.parse(history!), {loggro: s.loggro, loggroExtra: s.loggroExtra});
  assert.ok(s.loggro, 'no cambia el estado original');
});

test('sin historial no hay nada que guardar aparte', () => {
  assert.equal(splitState(initialState()).history, null);
});

test('separar dos veces el mismo historial da el mismo texto, así no se reescribe', () => {
  const first = splitState(withHistory()).history!;
  const joined = {...JSON.parse(first), ...splitState(withHistory()).live} as State;
  assert.equal(splitState(structuredClone(joined)).history, first);
});

test('la respuesta omite el historial solo cuando el navegador ya lo tiene', () => {
  const s = withHistory();
  assert.equal(responseState(s, false).state.loggro, s.loggro);
  const light = responseState(s, true);
  assert.equal(light.historyKept, true);
  assert.equal(light.state.loggro, undefined);
  assert.deepEqual(responseState(initialState(), true), {state: initialState()});
});
