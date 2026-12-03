-- POS D'Neyla · tablas en Supabase (sedes Manga y Centro Histórico)
-- Ejecútalo una vez en Supabase → SQL Editor → New query → Run.
-- Se puede volver a ejecutar sin perder datos.

-- Caja, inventario y ventas de cada sede (un registro por sede).
create table if not exists public.pos_state (
  sede text primary key check (sede in ('manga', 'centro')),
  revision integer not null default 0,
  payload text not null,
  updated_at text not null
);

-- Copias importadas desde Loggro, por sede.
create table if not exists public.loggro_imports (
  batch_id text primary key,
  sede text not null default 'manga' check (sede in ('manga', 'centro')),
  payload text not null,
  imported_at text not null
);

-- Quién puede entrar al POS, con qué rol y en qué sede.
-- La clave de cada persona vive en Supabase Auth (Authentication → Users), no aquí.
-- Comercial: siempre con sede. Administrativo sin sede (vacía): ve y opera todas las sedes.
create table if not exists public.pos_usuarios (
  usuario text primary key check (usuario = lower(btrim(usuario)) and usuario <> ''),
  email text not null unique check (email = lower(btrim(email))),
  rol text not null check (rol in ('comercial', 'administrativo')),
  sede text check (sede in ('manga', 'centro')),
  debe_cambiar boolean not null default true,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  check (rol = 'administrativo' or sede is not null)
);

-- Sesiones del POS (8 horas) y control de intentos fallidos.
create table if not exists public.pos_sessions (
  token text primary key,
  usuario text not null,
  expires bigint not null
);

create table if not exists public.pos_login_attempts (
  login text primary key,
  count integer not null,
  until_at bigint not null
);

-- Seguridad: RLS activado y sin políticas. Solo el servidor del POS, con la
-- clave secreta (service_role), puede leer o escribir estas tablas.
alter table public.pos_state enable row level security;
alter table public.loggro_imports enable row level security;
alter table public.pos_usuarios enable row level security;
alter table public.pos_sessions enable row level security;
alter table public.pos_login_attempts enable row level security;

-- Permisos de la API: solo el rol service_role (la clave secreta del servidor).
-- Necesario en proyectos nuevos, donde las tablas no se exponen a la API automáticamente.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.pos_state, public.loggro_imports, public.pos_usuarios, public.pos_sessions, public.pos_login_attempts to service_role;
revoke all on public.pos_state, public.loggro_imports, public.pos_usuarios, public.pos_sessions, public.pos_login_attempts from anon, authenticated;

-- Funciones de administración para el SQL Editor. No se exponen por la API.
create schema if not exists pos_admin;
revoke all on schema pos_admin from public, anon, authenticated, service_role;

-- Crea (o actualiza) una persona del POS con una clave temporal.
-- La persona debe cambiar la clave en su primer ingreso.
-- Si no das clave (null), se genera una al azar y aparece en el resultado.
-- Ejemplos:
--   select pos_admin.crear_usuario('manga', null, 'comercial', 'manga');
--   select pos_admin.crear_usuario('administrativo', 'ClaveTemporal3', 'administrativo');
-- El correo es opcional; si no lo das se usa <usuario>@pos.dneyla.local (no se envían correos).
create or replace function pos_admin.crear_usuario(
  p_usuario text,
  p_clave text,
  p_rol text,
  p_sede text default null,
  p_email text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario text := lower(btrim(p_usuario));
  v_email text := lower(btrim(coalesce(nullif(btrim(p_email), ''), lower(btrim(p_usuario)) || '@pos.dneyla.local')));
  v_clave text := coalesce(p_clave, 'Tmp-' || translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=', 'kxq'));
  v_id uuid;
begin
  if length(v_clave) < 12 then
    raise exception 'La clave temporal debe tener al menos 12 caracteres';
  end if;
  select id into v_id from auth.users where lower(email) = v_email limit 1;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_clave, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('pos_usuario', v_usuario), now(), now(),
      '', '', '', ''
    );
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users
       set encrypted_password = extensions.crypt(v_clave, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_id;
  end if;
  insert into public.pos_usuarios (usuario, email, rol, sede, debe_cambiar, activo)
  values (v_usuario, v_email, p_rol, nullif(btrim(p_sede), ''), true, true)
  on conflict (usuario) do update
    set email = excluded.email, rol = excluded.rol, sede = excluded.sede, debe_cambiar = true, activo = true;
  delete from public.pos_sessions where usuario = v_usuario;
  return format('Usuario %s listo: %s, %s. Clave temporal: %s', v_usuario, p_rol, coalesce(nullif(btrim(p_sede), ''), 'todas las sedes'),
                case when p_clave is null then v_clave else '(la que escribiste)' end);
end;
$$;
revoke all on function pos_admin.crear_usuario(text, text, text, text, text) from public, anon, authenticated, service_role;

-- Pone una clave temporal nueva a alguien que olvidó la suya.
-- Uso: select pos_admin.restablecer_clave('manga', 'ClaveTemporalNueva1');
create or replace function pos_admin.restablecer_clave(p_usuario text, p_clave text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if length(coalesce(p_clave, '')) < 12 then
    raise exception 'La clave temporal debe tener al menos 12 caracteres';
  end if;
  select email into v_email from public.pos_usuarios where usuario = lower(btrim(p_usuario));
  if v_email is null then
    raise exception 'No existe el usuario % en pos_usuarios', p_usuario;
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_clave, extensions.gen_salt('bf')), updated_at = now()
   where lower(email) = v_email;
  if not found then
    raise exception 'No hay un usuario con el correo % en Authentication → Users', v_email;
  end if;
  update public.pos_usuarios set debe_cambiar = true where usuario = lower(btrim(p_usuario));
  delete from public.pos_sessions where usuario = lower(btrim(p_usuario));
  return 'Clave temporal puesta para ' || lower(btrim(p_usuario));
end;
$$;
revoke all on function pos_admin.restablecer_clave(text, text) from public, anon, authenticated, service_role;
