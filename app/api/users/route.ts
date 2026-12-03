import {z} from 'zod';
import {check, db, DatabaseNotConfiguredError, DbError} from '../../../lib/supabase';
import {sameOrigin, session, type PosUser} from '../../../lib/pos-auth';
import {SEDES} from '../../../lib/sedes';
import {temporaryPassword, validTemporary} from '../../../lib/users';

export const dynamic = 'force-dynamic';

// Usuarios del POS. Solo el usuario administrativo general (sin sede asignada) puede
// crear usuarios, restablecer claves temporales y activar o desactivar accesos.
// Las claves viven en Supabase Auth; la clave temporal se muestra una sola vez y el
// usuario debe cambiarla al entrar.

const json = (data: unknown, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
const COLUMNS = 'usuario,email,rol,sede,debe_cambiar,activo,creado';
type Row = PosUser & {creado: string};

async function access(req: Request, write: boolean): Promise<PosUser | Response> {
  if (write && !sameOrigin(req)) return json({error: 'Origen no autorizado.'}, 403);
  const user = await session(req);
  if (!user || user.debe_cambiar) return json({error: 'Inicia sesión y actualiza tu clave.', posLogin: true}, 401);
  if (user.rol !== 'administrativo' || user.sede) return json({error: 'Solo el usuario administrativo general puede administrar usuarios.'}, 403);
  return user;
}

function failure(e: unknown) {
  if (e instanceof DatabaseNotConfiguredError) return json({error: e.message}, 503);
  if (e instanceof DbError) {
    console.error('Users database error', e.detail);
    return json({error: 'No pudimos conectar con la base de datos.'}, 503);
  }
  if (e instanceof z.ZodError) return json({error: 'Revisa los datos: usuario de 3 a 40 letras o números (sin espacios), rol y sede válidos.'}, 400);
  if (e instanceof SyntaxError) return json({error: 'Formato inválido.'}, 400);
  console.error('Users request failed', e);
  return json({error: e instanceof Error ? e.message : 'No se pudo completar la acción.'}, 400);
}

async function list() {
  return check(await db().from('pos_usuarios').select(COLUMNS).order('creado', {ascending: true})) as Row[];
}

async function authUserId(email: string) {
  for (let page = 1; page <= 20; page++) {
    const {data, error} = await db().auth.admin.listUsers({page, perPage: 200});
    if (error) throw new DbError(error.message);
    const found = data.users.find(u => u.email?.toLowerCase() === email);
    if (found) return found.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function setPassword(email: string, usuario: string, password: string) {
  const id = await authUserId(email);
  if (id) {
    const {error} = await db().auth.admin.updateUserById(id, {password});
    if (error) throw new DbError(error.message);
    return;
  }
  const {error} = await db().auth.admin.createUser({email, password, email_confirm: true, user_metadata: {pos_usuario: usuario}});
  if (error) throw new DbError(error.message);
}

const usuario = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/);
const sede = z.enum(SEDES.map(s => s.id) as [string, ...string[]]);
const temporary = z.string().max(72).optional().or(z.literal(''));
const body = z.discriminatedUnion('action', [
  z.object({action: z.literal('create'), usuario, rol: z.enum(['comercial', 'administrativo']), sede: sede.nullable(), email: z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')), password: temporary}),
  z.object({action: z.literal('reset'), usuario, password: temporary}),
  z.object({action: z.literal('active'), usuario, activo: z.boolean()}),
]);

export async function GET(req: Request) {
  try {
    const user = await access(req, false);
    if (user instanceof Response) return user;
    return json({users: await list(), me: user.usuario});
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await access(req, true);
    if (user instanceof Response) return user;
    const raw = await req.text();
    if (raw.length > 5000) return json({error: 'Solicitud demasiado grande.'}, 413);
    const b = body.parse(JSON.parse(raw));
    if ('password' in b && b.password && !validTemporary(b.password)) return json({error: 'La clave temporal debe tener entre 8 y 72 caracteres, sin espacios al inicio ni al final.'}, 400);
    const users = await list();
    const target = users.find(u => u.usuario === b.usuario);

    if (b.action === 'create') {
      if (target) return json({error: `Ya existe el usuario «${b.usuario}».`}, 409);
      if (b.rol === 'comercial' && !b.sede) return json({error: 'El usuario comercial necesita una sede.'}, 400);
      const email = b.email || `${b.usuario}@pos.dneyla.local`;
      if (users.some(u => u.email === email)) return json({error: 'Ese correo ya está asignado a otro usuario.'}, 409);
      const temp = b.password || temporaryPassword();
      await setPassword(email, b.usuario, temp);
      check(await db().from('pos_usuarios').insert({usuario: b.usuario, email, rol: b.rol, sede: b.sede, debe_cambiar: true, activo: true}));
      return json({ok: true, usuario: b.usuario, temporaryPassword: temp, users: await list()});
    }

    if (!target) return json({error: 'Usuario no encontrado.'}, 404);
    if (target.usuario === user.usuario) return json({error: 'Para tu propio usuario usa «Cambiar clave».'}, 400);

    if (b.action === 'reset') {
      const temp = b.password || temporaryPassword();
      await setPassword(target.email, target.usuario, temp);
      check(await db().from('pos_usuarios').update({debe_cambiar: true, activo: true}).eq('usuario', target.usuario));
      check(await db().from('pos_sessions').delete().eq('usuario', target.usuario));
      check(await db().from('pos_login_attempts').delete().in('login', [target.usuario, target.email]));
      return json({ok: true, usuario: target.usuario, temporaryPassword: temp, users: await list()});
    }

    // Activar o desactivar: nunca dejar el POS sin un administrativo general activo.
    if (!b.activo && target.rol === 'administrativo' && !target.sede && users.filter(u => u.rol === 'administrativo' && !u.sede && u.activo).length <= 1)
      return json({error: 'Debe quedar al menos un administrativo general activo.'}, 400);
    check(await db().from('pos_usuarios').update({activo: b.activo}).eq('usuario', target.usuario));
    if (!b.activo) check(await db().from('pos_sessions').delete().eq('usuario', target.usuario));
    return json({ok: true, usuario: target.usuario, users: await list()});
  } catch (e) {
    return failure(e);
  }
}
