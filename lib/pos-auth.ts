import {getDb, type Db} from './db';
import type {Role} from './permissions';

// Antes la app vivía detrás del login de ChatGPT Sites y cada usuario de ChatGPT
// tenía su propia caja. En Netlify el acceso es solo con los usuarios del POS
// (comercial y administrativo), y todos comparten la caja de esta sede.
export const OWNER = process.env.POS_OWNER?.trim() || 'dneyla-manga';
export const USERNAMES = ['comercial', 'administrativo'] as const;

export const cookieName = '__Host-dneyla-pos';
export const cookie = (token: string, age = 28800) => `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
export async function hash(text: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(v => v.toString(16).padStart(2, '0')).join('');
}
export async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return [...new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256'}, key, 256))].map(v => v.toString(16).padStart(2, '0')).join('');
}
export function equal(a: string, b: string) {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

type SeedUser = {username: string; role: Role; salt: string; hash: string};

/** Usuarios iniciales desde variables de entorno. Nunca sobrescribe usuarios existentes. */
async function initialUsers(): Promise<SeedUser[]> {
  const users: SeedUser[] = [];
  const config = process.env.POS_INITIAL_USERS;
  if (config) {
    for (const u of JSON.parse(config) as SeedUser[]) {
      if (USERNAMES.includes(u.username as Role) && typeof u.salt === 'string' && typeof u.hash === 'string') users.push({...u, role: USERNAMES.includes(u.role) ? u.role : (u.username as Role)});
    }
  }
  const plain: Record<Role, string | undefined> = {
    comercial: process.env.POS_CLAVE_COMERCIAL,
    administrativo: process.env.POS_CLAVE_ADMINISTRATIVO,
  };
  for (const username of USERNAMES) {
    const password = plain[username];
    if (!password || users.some(u => u.username === username)) continue;
    const salt = crypto.randomUUID();
    users.push({username, role: username, salt, hash: await passwordHash(password, salt)});
  }
  return users;
}

let seeded: Promise<void> | null = null;
function seedUsers(db: Db) {
  seeded ??= (async () => {
    for (const u of await initialUsers()) {
      await db.query('INSERT INTO pos_users(owner,username,role,salt,hash,must_change) VALUES($1,$2,$3,$4,$5,1) ON CONFLICT (owner,username) DO NOTHING', [OWNER, u.username, u.role, u.salt, u.hash]);
    }
  })().catch(error => {
    seeded = null;
    throw error;
  });
  return seeded;
}

export async function authContext() {
  const db = await getDb();
  await seedUsers(db);
  return {owner: OWNER, db};
}

export function sessionToken(req: Request) {
  return req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

export async function session(req: Request, c: Awaited<ReturnType<typeof authContext>>) {
  const token = sessionToken(req);
  if (!token) return null;
  return (await c.db.first<{username: string; role: Role; must_change: number}>(
    'SELECT u.username,u.role,u.must_change FROM pos_sessions s JOIN pos_users u ON u.owner=s.owner AND u.username=s.username WHERE s.token=$1 AND s.owner=$2 AND s.expires>$3',
    [await hash(token), c.owner, Date.now()],
  )) ?? null;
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
