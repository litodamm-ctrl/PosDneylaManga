import test from 'node:test';
import assert from 'node:assert/strict';
import {bucketKey, byHour, byMethod, byWeekday, kpis, series, type SaleRecord} from '../lib/performance';

const rec = (date: string, total: number, method: 'cash' | 'card' | 'transfer' | 'rappi' = 'cash'): SaleRecord => ({
  date, total, source: 'loggro', payments: {cash: 0, card: 0, transfer: 0, rappi: 0, other: 0, [method]: total},
});

test('agrupa en hora de Colombia', () => {
  // 2 dic 02:00 UTC = 1 dic 21:00 en Colombia
  assert.equal(bucketKey('2026-12-02T02:00:00Z', 'day'), '2026-12-01');
  assert.equal(bucketKey('2026-12-02T02:00:00Z', 'month'), '2026-12');
  // miércoles 2 dic → semana del lunes 30 nov
  assert.equal(bucketKey('2026-12-02T15:00:00-05:00', 'week'), '2026-11-30');
  assert.equal(bucketKey('2026-11-30T00:30:00-05:00', 'week'), '2026-11-30');
  assert.equal(bucketKey('2026-11-29T23:30:00-05:00', 'week'), '2026-11-23');
});

test('serie diaria con días vacíos y variación', () => {
  const now = new Date('2026-12-03T12:00:00-05:00');
  const r = [rec('2026-12-01T10:00:00-05:00', 100), rec('2026-12-02T10:00:00-05:00', 150), rec('2026-12-02T11:00:00-05:00', 50)];
  const s = series(r, 'day', 3, now);
  assert.deepEqual(s.map(b => b.key), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(s.map(b => b.total), [100, 200, 0]);
  assert.equal(s[1].count, 2);
  assert.equal(s[1].average, 100);
  assert.equal(s[1].change, 1);
  assert.equal(s[2].change, -1);
});

test('serie mensual cruza el año', () => {
  const s = series([rec('2026-01-15T10:00:00-05:00', 10)], 'month', 3, new Date('2026-02-10T12:00:00-05:00'));
  assert.deepEqual(s.map(b => b.key), ['2025-12', '2026-01', '2026-02']);
  assert.equal(s[0].label, 'dic 2025');
});

test('tarjetas, horas, días y medios de pago', () => {
  const now = new Date('2026-12-03T18:00:00-05:00');
  const r = [rec('2026-12-03T09:30:00-05:00', 40, 'card'), rec('2026-12-02T09:10:00-05:00', 20, 'transfer'), rec('2026-11-20T15:00:00-05:00', 30)];
  const [hoy, siete, treinta, anio] = kpis(r, now);
  assert.equal(hoy.total, 40);
  assert.equal(hoy.change, 1); // ayer hasta la misma hora: 20
  assert.equal(siete.total, 60);
  assert.equal(treinta.total, 90);
  assert.equal(anio.total, 90);
  assert.equal(byHour(r)[9].count, 2);
  assert.equal(byWeekday(r)[3].total, 40); // jueves 3 dic
  assert.deepEqual(byMethod(r), {cash: 30, card: 40, transfer: 20, rappi: 0, other: 0});
});
