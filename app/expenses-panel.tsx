'use client';
import {useMemo, useState, type FormEvent} from 'react';
import {Printer, ReceiptText} from 'lucide-react';
import {expectedCash, openShift, type Command, type State} from '../lib/pos';
import {categories, expenseNumber, INVESTMENT, isInvestment, knownInvestors, outstanding} from '../lib/admin';
import type {ExpenseRow} from './expense-receipt';
import {supplierDirectory} from '../lib/suppliers';

type Act = (c: Command, m: string) => Promise<unknown>;
const money = (n: number) => '$ ' + Math.round(n).toLocaleString('es-CO');
const localToday = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const shortDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('es-CO', {day: 'numeric', month: 'short', timeZone: 'UTC'});

/** Gastos registrados desde la caja (la cajera recibe `posExpenses`; administración los saca de sus facturas). */
function expenseRows(data: State): ExpenseRow[] {
  if (data.posExpenses) return data.posExpenses as ExpenseRow[];
  const a = data.admin;
  return a ? a.bills.filter(b => b.origin === 'pos' && !b.cancelled).map(b => ({...b, number: expenseNumber(a.bills, b), pending: outstanding(a, b)})) : [];
}

/** Gastos: la caja de cada sede registra las facturas de gasto y puede pagarlas con el efectivo de la caja. Cada gasto tiene su tirilla (comprobante de egreso). */
export default function ExpensesPanel({data, act, busy, role, onPrint}: {data: State; act: Act; busy: boolean; role: string; onPrint: (b: ExpenseRow, autoPrint: boolean) => void}) {
  const today = localToday();
  const shift = openShift(data);
  const cash = shift ? expectedCash(data, shift) : 0;
  const suppliers = useMemo(() => (data.suppliers ?? supplierDirectory(data)).filter(s => s.active), [data]);
  const list = useMemo(() => expenseRows(data), [data]);
  const [paid, setPaid] = useState<'caja' | 'pendiente' | 'accionista'>(shift ? 'caja' : 'pendiente');
  const [formKey, setFormKey] = useState(0);
  const [kind, setKindState] = useState<'operacion' | 'inversion'>('operacion');
  // Una inversión la paga el accionista (o queda pendiente); un gasto de operación, la caja o administración.
  const setKind = (k: 'operacion' | 'inversion') => { setKindState(k); setPaid(k === 'inversion' ? 'accionista' : shift ? 'caja' : 'pendiente'); };
  const investors = useMemo(() => knownInvestors(list), [list]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // «Registrar e imprimir tirilla» guarda igual y después abre la tirilla del gasto.
    const print = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'imprimir';
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const amount = Number(String(f.amount).replace(/\D/g, ''));
    const ok = await act({type: 'expense', date: f.date, vendor: f.vendor, reference: f.reference || '', category: f.category, description: f.description, amount, paid, ...(kind === 'inversion' ? {investor: f.investor} : {})},
      paid === 'caja' ? 'Gasto registrado y pagado con la caja.' : paid === 'accionista' ? `Inversión registrada, pagada por ${String(f.investor).trim()}.` : 'Gasto registrado; queda pendiente de pago.');
    if (ok) {
      setFormKey(k => k + 1); setKind('operacion');
      const r = ok as {state?: State; entityId?: string};
      const saved = print && r.state ? expenseRows(r.state).find(b => b.id === r.entityId) : undefined;
      if (saved) onPrint(saved, true);
    }
  }
  const month = today.slice(0, 7);
  const monthTotal = list.filter(b => b.date.startsWith(month)).reduce((n, b) => n + b.amount, 0);
  const monthInvestment = list.filter(b => b.date.startsWith(month) && isInvestment(b)).reduce((n, b) => n + b.amount, 0);
  return <div className="expenses-view">
    <section className="panel expense-form-panel">
      <div className="panel-heading"><div><h2><ReceiptText size={20}/>Registrar factura de gasto</h2><p className="muted">Compras que no son de inventario: domicilios, hielo, aseo, papelería, servicios, reparaciones… Las de productos para vender van en Compras.</p></div></div>
      <form key={formKey} onSubmit={save}><fieldset disabled={busy}>
        <div className="pay-choice expense-kind" role="radiogroup" aria-label="Tipo de gasto">
          <label className={kind === 'operacion' ? 'active' : ''}><input type="radio" name="kind" checked={kind === 'operacion'} onChange={() => setKind('operacion')}/><span><b>Gasto de operación</b><small>Lo del día a día: insumos, domicilios, servicios, aseo, reparaciones.</small></span></label>
          <label className={kind === 'inversion' ? 'active' : ''}><input type="radio" name="kind" checked={kind === 'inversion'} onChange={() => setKind('inversion')}/><span><b>Gasto de inversión</b><small>Equipos, muebles, adecuaciones o mejoras del local que duran más de un año.</small></span></label>
        </div>
        <div className="form-grid">
          <label className="field"><span>Fecha de la factura</span><input name="date" type="date" required max={today} defaultValue={today}/></label>
          <label className="field"><span>Proveedor o tercero</span><input name="vendor" required maxLength={200} list="expense-vendors" autoComplete="off"/><datalist id="expense-vendors">{suppliers.map(s => <option key={s.id} value={s.name}>{s.document}</option>)}</datalist></label>
          <label className="field"><span>Número de factura (opcional)</span><input name="reference" maxLength={100} autoComplete="off"/></label>
          {kind === 'inversion'
            ? <label className="field"><span>Categoría</span><input value="Inversión" readOnly aria-readonly="true"/><input type="hidden" name="category" value={INVESTMENT}/></label>
            : <label className="field"><span>Categoría</span><select name="category" required defaultValue="Insumos de operación">{categories.filter(c => c !== INVESTMENT).map(c => <option key={c}>{c}</option>)}</select></label>}
          {kind === 'inversion' && <label className="field"><span>Accionista que puso el dinero</span><input name="investor" required minLength={2} maxLength={120} list="expense-investors" autoComplete="off" placeholder="Nombre del accionista"/><datalist id="expense-investors">{investors.map(n => <option key={n} value={n}/>)}</datalist></label>}
          <label className="field wide"><span>Concepto</span><input name="description" required maxLength={200} placeholder={kind === 'inversion' ? 'Ej.: nevera vertical para la vitrina' : 'Ej.: bolsa de hielo y vasos desechables'}/></label>
          <label className="field"><span>Valor total</span><input name="amount" required inputMode="numeric" pattern="[\d\.\s\$]+" placeholder="$ 0"/></label>
        </div>
        <div className="pay-choice" role="radiogroup" aria-label="Cómo se pagó">
          {kind === 'inversion'
            ? <label className={paid === 'accionista' ? 'active' : ''}><input type="radio" name="paid" checked={paid === 'accionista'} onChange={() => setPaid('accionista')}/><span><b>Lo pagó el accionista con su dinero</b><small>No sale de la caja ni queda pendiente para administración.</small></span></label>
            : <label className={paid === 'caja' ? 'active' : ''}><input type="radio" name="paid" checked={paid === 'caja'} disabled={!shift} onChange={() => setPaid('caja')}/><span><b>Se pagó con el efectivo de la caja</b><small>{shift ? `Sale de la caja abierta · disponible ${money(cash)}` : 'Abre la caja para pagar con su efectivo.'}</small></span></label>}
          <label className={paid === 'pendiente' ? 'active' : ''}><input type="radio" name="paid" checked={paid === 'pendiente'} onChange={() => setPaid('pendiente')}/><span><b>Queda por pagar</b><small>{kind === 'inversion' ? 'Administración la paga después con el dinero del accionista.' : 'Administración la paga después (transferencia u otra cuenta).'}</small></span></label>
        </div>
        <div className="expense-actions"><button className="primary" name="action" value="registrar" disabled={busy}>{busy ? 'Guardando…' : 'Registrar gasto'}</button><button className="secondary" name="action" value="imprimir" disabled={busy}><Printer size={16}/>Registrar e imprimir tirilla</button></div>
      </fieldset></form>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h2>Gastos registrados en esta sede</h2><p className="muted">{role === 'administrativo' ? 'Los registrados desde la caja. Todos los gastos están en Administración.' : 'Administración los revisa y los paga si quedaron pendientes.'}</p></div><span className="tag">Este mes {money(monthTotal)}{monthInvestment > 0 && ` · inversión ${money(monthInvestment)}`}</span></div>
      <div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Concepto</th><th>Valor</th><th>Estado</th><th>Tirilla</th></tr></thead><tbody>
        {list.slice(0, 60).map(b => <tr key={b.id}><td>{shortDay(b.date)}{b.number && <small>{b.number}</small>}</td><td><strong>{b.vendor}</strong><small>{b.reference || 'Sin número'}{isInvestment(b) ? '' : ` · ${b.category}`}</small>{isInvestment(b) && <span className="tag invest">Inversión</span>}</td><td>{b.description}{b.investor && <small>Puso el dinero: <b>{b.investor}</b></small>}{b.createdBy && <small>Registró {b.createdBy}</small>}</td><td>{money(b.amount)}</td><td>{b.pending ? <span className="tag">Pendiente {money(b.pending)}</span> : <span className="tag ok">{b.paidByInvestor ? 'Pagado por el accionista' : 'Pagado'}</span>}</td><td><button type="button" className="secondary expense-print" onClick={() => onPrint(b, false)} title="Ver e imprimir la tirilla de este gasto"><Printer size={14}/>Imprimir</button></td></tr>)}
      </tbody></table>{!list.length && <p className="empty">Aún no hay gastos registrados desde la caja.</p>}</div>
    </section>
  </div>;
}
