-- Donaciones a los partidos en panedas (Ᵽ).
--
-- Quien dona paga desde su cuenta del banco (users_economy.bank), confirmando
-- con su PIN o passkey en el servidor. El importe se reparte:
--   · 50 % a la cuenta del partido (electa_partido_cuentas)
--   · 50 % al Estado (gobierno.balance y total_earned)
-- Si el importe es impar, la paneda que sobra va al Estado.
-- Lo recaudado por cada partido es público (transparencia); quién dona, no.

create table if not exists public.electa_partido_cuentas (
  partido_id      uuid primary key references public.electa_partidos(id) on delete cascade,
  saldo           bigint not null default 0 check (saldo >= 0),
  total_recibido  bigint not null default 0 check (total_recibido >= 0),
  donaciones      int not null default 0 check (donaciones >= 0),
  updated_at      timestamptz not null default now()
);

create table if not exists public.electa_partido_donaciones (
  id          bigserial primary key,
  partido_id  uuid not null references public.electa_partidos(id) on delete cascade,
  discord_id  text not null,
  importe     bigint not null check (importe between 10 and 1000000),
  al_partido  bigint not null check (al_partido >= 0),
  al_estado   bigint not null check (al_estado >= 0),
  created_at  timestamptz not null default now(),
  check (al_partido + al_estado = importe)
);
create index if not exists electa_partido_donaciones_persona on public.electa_partido_donaciones (discord_id, created_at desc);
create index if not exists electa_partido_donaciones_partido on public.electa_partido_donaciones (partido_id, created_at desc);

create or replace function public.aire_partido_donar(p_usuario text, p_siglas text, p_guild text, p_importe bigint)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_partido public.electa_partidos%rowtype;
  v_bank bigint;
  v_partido_parte bigint;
  v_estado_parte bigint;
begin
  if p_usuario !~ '^\d{15,22}$' then raise exception 'USUARIO'; end if;
  if p_importe is null or p_importe < 10 or p_importe > 1000000 then raise exception 'IMPORTE'; end if;
  select * into v_partido from public.electa_partidos
   where guild_id = p_guild and activo and upper(siglas) = upper(p_siglas) limit 1;
  if not found then raise exception 'NO_EXISTE'; end if;

  select coalesce(bank, 0) into v_bank from public.users_economy where id = p_usuario for update;
  if not found then raise exception 'SIN_CUENTA'; end if;
  if v_bank < p_importe then raise exception 'SALDO_INSUFICIENTE'; end if;

  v_partido_parte := p_importe / 2;
  v_estado_parte := p_importe - v_partido_parte;

  update public.users_economy set bank = coalesce(bank, 0) - p_importe, updated_at = now() where id = p_usuario;
  update public.gobierno set balance = coalesce(balance, 0) + v_estado_parte, total_earned = coalesce(total_earned, 0) + v_estado_parte
   where id = 'gobierno';
  if not found then raise exception 'SIN_GOBIERNO'; end if;
  insert into public.electa_partido_cuentas as c (partido_id, saldo, total_recibido, donaciones)
  values (v_partido.id, v_partido_parte, v_partido_parte, 1)
  on conflict (partido_id) do update
     set saldo = c.saldo + excluded.saldo, total_recibido = c.total_recibido + excluded.total_recibido,
         donaciones = c.donaciones + 1, updated_at = now();
  insert into public.electa_partido_donaciones (partido_id, discord_id, importe, al_partido, al_estado)
  values (v_partido.id, p_usuario, p_importe, v_partido_parte, v_estado_parte);

  return jsonb_build_object('siglas', v_partido.siglas, 'importe', p_importe,
    'al_partido', v_partido_parte, 'al_estado', v_estado_parte, 'saldo', v_bank - p_importe);
end $$;

-- ── Permisos ────────────────────────────────────────────────────────────────
alter table public.electa_partido_cuentas    enable row level security;
alter table public.electa_partido_donaciones enable row level security;
revoke all on public.electa_partido_cuentas, public.electa_partido_donaciones from anon, authenticated;
grant all on public.electa_partido_cuentas, public.electa_partido_donaciones to service_role;
grant usage, select on sequence public.electa_partido_donaciones_id_seq to service_role;
-- Lo recaudado por cada partido se puede leer desde la web (transparencia).
grant select (partido_id, total_recibido, donaciones) on public.electa_partido_cuentas to anon, authenticated;
drop policy if exists electa_partido_cuentas_publico on public.electa_partido_cuentas;
create policy electa_partido_cuentas_publico on public.electa_partido_cuentas for select to anon, authenticated using (true);

revoke all on function public.aire_partido_donar(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.aire_partido_donar(text, text, text, bigint) to service_role;
