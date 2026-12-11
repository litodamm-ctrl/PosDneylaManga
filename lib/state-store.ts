import {check, db, DbError} from './supabase';
import type {State} from './pos';
import type {SedeId} from './sedes';

// El historial importado de Loggro (facturas, movimientos, clientes) es grande y casi nunca cambia.
// Se guarda en su propia columna (pos_state.history) para que cada venta no lo vuelva a escribir.
const HISTORY_KEYS = ['loggro', 'loggroExtra'] as const;

export type StoredState = {revision: number; state: State; history: string | null};

// Si la columna todavía no existe en la base, se sigue guardando todo junto como antes.
let historyColumn = true;
const isMissingHistoryColumn = (e: unknown) =>
  e instanceof DbError && /history/i.test(JSON.stringify(e.detail ?? '')) && /column|schema cache|42703|PGRST204/i.test(JSON.stringify(e.detail ?? ''));

/** Lee la caja de la sede con su historial ya unido. Lo que esté dentro de payload manda sobre la columna (datos viejos o recién importados). */
export async function readState(sede: SedeId): Promise<StoredState | null> {
  if (historyColumn) {
    try {
      const row = check(await db().from('pos_state').select('revision,payload,history').eq('sede', sede).maybeSingle()) as {revision: number; payload: string; history: string | null} | null;
      if (!row) return null;
      const live = JSON.parse(row.payload) as State;
      const state = row.history ? ({...(JSON.parse(row.history) as Partial<State>), ...live} as State) : live;
      return {revision: row.revision, state, history: row.history ?? null};
    } catch (e) {
      if (!isMissingHistoryColumn(e)) throw e;
      historyColumn = false;
    }
  }
  const row = check(await db().from('pos_state').select('revision,payload').eq('sede', sede).maybeSingle()) as {revision: number; payload: string} | null;
  return row ? {revision: row.revision, state: JSON.parse(row.payload) as State, history: null} : null;
}

/** Separa el estado vivo del historial. history es null si la sede no tiene historial de Loggro. */
export function splitState(state: State): {live: State; history: string | null} {
  const live = {...state} as State & Record<string, unknown>;
  const hist: Record<string, unknown> = {};
  for (const k of HISTORY_KEYS) if (live[k] !== undefined) { hist[k] = live[k]; delete live[k]; }
  return {live, history: Object.keys(hist).length ? JSON.stringify(hist) : null};
}

/**
 * Guarda solo si nadie más cambió la caja (control de revisión).
 * El historial se escribe solo cuando cambió. Devuelve si se guardó y si el historial cambió.
 */
export async function saveState(sede: SedeId, state: State, current: StoredState): Promise<{saved: boolean; historyChanged: boolean}> {
  const base = {revision: current.revision + 1, updated_at: new Date().toISOString()};
  if (historyColumn) {
    const {live, history} = splitState(state);
    const historyChanged = history !== current.history;
    try {
      const saved = check(await db().from('pos_state')
        .update({...base, payload: JSON.stringify(live), ...(historyChanged ? {history} : {})})
        .eq('sede', sede).eq('revision', current.revision).select('revision')) as unknown[];
      return {saved: saved.length > 0, historyChanged};
    } catch (e) {
      if (!isMissingHistoryColumn(e)) throw e;
      historyColumn = false;
    }
  }
  const saved = check(await db().from('pos_state')
    .update({...base, payload: JSON.stringify(state)})
    .eq('sede', sede).eq('revision', current.revision).select('revision')) as unknown[];
  return {saved: saved.length > 0, historyChanged: true};
}

/** Para pruebas: vuelve a intentar con la columna nueva. */
export function resetHistoryColumnCheck() { historyColumn = true; }

/** Respuesta liviana: quita el historial cuando el navegador ya lo tiene (historyKept le dice que conserve el suyo). */
export function responseState(state: State, keepHistory: boolean): {state: State; historyKept?: true} {
  if (!keepHistory || HISTORY_KEYS.every(k => state[k] === undefined)) return {state};
  return {state: splitState(state).live, historyKept: true};
}
