-- Aiяǝ · fase V (f): Banco+ — huchas con interés, transferencias programadas y alertas.
--
-- HUCHAS
--   El dinero pasa de users_economy.bank a la hucha y vuelve (aire_hucha_mover).
--   Interés mensual pagado por el Estado (cuenta `gobierno`), el día 1:
--     · 0,5 % del SALDO MÍNIMO que tuvo cada hucha durante el mes (meter dinero
--       el día 30 y sacarlo el 1 no da nada; una hucha nueva empieza a contar
--       el mes siguiente).
--     · Base máxima por ciudadano: 100.000 Ᵽ (como mucho 500 Ᵽ al mes).
--     · Si el Gobierno no tiene saldo, no se paga a nadie más ese mes (nunca
--       queda en negativo). Cada mes se paga una sola vez (aire_intereses_pagos).
--
-- TRANSFERENCIAS PROGRAMADAS
--   Se autorizan con PIN/passkey al crearlas (servidor). Cada día pg_cron
--   ejecuta las que tocan con aire_transferir (mismos límites y bloqueos que
--   BuckMe). Si falla, se reintenta al día siguiente; a los 3 fallos se para.
--
-- ALERTAS
--   Disparador sobre banco_movimientos (que ya anota TODO cambio de bank):
--   aviso en la Bandeja si el saldo baja de un mínimo o un movimiento supera
--   un importe. Nunca bloquea la operación.

-- «9.000 Ᵽ»: miles con punto, como en la app.
create or replace function public.aire_pd(p bigint) returns text
language sql immutable set search_path = pg_catalog as $$ select replace(to_char(p, 'FM999,999,999,999'), ',', '.') $$;

-- ── Huchas ──────────────────────────────────────────────────────────────────
create table if not exists public.aire_huchas (
  id          uuid primary key default gen_random_uuid(),
  discord_id  text not null,
  nombre      text not null check (char_length(nombre) between 1 and 40),
  emoji       text check (emoji is null or char_length(emoji) <= 8),
  objetivo    bigint check (objetivo is null or objetivo between 1 and 100000000),
  saldo       bigint not null default 0 check (saldo >= 0),
  minimo_mes  bigint not null default 0 check (minimo_mes >= 0),
  intereses   bigint not null default 0,
  created_at  timestamptz not null default now(),
  cerrada_at  timestamptz
);
create index if not exists aire_huchas_persona on public.aire_huchas (discord_id) where cerrada_at is null;

create table if not exists public.aire_hucha_movimientos (
  id          bigserial primary key,
  hucha       uuid not null references public.aire_huchas(id),
  discord_id  text not null,
  tipo        text not null check (tipo in ('deposito', 'retirada', 'interes')),
  importe     bigint not null check (importe > 0),
  saldo       bigint not null,
  created_at  timestamptz not null default now()
);
create index if not exists aire_hucha_mov_persona on public.aire_hucha_movimientos (discord_id, created_at desc);
create index if not exists aire_hucha_mov_hucha on public.aire_hucha_movimientos (hucha, created_at desc);

create table if not exists public.aire_intereses_pagos (
  mes         date primary key,           -- primer día del mes pagado
  total       bigint not null,
  personas    int not null,
  sin_fondos  boolean not null default false,
  created_at  timestamptz not null default now()
);

/** Ingresar (importe > 0) o sacar (importe < 0) dinero de una hucha. Devuelve el saldo de la hucha. */
create or replace function public.aire_hucha_mover(p_usuario text, p_hucha uuid, p_importe bigint)
returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare h record; v_bank bigint;
begin
  if p_importe is null or p_importe = 0 or abs(p_importe) > 100000000 then raise exception 'IMPORTE'; end if;
  select * into h from aire_huchas where id = p_hucha and discord_id = p_usuario and cerrada_at is null for update;
  if not found then raise exception 'HUCHA'; end if;
  select coalesce(bank, 0) into v_bank from users_economy where id = p_usuario for update;
  if not found then raise exception 'SIN_CUENTA'; end if;
  if p_importe > 0 then
    if v_bank < p_importe then raise exception 'SALDO_INSUFICIENTE'; end if;
    update users_economy set bank = coalesce(bank, 0) - p_importe, updated_at = now() where id = p_usuario;
    update aire_huchas set saldo = saldo + p_importe where id = p_hucha returning saldo into h.saldo;
  else
    if h.saldo < -p_importe then raise exception 'HUCHA_INSUFICIENTE'; end if;
    update users_economy set bank = coalesce(bank, 0) - p_importe, updated_at = now() where id = p_usuario;
    update aire_huchas set saldo = saldo + p_importe, minimo_mes = least(minimo_mes, saldo + p_importe)
      where id = p_hucha returning saldo into h.saldo;
  end if;
  insert into aire_hucha_movimientos (hucha, discord_id, tipo, importe, saldo)
    values (p_hucha, p_usuario, case when p_importe > 0 then 'deposito' else 'retirada' end, abs(p_importe), h.saldo);
  return h.saldo;
end $$;

/** Cierra una hucha devolviendo todo su saldo al banco. */
create or replace function public.aire_hucha_cerrar(p_usuario text, p_hucha uuid)
returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_saldo bigint;
begin
  select saldo into v_saldo from aire_huchas where id = p_hucha and discord_id = p_usuario and cerrada_at is null for update;
  if not found then raise exception 'HUCHA'; end if;
  if v_saldo > 0 then perform aire_hucha_mover(p_usuario, p_hucha, -v_saldo); end if;
  update aire_huchas set cerrada_at = now() where id = p_hucha;
  return v_saldo;
end $$;

/** Paga los intereses del mes anterior (pg_cron, día 1). Idempotente por mes. */
create or replace function public.aire_huchas_intereses(
  p_hoy date default (now() at time zone 'Europe/Madrid')::date,
  p_tasa numeric default 0.005, p_base_max bigint default 100000
) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_mes date := (date_trunc('month', p_hoy) - interval '1 month')::date;
  v_gob bigint; v_total bigint := 0; v_personas int := 0; v_sin boolean := false;
  p record; h record; v_int bigint; v_reparto bigint; v_parte bigint; v_primera uuid;
begin
  if exists (select 1 from aire_intereses_pagos where mes = v_mes) then return 0; end if;
  select coalesce(balance, 0) into v_gob from gobierno where id = 'gobierno' for update;
  if not found then raise exception 'SIN_GOBIERNO'; end if;

  for p in
    select discord_id, sum(minimo_mes) as base from aire_huchas
    where cerrada_at is null and minimo_mes > 0 group by discord_id order by discord_id
  loop
    v_int := floor(least(p.base, p_base_max) * p_tasa);
    continue when v_int < 1;
    if v_int > v_gob then v_sin := true; exit; end if;
    -- Reparto entre sus huchas según su saldo mínimo; lo que sobra del redondeo, a la mayor.
    v_reparto := v_int; v_primera := null;
    for h in select id, minimo_mes from aire_huchas where discord_id = p.discord_id and cerrada_at is null and minimo_mes > 0
             order by minimo_mes desc, id loop
      v_primera := coalesce(v_primera, h.id);
      v_parte := floor(v_int * h.minimo_mes::numeric / p.base);
      continue when v_parte < 1;
      update aire_huchas set saldo = saldo + v_parte, intereses = intereses + v_parte where id = h.id;
      v_reparto := v_reparto - v_parte;
    end loop;
    if v_reparto > 0 then
      update aire_huchas set saldo = saldo + v_reparto, intereses = intereses + v_reparto where id = v_primera;
    end if;
    insert into aire_hucha_movimientos (hucha, discord_id, tipo, importe, saldo)
      select m.hucha, p.discord_id, 'interes', m.parte, x.saldo
      from (select id as hucha, floor(v_int * minimo_mes::numeric / p.base)::bigint
                   + case when id = v_primera then v_reparto else 0 end as parte
            from aire_huchas where discord_id = p.discord_id and cerrada_at is null and minimo_mes > 0) m
      join aire_huchas x on x.id = m.hucha where m.parte > 0;
    v_gob := v_gob - v_int; v_total := v_total + v_int; v_personas := v_personas + 1;
    begin
      insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
      values (p.discord_id, 'banco', format('Intereses de tus huchas: %s Ᵽ', public.aire_pd(v_int)),
              'El Estado Paniense te ha abonado los intereses del mes en tus huchas.', '/app/huchas');
    exception when others then null;
    end;
  end loop;

  update gobierno set balance = coalesce(balance, 0) - v_total, total_withdrawn = coalesce(total_withdrawn, 0) + v_total where id = 'gobierno';
  -- Empieza el mes nuevo: lo que hay ahora es el mínimo de partida.
  update aire_huchas set minimo_mes = saldo where cerrada_at is null;
  insert into aire_intereses_pagos (mes, total, personas, sin_fondos) values (v_mes, v_total, v_personas, v_sin);
  return v_total;
end $$;

-- ── Transferencias programadas ──────────────────────────────────────────────
create table if not exists public.aire_programadas (
  id           uuid primary key default gen_random_uuid(),
  emisor       text not null,
  receptor     text not null check (receptor <> emisor),
  importe      bigint not null check (importe between 1 and 200000),
  concepto     text check (concepto is null or char_length(concepto) <= 80),
  frecuencia   text not null check (frecuencia in ('una', 'semanal', 'mensual')),
  proxima      date not null,
  hasta        date,
  activa       boolean not null default true,
  ejecuciones  int not null default 0,
  fallos       int not null default 0,
  ultima_at    timestamptz,
  ultimo_error text,
  created_at   timestamptz not null default now()
);
create index if not exists aire_programadas_toca on public.aire_programadas (proxima) where activa;
create index if not exists aire_programadas_emisor on public.aire_programadas (emisor, created_at desc);

create or replace function public.aire_programadas_diario(p_hoy date default (now() at time zone 'Europe/Madrid')::date)
returns int
language plpgsql security definer set search_path = pg_catalog, public as $$
declare r record; v_hechas int := 0; v_sig date; v_msg text;
begin
  for r in select * from aire_programadas where activa and proxima <= p_hoy order by created_at for update skip locked loop
    begin
      perform aire_transferir(r.emisor, r.receptor, r.importe, coalesce(r.concepto, 'Transferencia programada'), 'envio');
      v_sig := case r.frecuencia when 'semanal' then r.proxima + 7 when 'mensual' then (r.proxima + interval '1 month')::date else null end;
      -- Si se quedó atrás varios periodos, salta al próximo futuro (no paga atrasos de golpe).
      while v_sig is not null and v_sig <= p_hoy loop
        v_sig := case r.frecuencia when 'semanal' then v_sig + 7 else (v_sig + interval '1 month')::date end;
      end loop;
      update aire_programadas set ejecuciones = ejecuciones + 1, fallos = 0, ultimo_error = null, ultima_at = now(),
        proxima = coalesce(v_sig, proxima), activa = v_sig is not null and (hasta is null or v_sig <= hasta)
        where id = r.id;
      v_hechas := v_hechas + 1;
      begin
        insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
        values (r.receptor, 'buckme', format('Has recibido %s Ᵽ', public.aire_pd(r.importe)),
                coalesce('«' || r.concepto || '» · ', '') || 'Transferencia programada.', '/app/banco');
      exception when others then null;
      end;
    exception when others then
      v_msg := split_part(sqlerrm, ':', 1);
      update aire_programadas set fallos = fallos + 1, ultimo_error = v_msg, activa = fallos + 1 < 3 where id = r.id;
      begin
        insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
        values (r.emisor, 'banco',
                case when r.fallos + 1 >= 3 then 'Transferencia programada parada' else 'No se pudo hacer una transferencia programada' end,
                format('%s Ᵽ: %s. %s', public.aire_pd(r.importe),
                  case v_msg when 'SALDO_INSUFICIENTE' then 'no tenías saldo suficiente' when 'LIMITE_DIA' then 'superaba tu límite diario'
                    when 'LIMITE_MES' then 'superaba tu límite mensual' else 'error en la operación' end,
                  case when r.fallos + 1 >= 3 then 'Se ha parado tras 3 intentos.' else 'Se volverá a intentar mañana.' end),
                '/app/banco');
      exception when others then null;
      end;
    end;
  end loop;
  return v_hechas;
end $$;

-- ── Alertas ─────────────────────────────────────────────────────────────────
create table if not exists public.aire_alertas (
  discord_id        text primary key,
  saldo_minimo      bigint check (saldo_minimo is null or saldo_minimo between 1 and 100000000),
  movimiento_mayor  bigint check (movimiento_mayor is null or movimiento_mayor between 1 and 100000000),
  updated_at        timestamptz not null default now()
);

create or replace function public.aire_alertas_banco()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare a record; v_antes bigint;
begin
  select * into a from aire_alertas where discord_id = new.discord_id;
  if not found then return null; end if;
  v_antes := new.saldo - new.delta;
  begin
    if a.movimiento_mayor is not null and abs(new.delta) >= a.movimiento_mayor then
      insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
      values (new.discord_id, 'banco',
              format('%s de %s Ᵽ en tu cuenta', case when new.delta > 0 then 'Ingreso' else 'Cargo' end, public.aire_pd(abs(new.delta))),
              format('Saldo: %s Ᵽ.', public.aire_pd(new.saldo)), '/app/banco');
    end if;
    if a.saldo_minimo is not null and v_antes >= a.saldo_minimo and new.saldo < a.saldo_minimo then
      insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
      values (new.discord_id, 'banco', format('Tu saldo ha bajado de %s Ᵽ', public.aire_pd(a.saldo_minimo)),
              format('Ahora tienes %s Ᵽ en el banco.', public.aire_pd(new.saldo)), '/app/banco');
    end if;
  exception when others then
    raise warning 'aire_alertas_banco: %', sqlerrm;   -- nunca bloquea
  end;
  return null;
end $$;
drop trigger if exists aire_alertas_banco on public.banco_movimientos;
create trigger aire_alertas_banco after insert on public.banco_movimientos
  for each row execute function public.aire_alertas_banco();

-- ── Permisos ────────────────────────────────────────────────────────────────
alter table public.aire_huchas            enable row level security;
alter table public.aire_hucha_movimientos enable row level security;
alter table public.aire_intereses_pagos   enable row level security;
alter table public.aire_programadas       enable row level security;
alter table public.aire_alertas           enable row level security;
revoke all on public.aire_huchas, public.aire_hucha_movimientos, public.aire_intereses_pagos,
  public.aire_programadas, public.aire_alertas from anon, authenticated;
grant all on public.aire_huchas, public.aire_hucha_movimientos, public.aire_intereses_pagos,
  public.aire_programadas, public.aire_alertas to service_role;
grant usage, select on sequence public.aire_hucha_movimientos_id_seq to service_role;
revoke all on function public.aire_hucha_mover(text, uuid, bigint), public.aire_hucha_cerrar(text, uuid),
  public.aire_huchas_intereses(date, numeric, bigint), public.aire_programadas_diario(date),
  public.aire_alertas_banco() from public, anon, authenticated;
grant execute on function public.aire_hucha_mover(text, uuid, bigint), public.aire_hucha_cerrar(text, uuid),
  public.aire_huchas_intereses(date, numeric, bigint), public.aire_programadas_diario(date) to service_role;

-- ── Tareas diarias ──────────────────────────────────────────────────────────
select cron.unschedule(jobid) from cron.job where jobname in ('aire-huchas-intereses', 'aire-programadas-diario');
select cron.schedule('aire-huchas-intereses', '23 4 1 * *', 'select public.aire_huchas_intereses()');
select cron.schedule('aire-programadas-diario', '41 7 * * *', 'select public.aire_programadas_diario()');
