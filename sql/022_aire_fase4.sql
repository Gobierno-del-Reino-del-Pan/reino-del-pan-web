-- Aiяǝ · fase IV: afiliación automática a partidos y Registro Civil desde la app.
--
-- Todo se hace en funciones SECURITY DEFINER que bloquean las filas que tocan,
-- para que dos peticiones a la vez (o la app y el bot) no se pisen. Solo las
-- puede ejecutar el servidor (service_role).

-- ── Partidos ────────────────────────────────────────────────────────────────
-- Mismas reglas que Electoral.py v4.6: una persona solo puede estar en un
-- partido (como afiliada o como líder) y el líder no puede darse de baja.
-- Los roles de Discord los pone el bot solo en su sincronización (cada 5 min).

create or replace function public.aire_partido_afiliar(p_usuario text, p_siglas text, p_guild text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_partido public.electa_partidos%rowtype;
  v_otro text;
  v_ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"+00:00"');
begin
  if p_usuario !~ '^\d{15,22}$' then raise exception 'USUARIO'; end if;
  -- Bloquea todos los partidos activos del servidor: la comprobación de
  -- «no estás en otro partido» y el alta van juntas.
  perform 1 from public.electa_partidos where guild_id = p_guild and activo for update;
  select siglas into v_otro from public.electa_partidos
   where guild_id = p_guild and activo
     and (lider_id = p_usuario or coalesce(afiliaciones, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('user_id', p_usuario)))
   limit 1;
  if v_otro is not null then raise exception 'YA_AFILIADO:%', v_otro; end if;
  select * into v_partido from public.electa_partidos where guild_id = p_guild and activo and upper(siglas) = upper(p_siglas) limit 1;
  if not found then raise exception 'NO_EXISTE'; end if;
  update public.electa_partidos
     set afiliaciones = coalesce(afiliaciones, '[]'::jsonb)
           || jsonb_build_array(jsonb_build_object('user_id', p_usuario, 'desde', v_ahora, 'joined_at', v_ahora, 'rol', 'afiliado')),
         updated_at = now()
   where id = v_partido.id;
  return jsonb_build_object('siglas', v_partido.siglas, 'nombre', v_partido.nombre);
end $$;

create or replace function public.aire_partido_baja(p_usuario text, p_guild text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_partido public.electa_partidos%rowtype;
begin
  select * into v_partido from public.electa_partidos
   where guild_id = p_guild and activo
     and (lider_id = p_usuario or coalesce(afiliaciones, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('user_id', p_usuario)))
   limit 1 for update;
  if not found then raise exception 'SIN_PARTIDO'; end if;
  if v_partido.lider_id = p_usuario then raise exception 'ES_LIDER:%', v_partido.siglas; end if;
  update public.electa_partidos
     set afiliaciones = coalesce((select jsonb_agg(a) from jsonb_array_elements(afiliaciones) a where a->>'user_id' is distinct from p_usuario), '[]'::jsonb),
         updated_at = now()
   where id = v_partido.id;
  return jsonb_build_object('siglas', v_partido.siglas, 'nombre', v_partido.nombre);
end $$;

-- ── Registro Civil: propuestas que la otra persona acepta en la app ─────────
create table if not exists public.aire_rc_propuestas (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('matrimonio', 'adopcion')),
  de           text not null,
  para         text not null,
  mensaje      text check (char_length(mensaje) <= 200),
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada', 'cancelada', 'caducada')),
  numero_acta  text,
  created_at   timestamptz not null default now(),
  expira       timestamptz not null default now() + interval '7 days',
  resuelta_at  timestamptz,
  check (de <> para)
);
create index if not exists aire_rc_propuestas_para on public.aire_rc_propuestas (para, estado);
create index if not exists aire_rc_propuestas_de on public.aire_rc_propuestas (de, estado);
-- Una sola propuesta pendiente por pareja y tipo.
create unique index if not exists aire_rc_propuestas_unica on public.aire_rc_propuestas (tipo, de, para) where estado = 'pendiente';
alter table public.aire_rc_propuestas enable row level security;

-- Acepta una propuesta: inscribe el matrimonio o la adopción y su acta, todo
-- o nada. Los datos del acta (nombres, DPI) los prepara el servidor.
create or replace function public.aire_rc_aceptar(p_id uuid, p_usuario text, p_guild text, p_numero text, p_datos jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.aire_rc_propuestas%rowtype;
begin
  select * into v from public.aire_rc_propuestas where id = p_id for update;
  if not found or v.para <> p_usuario then raise exception 'NO_EXISTE'; end if;
  if v.estado <> 'pendiente' then raise exception 'YA_RESUELTA'; end if;
  if v.expira < now() then
    -- Se devuelve (no se lanza error) para que el cambio a «caducada» se guarde.
    update public.aire_rc_propuestas set estado = 'caducada', resuelta_at = now() where id = p_id;
    return jsonb_build_object('caducada', true);
  end if;
  if v.tipo = 'matrimonio' then
    -- Un único cerrojo para todos los matrimonios: nadie se casa dos veces a la vez.
    perform pg_advisory_xact_lock(hashtext('aire_rc_matrimonios'));
    if exists (select 1 from public.matrimonios where user_id_1 in (v.de, v.para) or user_id_2 in (v.de, v.para)) then
      raise exception 'YA_CASADO';
    end if;
    insert into public.matrimonios (user_id_1, user_id_2, fecha_boda) values (v.de, v.para, now());
  else
    perform pg_advisory_xact_lock(hashtext('aire_rc_hijos'));
    if exists (select 1 from public.hijos where padre_id = v.de and hijo_discord_id = v.para) then raise exception 'YA_ADOPTADO'; end if;
    insert into public.hijos (padre_id, hijo_discord_id, tipo) values (v.de, v.para, 'adoptivo');
  end if;
  insert into public.registro_civil_actas (numero, guild_id, tipo, discord_id_1, discord_id_2, datos, emitido_por)
  values (p_numero, p_guild, v.tipo, v.de, v.para, p_datos, p_usuario);
  update public.aire_rc_propuestas set estado = 'aceptada', resuelta_at = now(), numero_acta = p_numero where id = p_id;
  return jsonb_build_object('tipo', v.tipo, 'de', v.de, 'para', v.para, 'numero', p_numero);
end $$;

-- Divorcio: como en el bot, lo puede pedir cualquiera de los dos. Comprueba
-- que el matrimonio sigue siendo el que el servidor vio, inscribe el acta y
-- borra el vínculo vigente.
create or replace function public.aire_rc_divorcio(p_usuario text, p_otro text, p_guild text, p_numero text, p_datos jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('aire_rc_matrimonios'));
  select count(*) into n from public.matrimonios where user_id_1 = p_usuario or user_id_2 = p_usuario;
  if n = 0 then raise exception 'SIN_MATRIMONIO'; end if;
  if n > 1 then raise exception 'VARIOS'; end if;
  delete from public.matrimonios
   where (user_id_1 = p_usuario and user_id_2 = p_otro) or (user_id_1 = p_otro and user_id_2 = p_usuario);
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'CAMBIADO'; end if;
  insert into public.registro_civil_actas (numero, guild_id, tipo, discord_id_1, discord_id_2, datos, emitido_por)
  values (p_numero, p_guild, 'divorcio', p_usuario, p_otro, p_datos, p_usuario);
  return jsonb_build_object('numero', p_numero);
end $$;

revoke all on function public.aire_partido_afiliar(text, text, text) from public, anon, authenticated;
revoke all on function public.aire_partido_baja(text, text) from public, anon, authenticated;
revoke all on function public.aire_rc_aceptar(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.aire_rc_divorcio(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.aire_partido_afiliar(text, text, text) to service_role;
grant execute on function public.aire_partido_baja(text, text) to service_role;
grant execute on function public.aire_rc_aceptar(uuid, text, text, text, jsonb) to service_role;
grant execute on function public.aire_rc_divorcio(text, text, text, text, jsonb) to service_role;
