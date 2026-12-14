-- Aiяǝ · fase V: registro de TODOS los cambios del EFECTIVO (users_economy.cash).
--
-- Igual que sql/023 hace con el banco: un disparador que solo anota y que
-- nunca bloquea un cambio de saldo. No modifica ningún saldo.
--
-- Además deja una pista de qué lo causó mirando qué más cambió en la misma
-- fila: trabajar, robar, crimen, pluriempleo, cobro de rol, compra en tienda
-- o ingreso/retirada en el banco.

create table if not exists public.efectivo_movimientos (
  id            bigserial primary key,
  discord_id    text not null,
  delta         bigint not null,
  saldo         bigint not null,
  banco_delta   bigint not null default 0,
  motivo        text,
  created_at    timestamptz not null default now()
);
create index if not exists efectivo_movimientos_usuario on public.efectivo_movimientos (discord_id, created_at desc);
alter table public.efectivo_movimientos enable row level security;

create or replace function public.efectivo_anotar_movimiento()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_antes bigint := 0; v_banco bigint := 0; v_motivo text := null; v_delta bigint;
begin
  if tg_op = 'UPDATE' then
    v_antes := coalesce(old.cash, 0);
    v_banco := coalesce(new.bank, 0) - coalesce(old.bank, 0);
  end if;
  if coalesce(new.cash, 0) = v_antes then return null; end if;
  v_delta := coalesce(new.cash, 0) - v_antes;
  begin
    if tg_op = 'UPDATE' then
      v_motivo := case
        when v_banco = -v_delta and v_delta < 0 then 'deposito'
        when v_banco = -v_delta and v_delta > 0 then 'retirada'
        when new.last_work  is distinct from old.last_work  then 'trabajo'
        when new.last_rob   is distinct from old.last_rob   then 'robo'
        when new.last_crime is distinct from old.last_crime then 'crimen'
        when new.last_slut  is distinct from old.last_slut  then 'pluriempleo'
        when new.collect_cooldowns is distinct from old.collect_cooldowns then 'cobro_rol'
        when new.inventory  is distinct from old.inventory and v_delta < 0 then 'tienda'
        else null end;
    end if;
    insert into public.efectivo_movimientos (discord_id, delta, saldo, banco_delta, motivo)
    values (new.id, v_delta, coalesce(new.cash, 0), v_banco, v_motivo);
  exception when others then
    -- La anotación es secundaria: jamás debe impedir el cambio de saldo.
    raise warning 'efectivo_anotar_movimiento: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists efectivo_anotar_movimiento on public.users_economy;
create trigger efectivo_anotar_movimiento
  after insert or update of cash on public.users_economy
  for each row execute function public.efectivo_anotar_movimiento();

revoke all on function public.efectivo_anotar_movimiento() from public, anon, authenticated;
