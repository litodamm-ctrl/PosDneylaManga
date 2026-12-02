-- Tablas iniciales del POS D'Neyla Manga.
-- Netlify aplica esta migración automáticamente antes de publicar cada deploy.
-- No edites ni borres este archivo una vez desplegado: crea una migración nueva.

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
