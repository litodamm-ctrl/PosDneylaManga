'use client';
import {useState, type FormEvent} from 'react';
import type {Command, Sale} from '../lib/pos';
import type {ReceiptInfo} from '../lib/receipt';
import SaleReceipt from './sale-receipt';

const FIELDS: {key: keyof ReceiptInfo; label: string; required?: boolean; max: number}[] = [
  {key: 'name', label: 'Nombre del negocio', required: true, max: 80},
  {key: 'nit', label: 'NIT / documento', required: true, max: 30},
  {key: 'address', label: 'Dirección', required: true, max: 120},
  {key: 'phone', label: 'Teléfono', required: true, max: 40},
  {key: 'web', label: 'Página web', max: 80},
  {key: 'seller', label: 'Vendedor (si no se sabe quién abrió la caja)', max: 60},
  {key: 'footer', label: 'Mensaje final', max: 120},
];

/** Configuración → Datos del recibo (solo administrativo), con vista previa. */
export default function ReceiptSettings({info, sedeName, act, busy}: {info: ReceiptInfo; sedeName: string; act: (c: Command, m: string) => Promise<unknown>; busy: boolean}) {
  const [draft, setDraft] = useState<ReceiptInfo>(info);
  const sample: Sale = {
    id: 'ejemplo', number: 'PR-00001', date: new Date().toISOString(), shiftId: '', customer: '', notes: '',
    lines: [{productId: 'a', name: '1/2 con mini pudín personalizado con foto', code: '', price: 100000, qty: 1}, {productId: 'b', name: 'Porción pudín', code: '', price: 9000, qty: 2}],
    subtotal: 118000, discount: 0, total: 118000, payments: {cash: 0, card: 0, transfer: 118000}, received: 0, change: 0,
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    await act({type: 'receipt-info', ...draft}, 'Datos del recibo guardados.');
  }
  return <section className="panel receipt-settings">
    <div><span className="eyebrow">COMPROBANTE IMPRESO · {sedeName.toUpperCase()}</span><h2>Datos del recibo</h2>
      <p className="muted">Encabezan cada comprobante de venta de esta sede. En «Vendedor» de cada comprobante sale quien abrió la caja de ese turno; el de aquí se usa solo si no se sabe.</p>
      <form onSubmit={save}><fieldset disabled={busy}>
        <div className="form-grid">{FIELDS.map(f => <label key={f.key} className={`field${f.key === 'name' || f.key === 'address' || f.key === 'footer' ? ' wide' : ''}`}><span>{f.label}</span><input required={f.required} maxLength={f.max} value={draft[f.key]} onChange={e => setDraft({...draft, [f.key]: e.target.value})}/></label>)}</div>
        <button className="primary" disabled={busy}>Guardar datos del recibo</button>
      </fieldset></form>
    </div>
    <div className="receipt-preview"><span className="eyebrow">VISTA PREVIA</span><SaleReceipt sale={sample} info={draft} preview/></div>
  </section>;
}
