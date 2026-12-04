'use client';
import {CalendarRange} from 'lucide-react';
import {PRESETS, days, presetRange, previous, rangeLabel, validRange, type Preset, type Range} from '../lib/range';

export type Period = {preset: Preset; range: Range};
const KEY = 'dneyla-admin-periodo';

/** Periodo guardado en este navegador; los atajos se recalculan con la fecha de hoy. */
export function initialPeriod(first?: string): Period {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Period | null;
    if (saved?.preset && saved.preset !== 'custom' && PRESETS.some(p => p.id === saved.preset)) return {preset: saved.preset, range: presetRange(saved.preset, new Date(), first)};
    if (saved?.preset === 'custom' && saved.range && validRange(saved.range)) return saved;
  } catch {}
  return {preset: 'month', range: presetRange('month')};
}
export function savePeriod(p: Period) {
  try {localStorage.setItem(KEY, JSON.stringify(p));} catch {}
}

export default function RangeBar({period, today, first, onChange}: {period: Period; today: string; first?: string; onChange: (p: Period) => void}) {
  const {range} = period;
  const prev = previous(range);
  const set = (from: string, to: string) => {
    if (!from || !to) return;
    const r = from <= to ? {from, to} : {from: to, to: from};
    if (validRange(r)) onChange({preset: 'custom', range: r});
  };
  return <div className="range-bar panel" role="group" aria-label="Periodo de análisis">
    <CalendarRange size={18}/>
    <label>Periodo <select aria-label="Periodo" value={period.preset} onChange={e => {const p = e.target.value as Preset; onChange({preset: p, range: p === 'custom' ? range : presetRange(p, new Date(), first)});}}>
      {PRESETS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    <label>Desde <input aria-label="Desde" type="date" value={range.from} max={today} onChange={e => set(e.target.value, range.to)}/></label>
    <label>Hasta <input aria-label="Hasta" type="date" value={range.to} max={today} onChange={e => set(range.from, e.target.value)}/></label>
    <p><b>{rangeLabel(range)}</b> · {days(range)} {days(range) === 1 ? 'día' : 'días'}<small>Comparado con {rangeLabel(prev)}</small></p>
  </div>;
}
