// Esquema Postgres del POS.
// En Netlify Database las tablas se crean con la migración de
// netlify/database/migrations/. Este mismo SQL se usa cuando la app se conecta
// a otro Postgres mediante DATABASE_URL (por ejemplo, Supabase).
// Si cambias el esquema, agrega una migración nueva; no edites las aplicadas.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS pos_state (
  user_id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 0,
  payload text NOT NULL,
  updated_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS loggro_imports (
  batch_id text PRIMARY KEY,
  payload text NOT NULL,
  imported_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_users (
  owner text NOT NULL,
  username text NOT NULL,
  role text NOT NULL,
  salt text NOT NULL,
  hash text NOT NULL,
  must_change integer NOT NULL DEFAULT 1,
  PRIMARY KEY (owner, username)
);
CREATE TABLE IF NOT EXISTS pos_sessions (
  token text PRIMARY KEY,
  owner text NOT NULL,
  username text NOT NULL,
  expires bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_login_attempts (
  owner text NOT NULL,
  username text NOT NULL,
  count integer NOT NULL,
  until_at bigint NOT NULL,
  PRIMARY KEY (owner, username)
);
`;
