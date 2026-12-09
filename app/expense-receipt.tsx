'use client';
import {categoryLabel, isInvestment, type Bill} from '../lib/admin';
import {receiptDate, type ReceiptInfo} from '../lib/receipt';

export type ExpenseRow = Bill & {pending: number};

const money = (n: number) => '$ ' + Math.round(n).toLocaleString('es-CO');
const day = (d: string) => d.split('-').reverse().join('/');
const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase());

function payment(b: ExpenseRow) {
  if (b.paidByInvestor) return `Pagado por el accionista${b.investor ? ` ${b.investor}` : ''}`;
  if (!b.pending) return b.cashier ? 'Efectivo de la caja' : 'Pagado';
  return b.pending < b.amount ? `Abonado · saldo pendiente ${money(b.pending)}` : 'Pendiente de pago (administración)';
}

/** Tirilla del gasto (comprobante de egreso), con el mismo estilo del comprobante de venta. `id="receipt"` es lo que se imprime. */
export default function ExpenseReceipt({expense: b, info}: {expense: ExpenseRow; info: ReceiptInfo}) {
  return <div id="receipt" className="receipt sale-receipt shift-receipt expense-receipt">
    <div className="sr-head">
      <strong>{info.name}</strong>
      <span>NIT/Doc: {info.nit}</span>
      <span>Dir.: {info.address}</span>
      <span>Tel.: {info.phone}</span>
    </div>
    <p className="sh-title">COMPROBANTE DE EGRESO{b.number ? ` ${b.number}` : ''}</p>
    <div className="sr-meta">
      {b.createdAt && <p><b>Registrado:</b> {receiptDate(b.createdAt)}</p>}
      <p><b>Fecha de la factura:</b> {day(b.date)}</p>
      <p><b>Pagado a:</b> {b.vendor}</p>
      <p><b>Factura No.:</b> {b.reference || 'Sin número'}</p>
      <p><b>Tipo:</b> {isInvestment(b) ? 'Gasto de inversión' : `Gasto de operación · ${categoryLabel(b.category)}`}</p>
      {b.investor && <p><b>Accionista que puso el dinero:</b> {b.investor}</p>}
      {b.cashier && <p><b>Cajero(a):</b> {titleCase(b.cashier)}</p>}
      {b.createdBy && <p><b>Registró:</b> {b.createdBy}</p>}
    </div>
    <p className="sh-section">CONCEPTO</p>
    <p className="ex-concept">{b.description}</p>
    <p className="sr-pay">VALOR:</p>
    <p className="sr-total">{money(b.amount)}</p>
    <div className="sr-sums"><p><span>Forma de pago</span><span>{payment(b)}</span></p></div>
    <div className="sh-sign"><span>Entregó</span><span>Recibí conforme · Nombre y C.C./NIT</span></div>
    <div className="sr-foot"><span>Impreso: {receiptDate(new Date().toISOString())}</span></div>
  </div>;
}
