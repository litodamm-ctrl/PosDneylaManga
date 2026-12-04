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
  company?: boolean; // empresa: el nombre es la razón social y no lleva apellido
  origin?: 'loggro';
  loggroId?: string;
};

export const fullName = (c: Pick<Customer, 'firstName' | 'lastName'>) => `${c.firstName} ${c.lastName}`.replace(/\s+/g, ' ').trim();

/** Deja solo los dígitos y quita el indicativo +57. */
export function normalizePhone(raw: string) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('57')) d = d.slice(2);
  return d;
}
export const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p);

const name = (label: string) => z.string().trim().min(1, `Escribe el ${label}.`).max(120, `El ${label} es muy largo.`).transform(v => v.replace(/\s+/g, ' '));
const realDay = (v: string) => {const t = Date.parse(v + 'T12:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;};

export function customerCommand(s: State, c: Command, now: string): string {
  const today = new Date(Date.parse(now) - 5 * 3600e3).toISOString().slice(0, 10);
  const v = z.object({
    id: z.string().max(80).optional(),
    firstName: name('nombre'),
    lastName: z.string().trim().max(60, 'El apellido es muy largo.').default('').transform(v => v.replace(/\s+/g, ' ')),
    birthDate: z.string().trim().default('').refine(b => b === '' || (/^\d{4}-\d{2}-\d{2}$/.test(b) && realDay(b) && b >= '1900-01-01' && b <= today), 'Revisa la fecha de nacimiento.'),
    phone: z.string().transform(normalizePhone).refine(p => /^3\d{9}$/.test(p), 'El celular debe tener 10 dígitos y empezar por 3.'),
    email: z.string().trim().toLowerCase().max(120).default('').refine(e => e === '' || z.string().email().safeParse(e).success, 'Revisa el correo.'),
    marketing: z.boolean().default(false),
  }).parse(c);
  const all = s.customers ??= [];
  const actor = String(c.actor || '');
  const company = v.id ? !!all.find(x => x.id === v.id)?.company : false;
  if (!company && !v.lastName) throw Error('Escribe el apellido.');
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

const BUSINESS = /\b(s\.?\s?a\.?\s?s\.?|ltda\.?|s\.\s?a\.?|e\.\s?u\.?|sas|sa|cia|compa[nñ][ií]a|seguros|inmobiliaria|constructora|cl[ií]nica|universidad|instituto|agencia|droguer[ií]a|fundaci[oó]n|colegio|corporaci[oó]n|asociaci[oó]n|grupo|group|inversiones|distribuidora|comercial|comercializadora|eventos|hotel|restaurante|cooperativa)\b/i;
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);
const titleWord = (w: string) => (w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);

/**
 * Separa nombres y apellidos de una persona. «de», «del», «la»… se pegan a la palabra siguiente
 * («de la Hoz» cuenta como un apellido). Con 3 o más partes y `apellidosPrimero` (como los guarda
 * Loggro para la facturación: «Cano Restrepo Valentin»), las dos primeras son los apellidos; si no,
 * con 4 o más las dos primeras son los nombres y con 3, la primera. Con 2: nombre y apellido.
 */
export function splitName(raw: string, apellidosPrimero = false) {
  const words = raw.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const parts: string[] = [];
  let prefix: string[] = [];
  for (const w of words) {
    if (PARTICLES.has(w.toLowerCase())) {prefix.push(w.toLowerCase()); continue;}
    parts.push([...prefix, titleWord(w)].join(' '));
    prefix = [];
  }
  if (prefix.length) parts.push(prefix.join(' '));
  if (parts.length <= 1) return {firstName: parts[0] ?? '', lastName: ''};
  if (parts.length === 2) return {firstName: parts[0], lastName: parts[1]};
  if (apellidosPrimero) return {firstName: parts.slice(2).join(' '), lastName: parts.slice(0, 2).join(' ')};
  const k = parts.length >= 4 ? 2 : 1;
  return {firstName: parts.slice(0, k).join(' '), lastName: parts.slice(k).join(' ')};
}

/**
 * Clientes de Loggro que pueden pasar a la base: los que tienen celular o correo real. Entran sin
 * autorización para promociones (no la registraron en Loggro). No repite: omite los ya pasados y los
 * que coinciden por celular o correo con un cliente de la base.
 */
export function loggroCandidates(s: State, now = new Date().toISOString()) {
  const all = s.customers ?? [];
  const out: Omit<Customer, 'id'>[] = [];
  let skipped = 0;
  for (const c of s.loggroExtra?.customers ?? []) {
    const label = c.name.replace(/\s+/g, ' ').trim();
    if (!label || /^(cliente|consumidor) final$/i.test(label)) continue;
    if (all.some(x => x.loggroId === c.id)) continue;
    const phone = normalizePhone(c.phone);
    const email = (c.email || '').trim().toLowerCase();
    const okPhone = /^3\d{9}$/.test(phone) ? phone : '';
    const okEmail = email && !/no-reply@loggro\.com/.test(email) && z.string().email().safeParse(email).success ? email : '';
    if (!okPhone && !okEmail) {skipped++; continue;}
    const taken = (x: {phone: string; email: string}) => (okPhone && x.phone === okPhone) || (okEmail && x.email === okEmail);
    if (all.some(taken) || out.some(taken)) {skipped++; continue;}
    const company = BUSINESS.test(label);
    const names = company ? {firstName: label.slice(0, 120), lastName: ''} : splitName(label.slice(0, 180), true);
    const since = /^\d{4}-\d{2}-\d{2}$/.test(c.createdAt) ? new Date(c.createdAt + 'T12:00:00-05:00').toISOString() : now;
    out.push({...names, birthDate: '', phone: okPhone, email: okEmail, marketing: false, createdAt: since, createdBy: 'Loggro', updatedAt: now, company: company || undefined, origin: 'loggro', loggroId: c.id});
  }
  return {customers: out, skipped};
}

export function importLoggroCustomers(s: State, now: string, actor: string) {
  const {customers, skipped} = loggroCandidates(s, now);
  if (!customers.length) throw Error('No hay clientes de Loggro nuevos con celular o correo.');
  (s.customers ??= []).push(...customers.map(c => ({...c, id: crypto.randomUUID()})));
  s.audit.unshift({id: crypto.randomUUID(), date: now, actor, action: 'Clientes de Loggro agregados', detail: `${customers.length} clientes con celular o correo pasaron a la base, sin autorización para promociones${skipped ? ` · ${skipped} sin contacto o repetidos se quedaron en el histórico` : ''}.`});
  return String(customers.length);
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
