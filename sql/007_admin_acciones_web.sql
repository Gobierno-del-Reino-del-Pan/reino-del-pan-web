-- Historial de acciones de administración hechas desde la Carpeta web.
-- Solo el servidor (service_role) escribe y lee; RLS sin políticas públicas.
create table if not exists public.admin_acciones_web (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  guild_id text,
  admin_id text not null,
  accion text not null,
  objetivo_id text,
  detalle jsonb not null default '{}'::jsonb
);
create index if not exists admin_acciones_web_creado_idx on public.admin_acciones_web (creado_en desc);
alter table public.admin_acciones_web enable row level security;
revoke all on public.admin_acciones_web from anon, authenticated;
