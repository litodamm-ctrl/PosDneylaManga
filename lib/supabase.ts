import {createClient, type SupabaseClient} from '@supabase/supabase-js';

// Conexión a Supabase solo desde el servidor (funciones de Netlify).
// La clave secreta nunca llega al navegador.

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('Supabase no está configurado. Define SUPABASE_URL y SUPABASE_SECRET_KEY en Netlify.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

/** Error al hablar con Supabase (red, permisos, tablas faltantes). */
export class DbError extends Error {
  constructor(readonly detail: unknown) {
    super('No pudimos conectar con la base de datos.');
    this.name = 'DbError';
  }
}

const options = {auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}};

function config() {
  const url = process.env.SUPABASE_URL?.trim();
  // Clave secreta nueva (sb_secret_…) o, en proyectos viejos, la service_role.
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) throw new DatabaseNotConfiguredError();
  return {url, key};
}

let cached: {id: string; client: SupabaseClient} | null = null;

/** Cliente con la clave secreta: lee y escribe las tablas del POS y administra usuarios. */
export function db(): SupabaseClient {
  const {url, key} = config();
  const id = `${url}|${key}`;
  if (cached?.id !== id) cached = {id, client: createClient(url, key, options)};
  return cached.client;
}

/** Cliente desechable para verificar una clave, sin tocar el cliente de datos. */
export function authClient(): SupabaseClient {
  const {url, key} = config();
  return createClient(url, key, options);
}

export function check<T>(res: {data: T; error: unknown}): T {
  if (res.error) throw new DbError(res.error);
  return res.data;
}
