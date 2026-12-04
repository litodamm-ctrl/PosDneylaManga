import {z} from 'zod';
import type {Command, State} from './pos';

// Base de clientes de cada sede para campañas: nombre, apellido, fecha de nacimiento, celular y correo,
// con la autorización del cliente para recibir promociones.

export type Customer = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string; // YYYY-MM-DD o ''
  phone: string; // celular colombiano de 10 dígitos
  email: string;
  marketing: boolean; // autorizó recibir promociones
  consentAt?: string; // cuándo se registró la autorización
  createdAt: string;
  createdBy: string;
  updatedAt: string;
};

export const fullName = (c: Pick<Customer, 'firstName' | 'lastName'>) => `${c.firstName} ${c.lastName}`.replace(/\s+/g, ' ').trim();

/** Deja solo los dígitos y quita el indicativo +57. */
export function normalizePhone(raw: string) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('57')) d = d.slice(2);
  return d;
}
export const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p);

const name = (label: string) => z.string().trim().min(1, `Escribe el ${label}.`).max(60, `El ${label} es muy largo.`).transform(v => v.replace(/\s+/g, ' '));
const realDay = (v: string) => {const t = Date.parse(v + 'T12:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;};

export function customerCommand(s: State, c: Command, now: string): string {
  const today = new Date(Date.parse(now) - 5 * 3600e3).toISOString().slice(0, 10);
  const v = z.object({
    id: z.string().max(80).optional(),
    firstName: name('nombre'),
    lastName: name('apellido'),
    birthDate: z.string().trim().default('').refine(b => b === '' || (/^\d{4}-\d{2}-\d{2}$/.test(b) && realDay(b) && b >= '1900-01-01' && b <= today), 'Revisa la fecha de nacimiento.'),
    phone: z.string().transform(normalizePhone).refine(p => /^3\d{9}$/.test(p), 'El celular debe tener 10 dígitos y empezar por 3.'),
    email: z.string().trim().toLowerCase().max(120).default('').refine(e => e === '' || z.string().email().safeParse(e).success, 'Revisa el correo.'),
    marketing: z.boolean().default(false),
  }).parse(c);
  const all = s.customers ??= [];
  const actor = String(c.actor || '');
  const others = all.filter(x => x.id !== v.id);
  const samePhone = others.find(x => x.phone === v.phone);
  if (samePhone) throw Error(`Ese celular ya está registrado a nombre de ${fullName(samePhone)}.`);
  const sameEmail = v.email && others.find(x => x.email === v.email);
  if (sameEmail) throw Error(`Ese correo ya está registrado a nombre de ${fullName(sameEmail)}.`);
  let entity: Customer;
  if (v.id) {
    const found = all.find(x => x.id === v.id);
    if (!found) throw Error('Cliente no encontrado.');
    const consentAt = v.marketing ? (found.marketing ? found.consentAt : now) : undefined;
    Object.assign(found, {firstName: v.firstName, lastName: v.lastName, birthDate: v.birthDate, phone: v.phone, email: v.email, marketing: v.marketing, consentAt, updatedAt: now});
    entity = found;
  } else {
    entity = {id: crypto.randomUUID(), firstName: v.firstName, lastName: v.lastName, birthDate: v.birthDate, phone: v.phone, email: v.email, marketing: v.marketing, consentAt: v.marketing ? now : undefined, createdAt: now, createdBy: actor, updatedAt: now};
    all.unshift(entity);
  }
  s.audit.unshift({id: crypto.randomUUID(), date: now, actor, action: v.id ? 'Cliente actualizado' : 'Cliente registrado', detail: `${fullName(entity)} · celular terminado en ${entity.phone.slice(-4)}${entity.marketing ? ' · autoriza promociones' : ''}`});
  return entity.id;
}

/** Días que faltan para el próximo cumpleaños (0 = hoy). */
export function daysToBirthday(birthDate: string, today: string) {
  if (!birthDate) return null;
  const [y] = today.split('-').map(Number);
  const md = birthDate.slice(5);
  const at = (year: number) => {
    // 29 de febrero se celebra el 28 en años no bisiestos.
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return Date.parse(`${year}-${md === '02-29' && !leap ? '02-28' : md}T00:00:00Z`);
  };
  const t = Date.parse(today + 'T00:00:00Z');
  let next = at(y);
  if (next < t) next = at(y + 1);
  return Math.round((next - t) / 864e5);
}

export function age(birthDate: string, today: string) {
  if (!birthDate) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}
