'use client';
import {useState, type ChangeEvent} from 'react';
import {Upload} from 'lucide-react';

// Carga de la copia de Loggro (archivo .json preparado a partir de los reportes de Loggro).
// Solo para el usuario administrativo; queda asociada a la sede que está viendo.
export default function LoggroImport({sede, sedeName, imported, onDone}: {sede: string; sedeName: string; imported: boolean; onDone: () => void}) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (file.size > 1_500_000) throw new Error('El archivo supera 1,5 MB.');
      const res = await fetch(`/api/import-loggro?sede=${encodeURIComponent(sede)}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: await file.text()});
      const b = (await res.json()) as {error?: string; summary?: {products: number; documents: number; paidTotal: number}};
      if (!res.ok) throw new Error(b.error || 'No se pudo importar el archivo.');
      setMessage(`Importado: ${b.summary?.products} productos y ${b.summary?.documents} ventas históricas.`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el archivo.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel loggro-import">
    <div className="panel-heading"><h2>Copia de Loggro · {sedeName}</h2>{imported && <span className="tag success">Importada</span>}</div>
    <p className="muted">{imported ? 'Esta sede ya tiene su copia de Loggro: catálogo, existencias y ventas históricas.' : 'Carga el archivo de Loggro para traer el catálogo con precios, las existencias y el historial de ventas de esta sede.'}</p>
    {!imported && <label className="secondary file-button"><Upload size={16}/>{busy ? 'Importando…' : 'Cargar archivo de Loggro (.json)'}<input type="file" accept=".json,application/json" disabled={busy} onChange={upload} aria-label="Archivo de Loggro"/></label>}
    {message && <p className="form-success">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
