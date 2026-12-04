'use client';
import {useMemo, useState, type FormEvent} from 'react';
import {Cake, Download, MessageCircle, Search, UserPlus} from 'lucide-react';
import type {Command, State} from '../lib/pos';
import {age, daysToBirthday, formatPhone, fullName, loggroCandidates, type Customer} from '../lib/customers';
import {csvText} from '../lib/csv';

type Act = (c: Command, m: string) => Promise<unknown>;
const money = (n: number) => new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0}).format(n);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const localToday = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const localDate = (iso: string) => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10);
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const shortDate = (iso: string) => {const d = new Date(Date.parse(iso) - 5 * 3600e3); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;};
const birthday = (b: string) => `${Number(b.slice(8, 10))} ${MONTHS[Number(b.slice(5, 7)) - 1]}`;

function download(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(['﻿' + csvText(rows)], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Formulario de cliente: se usa en «Clientes» y al vender. */
export function CustomerForm({customer, act, busy, onDone, compact = false}: {customer?: Customer; act: Act; busy: boolean; onDone: (c: Customer | null) => void; compact?: boolean}) {
  const today = localToday();
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const r = await act({type: 'customer', id: customer?.id, firstName: f.firstName, lastName: f.lastName, birthDate: f.birthDate || '', phone: f.phone, email: f.email || '', marketing: f.marketing === 'on'}, customer ? 'Cliente actualizado.' : 'Cliente registrado.') as {state?: State; entityId?: string} | null;
    if (r?.state) onDone(r.state.customers?.find(c => c.id === r.entityId) ?? null);
  }
  return <form className={compact ? 'customer-form compact' : 'customer-form'} onSubmit={save}><fieldset disabled={busy}>
    <div className="form-grid">
      <label className="field"><span>{customer?.company ? 'Empresa (razón social)' : 'Nombre'}</span><input name="firstName" required maxLength={120} autoComplete="off" defaultValue={customer?.firstName}/></label>
      <label className="field"><span>{customer?.company ? 'Apellido (no aplica)' : 'Apellido'}</span><input name="lastName" required={!customer?.company} maxLength={60} autoComplete="off" defaultValue={customer?.lastName}/></label>
      <label className="field"><span>{customer?.company ? 'Celular de contacto' : 'Celular'}</span><input name="phone" required type="tel" inputMode="numeric" maxLength={20} placeholder="300 123 4567" pattern="[\d\s\+\-\(\)]{10,20}" title="10 dígitos, empezando por 3" defaultValue={customer ? formatPhone(customer.phone) : ''}/></label>
      <label className="field"><span>Fecha de nacimiento (opcional)</span><input name="birthDate" type="date" min="1900-01-01" max={today} defaultValue={customer?.birthDate}/></label>
      <label className="field wide"><span>Correo (opcional)</span><input name="email" type="email" maxLength={120} autoComplete="off" defaultValue={customer?.email}/></label>
    </div>
    <label className="check-field"><input type="checkbox" name="marketing" defaultChecked={customer ? customer.marketing : false}/>El cliente autoriza recibir promociones y novedades de D’Neyla por WhatsApp, mensaje o correo.</label>
    <p className="muted small-note">Pregúntale antes de marcar la casilla: solo los clientes que autorizan se incluyen en las campañas.</p>
    <div className="button-row"><button className="primary" disabled={busy}>{busy ? 'Guardando…' : customer ? 'Guardar cambios' : 'Registrar cliente'}</button>{!compact && <button type="button" className="secondary" onClick={() => onDone(null)}>Cancelar</button>}</div>
  </fieldset></form>;
}

type Filter = 'todos' | 'mes' | '30' | 'promo' | 'sincel';

export default function CustomersPanel({data, act, busy, role, sede, sedes}: {data: State; act: Act; busy: boolean; role: string; sede: string; sedes: {id: string; nombre: string}[]}) {
  const today = localToday();
  const customers = useMemo(() => data.customers ?? [], [data.customers]);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null), [query, setQuery] = useState(''), [filter, setFilter] = useState<Filter>('todos'), [page, setPage] = useState(0), [exporting, setExporting] = useState(false), [exportError, setExportError] = useState('');
  const purchases = useMemo(() => {
    const m = new Map<string, {n: number; total: number; last: string}>();
    const add = (name: string, date: string, total: number) => {const k = norm(name); const v = m.get(k) ?? {n: 0, total: 0, last: ''}; v.n++; v.total += total; if (date > v.last) v.last = date; m.set(k, v);};
    for (const s of data.sales) if (!s.voided) add(s.customer, s.date, s.total);
    for (const d of data.loggro?.documents ?? []) if (d.status !== 'Anulada') add(d.customer, d.date, d.total);
    return m;
  }, [data.sales, data.loggro]);
  const pending = useMemo(() => (role === 'administrativo' ? loggroCandidates(data) : {customers: [], skipped: 0}), [data, role]);
  const loggroNames = useMemo(() => new Map((data.loggroExtra?.customers ?? []).map(c => [c.id, c.name])), [data.loggroExtra]);
  // Compras por nombre: el de la base y, si vino de Loggro, también el nombre con que lo guardó Loggro.
  const purchasesOf = (c: Customer) => {
    const keys = new Set([norm(fullName(c)), ...(c.loggroId && loggroNames.has(c.loggroId) ? [norm(loggroNames.get(c.loggroId)!)] : [])]);
    let n = 0, total = 0;
    for (const k of keys) {const v = purchases.get(k); if (v) {n += v.n; total += v.total;}}
    return n ? {n, total} : null;
  };
  const month = today.slice(5, 7);
  const stats = {
    total: customers.length,
    promo: customers.filter(c => c.marketing).length,
    birthdays: customers.filter(c => c.birthDate && c.birthDate.slice(5, 7) === month).length,
    email: customers.filter(c => c.email).length,
    noPhone: customers.filter(c => !c.phone).length,
  };
  const q = norm(query);
  const rows = customers
    .filter(c => !q || norm(`${fullName(c)} ${c.phone} ${c.email}`).includes(q) || c.phone.includes(query.replace(/\D/g, '') || '§'))
    .filter(c => filter === 'todos' || (filter === 'promo' ? c.marketing : filter === 'sincel' ? !c.phone : filter === 'mes' ? c.birthDate.slice(5, 7) === month : (daysToBirthday(c.birthDate, today) ?? 999) <= 30))
    .sort((a, b) => filter === 'mes' || filter === '30' ? (daysToBirthday(a.birthDate, today) ?? 999) - (daysToBirthday(b.birthDate, today) ?? 999) : b.createdAt.localeCompare(a.createdAt));
  const size = 25, pages = Math.ceil(rows.length / size), shown = rows.slice(page * size, (page + 1) * size);

  const header = ['Nombre', 'Apellido', 'Tipo', 'Fecha de nacimiento', 'Celular', 'Celular WhatsApp', 'Correo', 'Autoriza promociones', 'Fecha de autorización', 'Sede', 'Origen', 'Registrado'];
  const row = (c: Customer, sedeName: string) => [c.firstName, c.lastName, c.company ? 'Empresa' : 'Persona', c.birthDate, c.phone, c.phone ? '57' + c.phone : '', c.email, c.marketing ? 'Sí' : 'No', c.consentAt ? localDate(c.consentAt) : '', sedeName, c.origin === 'loggro' ? 'Loggro' : 'POS', localDate(c.createdAt)];
  const sedeName = sedes.find(s => s.id === sede)?.nombre ?? sede;
  function exportThis() {
    download(`Dneyla_clientes_${sede}_${today}.csv`, [header, ...rows.map(c => row(c, sedeName))]);
  }
  async function exportAll() {
    setExporting(true); setExportError('');
    try {
      const out: (string | number)[][] = [header];
      for (const s of sedes) {
        const r = await fetch(`/api/pos?sede=${encodeURIComponent(s.id)}`, {cache: 'no-store'});
        const b = await r.json() as {state?: State; error?: string};
        if (!r.ok || !b.state) throw new Error(b.error || `No se pudo leer ${s.nombre}.`);
        for (const c of b.state.customers ?? []) out.push(row(c, s.nombre));
      }
      download(`Dneyla_clientes_todas_las_sedes_${today}.csv`, out);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'No se pudo exportar.');
    } finally {setExporting(false);}
  }

  return <div className="customers-view">
    <div className="section-title"><div><h2>Base de clientes</h2><p className="muted">Nombre, celular, correo y cumpleaños de quienes quieren recibir promociones de D’Neyla.</p></div>
      <div className="button-row"><button className="primary" onClick={() => setEditing(editing === 'new' ? null : 'new')}><UserPlus size={16}/>Nuevo cliente</button></div></div>
    <div className="customer-stats">{[['Clientes registrados', stats.total], ['Autorizan promociones', stats.promo], ['Cumplen años este mes', stats.birthdays], ['Con correo', stats.email]].map(([l, v]) => <div className="panel" key={l}><span>{l}</span><strong>{v}</strong></div>)}</div>
    {pending.customers.length > 0 && <section className="panel loggro-customers"><div><strong>{pending.customers.length} clientes de Loggro tienen celular o correo</strong><p className="muted">Pásalos a esta base para tenerlos en las campañas. Entran sin autorización para promociones: márcala cuando el cliente la confirme. {pending.customers.filter(c => c.company).length > 0 && `${pending.customers.filter(c => c.company).length} son empresas y entran con su razón social, sin apellido. `}{pending.skipped > 0 && `${pending.skipped} sin celular ni correo se quedan solo en el histórico de Administración.`}</p></div><button className="primary" disabled={busy} onClick={() => act({type: 'customer-import-loggro'}, 'Clientes de Loggro agregados a la base.')}>Agregar a la base</button></section>}
    {editing && <section className="panel customer-editor"><div className="panel-heading"><h2>{editing === 'new' ? 'Nuevo cliente' : `Editar · ${fullName(editing)}`}</h2></div>
      <CustomerForm key={editing === 'new' ? 'new' : editing.id} customer={editing === 'new' ? undefined : editing} act={act} busy={busy} onDone={() => setEditing(null)}/></section>}
    <section className="panel customers-table">
      <div className="toolbar">
        <label className="search"><Search size={17}/><input aria-label="Buscar cliente" placeholder="Nombre, celular o correo…" value={query} onChange={e => {setQuery(e.target.value); setPage(0);}}/></label>
        <select aria-label="Filtrar clientes" value={filter} onChange={e => {setFilter(e.target.value as Filter); setPage(0);}}>
          <option value="todos">Todos</option>{stats.noPhone > 0 && <option value="sincel">Falta celular ({stats.noPhone})</option>}<option value="mes">Cumplen años este mes</option><option value="30">Cumpleaños en los próximos 30 días</option><option value="promo">Autorizan promociones</option>
        </select>
        <span className="muted">{rows.length} {rows.length === 1 ? 'cliente' : 'clientes'}</span>
        <button className="secondary" disabled={!rows.length} onClick={exportThis}><Download size={16}/>Exportar</button>
        {role === 'administrativo' && sedes.length > 1 && <button className="secondary" disabled={exporting} onClick={exportAll}><Download size={16}/>{exporting ? 'Exportando…' : 'Exportar todas las sedes'}</button>}
      </div>
      {exportError && <p className="form-error" role="alert">{exportError}</p>}
      <div className="table-wrap"><table><thead><tr><th>Cliente</th><th>Celular</th><th>Correo</th><th>Cumpleaños</th><th>Compras</th><th>Promociones</th><th></th></tr></thead><tbody>
        {shown.map(c => {
          const d = daysToBirthday(c.birthDate, today), a = age(c.birthDate, today), p = purchasesOf(c);
          return <tr key={c.id}>
            <td><strong>{fullName(c)}</strong>{c.company && <span className="tag">Empresa</span>}<small>{c.origin === 'loggro' ? `De Loggro · cliente desde ${shortDate(c.createdAt)}` : `Desde ${shortDate(c.createdAt)}${c.createdBy ? ` · ${c.createdBy}` : ''}`}</small></td>
            <td>{c.phone ? <a className="wa-link" href={`https://wa.me/57${c.phone}`} target="_blank" rel="noreferrer"><MessageCircle size={14}/>{formatPhone(c.phone)}</a> : <span className="missing">Falta celular</span>}</td>
            <td>{c.email || <span className="muted">—</span>}</td>
            <td>{c.birthDate ? <><span className={d !== null && d <= 7 ? 'birthday-soon' : ''}>{d === 0 && <Cake size={14}/>}{birthday(c.birthDate)}</span><small>{a} años{d === 0 ? ' · ¡hoy!' : d !== null && d <= 30 ? ` · en ${d} ${d === 1 ? 'día' : 'días'}` : ''}</small></> : <span className="muted">—</span>}</td>
            <td>{p ? <><strong>{money(p.total)}</strong><small>{p.n} {p.n === 1 ? 'compra' : 'compras'}</small></> : <span className="muted">—</span>}</td>
            <td>{c.marketing ? <span className="tag ok">Sí</span> : <span className="tag">No</span>}</td>
            <td><button className="secondary" onClick={() => setEditing(c)}>Editar</button></td>
          </tr>;
        })}
      </tbody></table>
        {!shown.length && <div className="empty"><UserPlus size={24}/><p>{customers.length ? 'No hay clientes con ese filtro.' : 'Aún no hay clientes registrados. Usa «Nuevo cliente» aquí o el botón + junto al cliente al vender.'}</p></div>}
      </div>
      {pages > 1 && <div className="pagination"><button className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button><span>Página {page + 1} de {pages}</span><button className="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</button></div>}
      <p className="muted small-note">Las compras se cuentan por el nombre del cliente en las ventas{data.loggro ? ' del POS y del histórico de Loggro' : ' del POS'}. Al vender, escoge el cliente de la lista para que sus compras queden asociadas.</p>
    </section>
  </div>;
}
