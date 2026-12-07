import {authClient, check, db} from './supabase';
import type {Role} from './permissions';
import {SEDES, isSede, type Sede, type SedeId} from './sedes';

// Acceso al POS:
// - Las claves viven en Supabase Auth (Authentication → Users).
// - La tabla pos_usuarios dice qué rol tiene cada persona y a qué sede pertenece.
//   Un usuario comercial trabaja en una sola sede; el administrativo sin sede ve todas.
// - Tras validar la clave, el POS abre su propia sesión de 8 horas en una cookie HttpOnly.

export const cookieName = '__Host-dneyla-pos';
export const SESSION_MS = 8 * 60 * 60 * 1000;
export const cookie = (token: string, age = SESSION_MS / 1000) => `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;

export type PosUser = {usuario: string; email: string; rol: Role; sede: SedeId | null; debe_cambiar: boolean; activo: boolean};
const USER_COLUMNS = 'usuario,email,rol,sede,debe_cambiar,activo';

export async function hash(text: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(v => v.toString(16).padStart(2, '0')).join('');
}

/** Busca por usuario («manga») o por correo. */
export async function findUser(login: string): Promise<PosUser | null> {
  const id = login.toLowerCase().trim();
  if (!id || id.length > 254) return null;
  const column = id.includes('@') ? 'email' : 'usuario';
  return check(await db().from('pos_usuarios').select(USER_COLUMNS).eq(column, id).maybeSingle()) as PosUser | null;
}

export async function anyUser() {
  const rows = check(await db().from('pos_usuarios').select('usuario').limit(1)) as unknown[];
  return rows.length > 0;
}

/** Sedes que puede ver el usuario. */
export function sedesFor(user: PosUser): Sede[] {
  if (user.sede) return SEDES.filter(s => s.id === user.sede);
  return user.rol === 'administrativo' ? [...SEDES] : [];
}

/** La sede pedida si el usuario tiene acceso; si no, su primera sede. */
export function resolveSede(user: PosUser, requested: unknown): SedeId | null {
  const allowed = sedesFor(user);
  if (isSede(requested) && allowed.some(s => s.id === requested)) return requested;
  return allowed[0]?.id ?? null;
}

/** Verifica la clave contra Supabase Auth. Devuelve el id del usuario de Auth o el código de error. */
export async function verifyPassword(email: string, password: string): Promise<{ok: true; userId: string} | {ok: false; status: number}> {
  const client = authClient();
  const {data, error} = await client.auth.signInWithPassword({email, password});
  if (error || !data.user) return {ok: false, status: error?.status ?? 401};
  // No usamos la sesión de Supabase: la cerramos para no dejar tokens vivos.
  await client.auth.signOut({scope: 'local'}).catch(() => undefined);
  return {ok: true, userId: data.user.id};
}

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

/** Cuenta un intento con clave. Devuelve true si quedó bloqueado (5 intentos en 15 minutos). */
export async function registerAttempt(login: string) {
  const now = Date.now();
  const prev = check(await db().from('pos_login_attempts').select('count,until_at').eq('login', login).maybeSingle()) as {count: number; until_at: number} | null;
  const fresh = !prev || Number(prev.until_at) < now;
  const count = fresh ? 1 : prev.count + 1;
  check(await db().from('pos_login_attempts').upsert({login, count, until_at: fresh ? now + LOCK_MS : prev.until_at}));
  return count > MAX_ATTEMPTS;
}

export function sessionToken(req: Request) {
  return req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

export async function createSession(usuario: string) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const now = Date.now();
  check(await db().from('pos_sessions').delete().lt('expires', now));
  check(await db().from('pos_sessions').insert({token: await hash(token), usuario, expires: now + SESSION_MS}));
  return token;
}

export async function session(req: Request): Promise<PosUser | null> {
  const token = sessionToken(req);
  if (!token) return null;
  const row = check(await db().from('pos_sessions').select('usuario').eq('token', await hash(token)).gt('expires', Date.now()).maybeSingle()) as {usuario: string} | null;
  if (!row) return null;
  const user = await findUser(row.usuario);
  return user?.activo ? user : null;
}

/** Acepta solo peticiones del mismo sitio (protección CSRF básica). */
export function sameOrigin(req: Request, allowMissing = false) {
  const origin = req.headers.get('origin');
  if (!origin) return allowMissing;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [new URL(req.url).host, req.headers.get('x-forwarded-host'), req.headers.get('host')];
  return hosts.some(h => !!h && h.split(',')[0].trim() === host);
}
