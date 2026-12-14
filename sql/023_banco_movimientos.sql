-- Aiяǝ · fase IV: registro de TODOS los cambios del saldo «banco».
--
-- Hasta ahora solo dejaban rastro BuckMe (aire_movimientos), CaixaPan
-- (caixapan_transactions) y BetPan (betpan_ledger). Las compras de la
-- PokéTienda y los ingresos y retiradas del bot de economía cambiaban
-- users_economy.bank sin anotarlo en ningún sitio.
--
-- Este disparador anota cada cambio de `bank`, venga de donde venga, con el
-- saldo resultante y lo que cambió a la vez el efectivo (para distinguir
-- ingresos y retiradas). NO modifica ningún saldo y, si la anotación fallara,
-- la operación original sigue adelante igual: nunca bloquea la economía.
--
-- El concepto de cada fila se completa al leerla: las filas de una misma
-- transacción comparten created_at (= now()) con su apunte de BetPan,
-- CaixaPan o BuckMe.

create table if not exists public.banco_movimientos (
  id              bigserial primary key,
  discord_id      text not null,
  delta           bigint not null,
  saldo           bigint not null,
  efectivo_delta  bigint not null default 0,
  inventario      boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists banco_movimientos_usuario on public.banco_movimientos (discord_id, created_at desc);
alter table public.banco_movimientos enable row level security;

create or replace function public.banco_anotar_movimiento()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_antes bigint := 0; v_cash_antes bigint := 0; v_inv boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_antes := coalesce(old.bank, 0);
    v_cash_antes := coalesce(old.cash, 0);
    v_inv := old.inventory is distinct from new.inventory;
  end if;
  if coalesce(new.bank, 0) = v_antes then return null; end if;
  begin
    insert into public.banco_movimientos (discord_id, delta, saldo, efectivo_delta, inventario)
    values (new.id, coalesce(new.bank, 0) - v_antes, coalesce(new.bank, 0), coalesce(new.cash, 0) - v_cash_antes, v_inv);
  exception when others then
    -- La anotación es secundaria: jamás debe impedir el cambio de saldo.
    raise warning 'banco_anotar_movimiento: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists banco_anotar_movimiento on public.users_economy;
create trigger banco_anotar_movimiento
  after insert or update of bank on public.users_economy
  for each row execute function public.banco_anotar_movimiento();

revoke all on function public.banco_anotar_movimiento() from public, anon, authenticated;
