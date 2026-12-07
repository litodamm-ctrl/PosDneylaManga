import {z} from 'zod';
import type {Command, Sale, State} from './pos';

// Datos que encabezan el comprobante impreso de cada sede (formato de la factura de Loggro).

export type ReceiptInfo = {
  name: string; // nombre del negocio
  nit: string; // NIT o documento del titular
  address: string;
  phone: string;
  web: string;
  seller: string; // «Vendedor» del comprobante
  footer: string;
};

export const DEFAULT_RECEIPT: Record<string, ReceiptInfo> = {
  centro: {
    name: "D'Neyla Repostería - Centro Histórico",
    nit: '1143396417',
    address: 'Calle de la Moneda #7-135, Centro Histórico',
    phone: '3122583627',
    web: 'dneylacentrohistorico.com',
    seller: 'Sary Garcia',
    footer: '¡Gracias por tu compra!',
  },
  manga: {
    name: "D'Neyla Manga Social Club",
    nit: '1128054478-4',
    address: 'Calle 29 #18B-29, Manga',
    phone: '3012703340',
    web: 'dneylamanga.netlify.app',
    seller: 'Angel Arrieta',
    footer: '¡Gracias por tu compra!',
  },
};

const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase());

/**
 * Datos del comprobante de la sede. Con una venta, el «Vendedor» es quien abrió la caja de ese turno
 * (si no se sabe, el vendedor configurado en Datos del recibo).
 */
export function receiptInfo(state: State, sede: string, sale?: Pick<Sale, 'shiftId'>): ReceiptInfo {
  const info = {...(DEFAULT_RECEIPT[sede] ?? DEFAULT_RECEIPT.centro), ...(state.receiptInfo ?? {})};
  const operator = sale && state.shifts.find(sh => sh.id === sale.shiftId)?.operator?.trim();
  return operator ? {...info, seller: titleCase(operator)} : info;
}

const text = (label: string, max: number, required = true) =>
  z.string().trim().max(max, `${label}: máximo ${max} caracteres.`).transform(v => v.replace(/\s+/g, ' '))
    .refine(v => !required || v.length > 0, `Escribe ${label.toLowerCase()}.`);

export function receiptInfoCommand(s: State, c: Command, now: string) {
  const v = z.object({
    name: text('El nombre del negocio', 80),
    nit: text('El NIT o documento', 30),
    address: text('La dirección', 120),
    phone: text('El teléfono', 40),
    web: text('La web', 80, false),
    seller: text('El vendedor', 60, false),
    footer: text('El mensaje final', 120, false),
  }).parse(c);
  s.receiptInfo = v;
  s.audit.unshift({id: crypto.randomUUID(), date: now, actor: String(c.actor || ''), action: 'Datos del recibo actualizados', detail: `${v.name} · NIT/Doc ${v.nit}`});
  return 'receipt';
}

const two = (n: number) => String(n).padStart(2, '0');
/** «04/12/2026 05:07:56 p. m.» en hora de Colombia, como Loggro. */
export function receiptDate(iso: string) {
  const d = new Date(Date.parse(iso) - 5 * 3600e3);
  const h = d.getUTCHours(), h12 = h % 12 || 12;
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${two(h12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

/** «Efectivo», «Transferencia bancaria» o, si se combinaron, cada medio con su valor. */
export function paymentMethods(sale: Pick<Sale, 'payments'>, money: (n: number) => string) {
  const parts = ([['cash', 'Efectivo'], ['card', 'Tarjeta'], ['transfer', 'Transferencia bancaria'], ['rappi', 'Rappi']] as const)
    .filter(([k]) => (sale.payments[k] ?? 0) > 0)
    .map(([k, label]) => ({label, amount: sale.payments[k] ?? 0}));
  if (parts.length <= 1) return parts[0]?.label ?? 'Efectivo';
  return parts.map(p => `${p.label} ${money(p.amount)}`).join(' · ');
}
