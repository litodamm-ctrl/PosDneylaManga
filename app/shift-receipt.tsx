'use client';
import {receiptDate, type ReceiptInfo} from '../lib/receipt';
import type {ShiftReport} from '../lib/shift-report';

const money = (n: number) => (n < 0 ? '− ' : '') + '$ ' + Math.abs(Math.round(n)).toLocaleString('es-CO');
const hour = (iso: string) => receiptDate(iso).slice(11).replace(/:\d\d (?=[ap]\.)/, ' ');
const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase());

function Row({label, value, strong = false}: {label: string; value: string; strong?: boolean}) {
  return <p className={strong ? 'strong' : undefined}><span>{label}</span><span>{value}</span></p>;
}

/** Tirilla del cierre de caja, con el mismo estilo del comprobante de venta. `id="receipt"` es lo que se imprime. */
export default function ShiftReceipt({report: r, info}: {report: ShiftReport; info: ReceiptInfo}) {
  const result = r.difference === 0 ? 'CAJA CUADRADA' : r.difference > 0 ? `SOBRANTE ${money(r.difference)}` : `FALTANTE ${money(-r.difference)}`;
  return <div id="receipt" className="receipt sale-receipt shift-receipt">
    <div className="sr-head">
      <strong>{info.name}</strong>
      <span>NIT/Doc: {info.nit}</span>
      <span>Dir.: {info.address}</span>
      <span>Tel.: {info.phone}</span>
    </div>
    <p className="sh-title">CIERRE DE CAJA {r.number === 'Provisional' ? 'PROVISIONAL' : r.number}</p>
    <div className="sr-meta">
      <p><b>Cajero(a):</b> {titleCase(r.operator)}</p>
      <p><b>Apertura:</b> {receiptDate(r.opened)}</p>
      <p><b>Cierre:</b> {receiptDate(r.closed)}</p>
      <p><b>Recibos:</b> {r.receipts}{r.firstNumber && r.lastNumber ? ` · ${r.firstNumber === r.lastNumber ? r.firstNumber : `${r.firstNumber} a ${r.lastNumber}`}` : ''}</p>
      {r.voided.count > 0 && <p><b>Anuladas:</b> {r.voided.count} · {money(r.voided.total)}</p>}
      {!!r.offlineSales && <p><b>Ventas sin conexión:</b> {r.offlineSales}</p>}
    </div>

    <p className="sh-section">VENTAS POR MEDIO DE PAGO</p>
    <div className="sr-sums">
      <Row label="Efectivo" value={money(r.payments.cash)}/>
      <Row label="Tarjeta (datáfono)" value={money(r.payments.card)}/>
      <Row label="Transferencia" value={money(r.payments.transfer)}/>
      <Row label="Rappi" value={money(r.payments.rappi ?? 0)}/>
      {r.discount > 0 && <><Row label="Subtotal" value={money(r.subtotal)}/><Row label="Descuentos" value={money(-r.discount)}/></>}
      <Row label="TOTAL VENTAS" value={money(r.total)} strong/>
    </div>

    {!!r.voidedSales?.length && <>
      <p className="sh-section">VENTAS ANULADAS</p>
      <div className="sr-sums">{r.voidedSales.map(v => <div key={v.number}><p className="sh-move"><span>{v.number}{v.authorizedBy ? ` · Autorizó ${v.authorizedBy}` : ''}</span><span>{money(v.total)}</span></p><p className="sh-move"><span>Motivo: {v.reason}</span></p></div>)}</div>
    </>}

    {!!r.rappiOrders?.length && <>
      <p className="sh-section">PEDIDOS RAPPI</p>
      <div className="sr-sums">{r.rappiOrders.map(o => <p className="sh-move" key={o.number}><span>{o.number} · Ref. {o.reference}</span><span>{money(o.total)}</span></p>)}</div>
    </>}

    <p className="sh-section">EFECTIVO EN CAJA</p>
    <div className="sr-sums">
      <Row label="Base de apertura" value={money(r.base)}/>
      <Row label="+ Ventas en efectivo" value={money(r.payments.cash)}/>
      {r.movements.map((m, i) => <p className="sh-move" key={i}><span>{m.type === 'entrada' ? '+' : '−'} {hour(m.date)} {m.reason}</span><span>{money(m.amount)}</span></p>)}
      <Row label="DEBE HABER" value={money(r.expected)} strong/>
    </div>

    <p className="sh-section">CONTEO</p>
    <div className="sr-sums">
      {r.baseLeft !== undefined && <Row label="Base que queda" value={money(r.baseLeft)}/>}
      {r.salesCash !== undefined && <Row label="Efectivo de ventas" value={money(r.salesCash)}/>}
      <Row label="TOTAL CONTADO" value={money(r.counted)} strong/>
    </div>
    <p className="sr-total sh-result">{result}</p>
    {r.correction && <p className="sr-note"><b>Corregido</b> el {receiptDate(r.correction.date).slice(0, 10)}: antes {money(r.correction.previousCounted)}. {r.correction.note}</p>}

    {r.products.length > 0 && <>
      <p className="sh-section">PRODUCTOS VENDIDOS</p>
      <table className="sr-lines sh-products">
        <thead><tr><th>Und</th><th>Producto</th><th>Total</th></tr></thead>
        <tbody>{r.products.map((p, i) => <tr key={p.name + i}><td>{p.qty}</td><td>{p.name.toUpperCase()}</td><td>{money(p.total)}</td></tr>)}</tbody>
      </table>
    </>}

    <div className="sh-sign"><span>Firma cajero(a)</span><span>Firma quien recibe</span></div>
    <div className="sr-foot"><span>Impreso: {receiptDate(new Date().toISOString())}</span></div>
  </div>;
}
