-- Carpeta ciudadana: bandeja, trámites, accesos, certificados y notificaciones push.
-- Solo el servidor (service_role) lee y escribe: RLS activado y sin políticas públicas.

create sequence if not exists carpeta_tramites_numero_seq;

create table if not exists public.carpeta_tramites (
  id bigint generated always as identity primary key,
  numero text not null unique default ('EXP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('carpeta_tramites_numero_seq')::text, 6, '0')),
  discord_id text not null,
  tipo text not null check (tipo in ('cambio_datos','cambio_region','matrimonio','adopcion','denuncia','reclamacion','afiliacion','baja_partido','candidatura','borrado_datos','otro')),
  asunto text not null check (char_length(asunto) between 3 and 120),
  detalle text not null default '' check (char_length(detalle) <= 2000),
  datos jsonb not null default '{}'::jsonb,
  estado text not null default 'recibido' check (estado in ('recibido','en_revision','resuelto','rechazado','cancelado')),
  respuesta text check (char_length(respuesta) <= 2000),
  resuelto_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists carpeta_tramites_discord_idx on public.carpeta_tramites (discord_id, created_at desc);
create index if not exists carpeta_tramites_estado_idx on public.carpeta_tramites (estado, created_at desc);

create table if not exists public.carpeta_notificaciones (
  id bigint generated always as identity primary key,
  discord_id text,              -- null = aviso para todos los ciudadanos
  tipo text not null default 'aviso',
  titulo text not null check (char_length(titulo) between 1 and 120),
  cuerpo text not null default '' check (char_length(cuerpo) <= 600),
  enlace text check (enlace is null or enlace ~ '^/[^/]'),
  created_at timestamptz not null default now()
);
create index if not exists carpeta_notificaciones_idx on public.carpeta_notificaciones (discord_id, created_at desc);

-- Lecturas por ciudadano (también para avisos generales con discord_id null).
create table if not exists public.carpeta_notificaciones_leidas (
  notificacion_id bigint not null references public.carpeta_notificaciones(id) on delete cascade,
  discord_id text not null,
  leida_at timestamptz not null default now(),
  primary key (notificacion_id, discord_id)
);

create table if not exists public.carpeta_accesos (
  id bigint generated always as identity primary key,
  discord_id text not null,
  accion text not null,
  dispositivo text,
  pais text,
  created_at timestamptz not null default now()
);
create index if not exists carpeta_accesos_idx on public.carpeta_accesos (discord_id, created_at desc);

create table if not exists public.carpeta_certificados (
  codigo text primary key,
  discord_id text not null,
  tipo text not null check (tipo in ('buena_conducta')),
  datos jsonb not null,
  emitido_at timestamptz not null default now(),
  caduca_at timestamptz not null default (now() + interval '90 days')
);
create index if not exists carpeta_certificados_idx on public.carpeta_certificados (discord_id, emitido_at desc);

create table if not exists public.push_suscripciones (
  endpoint text primary key,
  discord_id text not null,
  p256dh text not null,
  auth text not null,
  dispositivo text,
  created_at timestamptz not null default now()
);
create index if not exists push_suscripciones_discord_idx on public.push_suscripciones (discord_id);

alter table public.carpeta_tramites enable row level security;
alter table public.carpeta_notificaciones enable row level security;
alter table public.carpeta_notificaciones_leidas enable row level security;
alter table public.carpeta_accesos enable row level security;
alter table public.carpeta_certificados enable row level security;
alter table public.push_suscripciones enable row level security;
