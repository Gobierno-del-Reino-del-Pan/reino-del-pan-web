-- Aiяǝ · fase V (c): registro de vehículos (IVTM anual) y de viviendas (IBI trimestral).
--
-- Cómo se cobra
--   · Cada impuesto genera un RECIBO en aire_recibos (pendiente → pagado).
--   · Los recibos se cargan en la cuenta del banco («bank»), nunca en el
--     efectivo, y nunca dejan el saldo en negativo: si no hay saldo, el recibo
--     queda pendiente y se reintenta cada día (o lo pagas tú desde la app).
--   · Lo cobrado sale de la circulación y queda como recaudación de Hacienda
--     (suma de aire_recibos pagados), por región y municipio.
--
-- Importes (en Ᵽ)
--   · IVTM: 1,5 % del valor del vehículo al año (mín. 30 Ᵽ, máx. 5.000 Ᵽ).
--     Ciclomotores y bicis eléctricas: 30 Ᵽ fijos. Se cobra al darlo de alta
--     (la parte del año que queda, por trimestres) y cada 1 de enero.
--   · IBI: 0,5 % del valor catastral al año, en 4 recibos (1 ene, 1 abr,
--     1 jul y 1 oct). Valor catastral = m² × precio del m² del municipio
--     (capitales de el Tiempo; un pueblo vale el 60 % de su capital).
--
-- Programación: pg_cron ejecuta aire_tributos_diario() cada día a las 03:17
-- (UTC). La función es idempotente: un periodo no se factura dos veces.

-- ── Municipios: las 6 ciudades de «el Tiempo» y precio del m² ─────────────
create table if not exists public.aire_municipios (
  id          text primary key,
  nombre      text not null,
  region      text not null,               -- como en dpis.region
  capital     boolean not null default true,
  precio_m2   integer not null check (precio_m2 > 0)
);
insert into public.aire_municipios (id, nombre, region, capital, precio_m2) values
  ('pantopia',      'Pantopía',       'BAGUETTE',   true, 1200),
  ('pimbolandia',   'Pimbolandia',    'PIMBO',      true, 1000),
  ('pretzelopolis', 'Pretzelópolis',  'PRETZEL',    true, 1000),
  ('vila-croissant','Vila Croissant', 'CROISSANT',  true,  900),
  ('chinpan',       'ChinPan',        'SIN GLUTEN', true,  900),
  ('arepa',         'Arepa',          'PAN PLANO',  true,  800)
on conflict (id) do nothing;
alter table public.aire_municipios enable row level security;

-- ── Vehículos ───────────────────────────────────────────────────────────────
create table if not exists public.aire_vehiculos (
  id          uuid primary key default gen_random_uuid(),
  discord_id  text not null,
  matricula   text not null unique,         -- 0000 PAN
  tipo        text not null check (tipo in ('ciclomotor','moto','turismo','furgoneta','camion','autobus')),
  marca       text not null check (char_length(marca) between 1 and 40),
  modelo      text not null check (char_length(modelo) between 1 and 40),
  color       text,
  valor       bigint not null check (valor between 100 and 100000000),
  alta        date not null default current_date,
  baja        date,
  created_at  timestamptz not null default now()
);
create index if not exists aire_vehiculos_usuario on public.aire_vehiculos (discord_id) where baja is null;
alter table public.aire_vehiculos enable row level security;

-- ── Viviendas ───────────────────────────────────────────────────────────────
create table if not exists public.aire_viviendas (
  id          uuid primary key default gen_random_uuid(),
  discord_id  text not null,
  referencia  text not null unique,         -- referencia catastral PAN-…
  tipo        text not null check (tipo in ('piso','casa','chalet','atico','local')),
  municipio   text references public.aire_municipios(id),   -- capital…
  pueblo      text check (pueblo is null or char_length(pueblo) between 2 and 40), -- …o un pueblo de la región
  region      text not null,
  direccion   text not null check (char_length(direccion) between 3 and 80),
  m2          integer not null check (m2 between 15 and 2000),
  valor       bigint not null,               -- valor catastral (lo calcula el servidor)
  habitual    boolean not null default false,
  alta        date not null default current_date,
  baja        date,
  created_at  timestamptz not null default now(),
  check ((municipio is null) <> (pueblo is null))
);
create index if not exists aire_viviendas_usuario on public.aire_viviendas (discord_id) where baja is null;
alter table public.aire_viviendas enable row level security;

-- ── Recibos ─────────────────────────────────────────────────────────────────
create table if not exists public.aire_recibos (
  id          uuid primary key default gen_random_uuid(),
  discord_id  text not null,
  impuesto    text not null check (impuesto in ('ivtm','ibi')),
  vehiculo    uuid references public.aire_vehiculos(id),
  vivienda    uuid references public.aire_viviendas(id),
  periodo     text not null,                  -- '2027' (IVTM) o '2027-T1' (IBI)
  concepto    text not null,
  importe     bigint not null check (importe > 0),
  region      text,
  municipio   text,
  estado      text not null default 'pendiente' check (estado in ('pendiente','pagado','anulado')),
  emitido_at  timestamptz not null default now(),
  pagado_at   timestamptz,
  intentos    integer not null default 0,
  check ((impuesto = 'ivtm') = (vehiculo is not null)),
  check ((impuesto = 'ibi') = (vivienda is not null))
);
create unique index if not exists aire_recibos_unico_ivtm on public.aire_recibos (vehiculo, periodo) where vehiculo is not null;
create unique index if not exists aire_recibos_unico_ibi on public.aire_recibos (vivienda, periodo) where vivienda is not null;
create index if not exists aire_recibos_usuario on public.aire_recibos (discord_id, emitido_at desc);
create index if not exists aire_recibos_pendientes on public.aire_recibos (estado) where estado = 'pendiente';
alter table public.aire_recibos enable row level security;

-- ── Importes ────────────────────────────────────────────────────────────────
create or replace function public.aire_ivtm_anual(p_tipo text, p_valor bigint)
returns bigint language sql immutable as $$
  select case when p_tipo = 'ciclomotor' then 30
              else least(5000, greatest(30, round(p_valor * 0.015)))::bigint end
$$;

create or replace function public.aire_ibi_trimestral(p_valor bigint)
returns bigint language sql immutable as $$
  select greatest(1, round(p_valor * 0.005 / 4))::bigint
$$;

-- ── Cobrar un recibo (desde la app o desde el cobro diario) ─────────────────
-- Devuelve true si se ha pagado. Nunca deja el saldo en negativo.
create or replace function public.aire_recibo_cobrar(p_recibo uuid, p_usuario text default null)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare r aire_recibos%rowtype; v_saldo bigint;
begin
  select * into r from aire_recibos where id = p_recibo for update;
  if not found then raise exception 'RECIBO'; end if;
  if p_usuario is not null and r.discord_id <> p_usuario then raise exception 'RECIBO'; end if;
  if r.estado <> 'pendiente' then return r.estado = 'pagado'; end if;
  select coalesce(bank, 0) into v_saldo from users_economy where id = r.discord_id for update;
  if not found or v_saldo < r.importe then
    update aire_recibos set intentos = intentos + 1 where id = r.id;
    return false;
  end if;
  update users_economy set bank = coalesce(bank, 0) - r.importe, updated_at = now() where id = r.discord_id;
  update aire_recibos set estado = 'pagado', pagado_at = now(), intentos = intentos + 1 where id = r.id;
  return true;
end $$;

-- ── Emitir los recibos que tocan y cobrar los pendientes ────────────────────
create or replace function public.aire_tributos_diario(p_hoy date default (now() at time zone 'Europe/Madrid')::date)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_anio text := to_char(p_hoy, 'YYYY');
  v_tri text := to_char(p_hoy, 'YYYY') || '-T' || extract(quarter from p_hoy)::int;
  v_inicio_tri date := date_trunc('quarter', p_hoy)::date;
  n_ivtm int := 0; n_ibi int := 0; n_pagados int := 0; r record;
begin
  -- IVTM del año en curso para todo vehículo en alta (el del año de alta se
  -- emite al registrarlo, prorrateado; aquí solo falta si no existe).
  insert into aire_recibos (discord_id, impuesto, vehiculo, periodo, concepto, importe)
  select v.discord_id, 'ivtm', v.id, v_anio, 'IVTM ' || v_anio || ' · ' || v.matricula, aire_ivtm_anual(v.tipo, v.valor)
    from aire_vehiculos v
   where v.baja is null and v.alta <= p_hoy
  on conflict do nothing;
  get diagnostics n_ivtm = row_count;

  -- IBI del trimestre en curso para toda vivienda dada de alta ANTES de que
  -- empezara el trimestre (el trimestre del alta no se paga).
  insert into aire_recibos (discord_id, impuesto, vivienda, periodo, concepto, importe, region, municipio)
  select h.discord_id, 'ibi', h.id, v_tri, 'IBI ' || v_tri || ' · ' || h.referencia, aire_ibi_trimestral(h.valor),
         h.region, coalesce(h.municipio, h.pueblo)
    from aire_viviendas h
   where h.baja is null and h.alta < v_inicio_tri
  on conflict do nothing;
  get diagnostics n_ibi = row_count;

  -- Domiciliación: se intenta cobrar todo lo pendiente.
  for r in select id from aire_recibos where estado = 'pendiente' order by emitido_at loop
    if aire_recibo_cobrar(r.id) then n_pagados := n_pagados + 1; end if;
  end loop;
  return jsonb_build_object('ivtm', n_ivtm, 'ibi', n_ibi, 'pagados', n_pagados);
end $$;

revoke all on function public.aire_recibo_cobrar(uuid, text) from public, anon, authenticated;
revoke all on function public.aire_tributos_diario(date) from public, anon, authenticated;
grant execute on function public.aire_recibo_cobrar(uuid, text) to service_role;
grant execute on function public.aire_tributos_diario(date) to service_role;

-- ── Programación diaria ─────────────────────────────────────────────────────
create extension if not exists pg_cron;
select cron.schedule('aire-tributos-diario', '17 3 * * *', $$select public.aire_tributos_diario()$$);
