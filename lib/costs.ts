import type {State} from './pos';
import {PORTIONS_PER_CAKE} from './stock-moves';
// Misma normalización de nombres que la importación de Loggro (lib/loggro-extra.ts).
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/·/g, ' ').replace(/\blibras?\b/g, 'lb').replace(/\s+/g, ' ').trim();

// Costo de venta a partir de las compras: costo promedio ponderado de todo lo comprado de ese
// producto hasta el día de la venta (compras del POS y compras históricas de Loggro, sin anuladas).
// Si la venta es anterior a la primera compra registrada se usa el costo de esa primera compra.
// Las porciones no se compran: salen de una torta a la que se le da salida y se corta. Su costo es el
// costo de esa torta (según compras) dividido entre las porciones que entraron, tomado de los ajustes
// de inventario de Loggro (salida de la torta y entrada de porciones con pocos minutos de diferencia).
// Si el producto nunca aparece en compras ni en porciones, se usa el costo del catálogo (si tiene).

export type CostSource = 'compras' | 'porciones' | 'catalogo';
export type Portioning = {date: string; portion: string; portions: number; cake: string; cakeCost: number};
const PORTION = /porci/i;
const WINDOW_MS = 15 * 60 * 1000;
const localDay = (iso: string) => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10);
export type UnitCost = {unit: number; source: CostSource};
type Point = {day: string; qty: number; cost: number; cumQty: number; cumCost: number};

export type CostIndex = (line: {productId?: string | null; name: string}, day: string) => UnitCost | null;

export function costIndex(state: State): CostIndex {
  const byKey = new Map<string, Point[]>();
  const names = new Map(state.products.map(p => [p.id, normalize(p.name)]));
  const catalog = new Map<string, number>();
  for (const p of state.products) if ((p.cost ?? 0) > 0) {catalog.set('id:' + p.id, p.cost!); catalog.set('n:' + normalize(p.name), p.cost!);}

  const push = (key: string, day: string, qty: number, cost: number) => {
    const list = byKey.get(key) ?? [];
    list.push({day, qty, cost, cumQty: 0, cumCost: 0});
    byKey.set(key, list);
  };
  for (const p of state.purchases ?? []) {
    if (p.cancelledAt) continue;
    for (const l of p.lines) {
      if (!(l.qty > 0) || !(l.unitCost > 0)) continue;
      const name = normalize(l.name || (l.productId ? names.get(l.productId) ?? '' : ''));
      if (l.productId) push('id:' + l.productId, p.date, l.qty, l.unitCost);
      if (name) push('n:' + name, p.date, l.qty, l.unitCost);
    }
  }
  for (const list of byKey.values()) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    let q = 0, c = 0;
    for (const x of list) {q += x.qty; c += x.qty * x.cost; x.cumQty = q; x.cumCost = c;}
  }

  const average = (map: Map<string, Point[]>, key: string, day: string) => {
    const list = map.get(key);
    if (!list?.length) return null;
    let lo = 0, hi = list.length - 1, found = -1;
    while (lo <= hi) {const mid = (lo + hi) >> 1; if (list[mid].day <= day) {found = mid; lo = mid + 1;} else hi = mid - 1;}
    if (found < 0) {
      // Venta anterior a la primera compra: costo promedio del primer día con compras.
      const first = list.filter(x => x.day === list[0].day);
      return first.reduce((n, x) => n + x.qty * x.cost, 0) / first.reduce((n, x) => n + x.qty, 0);
    }
    return list[found].cumCost / list[found].cumQty;
  };

  const keysOf = (line: {productId?: string | null; name: string}) => {
    const keys: string[] = [];
    if (line.productId) keys.push('id:' + line.productId);
    keys.push('n:' + normalize(line.name));
    if (line.productId && names.has(line.productId)) keys.push('n:' + names.get(line.productId));
    return keys;
  };
  const purchaseCost = (line: {productId?: string | null; name: string}, day: string) => {
    for (const k of keysOf(line)) {const unit = average(byKey, k, day); if (unit !== null) return unit;}
    return null;
  };

  // Porcionado: costo de cada lote de porciones = costo de la torta ese día ÷ porciones que entraron.
  const portions = new Map<string, Point[]>();
  const done = portionings(state, purchaseCost);
  for (const p of done) {
    const list = portions.get('n:' + normalize(p.portion)) ?? [];
    list.push({day: localDay(p.date), qty: p.portions, cost: p.cakeCost / p.portions, cumQty: 0, cumCost: 0});
    portions.set('n:' + normalize(p.portion), list);
  }
  for (const list of portions.values()) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    let q = 0, c = 0;
    for (const x of list) {q += x.qty; c += x.qty * x.cost; x.cumQty = q; x.cumCost = c;}
  }

  return (line, day) => {
    const keys = keysOf(line);
    const bought = purchaseCost(line, day);
    if (bought !== null) return {unit: bought, source: 'compras'};
    for (const k of keys) {const unit = average(portions, k, day); if (unit !== null) return {unit, source: 'porciones'};}
    for (const k of keys) {const unit = catalog.get(k); if (unit) return {unit, source: 'catalogo'};}
    return null;
  };
}

/**
 * Empareja en los movimientos de Loggro cada entrada de porciones («Entrada - Ajuste» de un producto
 * «porción») con la salida de torta («Salida - Ajuste») más cercana dentro de 15 minutos, prefiriendo
 * la que ocurrió antes; cada salida se usa una sola vez. Solo cuenta si la torta tiene costo de compras.
 */
export function portionings(state: State, cakeCost: (line: {name: string; productId?: string | null}, day: string) => number | null): Portioning[] {
  const moves = state.loggroExtra?.movements ?? [];
  const entries = moves.filter(m => m.type === 'Entrada - Ajuste' && PORTION.test(m.item) && m.qty > 0).sort((a, b) => a.date.localeCompare(b.date));
  const exits = moves.filter(m => m.type === 'Salida - Ajuste' && !PORTION.test(m.item) && Math.abs(m.qty) > 0).map(m => ({m, t: Date.parse(m.date), used: false}));
  const out: Portioning[] = [];
  // Porcionados hechos en el POS: la salida de la torta y la entrada de porciones van en el mismo movimiento.
  for (const m of state.stockMoves ?? []) {
    if (m.kind !== 'porcionado') continue;
    const cake = m.lines.find(l => l.qty < 0), portion = m.lines.find(l => l.qty > 0);
    if (!cake || !portion) continue;
    const unit = cakeCost({name: cake.name, productId: cake.productId}, localDay(m.date));
    if (unit === null) continue;
    out.push({date: m.date, portion: portion.name, portions: -cake.qty * PORTIONS_PER_CAKE, cake: cake.name, cakeCost: unit * -cake.qty});
  }
  for (const e of entries) {
    const t = Date.parse(e.date);
    const near = exits.filter(x => !x.used && Math.abs(x.t - t) <= WINDOW_MS)
      .sort((a, b) => Number(a.t > t) - Number(b.t > t) || Math.abs(a.t - t) - Math.abs(b.t - t));
    const hit = near[0];
    if (!hit) continue;
    hit.used = true;
    const cakes = Math.abs(hit.m.qty);
    const unit = cakeCost({name: hit.m.item}, localDay(hit.m.date));
    if (unit === null) continue;
    // Cada torta da 8 porciones, aunque en Loggro a veces se registraron otras cantidades.
    out.push({date: e.date, portion: e.item, portions: cakes * PORTIONS_PER_CAKE, cake: hit.m.item, cakeCost: unit * cakes});
  }
  return out;
}
