import {anyUser, cookie, createSession, findUser, hash, sameOrigin, session, sessionToken, verifyPassword} from '../../../lib/pos-auth';
import {check, db, DatabaseNotConfiguredError} from '../../../lib/supabase';

export const dynamic = 'force-dynamic';

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(data, {status, headers: {'Cache-Control': 'no-store', ...extra}});

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

/** Cuenta un intento de ingreso. Devuelve true si el usuario quedó bloqueado. */
async function registerAttempt(login: string) {
  const now = Date.now();
  const prev = check(await db().from('pos_login_attempts').select('count,until_at').eq('login', login).maybeSingle()) as {count: number; until_at: number} | null;
  const fresh = !prev || Number(prev.until_at) < now;
  const count = fresh ? 1 : prev.count + 1;
  check(await db().from('pos_login_attempts').upsert({login, count, until_at: fresh ? now + LOCK_MS : prev.until_at}));
  return count > MAX_ATTEMPTS;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({error: 'Origen no autorizado.'}, 403);
  try {
    const raw = await req.text();
    if (raw.length > 4000) return json({error: 'Solicitud inválida.'}, 400);
    const b = JSON.parse(raw);

    if (b.action === 'logout') {
      const token = sessionToken(req);
      if (token) check(await db().from('pos_sessions').delete().eq('token', await hash(token)));
      return json({ok: true}, 200, {'Set-Cookie': cookie('', 0)});
    }

    if (b.action === 'password') {
      const user = await session(req);
      if (!user) return json({error: 'Inicia sesión en el POS.'}, 401);
      if (typeof b.password !== 'string' || b.password.length < 12 || b.password.length > 128) return json({error: 'Usa una clave entre 12 y 128 caracteres.'}, 400);
      if (typeof b.current !== 'string' || b.current.length > 128) return json({error: 'La clave actual no es correcta.'}, 400);
      if (b.current === b.password) return json({error: 'La nueva clave debe ser diferente.'}, 400);
      const verified = await verifyPassword(user.email, b.current);
      if (!verified.ok) return json({error: verified.status === 429 ? 'Demasiados intentos. Espera unos minutos.' : 'La clave actual no es correcta.'}, verified.status === 429 ? 429 : 400);
      const {error} = await db().auth.admin.updateUserById(verified.userId, {password: b.password});
      if (error) return json({error: 'Supabase no aceptó la nueva clave. Prueba con una más larga o distinta.'}, 400);
      check(await db().from('pos_usuarios').update({debe_cambiar: false}).eq('usuario', user.usuario));
      check(await db().from('pos_sessions').delete().eq('usuario', user.usuario));
      return json({ok: true}, 200, {'Set-Cookie': cookie('', 0)});
    }

    const login = typeof b.username === 'string' ? b.username.toLowerCase().trim() : '';
    if (!login || login.length > 254 || typeof b.password !== 'string' || !b.password || b.password.length > 128) return json({error: 'Usuario o clave incorrectos.'}, 401);
    if (await registerAttempt(login)) return json({error: 'Demasiados intentos. Espera 15 minutos.'}, 429);

    const user = await findUser(login);
    if (!user) {
      if (!(await anyUser())) return json({error: 'Aún no hay usuarios del POS. Créalos en Supabase con supabase/schema.sql.'}, 503);
      return json({error: 'Usuario o clave incorrectos.'}, 401);
    }
    if (!user.activo) return json({error: 'Usuario o clave incorrectos.'}, 401);
    let verified = await verifyPassword(user.email, b.password);
    // Copiar y pegar suele arrastrar un espacio al inicio o al final: se reintenta una vez sin él.
    const trimmed = b.password.trim();
    if (!verified.ok && verified.status !== 429 && trimmed && trimmed !== b.password) verified = await verifyPassword(user.email, trimmed);
    if (!verified.ok) {
      if (verified.status === 429) return json({error: 'Demasiados intentos. Espera unos minutos.'}, 429);
      return json({error: 'Usuario o clave incorrectos.'}, 401);
    }
    check(await db().from('pos_login_attempts').delete().eq('login', login));
    const token = await createSession(user.usuario);
    return json({ok: true, mustChange: user.debe_cambiar}, 200, {'Set-Cookie': cookie(token)});
  } catch (e) {
    if (e instanceof DatabaseNotConfiguredError) return json({error: e.message}, 503);
    if (e instanceof SyntaxError) return json({error: 'Solicitud inválida.'}, 400);
    console.error('POS session failed', e);
    return json({error: 'No se pudo completar el acceso. Intenta nuevamente.'}, 503);
  }
}
