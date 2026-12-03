import {z} from 'zod';
import type {Command, State} from './pos';

// Directorio de proveedores de cada sede. Arranca con los proveedores copiados de Loggro y con
// los terceros que ya aparecen en Compras; el comercial y el administrativo lo pueden ampliar.
export type Supplier = {id: string; name: string; tradeName: string; document: string; email: string; phone: string; address: string; notes: string; active: boolean; origin?: 'loggro' | 'compras'; updatedAt: string};

export const supplierKey = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const docKey = (s: string) => s.replace(/[^0-9a-z]/gi, '').toLowerCase();
const generic = (name: string) => !name.trim() || name.startsWith('Sin proveedor');

function seed(s: State): Supplier[] {
  const list: Supplier[] = [];
  const seen = new Set<string>();
  for (const x of s.loggroExtra?.suppliers ?? []) {
    seen.add(supplierKey(x.name));
    list.push({id: x.id, name: x.name, tradeName: x.tradeName, document: x.document, email: x.email, phone: x.phone, address: x.address, notes: '', active: true, origin: 'loggro', updatedAt: s.loggroExtra?.capturedAt ?? ''});
  }
  for (const p of s.purchases ?? []) {
    if (p.cancelledAt || generic(p.vendor) || seen.has(supplierKey(p.vendor))) continue;
    seen.add(supplierKey(p.vendor));
    list.push({id: `compra-${supplierKey(p.vendor).replace(/ /g, '-')}`, name: p.vendor.trim(), tradeName: '', document: p.taxId, email: '', phone: '', address: '', notes: '', active: true, origin: 'compras', updatedAt: p.receivedAt});
  }
  return list;
}

/** Proveedores de la sede, ordenados por nombre (los inactivos al final). */
export function supplierDirectory(s: State): Supplier[] {
  return [...(s.suppliers ?? seed(s))].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es'));
}

const opt = (max: number) => z.string().trim().max(max).default('');
const schema = z.object({
  id: z.string().max(120).optional(),
  name: z.string().trim().min(2, 'Escribe el nombre del proveedor.').max(120),
  tradeName: opt(120), document: opt(40), phone: opt(60), address: opt(200), notes: opt(300),
  email: z.string().trim().max(200).refine(v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Correo inválido.').default(''),
  active: z.boolean().default(true),
});

export function supplierCommand(s: State, c: Command, now: string): string {
  const v = schema.parse(c);
  const list = (s.suppliers ??= seed(s));
  const current = v.id ? list.find(x => x.id === v.id) : undefined;
  if (v.id && !current) throw new Error('Proveedor no encontrado.');
  if (list.some(x => x !== current && supplierKey(x.name) === supplierKey(v.name))) throw new Error(`Ya existe el proveedor «${v.name}».`);
  if (v.document && list.some(x => x !== current && x.document && docKey(x.document) === docKey(v.document))) throw new Error('Ese NIT ya está registrado para otro proveedor.');
  const {id: _id, ...fields} = v;
  void _id;
  if (current) Object.assign(current, fields, {updatedAt: now});
  else list.push({id: crypto.randomUUID(), ...fields, updatedAt: now});
  const saved = current ?? list[list.length - 1];
  s.audit.unshift({id: crypto.randomUUID(), date: now, actor: String(c.actor || ''), action: current ? 'Proveedor actualizado' : 'Proveedor creado', detail: `${saved.name}${saved.document ? ` · NIT ${saved.document}` : ''}${saved.active ? '' : ' · inactivo'}`});
  return saved.id;
}

/** Al registrar una compra con un proveedor nuevo, queda en el directorio (sin tocar los existentes). */
export function rememberSupplier(s: State, name: string, document: string, now: string) {
  if (generic(name)) return;
  const list = (s.suppliers ??= seed(s));
  const found = list.find(x => supplierKey(x.name) === supplierKey(name));
  if (found) { if (!found.document && document) found.document = document; return; }
  list.push({id: crypto.randomUUID(), name: name.trim(), tradeName: '', document, email: '', phone: '', address: '', notes: '', active: true, origin: 'compras', updatedAt: now});
}

/** Copia de Loggro: completa o actualiza el directorio sin borrar lo registrado en el POS. */
export function mergeLoggroSuppliers(s: State, incoming: {id: string; name: string; tradeName: string; document: string; email: string; phone: string; address: string}[], now: string) {
  const list = (s.suppliers ??= seed(s));
  for (const x of incoming) {
    const found = list.find(y => supplierKey(y.name) === supplierKey(x.name));
    if (!found) { list.push({id: x.id, name: x.name, tradeName: x.tradeName, document: x.document, email: x.email, phone: x.phone, address: x.address, notes: '', active: true, origin: 'loggro', updatedAt: now}); continue; }
    for (const k of ['tradeName', 'document', 'email', 'phone', 'address'] as const) if (!found[k] && x[k]) found[k] = x[k];
  }
}
