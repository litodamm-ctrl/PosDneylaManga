'use client';
import {useMemo, useState, type FormEvent} from 'react';
import {ArrowDownToLine, ArrowUpFromLine, Scissors} from 'lucide-react';
import type {Command, State} from '../lib/pos';
import {IN_REASONS, OUT_REASONS, type StockMove} from '../lib/stock-moves';

type Act = (c: Command, m: string) => Promise<unknown>;
type Kind = StockMove['kind'];
type Product = State['products'][number];
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const label = (p: Product) => `${p.name} · ${p.code}`;
const KINDS: {id: Kind; name: string; icon: typeof Scissors}[] = [
  {id: 'salida', name: 'Dar salida', icon: ArrowUpFromLine},
  {id: 'ingreso', name: 'Dar ingreso', icon: ArrowDownToLine},
  {id: 'porcionado', name: 'Porcionar torta', icon: Scissors},
];

/** Campo para escoger un producto escribiendo su nombre o código. */
function ProductPick({products, value, onChange, name, title, filter}: {products: Product[]; value: string; onChange: (id: string) => void; name: string; title: string; filter?: (p: Product) => boolean}) {
  const list = filter ? products.filter(filter) : products;
  const current = products.find(p => p.id === value);
  const [text, setText] = useState(current ? label(current) : '');
  return <label className="field wide"><span>{title}</span>
    <input list={`${name}-options`} value={text} required autoComplete="off" placeholder="Escribe el nombre o el código…" onChange={e => {
      setText(e.target.value);
      const hit = products.find(p => label(p) === e.target.value) ?? products.find(p => norm(p.code) === norm(e.target.value.trim()));
      onChange(hit?.id ?? '');
    }}/>
    <datalist id={`${name}-options`}>{list.map(p => <option key={p.id} value={label(p)}>{`Existencias: ${p.stock}`}</option>)}</datalist>
    {current ? <small className="muted">Existencias actuales: <b>{current.stock}</b></small> : text ? <small className="form-error">Escoge un producto de la lista.</small> : null}
  </label>;
}

export function StockMoveForm({data, act, busy, onDone, initial = 'salida'}: {data: State; act: Act; busy: boolean; onDone: () => void; initial?: Kind}) {
  const products = useMemo(() => data.products.filter(p => p.active).sort((a, b) => a.name.localeCompare(b.name, 'es')), [data.products]);
  const [kind, setKind] = useState<Kind>(initial);
  const [productId, setProductId] = useState(''), [portionId, setPortionId] = useState('');
  const [qty, setQty] = useState(1), [portions, setPortions] = useState(8);
  const [reason, setReason] = useState(''), [comment, setComment] = useState('');
  const product = products.find(p => p.id === productId), portion = products.find(p => p.id === portionId);
  const reasons = kind === 'salida' ? OUT_REASONS : IN_REASONS;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!product || (kind === 'porcionado' && !portion)) return;
    const ok = await act({type: 'stock-move', kind, productId, qty, reason, comment, portionProductId: portionId, portions},
      kind === 'porcionado' ? 'Torta porcionada.' : kind === 'salida' ? 'Salida registrada.' : 'Ingreso registrado.');
    if (ok) onDone();
  }
  const preview = kind === 'porcionado'
    ? product && portion ? [`${product.name}: ${product.stock} → ${product.stock - qty}`, `${portion.name}: ${portion.stock} → ${portion.stock + portions}`] : []
    : product ? [`${product.name}: ${product.stock} → ${product.stock + (kind === 'salida' ? -qty : qty)}`] : [];
  return <form className="stock-move-form" onSubmit={save}><fieldset disabled={busy}>
    <div className="segmented" role="tablist">{KINDS.map(k => <button type="button" role="tab" aria-selected={kind === k.id} key={k.id} className={kind === k.id ? 'active' : ''} onClick={() => {setKind(k.id); setReason('');}}><k.icon size={16}/>{k.name}</button>)}</div>
    <div className="form-grid">
      <ProductPick key={kind + '-p'} name={`move-${kind}`} products={products} value={productId} onChange={setProductId} title={kind === 'porcionado' ? 'Torta que se porciona' : 'Producto'} filter={kind === 'porcionado' ? p => !/porci/i.test(p.name) : undefined}/>
      <label className="field"><span>{kind === 'porcionado' ? 'Tortas' : 'Cantidad'}</span><input type="number" min={1} max={10000} required value={qty} onChange={e => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}/></label>
      {kind === 'porcionado'
        ? <label className="field"><span>Porciones que salen</span><input type="number" min={1} max={10000} required value={portions} onChange={e => setPortions(Math.max(1, Math.floor(Number(e.target.value) || 1)))}/></label>
        : <label className="field"><span>Motivo</span><select required value={reason} onChange={e => setReason(e.target.value)}><option value="">Escoge…</option>{reasons.map(r => <option key={r}>{r}</option>)}</select></label>}
      {kind === 'porcionado' && <ProductPick key="portion" name="move-portion" products={products} value={portionId} onChange={setPortionId} title="Producto de las porciones" filter={p => /porci/i.test(p.name)}/>}
      <label className="field wide"><span>Comentario (obligatorio)</span><textarea required minLength={5} maxLength={300} rows={2} value={comment} onChange={e => setComment(e.target.value)} placeholder={kind === 'salida' ? 'Ej.: se cayó al sacarla de la vitrina; se botó.' : kind === 'ingreso' ? 'Ej.: llegaron de producción en la mañana.' : 'Ej.: torta de 1 Lb para vender por porciones en vitrina.'}/></label>
    </div>
    {preview.length > 0 && <div className="move-preview">{preview.map(t => <span key={t}>{t}</span>)}</div>}
    <button className="primary" disabled={busy || !product || (kind === 'porcionado' && !portion)}>{busy ? 'Guardando…' : kind === 'porcionado' ? 'Porcionar' : kind === 'salida' ? 'Registrar salida' : 'Registrar ingreso'}</button>
  </fieldset></form>;
}

const fmt = (iso: string) => new Date(iso).toLocaleString('es-CO', {timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'});

export function StockMovesList({data, onNew}: {data: State; onNew?: (k: Kind) => void}) {
  const [filter, setFilter] = useState<'todos' | Kind>('todos');
  const moves = (data.stockMoves ?? []).filter(m => filter === 'todos' || m.kind === filter);
  return <section className="panel stock-moves">
    <div className="panel-heading"><div><h2>Salidas, ingresos y porcionado</h2><p className="muted">Movimientos manuales de inventario hechos en el POS, con su comentario.</p></div>
      <div className="button-row">{onNew && KINDS.map(k => <button key={k.id} className="secondary" onClick={() => onNew(k.id)}><k.icon size={15}/>{k.name}</button>)}</div></div>
    <div className="toolbar"><select aria-label="Filtrar movimientos" value={filter} onChange={e => setFilter(e.target.value as 'todos' | Kind)}><option value="todos">Todos</option><option value="salida">Salidas</option><option value="ingreso">Ingresos</option><option value="porcionado">Porcionado</option></select><span className="muted">{moves.length} movimientos</span></div>
    <div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Movimiento</th><th>Productos</th><th>Comentario</th><th>Usuario</th></tr></thead><tbody>
      {moves.slice(0, 60).map(m => <tr key={m.id}>
        <td>{fmt(m.date)}</td>
        <td><span className={`tag move-${m.kind}`}>{m.kind === 'salida' ? 'Salida' : m.kind === 'ingreso' ? 'Ingreso' : 'Porcionado'}</span><small>{m.reason}</small></td>
        <td>{m.lines.map(l => <div key={l.productId}><strong>{l.qty > 0 ? '+' : ''}{l.qty}</strong> {l.name}<small>{l.before} → {l.after}</small></div>)}</td>
        <td>{m.comment}</td>
        <td>{m.actor}</td>
      </tr>)}
    </tbody></table>{!moves.length && <p className="empty">Aún no hay movimientos. Usa «Dar salida» cuando una torta se dañe y «Porcionar torta» cuando se corte para vender por porciones.</p>}</div>
  </section>;
}
