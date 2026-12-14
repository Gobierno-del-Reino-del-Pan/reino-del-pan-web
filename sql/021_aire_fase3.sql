-- Aiяǝ · fase III: cuenta con IBAN, BuckMe, tarjeta de débito, carnet B y fotos.
--
-- El dinero es SIEMPRE users_economy.bank (el saldo «banco» del bot): aquí no
-- se crea ningún saldo nuevo. Todas las tablas son solo para el servidor
-- (RLS activado y sin políticas: solo entra la service_role).

-- ── Cuenta Aiяǝ: IBAN, tarjeta y PIN ────────────────────────────────────────
create table if not exists public.aire_cuentas (
  discord_id       text primary key references public.users_economy(id) on delete cascade,
  iban             text not null unique check (iban ~ '^PN[0-9]{2}[0-9]{20}$'),
  tarjeta          char(16) not null unique check (tarjeta ~ '^[0-9]{16}$'),
  tarjeta_caduca   date not null,
  tarjeta_activa   boolean not null default true,
  pin_hash         text not null,                -- scrypt$sal$hash (nunca el PIN)
  pin_fallos       smallint not null default 0,
  bloqueada_hasta  timestamptz,
  created_at       timestamptz not null default now()
);

-- Face ID / huella (WebAuthn) como alternativa al PIN.
create table if not exists public.aire_passkeys (
  credential_id text primary key,
  discord_id    text not null references public.aire_cuentas(discord_id) on delete cascade,
  public_key    text not null,
  counter       bigint not null default 0,
  transports    text[] not null default '{}',
  nombre        text,
  created_at    timestamptz not null default now(),
  usada_at      timestamptz
);
create index if not exists aire_passkeys_usuario on public.aire_passkeys(discord_id);

-- Retos WebAuthn ya usados (evita repetir una firma).
create table if not exists public.aire_retos_usados (
  reto      text primary key,
  usado_at  timestamptz not null default now()
);

-- ── Movimientos BuckMe ──────────────────────────────────────────────────────
create table if not exists public.aire_movimientos (
  id          uuid primary key default gen_random_uuid(),
  emisor      text not null references public.users_economy(id),
  receptor    text not null references public.users_economy(id),
  importe     bigint not null check (importe between 1 and 200000),
  concepto    text check (char_length(concepto) <= 80),
  tipo        text not null check (tipo in ('envio','solicitud','qr','iban')),
  created_at  timestamptz not null default now()
);
create index if not exists aire_mov_emisor   on public.aire_movimientos(emisor, created_at desc);
create index if not exists aire_mov_receptor on public.aire_movimientos(receptor, created_at desc);

-- Pedir dinero.
create table if not exists public.aire_solicitudes (
  id           uuid primary key default gen_random_uuid(),
  solicitante  text not null references public.users_economy(id),
  pagador      text not null references public.users_economy(id),
  importe      bigint not null check (importe between 1 and 200000),
  concepto     text check (char_length(concepto) <= 80),
  estado       text not null default 'pendiente' check (estado in ('pendiente','pagada','rechazada','cancelada')),
  movimiento   uuid references public.aire_movimientos(id),
  created_at   timestamptz not null default now(),
  resuelta_at  timestamptz,
  check (solicitante <> pagador)
);
create index if not exists aire_sol_pagador on public.aire_solicitudes(pagador, estado);
create index if not exists aire_sol_solicitante on public.aire_solicitudes(solicitante, created_at desc);

-- Transferencia BuckMe. Límites: 200.000 por envío, 1.000.000 al día y
-- 2.000.000 al mes (hora de Madrid), contando solo lo ENVIADO por Aiяǝ.
create or replace function public.aire_transferir(
  p_emisor text, p_receptor text, p_importe bigint, p_concepto text,
  p_tipo text, p_solicitud uuid default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_saldo bigint; v_dia bigint; v_mes bigint; v_id uuid;
  v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  v_mes0 timestamptz := date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
begin
  if p_importe is null or p_importe < 1 or p_importe > 200000 then raise exception 'LIMITE_ENVIO'; end if;
  if p_emisor = p_receptor then raise exception 'MISMO_USUARIO'; end if;
  if p_tipo not in ('envio','solicitud','qr','iban') then raise exception 'TIPO'; end if;

  -- Bloqueo en orden fijo para evitar interbloqueos.
  perform 1 from users_economy where id in (p_emisor, p_receptor) order by id for update;
  select coalesce(bank,0) into v_saldo from users_economy where id = p_emisor;
  if not found then raise exception 'SIN_CUENTA'; end if;
  if not exists (select 1 from users_economy where id = p_receptor) then raise exception 'DESTINO_NO_EXISTE'; end if;

  select coalesce(sum(importe) filter (where created_at >= v_hoy), 0), coalesce(sum(importe), 0)
    into v_dia, v_mes from aire_movimientos where emisor = p_emisor and created_at >= v_mes0;
  if v_dia + p_importe > 1000000 then raise exception 'LIMITE_DIA'; end if;
  if v_mes + p_importe > 2000000 then raise exception 'LIMITE_MES'; end if;
  if v_saldo < p_importe then raise exception 'SALDO_INSUFICIENTE'; end if;

  if p_solicitud is not null then
    update aire_solicitudes set estado = 'pagada', resuelta_at = now()
      where id = p_solicitud and pagador = p_emisor and solicitante = p_receptor
        and importe = p_importe and estado = 'pendiente';
    if not found then raise exception 'SOLICITUD'; end if;
  end if;

  update users_economy set bank = coalesce(bank,0) - p_importe, updated_at = now() where id = p_emisor;
  update users_economy set bank = coalesce(bank,0) + p_importe, updated_at = now() where id = p_receptor;
  insert into aire_movimientos (emisor, receptor, importe, concepto, tipo)
    values (p_emisor, p_receptor, p_importe, nullif(btrim(p_concepto), ''), p_tipo) returning id into v_id;
  if p_solicitud is not null then update aire_solicitudes set movimiento = v_id where id = p_solicitud; end if;
  return v_id;
end $$;
revoke all on function public.aire_transferir(text,text,bigint,text,text,uuid) from public, anon, authenticated;
grant execute on function public.aire_transferir(text,text,bigint,text,text,uuid) to service_role;

-- ── Carnet de conducir B ────────────────────────────────────────────────────
create table if not exists public.aire_examenes (
  id          uuid primary key default gen_random_uuid(),
  discord_id  text not null,
  preguntas   smallint[] not null,               -- 5 preguntas de un banco de 20 (en el servidor)
  respuestas  smallint[],
  aciertos    smallint,
  aprobado    boolean,
  created_at  timestamptz not null default now(),
  corregido_at timestamptz
);
create index if not exists aire_examenes_usuario on public.aire_examenes(discord_id, created_at desc);

create table if not exists public.aire_carnets (
  discord_id  text primary key,
  numero      text not null unique,
  clase       text not null default 'B' check (clase = 'B'),
  expedido    date not null default current_date,
  caduca      date not null,
  examen      uuid references public.aire_examenes(id),
  created_at  timestamptz not null default now()
);

-- ── Fotos: perfil y documentos ──────────────────────────────────────────────
create table if not exists public.aire_fotos (
  discord_id      text primary key,
  perfil_url      text,                          -- avatar de la app
  documentos_url  text,                          -- DPI y carnet
  updated_at      timestamptz not null default now()
);
create table if not exists public.aire_fotos_registro (
  id          bigint generated always as identity primary key,
  discord_id  text not null,
  destino     text not null check (destino in ('perfil','documentos','ambos')),
  accion      text not null check (accion in ('cambio','retirada')),
  url         text,
  por         text not null,                     -- el titular o el admin que la retira
  created_at  timestamptz not null default now()
);
create index if not exists aire_fotos_reg_fecha on public.aire_fotos_registro(created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aire-fotos', 'aire-fotos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- ── Solo el servidor ────────────────────────────────────────────────────────
alter table public.aire_cuentas         enable row level security;
alter table public.aire_passkeys        enable row level security;
alter table public.aire_retos_usados    enable row level security;
alter table public.aire_movimientos     enable row level security;
alter table public.aire_solicitudes     enable row level security;
alter table public.aire_examenes        enable row level security;
alter table public.aire_carnets         enable row level security;
alter table public.aire_fotos           enable row level security;
alter table public.aire_fotos_registro  enable row level security;
