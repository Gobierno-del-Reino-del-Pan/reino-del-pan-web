-- Registro de entradas al servidor de Discord desde /acceso (TikTok y otras redes).
-- Solo lo escribe y lee el servidor (service_role); RLS sin políticas bloquea anon/authenticated.

begin;

create table if not exists public.accesos_servidor (
    id bigint generated always as identity primary key,
    discord_id text not null,
    username text,
    origen text not null default 'web',
    resultado text not null check (resultado in ('unido', 'ya_miembro', 'baneado', 'limite_servidores', 'error')),
    detalle text,
    created_at timestamptz not null default now()
);

create index if not exists accesos_servidor_created_at_idx on public.accesos_servidor (created_at desc);
create index if not exists accesos_servidor_discord_id_idx on public.accesos_servidor (discord_id);

alter table public.accesos_servidor enable row level security;
revoke all on public.accesos_servidor from public, anon, authenticated;
grant select, insert on public.accesos_servidor to service_role;

commit;
