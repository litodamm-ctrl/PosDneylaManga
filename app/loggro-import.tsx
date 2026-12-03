'use client';
import {useState, type ChangeEvent} from 'react';
import {Upload} from 'lucide-react';
import type {LoggroExtra} from '../lib/loggro-extra';

// Carga de la copia de Loggro (archivo .json preparado a partir de los reportes de Loggro).
// Primero la copia principal (catálogo, existencias y ventas); después, los complementos
// (clientes, proveedores, gastos, cuadres, detalle de facturas, compras y movimientos).
// Solo para el usuario administrativo; queda asociada a la sede que está viendo.
type Result = {error?: string; kind?: string; summary?: {products: number; documents: number}; done?: string[]};

export default function LoggroImport({sede, sedeName, imported, extra, onDone}: {sede: string; sedeName: string; imported: boolean; extra?: LoggroExtra; onDone: () => void}) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (file.size > 3_000_000) throw new Error('El archivo supera 3 MB.');
      const res = await fetch(`/api/import-loggro?sede=${encodeURIComponent(sede)}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: await file.text()});
      const b = (await res.json()) as Result;
      if (!res.ok) throw new Error(b.error || 'No se pudo importar el archivo.');
      setMessage(b.kind === 'complemento' ? `Complemento importado: ${b.done?.join(' · ')}.` : `Importado: ${b.summary?.products} productos y ${b.summary?.documents} ventas históricas.`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el archivo.');
    } finally {
      setBusy(false);
    }
  }

  const parts = extra ? [
    extra.customers.length && `${extra.customers.length} clientes`, extra.suppliers.length && `${extra.suppliers.length} proveedores`, extra.expenses.length && `${extra.expenses.length} gastos`,
    extra.cashClosings.length && `${extra.cashClosings.length} cuadres de caja`, extra.lines && `${extra.lines} líneas de factura`, extra.purchases && `${extra.purchases} compras`, extra.movements.length && `${extra.movements.length} movimientos de inventario`,
  ].filter(Boolean) : [];

  return <section className="panel loggro-import">
    <div className="panel-heading"><h2>Copia de Loggro · {sedeName}</h2>{imported && <span className="tag success">Importada</span>}</div>
    <p className="muted">{imported ? 'Esta sede ya tiene su copia de Loggro: catálogo, existencias y ventas históricas.' : 'Carga el archivo de Loggro para traer el catálogo con precios, las existencias y el historial de ventas de esta sede.'}</p>
    {imported && <p className="muted">{parts.length ? `Complementos: ${parts.join(' · ')}.` : 'Aún no hay complementos (clientes, proveedores, gastos, cuadres de caja, detalle de facturas, compras y movimientos de inventario).'}</p>}
    {extra?.issues.length ? <details className="inventory-issues"><summary>{extra.issues.length} observaciones del complemento</summary>{extra.issues.map((i, n) => <div key={n}><span>{i}</span></div>)}</details> : null}
    <label className="secondary file-button"><Upload size={16}/>{busy ? 'Importando…' : imported ? 'Cargar complemento de Loggro (.json)' : 'Cargar archivo de Loggro (.json)'}<input type="file" accept=".json,application/json" disabled={busy} onChange={upload} aria-label="Archivo de Loggro"/></label>
    {message && <p className="form-success">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
