import {z} from 'zod';
import type {Command, State} from './pos';

// Salidas e ingresos manuales de inventario desde el POS (tortas dañadas, porcionado, consumo,
// traslados…), siempre con un comentario que explique el movimiento.

export const OUT_REASONS = ['Producto dañado o vencido', 'Consumo interno o degustación', 'Traslado a otra sede', 'Otro'] as const;
export const IN_REASONS = ['Producción propia', 'Traslado desde otra sede', 'Devolución de cliente', 'Ajuste por conteo', 'Otro'] as const;
export const DAMAGE = 'Producto dañado o vencido';
/** Cada torta se corta siempre en 8 porciones (indicación de David, 5 dic 2026). */
export const PORTIONS_PER_CAKE = 8;

export type StockMoveLine = {productId: string; code: string; name: string; qty: number; before: number; after: number};
export type StockMove = {
  id: string;
  date: string;
  actor: string;
  kind: 'salida' | 'ingreso' | 'porcionado';
  reason: string;
  comment: string;
  lines: StockMoveLine[]; // qty con signo: negativa sale, positiva entra
};

const qty = z.number().int().min(1, 'La cantidad debe ser al menos 1.').max(10000, 'Cantidad muy alta.');
const comment = z.string().trim().min(5, 'Escribe un comentario que explique el movimiento (mínimo 5 letras).').max(300, 'El comentario es muy largo.').transform(v => v.replace(/\s+/g, ' '));

export function stockMoveCommand(s: State, c: Command, now: string) {
  const kind = z.enum(['salida', 'ingreso', 'porcionado']).parse(c.kind);
  const note = comment.parse(c.comment);
  const actor = String(c.actor || '');
  const product = (id: unknown, label: string) => {
    const p = s.products.find(p => p.id === id && p.active);
    if (!p) throw Error(`Escoge ${label}.`);
    return p;
  };
  const lines: StockMoveLine[] = [];
  const apply = (p: State['products'][number], delta: number) => {
    const after = p.stock + delta;
    if (!Number.isSafeInteger(after) || Math.abs(after) > 100000) throw Error(`Saldo fuera del límite: ${p.name}`);
    lines.push({productId: p.id, code: p.code, name: p.name, qty: delta, before: p.stock, after});
    p.stock = after;
    if (delta > 0) p.lastInventoryEntry = now;
  };
  let reason: string;
  if (kind === 'porcionado') {
    const cake = product(c.productId, 'la torta que se porciona');
    const portion = product(c.portionProductId, 'el producto de las porciones');
    if (cake.id === portion.id) throw Error('La torta y las porciones deben ser productos distintos.');
    const cakes = qty.parse(c.qty), portions = cakes * PORTIONS_PER_CAKE;
    reason = `Torta porcionada en ${portions} ${portions === 1 ? 'porción' : 'porciones'}`;
    apply(cake, -cakes);
    apply(portion, portions);
  } else {
    reason = z.enum(kind === 'salida' ? OUT_REASONS : IN_REASONS, {errorMap: () => ({message: 'Escoge el motivo.'})}).parse(c.reason);
    apply(product(c.productId, 'el producto'), kind === 'salida' ? -qty.parse(c.qty) : qty.parse(c.qty));
  }
  const move: StockMove = {id: crypto.randomUUID(), date: now, actor, kind, reason, comment: note, lines};
  (s.stockMoves ??= []).unshift(move);
  const label = {salida: 'Salida de inventario', ingreso: 'Ingreso de inventario', porcionado: 'Torta porcionada'}[kind];
  s.audit.unshift({id: crypto.randomUUID(), date: now, actor, action: label, detail: `${lines.map(l => `${l.code} ${l.qty > 0 ? '+' : ''}${l.qty} (${l.before} → ${l.after})`).join(' · ')} · ${reason} · ${note}`});
  return move.id;
}
