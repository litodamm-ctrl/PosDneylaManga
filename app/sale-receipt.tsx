'use client';
import type {Sale} from '../lib/pos';
import {paymentMethods, receiptDate, type ReceiptInfo} from '../lib/receipt';

const money = (n: number) => '$ ' + Math.round(n).toLocaleString('es-CO');

/** Comprobante de venta con el formato de la factura de Loggro. `id="receipt"` es lo que se imprime. */
export default function SaleReceipt({sale, info, preview = false}: {sale: Sale; info: ReceiptInfo; preview?: boolean}) {
  const raw = sale.customer.trim();
  const customer = !raw || /^(cliente|consumidor) final$/i.test(raw) ? 'CLIENTE FINAL' : raw;
  return <div id={preview ? undefined : 'receipt'} className={`receipt sale-receipt${preview ? ' preview' : ''}`}>
    <div className="sr-head">
      <strong>{info.name}</strong>
      <span>NIT/Doc: {info.nit}</span>
      <span>Dir.: {info.address}</span>
      <span>Tel.: {info.phone}</span>
      {info.web && <span>{info.web}</span>}
    </div>
    <div className="sr-meta">
      <p><b>Comprobante de Venta:</b> No. {sale.number}</p>
      <p><b>Fecha:</b> {receiptDate(sale.date)}</p>
      {sale.offline && (sale.offline.syncedAt ? <p><b>Ref. sin conexión:</b> {sale.offline.ref}</p> : <p><b>Venta sin conexión:</b> número provisional</p>)}
      <p><b>Cliente:</b> {customer}</p>
      <p><b>Medio de pago:</b> {paymentMethods(sale, money)}</p>
      {sale.reference && <p><b>Código Rappi:</b> {sale.reference}</p>}
      <p><b>Forma de pago:</b> Contado</p>
      {info.seller && <p><b>Vendedor:</b> {info.seller}</p>}
    </div>
    <table className="sr-lines">
      <thead><tr><th>Und</th><th>Producto</th><th>Precio</th><th>Total</th></tr></thead>
      <tbody>{sale.lines.map((l, i) => <tr key={l.productId + i}><td>{l.qty}</td><td>{l.name.toUpperCase()}</td><td>{money(l.price)}</td><td>{money(l.price * l.qty)}</td></tr>)}</tbody>
    </table>
    {sale.discount > 0 && <div className="sr-sums"><p><span>Subtotal</span><span>{money(sale.subtotal)}</span></p><p><span>Descuento</span><span>− {money(sale.discount)}</span></p></div>}
    <p className="sr-pay">VALOR A PAGAR:</p>
    <p className="sr-total">{money(sale.total)}</p>
    {sale.payments.cash > 0 && sale.received > 0 && <div className="sr-sums"><p><span>Efectivo recibido</span><span>{money(sale.received)}</span></p><p><span>Cambio</span><span>{money(sale.change)}</span></p></div>}
    {sale.notes && <p className="sr-note"><b>Nota:</b> {sale.notes}</p>}
    {sale.voided && <div className="void-stamp">ANULADA<p>{sale.voidReason}</p>{sale.voidAuthorizedBy && <p>Autorizó: {sale.voidAuthorizedBy}</p>}</div>}
    <div className="sr-foot">{info.footer && <span>{info.footer}</span>}{info.web && <span>{info.web}</span>}</div>
  </div>;
}
