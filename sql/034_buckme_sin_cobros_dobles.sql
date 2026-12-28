-- 034 · BuckMe sin cobros dobles (Fase VI · dinero)
--
-- Hasta ahora, si un envío llegaba al banco pero la respuesta se perdía (mala
-- cobertura) y la persona lo repetía, el dinero salía dos veces. Ahora la app
-- manda una clave única por operación; si llega dos veces, la segunda devuelve el
-- mismo movimiento y no cobra nada.
--
-- MUEVE DINERO (cambia aire_transferir): se enseña, se prueba en una transacción
-- deshecha y se aplica solo con autorización, ANTES de desplegar el servidor que
-- manda p_clave.
-- Aplicado en producción el 28/12/2026, tras probarlo en una transacción deshecha.

begin;

alter table public.aire_movimientos add column if not exists clave uuid;
create unique index if not exists aire_movimientos_clave
  on public.aire_movimientos (emisor, clave) where clave is not null;

drop function if exists public.aire_transferir(text, text, bigint, text, text, uuid);

create function public.aire_transferir(p_emisor text, p_receptor text, p_importe bigint,
  p_concepto text, p_tipo text, p_solicitud uuid default null, p_clave uuid default null)
returns uuid language plpgsql security definer set search_path to 'pg_catalog', 'public' as $function$
declare
  v_saldo bigint; v_dia bigint; v_mes bigint; v_id uuid;
  v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  v_mes0 timestamptz := date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
begin
  if p_importe is null or p_importe < 1 or p_importe > 200000 then raise exception 'LIMITE_ENVIO'; end if;
  if p_emisor = p_receptor then raise exception 'MISMO_USUARIO'; end if;
  if p_tipo not in ('envio','solicitud','qr','iban') then raise exception 'TIPO'; end if;

  perform 1 from users_economy where id in (p_emisor, p_receptor) order by id for update;

  -- Repetición de la misma operación: devolver la que ya se hizo, sin cobrar.
  -- (El bloqueo de arriba hace que dos peticiones iguales a la vez esperen su turno.)
  if p_clave is not null then
    select id into v_id from aire_movimientos where emisor = p_emisor and clave = p_clave;
    if found then return v_id; end if;
  end if;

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
     where id = p_solicitud and pagador = p_emisor and solicitante = p_receptor and importe = p_importe and estado = 'pendiente';
    if not found then raise exception 'SOLICITUD'; end if;
  end if;

  update users_economy set bank = coalesce(bank,0) - p_importe, updated_at = now() where id = p_emisor;
  update users_economy set bank = coalesce(bank,0) + p_importe, updated_at = now() where id = p_receptor;
  insert into aire_movimientos (emisor, receptor, importe, concepto, tipo, clave)
    values (p_emisor, p_receptor, p_importe, nullif(btrim(p_concepto), ''), p_tipo, p_clave)
    returning id into v_id;
  if p_solicitud is not null then update aire_solicitudes set movimiento = v_id where id = p_solicitud; end if;
  return v_id;
end $function$;

revoke all on function public.aire_transferir(text, text, bigint, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.aire_transferir(text, text, bigint, text, text, uuid, uuid) to service_role;

commit;
