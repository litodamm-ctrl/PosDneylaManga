import type {ReceiptInfo} from './receipt';
import {receiptDate} from './receipt';
import type {ShiftReport} from './shift-report';

// PDF del soporte del cierre de caja, del ancho del rollo de 80 mm, con el mismo
// contenido de la tirilla impresa. Se genera en el navegador a partir del soporte guardado.

const MM = 72 / 25.4;
const WIDTH = 80 * MM, MARGIN = 4 * MM, INNER = WIDTH - 2 * MARGIN;

const money = (n: number) => (n < 0 ? '- ' : '') + '$ ' + Math.abs(Math.round(n)).toLocaleString('es-CO');
const titleCase = (v: string) => v.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase());
// Las fuentes estándar del PDF solo traen el juego de caracteres de Windows (WinAnsi).
const clean = (v: string) => v.replace(/[–—−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

type Item =
  | {kind: 'text'; text: string; size: number; bold?: boolean; align?: 'left' | 'center'}
  | {kind: 'row'; left: string; right: string; size: number; bold?: boolean; indent?: number}
  | {kind: 'product'; qty: string; name: string; total: string}
  | {kind: 'rule'; dashed?: boolean}
  | {kind: 'gap'; h: number}
  | {kind: 'sign'; label: string};

export function closingItems(r: ShiftReport, info: ReceiptInfo, printedAt = new Date().toISOString()): Item[] {
  const items: Item[] = [];
  const text = (t: string, size = 8.5, bold = false, align: 'left' | 'center' = 'left') => items.push({kind: 'text', text: t, size, bold, align});
  const row = (left: string, right: string, bold = false, indent = 0, size = 8.5) => items.push({kind: 'row', left, right, size, bold, indent});
  const section = (title: string) => { items.push({kind: 'gap', h: 3}, {kind: 'rule', dashed: true}, {kind: 'gap', h: 3}); text(title, 8.5, true); items.push({kind: 'gap', h: 1}); };
  text(info.name, 10, true, 'center');
  text(`NIT/Doc: ${info.nit}`, 8.5, false, 'center');
  text(`Dir.: ${info.address}`, 8.5, false, 'center');
  text(`Tel.: ${info.phone}`, 8.5, false, 'center');
  items.push({kind: 'gap', h: 5});
  text(`CIERRE DE CAJA ${r.number === 'Provisional' ? 'PROVISIONAL' : r.number}`, 10.5, true, 'center');
  items.push({kind: 'gap', h: 4});
  text(`Cajero(a): ${titleCase(r.operator)}`);
  text(`Apertura: ${receiptDate(r.opened)}`);
  text(`Cierre: ${receiptDate(r.closed)}`);
  const range = r.firstNumber && r.lastNumber ? ` · ${r.firstNumber === r.lastNumber ? r.firstNumber : `${r.firstNumber} a ${r.lastNumber}`}` : '';
  text(`Recibos: ${r.receipts}${range}`);
  if (r.voided.count) text(`Anuladas: ${r.voided.count} · ${money(r.voided.total)}`);
  if (r.offlineSales) text(`Ventas sin conexión: ${r.offlineSales}`);
  section('VENTAS POR MEDIO DE PAGO');
  row('Efectivo', money(r.payments.cash));
  row('Tarjeta (datáfono)', money(r.payments.card));
  row('Transferencia', money(r.payments.transfer));
  row('Rappi', money(r.payments.rappi ?? 0));
  if (r.discount) { row('Subtotal', money(r.subtotal)); row('Descuentos', money(-r.discount)); }
  row('TOTAL VENTAS', money(r.total), true);
  if (r.voidedSales?.length) {
    section('VENTAS ANULADAS');
    for (const v of r.voidedSales) {
      row(`${v.number}${v.authorizedBy ? ` · Autorizó ${v.authorizedBy}` : ''}`, money(v.total), false, 6, 7.5);
      text(`Motivo: ${v.reason}`, 7.5);
    }
  }
  if (r.rappiOrders?.length) {
    section('PEDIDOS RAPPI');
    for (const o of r.rappiOrders) row(`${o.number} · Ref. ${o.reference}`, money(o.total), false, 6, 7.5);
  }
  section('EFECTIVO EN CAJA');
  row('Base de apertura', money(r.base));
  row('+ Ventas en efectivo', money(r.payments.cash));
  for (const m of r.movements) row(`${m.type === 'entrada' ? '+' : '-'} ${receiptDate(m.date).slice(11).replace(/:\d\d (?=[ap]\.)/, ' ')} ${m.reason}`, money(m.amount), false, 6, 7.5);
  row('DEBE HABER', money(r.expected), true);
  section('CONTEO');
  if (r.baseLeft !== undefined) row('Base que queda', money(r.baseLeft));
  if (r.salesCash !== undefined) row('Efectivo de ventas', money(r.salesCash));
  row('TOTAL CONTADO', money(r.counted), true);
  items.push({kind: 'gap', h: 4});
  text(r.difference === 0 ? 'CAJA CUADRADA' : r.difference > 0 ? `SOBRANTE ${money(r.difference)}` : `FALTANTE ${money(-r.difference)}`, 12, true, 'center');
  if (r.correction) { items.push({kind: 'gap', h: 2}); text(`Corregido el ${receiptDate(r.correction.date).slice(0, 10)}: antes ${money(r.correction.previousCounted)}. ${r.correction.note}`, 7.5); }
  if (r.products.length) {
    section('PRODUCTOS VENDIDOS');
    for (const p of r.products) items.push({kind: 'product', qty: String(p.qty), name: p.name.toUpperCase(), total: money(p.total)});
  }
  items.push({kind: 'gap', h: 26}, {kind: 'sign', label: 'Firma cajero(a)'}, {kind: 'gap', h: 22}, {kind: 'sign', label: 'Firma quien recibe'}, {kind: 'gap', h: 8});
  text(`Impreso: ${receiptDate(printedAt)}`, 7.5, false, 'center');
  return items;
}

export async function closingPdf(r: ShiftReport, info: ReceiptInfo): Promise<Uint8Array> {
  const {PDFDocument, StandardFonts, rgb} = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Cierre de caja ${r.number}`);
  doc.setSubject(`${info.name} · ${receiptDate(r.closed)}`);
  doc.setCreator('POS D\'Neyla');
  const regular = await doc.embedFont(StandardFonts.TimesRoman), bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const wrap = (t: string, size: number, font: typeof regular, width: number) => {
    const words = clean(t).split(/\s+/).filter(Boolean), lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next; else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  // Primero se mide el alto total para crear una sola página del largo justo.
  type Op = (page: import('pdf-lib').PDFPage, y: number) => void;
  const ops: {h: number; draw: Op}[] = [];
  const black = rgb(0, 0, 0);
  for (const it of closingItems(r, info)) {
    if (it.kind === 'gap') { ops.push({h: it.h, draw: () => {}}); continue; }
    if (it.kind === 'rule') {
      ops.push({h: 4, draw: (page, y) => {
        if (it.dashed) for (let x = MARGIN; x < WIDTH - MARGIN; x += 4) page.drawLine({start: {x, y: y - 2}, end: {x: Math.min(x + 2, WIDTH - MARGIN), y: y - 2}, thickness: 0.6, color: black});
        else page.drawLine({start: {x: MARGIN, y: y - 2}, end: {x: WIDTH - MARGIN, y: y - 2}, thickness: 0.6, color: black});
      }});
      continue;
    }
    if (it.kind === 'sign') {
      ops.push({h: 12, draw: (page, y) => {
        page.drawLine({start: {x: MARGIN, y}, end: {x: WIDTH - MARGIN, y}, thickness: 0.7, color: black});
        const w = regular.widthOfTextAtSize(it.label, 7.5);
        page.drawText(it.label, {x: (WIDTH - w) / 2, y: y - 9, size: 7.5, font: regular, color: black});
      }});
      continue;
    }
    if (it.kind === 'text') {
      const font = it.bold ? bold : regular;
      for (const line of wrap(it.text, it.size, font, INNER)) {
        const lh = it.size * 1.25;
        ops.push({h: lh, draw: (page, y) => {
          const w = font.widthOfTextAtSize(line, it.size);
          page.drawText(line, {x: it.align === 'center' ? (WIDTH - w) / 2 : MARGIN, y: y - it.size, size: it.size, font, color: black});
        }});
      }
      continue;
    }
    if (it.kind === 'row') {
      const font = it.bold ? bold : regular, right = clean(it.right), rw = font.widthOfTextAtSize(right, it.size);
      const lines = wrap(it.left, it.size, font, INNER - (it.indent ?? 0) - rw - 6), lh = it.size * 1.3;
      lines.forEach((line, i) => ops.push({h: lh, draw: (page, y) => {
        page.drawText(line, {x: MARGIN + (it.indent ?? 0), y: y - it.size, size: it.size, font, color: black});
        if (i === 0) page.drawText(right, {x: WIDTH - MARGIN - rw, y: y - it.size, size: it.size, font, color: black});
      }}));
      continue;
    }
    const size = 7.5, qtyW = 14, totalW = 52, total = clean(it.total), tw = regular.widthOfTextAtSize(total, size);
    const lines = wrap(it.name, size, regular, INNER - qtyW - totalW), lh = size * 1.3;
    lines.forEach((line, i) => ops.push({h: lh + (i === lines.length - 1 ? 2 : 0), draw: (page, y) => {
      if (i === 0) {
        page.drawText(it.qty, {x: MARGIN, y: y - size, size, font: regular, color: black});
        page.drawText(total, {x: WIDTH - MARGIN - tw, y: y - size, size, font: regular, color: black});
      }
      page.drawText(line, {x: MARGIN + qtyW, y: y - size, size, font: regular, color: black});
    }}));
  }
  const height = ops.reduce((n, o) => n + o.h, 0) + 2 * MARGIN;
  const page = doc.addPage([WIDTH, height]);
  let y = height - MARGIN;
  for (const o of ops) { o.draw(page, y); y -= o.h; }
  return doc.save();
}

const localDay = (iso: string) => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10);
export const closingFileName = (r: ShiftReport, sede: string) => `cierre-${sede}-${r.number}-${localDay(r.closed)}.pdf`;
