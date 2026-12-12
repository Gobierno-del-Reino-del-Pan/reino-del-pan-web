-- Firma electrónica de los administradores y notificaciones oficiales en PDF.
-- La clave privada de cada firma se guarda CIFRADA (AES-256-GCM) con una clave que
-- deriva del PIN del administrador y de un secreto del servidor: sin ambos no se puede firmar.

create table if not exists public.firmas_electronicas (
  id bigint generated always as identity primary key,
  admin_id text not null,
  nombre text not null check (char_length(nombre) between 3 and 80),
  cargo text not null check (char_length(cargo) between 2 and 80),
  clave_publica text not null,          -- Ed25519, SPKI DER en base64
  huella text not null unique,          -- SHA-256 de la clave pública (hex)
  clave_privada_cifrada text not null,  -- PKCS#8 DER cifrado, base64
  sal text not null, iv text not null, etiqueta text not null,
  intentos_fallidos int not null default 0,
  bloqueada_hasta timestamptz,
  creada_at timestamptz not null default now(),
  revocada_at timestamptz
);
create unique index if not exists firmas_una_activa_por_admin on public.firmas_electronicas (admin_id) where revocada_at is null;

create table if not exists public.notificaciones_oficiales (
  id bigint generated always as identity primary key,
  csv text not null unique,             -- Código Seguro de Verificación
  discord_id text not null,
  tramite_id bigint references public.carpeta_tramites(id) on delete set null,
  expediente text,
  titulo text not null check (char_length(titulo) between 3 and 140),
  cuerpo text not null check (char_length(cuerpo) between 10 and 8000),
  destinatario jsonb not null,          -- nombre y DPI en el momento de firmar
  firma_id bigint not null references public.firmas_electronicas(id),
  contenido_firmado text not null,      -- JSON canónico exacto que se firmó
  firma text not null,                  -- firma Ed25519 en base64
  pdf text not null,                    -- PDF en base64
  pdf_sha256 text not null,
  emitida_at timestamptz not null default now(),
  abierta_at timestamptz                -- acuse: primera vez que el ciudadano la abre
);
create index if not exists notificaciones_oficiales_discord_idx on public.notificaciones_oficiales (discord_id, emitida_at desc);
create index if not exists notificaciones_oficiales_tramite_idx on public.notificaciones_oficiales (tramite_id);

alter table public.firmas_electronicas enable row level security;
alter table public.notificaciones_oficiales enable row level security;
