import pg from 'pg';
import {getConnectionString, getDatabase} from '@netlify/database';
import {SCHEMA_SQL} from '../db/schema';

// Conexión a Postgres.
// 1. En Netlify con Netlify Database, NETLIFY_DB_URL lo define la plataforma y las
//    tablas las crean las migraciones de netlify/database/migrations/.
// 2. Si no, se usa DATABASE_URL (por ejemplo, Supabase) y las tablas se crean
//    automáticamente la primera vez que la función se conecta.

export type Row = Record<string, unknown>;
export type Result<T> = {rows: T[]; rowCount: number};
export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<Result<T>>;
  first<T extends Row = Row>(text: string, params?: unknown[]): Promise<T | undefined>;
}

type RawResult = {rows: unknown[]; rowCount?: number | null};
type Client = {query(text: string, params?: unknown[]): Promise<RawResult>; release(): void};
type Pool = {query(text: string, params?: unknown[]): Promise<RawResult>; connect(): Promise<Client>; end(): Promise<void>};

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('La base de datos no está configurada. Activa Netlify Database en el sitio o define DATABASE_URL.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

/** Errores del driver de Postgres o de red (no de validación del POS). */
export function isDbError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const e = error as Error & {code?: unknown; severity?: unknown};
  return typeof e.severity === 'string' || (typeof e.code === 'string' && /^(ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|57P|08)/.test(e.code));
}

let current: {key: string; pool: Pool; ready: Promise<void>} | null = null;

function netlifyConnectionString() {
  try {
    return getConnectionString();
  } catch {
    return undefined;
  }
}

/** Traduce sslmode como libpq: `require` cifra sin validar la cadena del certificado. */
function externalPoolConfig(url: string): pg.PoolConfig {
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get('sslmode');
  parsed.searchParams.delete('sslmode');
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname);
  let ssl: pg.PoolConfig['ssl'];
  if (sslmode === 'disable' || (local && !sslmode)) ssl = false;
  else if (sslmode === 'verify-full' || sslmode === 'verify-ca') ssl = true;
  else ssl = {rejectUnauthorized: false};
  return {connectionString: parsed.toString(), ssl, max: 3, idleTimeoutMillis: 10_000};
}

function connection() {
  const netlifyUrl = netlifyConnectionString();
  const externalUrl = process.env.DATABASE_URL?.trim();
  const key = netlifyUrl ? `netlify:${netlifyUrl}` : externalUrl ? `url:${externalUrl}` : '';
  if (!key) throw new DatabaseNotConfiguredError();
  if (current?.key === key) return current;
  const previous = current;
  let pool: Pool;
  let ready: Promise<void>;
  if (netlifyUrl) {
    pool = getDatabase().pool as unknown as Pool;
    ready = Promise.resolve();
  } else {
    pool = new pg.Pool(externalPoolConfig(externalUrl!)) as unknown as Pool;
    ready = pool.query(SCHEMA_SQL).then(() => undefined);
  }
  current = {key, pool, ready};
  ready.catch(() => {
    if (current?.pool === pool) current = null;
  });
  previous?.pool.end().catch(() => undefined);
  return current;
}

function wrap(runner: {query(text: string, params?: unknown[]): Promise<RawResult>}): Db {
  const query = async <T extends Row = Row>(text: string, params: unknown[] = []): Promise<Result<T>> => {
    const res = await runner.query(text, params);
    return {rows: res.rows as T[], rowCount: res.rowCount ?? 0};
  };
  const first = async <T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | undefined> =>
    (await query<T>(text, params)).rows[0];
  return {query, first};
}

export async function getDb(): Promise<Db> {
  const c = connection();
  await c.ready;
  return wrap(c.pool);
}

/** Ejecuta varias sentencias en una sola transacción. */
export async function transaction<T>(run: (db: Db) => Promise<T>): Promise<T> {
  const c = connection();
  await c.ready;
  const client = await c.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
