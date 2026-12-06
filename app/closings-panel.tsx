'use client';
import {useEffect, useState} from 'react';
import {CheckCircle2, Download, FileCheck2, Printer, RefreshCw} from 'lucide-react';
import type {ShiftReport} from '../lib/shift-report';
import type {ClosingPrint, ClosingRecord} from '../lib/closings';

const money = (n: number) => new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0}).format(n);
const when = (s: string) => new Intl.DateTimeFormat('es-CO', {timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(s));
const thisMonth = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 7);
const monthRange = (m: string) => {
  const [y, mo] = m.split('-').map(Number), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return {from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}`};
};

export const printsLabel = (prints: ClosingPrint[] | undefined) =>
  !prints ? '' : prints.length ? `Impresa ${prints.length === 1 ? '1 vez' : `${prints.length} veces`} · última ${when(prints[prints.length - 1].at)}` : 'Tirilla sin imprimir';

/** Cierres de caja con su soporte guardado. La cajera ve los de las últimas 24 horas; administración, por mes. */
export default function ClosingsPanel({sede, admin, fallback, refreshKey, online, onOpen, onPdf}: {
  sede: string; admin: boolean; fallback: ShiftReport[]; refreshKey: number; online: boolean;
  onOpen: (report: ShiftReport, prints?: ClosingPrint[]) => void; onPdf: (report: ShiftReport) => void;
}) {
  const [month, setMonth] = useState(thisMonth);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{key: string; records: ClosingRecord[] | null; error: string} | null>(null);
  const key = `${sede}|${admin}|${month}|${refreshKey}|${tick}`;
  useEffect(() => {
    if (!sede || !online) return;
    let live = true;
    const params = new URLSearchParams({sede});
    if (admin) { const r = monthRange(month); params.set('from', r.from); params.set('to', r.to); }
    fetch(`/api/cierres?${params}`, {cache: 'no-store'})
      .then(async res => { const b = await res.json(); if (!res.ok) throw new Error(b.error || 'No pudimos cargar los cierres.'); if (live) setResult({key, records: b.closings, error: ''}); })
      .catch(e => { if (live) setResult({key, records: null, error: e instanceof Error ? e.message : 'No pudimos cargar los cierres.'}); });
    return () => { live = false; };
  }, [key, sede, admin, month, online]);
  const loading = online && result?.key !== key, records = online ? result?.records ?? null : null, error = result?.key === key ? result.error : '';

  const rows: {report: ShiftReport; prints?: ClosingPrint[]}[] = records ? records.map(r => ({report: r.report, prints: r.prints})) : fallback.map(report => ({report}));
  return <section className="panel closings-panel">
    <div className="panel-heading">
      <div><h2>{admin ? 'Cierres de caja' : 'Últimos cierres'}</h2><small className="muted">{admin ? 'Soporte guardado de cada cierre' : 'Cierres de las últimas 24 horas'}</small></div>
      {admin && <input type="month" aria-label="Mes" value={month} max={thisMonth()} onChange={e => e.target.value && setMonth(e.target.value)}/>}
    </div>
    {!online && <p className="setup-note">Sin conexión: se muestran los cierres guardados en este equipo.</p>}
    {error && <p className="setup-note">{error} <button className="link-button" onClick={() => setTick(t => t + 1)}><RefreshCw size={13}/>Reintentar</button></p>}
    {loading && !records && <p className="muted closings-loading">Cargando cierres…</p>}
    {rows.length ? rows.map(({report: s, prints}) => <div className="close-row" key={s.shiftId}>
      <div>
        <strong>{s.number} · {s.operator}</strong>
        <small>{when(s.closed)}{records && <> · <FileCheck2 size={12} aria-hidden="true"/> soporte guardado</>}</small>
        {prints && <small className={prints.length ? 'muted' : 'text-warn'}>{printsLabel(prints)}</small>}
        <div className="close-actions">
          <button className="secondary close-print" onClick={() => onOpen(s, prints)}><Printer size={14}/>Ver e imprimir</button>
          <button className="secondary close-print" onClick={() => onPdf(s)}><Download size={14}/>PDF</button>
        </div>
      </div>
      <div><strong>{money(s.counted)}</strong><span className={s.difference ? 'text-warn' : 'text-success'}>{s.difference ? `${s.difference > 0 ? 'Sobrante' : 'Faltante'} ${money(Math.abs(s.difference))}` : 'Caja cuadrada'}</span>{s.correction && <small className="muted" title={s.correction.note}>Corregido · contado antes {money(s.correction.previousCounted)}</small>}</div>
    </div>) : !loading && <div className="empty compact"><CheckCircle2 size={25}/><p>{admin ? 'No hay cierres en este mes.' : <>Tus arqueos de caja<br/>quedarán guardados aquí.</>}</p></div>}
  </section>;
}
