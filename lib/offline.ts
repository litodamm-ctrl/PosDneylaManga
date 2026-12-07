import {applyCommand, OFFLINE_COMMANDS, type Command, type State} from './pos';

// Ventas sin conexión. Mientras no hay internet, la apertura, las ventas y el cierre
// se guardan en este equipo (cola en localStorage) y se aplican encima de los últimos
// datos recibidos con la misma lógica del servidor. Al volver la conexión se envían en
// orden, con su hora original y un número provisional (SC-…) que queda en la venta.

export type QueueItem = {
  requestId: string; // el mismo id evita duplicados si el servidor ya la había recibido
  at: string; // hora real de la operación
  command: Command;
  ref?: string; // número provisional de la venta, p. ej. SC-K7Q-0003
  status: 'pending' | 'error';
  error?: string;
  tries?: number; // intentos fallidos por error del servidor
};

export type CachedSession = {state: State; revision: number; user: string; role: string; sede: string; sedes: {id: string; nombre: string}[]; savedAt: string};

export const canQueue = (cmd: Command) => OFFLINE_COMMANDS.includes(cmd.type) && !(cmd.type === 'sale' && cmd.orderId);

/** Lo que se envía al servidor por cada operación guardada sin conexión. */
export const queuedCommand = (item: QueueItem): Command => ({...item.command, offlineAt: item.at, ...(item.ref ? {offlineId: item.ref} : {})});

/** Los datos con lo pendiente aplicado encima, tal como quedarán al sincronizar. */
export function withQueue(state: State, queue: QueueItem[]): {state: State; problems: Record<string, string>} {
  let s: State = {...state, processed: state.processed ?? {}, audit: state.audit ?? [], movements: state.movements ?? [], orders: state.orders ?? []};
  const problems: Record<string, string> = {};
  for (const item of queue) {
    try {
      const r = applyCommand(s, queuedCommand(item), item.requestId, item.at);
      s = r.state;
      if (item.command.type === 'sale' && r.entityId) {
        const sale = s.sales.find(x => x.id === r.entityId);
        if (sale) Object.assign(sale, {id: item.requestId, number: item.ref ?? 'Provisional', offline: {ref: item.ref ?? '', at: sale.date, syncedAt: ''}});
      }
      if (item.command.type === 'close' && r.entityId) {
        const sh = s.shifts.find(x => x.id === r.entityId);
        if (sh) sh.number = 'Provisional';
      }
    } catch (e) {
      problems[item.requestId] = e instanceof Error ? e.message : 'No se pudo aplicar.';
    }
  }
  return {state: s, problems};
}

/** Resumen corto de una operación en cola, para la lista de pendientes. */
export function describe(item: QueueItem, state: State) {
  const c = item.command;
  if (c.type === 'open') return `Apertura de caja · ${String(c.operator ?? '')}`;
  if (c.type === 'close') return 'Cierre de caja';
  const p = c.payments as {cash: number; card: number; transfer: number; rappi?: number} | undefined;
  const total = p ? p.cash + p.card + p.transfer + (p.rappi ?? 0) : 0;
  const items = Array.isArray(c.items) ? (c.items as {productId: string; qty: number}[]) : [];
  const names = items.map(i => `${i.qty} ${state.products.find(x => x.id === i.productId)?.name ?? 'producto'}`).join(', ');
  return `Venta ${item.ref ?? ''} · $ ${total.toLocaleString('es-CO')}${names ? ` · ${names}` : ''}`;
}

// --- Almacenamiento en este equipo -------------------------------------------------

const QUEUE = (sede: string) => `dneyla-pos-cola:${sede}`;
const CACHE = (sede: string) => `dneyla-pos-datos:${sede}`;

function read<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const loadQueue = (sede: string) => (sede ? read<QueueItem[]>(QUEUE(sede)) : null) ?? [];
export function saveQueue(sede: string, queue: QueueItem[]) {
  if (!sede) return false;
  if (!queue.length) { try { localStorage.removeItem(QUEUE(sede)); } catch {} return true; }
  return write(QUEUE(sede), queue);
}

export const cachedSession = (sede: string) => (sede ? read<CachedSession>(CACHE(sede)) : null);
export const cacheSession = (session: CachedSession) => write(CACHE(session.sede), session);
/** Al cerrar sesión se borran los datos guardados; la cola pendiente se conserva. */
export function clearCachedSessions() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('dneyla-pos-datos:')) localStorage.removeItem(k); } catch {}
}

// Impresiones de la tirilla de cierre hechas sin conexión: se anotan en el soporte al volver.
const PRINTS = (sede: string) => `dneyla-pos-impresiones:${sede}`;
export type PendingPrint = {shiftId: string; at: string};
export const pendingPrints = (sede: string) => (sede ? read<PendingPrint[]>(PRINTS(sede)) : null) ?? [];
export function queuePrint(sede: string, shiftId: string, at = new Date().toISOString()) {
  write(PRINTS(sede), [...pendingPrints(sede), {shiftId, at}].slice(-50));
}
export function dropPrint(sede: string, print: PendingPrint) {
  const rest = pendingPrints(sede).filter(p => !(p.shiftId === print.shiftId && p.at === print.at));
  if (rest.length) write(PRINTS(sede), rest); else { try { localStorage.removeItem(PRINTS(sede)); } catch {} }
}

/** Código de este equipo (3 caracteres) para los números provisionales. */
function deviceCode() {
  let code = '';
  try { code = localStorage.getItem('dneyla-pos-equipo') ?? ''; } catch {}
  if (!/^[A-Z0-9]{3}$/.test(code)) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    code = Array.from(crypto.getRandomValues(new Uint8Array(3)), b => chars[b % chars.length]).join('');
    try { localStorage.setItem('dneyla-pos-equipo', code); } catch {}
  }
  return code;
}

/** Siguiente número provisional: SC-<equipo>-<consecutivo>. */
export function nextOfflineRef() {
  let n = 0;
  try { n = Number(localStorage.getItem('dneyla-pos-sc') ?? 0) || 0; } catch {}
  n += 1;
  try { localStorage.setItem('dneyla-pos-sc', String(n)); } catch {}
  return `SC-${deviceCode()}-${String(n).padStart(4, '0')}`;
}
