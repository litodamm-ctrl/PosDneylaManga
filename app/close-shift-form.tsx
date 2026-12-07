'use client';
import {useState, type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {expectedCash, type Shift, type State} from '../lib/pos';

const money = (n: number) => (n < 0 ? '− ' : '') + '$ ' + Math.abs(Math.round(n)).toLocaleString('es-CO');
const digits = (v: string) => Number(v.replace(/\D/g, '') || 0);

/**
 * Cierre de caja: la base y el efectivo de ventas se cuentan por separado (así lo hacen las cajeras)
 * y el POS los suma para compararlos con lo que debe haber en el cajón.
 */
export default function CloseShiftForm({data, shift, sales, disabled, onSubmit}: {
  data: State; shift: Shift; sales: {cash: number; card: number; transfer: number; rappi?: number; total: number};
  disabled: boolean; onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const moves = data.movements.filter(m => m.shiftId === shift.id);
  const inflow = moves.filter(m => m.type === 'entrada').reduce((n, m) => n + m.amount, 0);
  const outflow = moves.filter(m => m.type === 'salida').reduce((n, m) => n + m.amount, 0);
  const expected = expectedCash(data, shift);
  const [base, setBase] = useState(String(shift.base));
  const [cash, setCash] = useState('');
  const counted = digits(base) + digits(cash);
  const diff = counted - expected;
  return <form onSubmit={onSubmit} className="close-form">
    <div className="closing-sales" aria-label="Ventas del turno"><h3>Ventas del turno</h3>
      {([['Datáfono', sales.card], ['Transferencia', sales.transfer], ['Rappi', sales.rappi ?? 0], ['Efectivo', sales.cash], ['Venta total', sales.total]] as const).map(([label, v]) => <div className={`tally ${label === 'Venta total' ? 'closing-total' : ''}`} key={label}><span>{label}</span><strong>{money(v)}</strong></div>)}
    </div>
    <div className="cash-breakdown" aria-label="Efectivo que debe haber en el cajón">
      <h3>Efectivo que debe haber en el cajón</h3>
      <p><span>Base de apertura</span><b>{money(shift.base)}</b></p>
      <p><span>+ Ventas en efectivo</span><b>{money(sales.cash)}</b></p>
      {inflow > 0 && <p><span>+ Entradas de caja</span><b>{money(inflow)}</b></p>}
      {outflow > 0 && <p><span>− Salidas y gastos pagados con la caja</span><b>{money(outflow)}</b></p>}
      <p className="total"><span>Debe haber</span><b>{money(expected)}</b></p>
    </div>
    <h3 className="count-title">Lo que contaste</h3>
    <div className="count-grid">
      <label className="field"><span>Base que queda en el cajón</span><input name="baseLeft" inputMode="numeric" required value={base} onChange={e => setBase(e.target.value.replace(/[^\d.]/g, ''))}/></label>
      <label className="field"><span>Efectivo de ventas contado</span><input name="salesCash" inputMode="numeric" required autoFocus placeholder="$ 0" value={cash} onChange={e => setCash(e.target.value.replace(/[^\d.]/g, ''))}/></label>
    </div>
    <input type="hidden" name="counted" value={counted}/>
    <div className={`count-result ${cash === '' ? '' : diff === 0 ? 'ok' : 'warn'}`}>
      <span>Total contado {money(counted)}</span>
      <strong>{cash === '' ? 'Escribe el efectivo de ventas' : diff === 0 ? 'La caja cuadra' : diff > 0 ? `Sobran ${money(diff)}` : `Faltan ${money(-diff)}`}</strong>
    </div>
    <p className="muted">Cuenta aparte la base y la plata de las ventas; el POS las suma. El siguiente turno requiere una nueva apertura.</p>
    <button className="primary full" disabled={disabled || cash === ''}>Confirmar cierre<Check size={17}/></button>
  </form>;
}
