'use client';
import {useMemo, useState} from 'react';
import {Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import type {State} from '../lib/pos';
import {byHour, byMethod, byWeekday, costOfSales, local, rangeKpis, salesRecords, seriesRange, sum, topProducts, type Granularity} from '../lib/performance';
import {costIndex} from '../lib/costs';
import {granularityFor, previous, rangeLabel, type Range} from '../lib/range';
import {csvText} from '../lib/csv';

const money = (v: number) => new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0}).format(v);
const short = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)} M` : v >= 1e3 ? `${Math.round(v / 1e3)} mil` : String(Math.round(v)));
const pct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} %`);
const VIEWS: {id: Granularity; name: string; title: string; unit: string}[] = [
  {id: 'day', name: 'Diario', title: 'Ventas por día', unit: 'Día'},
  {id: 'week', name: 'Semanal', title: 'Ventas por semana', unit: 'Semana (desde el lunes)'},
  {id: 'month', name: 'Mensual', title: 'Ventas por mes', unit: 'Mes'},
];
const METHODS: [keyof ReturnType<typeof byMethod>, string][] = [['cash', 'Efectivo'], ['card', 'Tarjeta (datáfono)'], ['transfer', 'Transferencia'], ['rappi', 'Rappi'], ['other', 'Otros']];

function Change({value}: {value: number | null}) {
  if (value === null) return <small className="perf-change">Sin dato anterior</small>;
  return <small className={`perf-change ${value >= 0 ? 'up' : 'down'}`}>{value >= 0 ? '▲' : '▼'} {pct(value)}</small>;
}

export default function SalesPerformance({data, sede, range}: {data: State; sede: string; range: Range}) {
  const [view, setView] = useState<Granularity>(() => granularityFor(range));
  const cfg = VIEWS.find(v => v.id === view)!;
  const records = useMemo(() => salesRecords(data), [data]);
  const costOf = useMemo(() => costIndex(data), [data]);
  const {cards, current: inWindow} = useMemo(() => rangeKpis(records, range), [records, range]);
  const buckets = useMemo(() => seriesRange(records, view, range), [records, view, range]);
  const totals = sum(inWindow);
  const cos = costOfSales(inWindow, costOf);
  const hours = byHour(inWindow).filter(h => h.hour >= 7 && h.hour <= 21);
  const weekdays = byWeekday(inWindow);
  const methods = byMethod(inWindow);
  const methodTotal = Object.values(methods).reduce((n, v) => n + v, 0);
  const top = topProducts(inWindow, 10, costOf);
  const best = buckets.reduce((b, x) => (x.total > b.total ? x : b), buckets[0]);
  const loggroCount = inWindow.filter(r => r.source === 'loggro').length;
  const first = records.length ? records.map(r => r.date).sort()[0] : null;

  function exportCsv() {
    const rows = [[cfg.unit, 'Ventas COP', 'Número de ventas', 'Ticket promedio', 'Variación vs anterior'], ...buckets.map(b => [b.label, Math.round(b.total), b.count, Math.round(b.average), b.change === null ? '' : (b.change * 100).toFixed(1) + '%'])];
    const url = URL.createObjectURL(new Blob(['﻿' + csvText(rows)], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Dneyla_rendimiento_${sede}_${range.from}_a_${range.to}_${view}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!records.length) return <section className="panel"><h2>Rendimiento de ventas</h2><p className="muted">Aún no hay ventas registradas en esta sede.</p></section>;

  return <div className="perf">
    <div className="perf-cards">{cards.map(c => <div className="panel" key={c.label}>
      <span>{c.label}</span>
      <strong>{c.kind === 'money' ? money(c.value) : c.value.toLocaleString('es-CO')}</strong>
      <small>{c.note} · antes {c.kind === 'money' ? money(c.previous) : c.previous.toLocaleString('es-CO')}</small>
      <Change value={c.change}/>
    </div>)}
      <div className="panel">
        <span>Margen bruto según compras</span>
        <strong>{cos.revenue && cos.coverage > 0 ? `${(((cos.revenue * cos.coverage) - cos.cost) / (cos.revenue * cos.coverage) * 100).toFixed(1)} %` : '—'}</strong>
        <small>Costo de venta {money(cos.cost)} · cubre el {(cos.coverage * 100).toFixed(0)} % de lo vendido</small>
      </div>
    </div>

    <div className="perf-toolbar">
      <div className="perf-toggle" role="tablist" aria-label="Agrupar ventas">{VIEWS.map(v => <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'active' : ''} onClick={() => setView(v.id)}>{v.name}</button>)}</div>
      <button className="secondary" onClick={exportCsv}>Exportar CSV</button>
    </div>

    <section className="panel">
      <div className="panel-heading"><h2>{cfg.title} · {rangeLabel(range)}</h2><span className="tag">{money(totals.total)} · {totals.count} ventas</span></div>
      <div className="perf-chart"><ResponsiveContainer width="100%" height={280}>
        <BarChart data={buckets} margin={{top: 8, right: 8, left: 0, bottom: 0}}>
          <CartesianGrid vertical={false} stroke="#eee7e4"/>
          <XAxis dataKey="label" tick={{fontSize: 11, fill: '#92868b'}} interval="preserveStartEnd" minTickGap={8}/>
          <YAxis tickFormatter={short} tick={{fontSize: 11, fill: '#92868b'}} width={56}/>
          <Tooltip formatter={(v) => money(Number(v))} labelFormatter={l => String(l)} cursor={{fill: '#f6e9ec'}}/>
          <Bar dataKey="total" name="Ventas" fill="#a9526c" radius={[4, 4, 0, 0]}/>
        </BarChart>
      </ResponsiveContainer></div>
      <p className="muted perf-note">Mejor {view === 'day' ? 'día' : view === 'week' ? 'semana' : 'mes'}: <b>{best.label}</b> con {money(best.total)}. Ticket promedio del período: {money(totals.average)}.</p>
    </section>

    <div className="perf-grid">
      <section className="panel">
        <div className="panel-heading"><h2>Ventas por hora</h2><span className="tag">Número de ventas en el período</span></div>
        <div className="perf-chart"><ResponsiveContainer width="100%" height={220}>
          <LineChart data={hours} margin={{top: 8, right: 12, left: 0, bottom: 0}}>
            <CartesianGrid vertical={false} stroke="#eee7e4"/>
            <XAxis dataKey="hour" tickFormatter={h => `${String(h).padStart(2, '0')}:00`} tick={{fontSize: 11, fill: '#92868b'}}/>
            <YAxis allowDecimals={false} tick={{fontSize: 11, fill: '#92868b'}} width={36}/>
            <Tooltip labelFormatter={h => `${String(h).padStart(2, '0')}:00 – ${String(Number(h) + 1).padStart(2, '0')}:00`} formatter={(v, n) => (n === 'Ventas' ? v : money(Number(v)))}/>
            <Line type="monotone" dataKey="count" name="Ventas" stroke="#71354a" strokeWidth={2} dot={{r: 3}}/>
          </LineChart>
        </ResponsiveContainer></div>
      </section>
      <section className="panel">
        <div className="panel-heading"><h2>Promedio por día de la semana</h2><span className="tag">Por día con ventas</span></div>
        <div className="perf-chart"><ResponsiveContainer width="100%" height={220}>
          <BarChart data={weekdays} margin={{top: 8, right: 8, left: 0, bottom: 0}}>
            <CartesianGrid vertical={false} stroke="#eee7e4"/>
            <XAxis dataKey="name" tickFormatter={n => String(n).slice(0, 3)} tick={{fontSize: 11, fill: '#92868b'}}/>
            <YAxis tickFormatter={short} tick={{fontSize: 11, fill: '#92868b'}} width={56}/>
            <Tooltip formatter={(v) => money(Number(v))} cursor={{fill: '#f6e9ec'}}/>
            <Bar dataKey="average" name="Promedio" fill="#648875" radius={[4, 4, 0, 0]}/>
          </BarChart>
        </ResponsiveContainer></div>
      </section>
    </div>

    <div className="perf-grid">
      <section className="panel">
        <div className="panel-heading"><h2>Medios de pago</h2><span className="tag">{money(methodTotal)}</span></div>
        <div className="perf-bars">{METHODS.filter(([k]) => methods[k] > 0 || k !== 'other').map(([k, name]) => {
          const share = methodTotal ? methods[k] / methodTotal : 0;
          return <div key={k}><div className="perf-bar-label"><span>{name}</span><b>{money(methods[k])} · {(share * 100).toFixed(1)} %</b></div><div className="perf-bar"><i style={{width: `${share * 100}%`}}/></div></div>;
        })}</div>
      </section>
      <section className="panel">
        <div className="panel-heading"><h2>Productos más vendidos</h2><span className="tag">{data.loggro?.summary.detailIncluded ? 'Loggro y POS' : 'Ventas del POS'}</span></div>
        {top.length ? <table className="perf-table"><thead><tr><th>Producto</th><th>Unid.</th><th>Ventas</th><th>Margen</th></tr></thead><tbody>{top.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.qty}</td><td>{money(p.total)}</td><td>{p.margin === null ? <small className="muted">Sin compras</small> : `${(p.margin * 100).toFixed(0)} %`}</td></tr>)}</tbody></table>
          : <p className="muted">{data.loggro && !data.loggro.summary.detailIncluded ? 'Aparecerán cuando registres ventas en este POS o cargues el detalle de facturas de Loggro.' : 'No hay ventas con productos en este período.'}</p>}
      </section>
    </div>

    <section className="panel">
      <div className="panel-heading"><h2>Detalle {view === 'day' ? 'diario' : view === 'week' ? 'semanal' : 'mensual'}</h2></div>
      <div className="table-wrap"><table className="perf-table"><thead><tr><th>{cfg.unit}</th><th>Ventas</th><th>N.º de ventas</th><th>Ticket promedio</th><th>Vs. anterior</th></tr></thead>
        <tbody>{[...buckets].reverse().map(b => <tr key={b.key}><td>{b.label}</td><td><b>{money(b.total)}</b></td><td>{b.count}</td><td>{money(b.average)}</td><td><Change value={b.change}/></td></tr>)}</tbody></table></div>
    </section>

    <p className="muted perf-note">Periodo {rangeLabel(range)}, comparado con {rangeLabel(previous(range))}. Incluye las ventas del POS{data.loggro ? ` y el histórico de Loggro (${loggroCount} documentos en este período)` : ''}. No incluye ventas anuladas. Horas en hora de Colombia. Margen: precio de venta menos el costo promedio de las compras de cada producto hasta el día de la venta; las porciones toman el costo de su torta ÷ 8.{first ? ` Primer registro: ${local(first).toISOString().slice(0, 10)}.` : ''}</p>
  </div>;
}
