-- Registro de las consultas al Registro Civil desde la Sede de Tramitación.
create table if not exists public.registro_civil_consultas (
  id bigint generated always as identity primary key,
  tramitador_id text not null,
  discord_id text,
  numero text,
  accion text not null check (accion in ('consulta', 'certificado')),
  created_at timestamptz not null default now()
);
create index if not exists registro_civil_consultas_discord_idx on public.registro_civil_consultas (discord_id, created_at desc);
create index if not exists registro_civil_consultas_tramitador_idx on public.registro_civil_consultas (tramitador_id, created_at desc);
alter table public.registro_civil_consultas enable row level security;
revoke all on public.registro_civil_consultas from public, anon, authenticated;
grant select, insert on public.registro_civil_consultas to service_role;
