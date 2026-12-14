-- Aiяǝ · fase V (e): WhatUP, mensajería entre ciudadanos con DPI verificado.
--
-- Chats directos (1:1) y grupos (hasta 100 personas), texto y fotos.
-- Los mensajes se guardan en este servidor: NO hay cifrado de extremo a
-- extremo, y la app lo dice. Solo el servidor (service_role) toca estas
-- tablas; el acceso de cada ciudadano lo comprueba aireWhatup.js.
-- Las fotos van al bucket privado «whatup» y se sirven con URL firmada.

create table if not exists public.whatup_chats (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in ('directo', 'grupo')),
  -- directo: «idMenor:idMayor», para no crear dos chats con la misma persona.
  clave       text unique,
  nombre      text check (nombre is null or char_length(nombre) between 1 and 60),
  descripcion text check (descripcion is null or char_length(descripcion) <= 300),
  foto        text,                       -- ruta dentro del bucket whatup
  creado_por  text not null,
  created_at  timestamptz not null default now(),
  ultimo_at   timestamptz not null default now(),
  check ((tipo = 'directo') = (clave is not null)),
  check (tipo = 'directo' or nombre is not null)
);

create table if not exists public.whatup_miembros (
  chat           uuid not null references public.whatup_chats(id) on delete cascade,
  discord_id     text not null,
  rol            text not null default 'miembro' check (rol in ('admin', 'miembro')),
  leido_hasta    bigint not null default 0,  -- último id de mensaje leído
  silenciado     boolean not null default false,
  escribiendo_at timestamptz,
  activo_at      timestamptz,                -- con el chat abierto (sin push)
  unido_at       timestamptz not null default now(),
  salido_at      timestamptz,                -- null = sigue en el chat
  primary key (chat, discord_id)
);
create index if not exists whatup_miembros_persona on public.whatup_miembros (discord_id) where salido_at is null;

create table if not exists public.whatup_mensajes (
  id         bigint generated always as identity primary key,
  chat       uuid not null references public.whatup_chats(id) on delete cascade,
  autor      text not null,
  tipo       text not null default 'texto' check (tipo in ('texto', 'foto', 'sistema')),
  texto      text check (texto is null or char_length(texto) <= 2000),
  foto       text,                           -- ruta dentro del bucket whatup
  responde_a bigint references public.whatup_mensajes(id) on delete set null,
  created_at timestamptz not null default now(),
  borrado_at timestamptz,
  check (tipo <> 'foto' or foto is not null),
  check (tipo = 'foto' or texto is not null)
);
create index if not exists whatup_mensajes_chat on public.whatup_mensajes (chat, id desc);
create index if not exists whatup_mensajes_autor on public.whatup_mensajes (autor, created_at desc);

create table if not exists public.whatup_bloqueos (
  quien      text not null,
  a          text not null,
  created_at timestamptz not null default now(),
  primary key (quien, a),
  check (quien <> a)
);

create table if not exists public.whatup_denuncias (
  id          bigint generated always as identity primary key,
  denunciante text not null,
  denunciado  text not null,
  chat        uuid references public.whatup_chats(id) on delete set null,
  mensaje     bigint references public.whatup_mensajes(id) on delete set null,
  texto       text,                          -- copia del mensaje denunciado
  motivo      text not null check (char_length(motivo) between 3 and 500),
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'revisada', 'descartada')),
  created_at  timestamptz not null default now(),
  revisada_por text,
  revisada_at timestamptz
);
create index if not exists whatup_denuncias_estado on public.whatup_denuncias (estado, created_at desc);

-- Cada mensaje mueve el chat arriba en la lista.
create or replace function public.whatup_tocar_chat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update whatup_chats set ultimo_at = new.created_at where id = new.chat;
  return new;
end $$;
drop trigger if exists whatup_tocar_chat on public.whatup_mensajes;
create trigger whatup_tocar_chat after insert on public.whatup_mensajes
  for each row execute function public.whatup_tocar_chat();

-- Lista de chats de una persona con el último mensaje y los no leídos.
create or replace function public.whatup_bandeja(p_usuario text)
returns table (
  chat uuid, tipo text, nombre text, foto text, ultimo_at timestamptz, silenciado boolean, rol text,
  sin_leer int, otro text, miembros int,
  ult_id bigint, ult_autor text, ult_tipo text, ult_texto text, ult_borrado boolean
)
language sql stable security definer set search_path = public as $$
  select c.id, c.tipo, c.nombre, c.foto, c.ultimo_at, m.silenciado, m.rol,
    (select count(*)::int from whatup_mensajes x
      where x.chat = c.id and x.id > m.leido_hasta and x.autor <> p_usuario
        and x.tipo <> 'sistema' and x.borrado_at is null),
    case when c.tipo = 'directo' then
      (select o.discord_id from whatup_miembros o where o.chat = c.id and o.discord_id <> p_usuario limit 1) end,
    (select count(*)::int from whatup_miembros o where o.chat = c.id and o.salido_at is null),
    u.id, u.autor, u.tipo, u.texto, u.borrado_at is not null
  from whatup_miembros m
  join whatup_chats c on c.id = m.chat
  left join lateral (
    select x.id, x.autor, x.tipo, x.texto, x.borrado_at from whatup_mensajes x
    where x.chat = c.id order by x.id desc limit 1
  ) u on true
  where m.discord_id = p_usuario and m.salido_at is null
  order by c.ultimo_at desc
  limit 300
$$;

-- Bucket privado para las fotos (5 MB, solo imágenes).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whatup', 'whatup', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

alter table public.whatup_chats     enable row level security;
alter table public.whatup_miembros  enable row level security;
alter table public.whatup_mensajes  enable row level security;
alter table public.whatup_bloqueos  enable row level security;
alter table public.whatup_denuncias enable row level security;

revoke all on public.whatup_chats, public.whatup_miembros, public.whatup_mensajes,
  public.whatup_bloqueos, public.whatup_denuncias from anon, authenticated;
revoke all on function public.whatup_bandeja(text) from public, anon, authenticated;
revoke all on function public.whatup_tocar_chat() from public, anon, authenticated;
grant all on public.whatup_chats, public.whatup_miembros, public.whatup_mensajes,
  public.whatup_bloqueos, public.whatup_denuncias to service_role;
grant execute on function public.whatup_bandeja(text) to service_role;
