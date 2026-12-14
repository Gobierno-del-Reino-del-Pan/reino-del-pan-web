-- Aiяǝ · fase V (b): tarjeta de Entrenador Pokémon, tarjeta sanitaria y
-- certificado digital. No toca dinero.

-- Los exámenes sirven ahora para varios documentos.
alter table public.aire_examenes add column if not exists tipo text not null default 'carnet'
  check (tipo in ('carnet', 'entrenador'));

-- Tarjeta de Entrenador Pokémon (Ministerio de Desregulación y Pokémon).
create table if not exists public.aire_entrenadores (
  discord_id  text primary key,
  numero      text not null unique,          -- número de entrenador: 0000-0000-0000
  expedido    date not null default current_date,
  examen      uuid references public.aire_examenes(id),
  created_at  timestamptz not null default now()
);

-- Tarjeta sanitaria: el sistema de salud depende de la región del DPI.
create table if not exists public.aire_sanitarias (
  discord_id  text primary key,
  nss         text not null unique,          -- número de la Seguridad Social
  cip         text not null unique,          -- código de identificación personal de la tarjeta
  sistema     text not null check (sistema in ('salut', 'sabag', 'sps', 'insalud')),
  region      text,
  expedida    date not null default current_date,
  caduca      date not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Certificado digital: la clave privada se crea y se queda en el móvil
-- (WebCrypto, no exportable); aquí solo se guarda la pública.
create table if not exists public.aire_certificados (
  id            uuid primary key default gen_random_uuid(),
  discord_id    text not null,
  serie         text not null unique,
  clave_publica jsonb not null,              -- JWK ECDSA P-256
  huella        text not null,               -- SHA-256 de la clave pública
  dispositivo   text,
  emitido_at    timestamptz not null default now(),
  caduca        date not null,
  revocado_at   timestamptz
);
create index if not exists aire_certificados_usuario on public.aire_certificados (discord_id, emitido_at desc);

-- Documentos firmados con el certificado (solo su huella: el archivo nunca sale del móvil).
create table if not exists public.aire_firmas (
  id           uuid primary key default gen_random_uuid(),
  csv          text not null unique,
  discord_id   text not null,
  certificado  uuid not null references public.aire_certificados(id),
  nombre       text not null,
  bytes        bigint,
  sha256       text not null,
  firma        text not null,                -- ECDSA P-256 / SHA-256, base64 (IEEE P1363)
  created_at   timestamptz not null default now()
);
create index if not exists aire_firmas_usuario on public.aire_firmas (discord_id, created_at desc);

alter table public.aire_entrenadores enable row level security;
alter table public.aire_sanitarias   enable row level security;
alter table public.aire_certificados enable row level security;
alter table public.aire_firmas       enable row level security;
