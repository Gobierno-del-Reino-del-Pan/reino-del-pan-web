-- Puente web ⇄ bots para los comandos de administración.
-- La web (service_role) encola; cada bot (service_role) reclama, ejecuta y responde.
create table if not exists public.admin_comandos_catalogo (
  bot text not null,
  guild_id text not null,
  comando text not null,
  descripcion text not null default '',
  parametros jsonb not null default '[]'::jsonb,
  actualizado timestamptz not null default now(),
  primary key (bot, guild_id, comando)
);

create table if not exists public.admin_comandos (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  iniciado_en timestamptz,
  terminado_en timestamptz,
  bot text not null,
  guild_id text not null,
  comando text not null,
  argumentos jsonb not null default '{}'::jsonb,
  canal_id text,
  admin_id text not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'ejecutando', 'en_curso', 'hecho', 'error', 'cancelado')),
  respuesta jsonb,
  archivos jsonb,
  requiere_discord boolean not null default false,
  error text
);
create index if not exists admin_comandos_cola_idx on public.admin_comandos (bot, guild_id, estado, creado_en);
create index if not exists admin_comandos_creado_idx on public.admin_comandos (creado_en desc);

alter table public.admin_comandos_catalogo enable row level security;
alter table public.admin_comandos enable row level security;
revoke all on public.admin_comandos_catalogo from anon, authenticated;
revoke all on public.admin_comandos from anon, authenticated;
