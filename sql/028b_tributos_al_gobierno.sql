-- Aiяǝ · fase V (c): lo que se cobra de IVTM e IBI se ingresa en la cuenta del
-- Gobierno (tabla gobierno, fila 'gobierno'), la misma a la que suma el bot de
-- economía: su balance es el PIB que enseña el bot.
--
-- Cada recibo pagado resta del banco del ciudadano y suma lo mismo al balance
-- y al total_earned del Gobierno, todo en la misma transacción.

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
  update gobierno set balance = coalesce(balance, 0) + r.importe, total_earned = coalesce(total_earned, 0) + r.importe
   where id = 'gobierno';
  if not found then raise exception 'SIN_GOBIERNO'; end if;   -- sin cuenta del Gobierno no se cobra nada
  update aire_recibos set estado = 'pagado', pagado_at = now(), intentos = intentos + 1 where id = r.id;
  return true;
end $$;
revoke all on function public.aire_recibo_cobrar(uuid, text) from public, anon, authenticated;
grant execute on function public.aire_recibo_cobrar(uuid, text) to service_role;
