'use client';
import {useMemo, useState} from 'react';
import {Download, Search} from 'lucide-react';
import type {State} from '../lib/pos';
import {closingRows, customerRows, normalize, supplierRows} from '../lib/loggro-extra';
import {csvText} from '../lib/csv';

const money = (n: number) => new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0}).format(n);
const when = (s: string) => new Intl.DateTimeFormat('es-CO', {timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short'}).format(new Date(s));
const shortDay = (s: string) => (s ? new Intl.DateTimeFormat('es-CO', {timeZone: 'America/Bogota', dateStyle: 'medium'}).format(new Date(s.length === 10 ? s + 'T12:00:00-05:00' : s)) : '—');
function download(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(['﻿' + csvText(rows)], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Pager({page, pages, set}: {page: number; pages: number; set: (n: number) => void}) {
  if (pages <= 1) return null;
  return <div className="pagination"><button className="secondary" disabled={page === 0} onClick={() => set(page - 1)}>Anterior</button><span>Página {page + 1} de {pages}</span><button className="secondary" disabled={page + 1 >= pages} onClick={() => set(page + 1)}>Siguiente</button></div>;
}

export function CustomersPanel({data}: {data: State}) {
  const all = useMemo(() => customerRows(data), [data]);
  const [query, setQuery] = useState(''), [page, setPage] = useState(0);
  const rows = all.filter(c => `${c.name} ${c.document} ${c.email} ${c.phone}`.toLowerCase().includes(query.toLowerCase()));
  const size = 25, shown = rows.slice(page * size, (page + 1) * size);
  const exportRows = () => download('Dneyla_clientes.csv', [['Cliente', 'Tipo de documento', 'Documento', 'Correo', 'Teléfono', 'Dirección', 'Ciudad', 'Puntos Loggro', 'Compras', 'Total comprado', 'Última compra', 'Origen'], ...rows.map(c => [c.name, c.docType, c.document, c.email, c.phone, c.address, c.city, c.points, c.count, Math.round(c.total), c.last ? shortDay(c.last) : '', c.source])]);
  return <section className="panel admin-card">
    <div className="panel-heading"><h2>Clientes</h2><button className="secondary" onClick={exportRows}><Download size={16}/>Exportar</button></div>
    <p className="muted">Clientes registrados en Loggro y nombres usados en ventas y pedidos del POS. «Cliente final» y «Consumidor final» no se listan.</p>
    <div className="toolbar"><label className="search"><Search size={17}/><input aria-label="Buscar cliente" placeholder="Nombre, documento, correo o teléfono…" value={query} onChange={e => {setQuery(e.target.value); setPage(0);}}/></label><span className="muted">{rows.length} clientes</span></div>
    <div className="table-wrap"><table><thead><tr><th>Cliente</th><th>Contacto</th><th>Compras</th><th>Total</th><th>Última compra</th><th>Origen</th></tr></thead><tbody>
      {shown.map(c => <tr key={c.key}><td><strong>{c.name}</strong><small>{c.document ? `${c.docType || 'Doc.'} ${c.document}` : 'Sin documento'}{c.since ? ` · desde ${shortDay(c.since)}` : ''}</small></td><td>{c.email || c.phone || c.address ? <>{c.email && <small>{c.email}</small>}{c.phone && <small>{c.phone}</small>}{c.address && <small>{c.address}{c.city ? `, ${c.city}` : ''}</small>}</> : <small>—</small>}</td><td>{c.count}</td><td><strong>{money(c.total)}</strong></td><td>{c.last ? shortDay(c.last) : '—'}</td><td><span className="tag">{c.source}</span></td></tr>)}
    </tbody></table>{!rows.length && <div className="empty"><Search size={24}/><p>{all.length ? 'No hay clientes con esa búsqueda.' : 'Aún no hay clientes. Importa el complemento de Loggro o registra el nombre del cliente al vender.'}</p></div>}<Pager page={page} pages={Math.ceil(rows.length / size)} set={setPage}/></div>
  </section>;
}

export function SuppliersPanel({data}: {data: State}) {
  const rows = useMemo(() => supplierRows(data), [data]);
  const exportRows = () => download('Dneyla_proveedores.csv', [['Proveedor', 'Nombre comercial', 'NIT / documento', 'Correo', 'Teléfono', 'Dirección', 'Compras', 'Total compras', 'Gastos', 'Total gastos', 'Último movimiento'], ...rows.map(r => [r.name, r.tradeName, r.document, r.email, r.phone, r.address, r.purchases, Math.round(r.purchasesTotal), r.expenses, Math.round(r.expensesTotal), r.last])]);
  return <section className="panel admin-card">
    <div className="panel-heading"><h2>Proveedores</h2><button className="secondary" onClick={exportRows}><Download size={16}/>Exportar</button></div>
    <p className="muted">Proveedores de Loggro y terceros usados en Compras y en Gastos. Las compras y gastos históricos de Loggro se suman aquí.</p>
    <div className="table-wrap"><table><thead><tr><th>Proveedor</th><th>Contacto</th><th>Compras</th><th>Gastos</th><th>Último movimiento</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.key}><td><strong>{r.name}</strong><small>{[r.tradeName !== r.name && r.tradeName, r.document && `NIT ${r.document}`].filter(Boolean).join(' · ') || 'Sin NIT registrado'}</small></td><td>{r.email || r.phone || r.address ? <>{r.email && <small>{r.email}</small>}{r.phone && <small>{r.phone}</small>}{r.address && <small>{r.address}</small>}</> : <small>—</small>}</td><td>{r.purchases ? <><strong>{money(r.purchasesTotal)}</strong><small>{r.purchases} facturas</small></> : '—'}</td><td>{r.expenses ? <><strong>{money(r.expensesTotal)}</strong><small>{r.expenses} gastos</small></> : '—'}</td><td>{r.last ? shortDay(r.last) : '—'}</td></tr>)}
    </tbody></table>{!rows.length && <div className="empty"><Search size={24}/><p>Aún no hay proveedores registrados.</p></div>}</div>
  </section>;
}

export function LoggroClosings({data}: {data: State}) {
  const rows = useMemo(() => closingRows(data), [data]);
  const [page, setPage] = useState(0);
  if (!rows.length) return null;
  const size = 15, shown = rows.slice(page * size, (page + 1) * size);
  const exportRows = () => download('Dneyla_cuadres_Loggro.csv', [['Apertura', 'Cierre', 'Caja', 'Responsable', 'Base', 'Ventas efectivo', 'Ventas tarjeta', 'Ventas transferencia', 'Otros medios', 'Total ventas', 'Documentos', 'Gastos de caja', 'Efectivo esperado'], ...rows.map(r => [when(r.opened), r.closed ? when(r.closed) : 'Abierta', r.register, r.responsible, r.base, r.sales.cash, r.sales.card, r.sales.transfer, r.sales.other, r.sales.total, r.documents, r.cashExpenses, r.expectedCash])]);
  return <section className="history-section">
    <div className="section-title"><div><span className="eyebrow">HISTÓRICO DE LOGGRO</span><h2>Cuadres de caja</h2></div><button className="secondary" onClick={exportRows}><Download size={16}/>Exportar</button></div>
    <div className="panel table-wrap"><table><thead><tr><th>Turno</th><th>Base</th><th>Efectivo</th><th>Tarjeta</th><th>Transferencia</th><th>Gastos de caja</th><th>Efectivo esperado</th></tr></thead><tbody>
      {shown.map(r => <tr key={r.id}><td><strong>{shortDay(r.opened)}</strong><small>{when(r.opened).split(', ').pop()} – {r.closed ? when(r.closed) : 'sin cerrar'} · {r.responsible}</small></td><td>{money(r.base)}</td><td>{money(r.sales.cash)}</td><td>{money(r.sales.card)}</td><td>{money(r.sales.transfer)}</td><td>{r.cashExpenses ? money(-r.cashExpenses) : '—'}</td><td><strong>{money(r.expectedCash)}</strong><small>{r.documents} ventas · {money(r.sales.total)}</small></td></tr>)}
    </tbody></table><Pager page={page} pages={Math.ceil(rows.length / size)} set={setPage}/></div>
    <p className="muted">Ventas por medio de pago y gastos que salieron de caja, calculados con los documentos y gastos de Loggro de cada turno. El efectivo contado al cierre no viene en la copia.</p>
  </section>;
}

export function LoggroMovements({data}: {data: State}) {
  const all = useMemo(() => data.loggroExtra?.movements ?? [], [data]);
  const types = useMemo(() => [...new Set(all.map(m => m.type))].sort(), [all]);
  const [query, setQuery] = useState(''), [type, setType] = useState('Todos'), [from, setFrom] = useState(''), [to, setTo] = useState(''), [page, setPage] = useState(0);
  const rows = useMemo(() => {
    const q = normalize(query);
    return all.filter(m => (type === 'Todos' || m.type === type) && (!q || normalize(m.item).includes(q)) && (!from || m.date.slice(0, 10) >= from) && (!to || m.date.slice(0, 10) <= to));
  }, [all, query, type, from, to]);
  if (!all.length) return null;
  const size = 30, shown = rows.slice(page * size, (page + 1) * size);
  const exportRows = () => download('Dneyla_movimientos_inventario_Loggro.csv', [['Fecha', 'Producto', 'Producto base', 'Tipo', 'Stock inicial', 'Cantidad', 'Stock final'], ...rows.map(m => [when(m.date), m.item, m.base, m.type, m.before, m.qty, m.after])]);
  return <details className="history-section loggro-movements">
    <summary><span className="eyebrow">HISTÓRICO DE LOGGRO</span><h2>Movimientos de inventario</h2><span className="tag">{all.length}</span></summary>
    <div className="toolbar"><label className="search"><Search size={17}/><input aria-label="Buscar producto en movimientos" placeholder="Producto…" value={query} onChange={e => {setQuery(e.target.value); setPage(0);}}/></label><select aria-label="Tipo de movimiento" value={type} onChange={e => {setType(e.target.value); setPage(0);}}><option>Todos</option>{types.map(t => <option key={t}>{t}</option>)}</select><label className="date-filter">Desde<input type="date" value={from} onChange={e => {setFrom(e.target.value); setPage(0);}}/></label><label className="date-filter">Hasta<input type="date" value={to} onChange={e => {setTo(e.target.value); setPage(0);}}/></label><button className="secondary" onClick={exportRows}><Download size={16}/>Exportar</button></div>
    <div className="panel table-wrap"><table><thead><tr><th>Fecha</th><th>Producto</th><th>Movimiento</th><th>Antes</th><th>Cantidad</th><th>Después</th></tr></thead><tbody>
      {shown.map((m, i) => <tr key={`${m.date}-${m.item}-${i}`}><td>{when(m.date)}</td><td><strong>{m.item}</strong>{m.base && normalize(m.base) !== normalize(m.item) && <small>{m.base}</small>}</td><td><span className={`tag ${m.after < m.before ? 'danger' : 'success'}`}>{m.type}</span></td><td>{m.before}</td><td><strong>{m.after < m.before ? '−' : m.after > m.before ? '+' : ''}{m.qty}</strong></td><td>{m.after}</td></tr>)}
    </tbody></table>{!rows.length && <div className="empty"><Search size={24}/><p>No hay movimientos para estos filtros.</p></div>}<Pager page={page} pages={Math.ceil(rows.length / size)} set={setPage}/></div>
    <p className="muted">Copia de consulta del historial de inventario de Loggro. No cambia las existencias actuales del POS.</p>
  </details>;
}
