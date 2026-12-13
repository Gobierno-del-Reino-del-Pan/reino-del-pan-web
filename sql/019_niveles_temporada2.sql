-- Niveles · Temporada 2 (preparación). No cambia nada para el bot actual:
-- añade tablas, columnas y funciones nuevas. El reinicio de la temporada está
-- en 020_niveles_iniciar_temporada2.sql y se ejecuta al desplegar el bot nuevo.

-- ── Temporadas ──────────────────────────────────────────────────────────────
create table if not exists public.aept_temporadas (
  numero integer primary key,
  nombre text not null,
  curva text not null check (curva in ('mee6', 't2')),
  inicio timestamptz not null,
  fin timestamptz
);
insert into public.aept_temporadas (numero, nombre, curva, inicio)
select 1, 'Temporada 1', 'mee6', coalesce(min(created_at), now()) from public.user_levels
on conflict (numero) do nothing;

-- Clasificación final de cada temporada cerrada.
create table if not exists public.aept_historico (
  temporada integer not null references public.aept_temporadas (numero),
  user_id text not null,
  username text,
  posicion integer not null,
  level integer not null,
  total_xp bigint not null,
  messages integer not null,
  primary key (temporada, user_id)
);
create index if not exists aept_historico_posicion_idx on public.aept_historico (temporada, posicion);

alter table public.aept_temporadas enable row level security;
alter table public.aept_historico enable row level security;
revoke all on public.aept_temporadas, public.aept_historico from public, anon, authenticated;
grant select on public.aept_temporadas, public.aept_historico to service_role;

-- ── Contadores diarios (topes de voz y antifarmeo) ──────────────────────────
alter table public.user_levels
  add column if not exists xp_hoy integer not null default 0,
  add column if not exists voz_hoy integer not null default 0,
  add column if not exists dia_contador date;

-- ── Curva de la temporada 2 ─────────────────────────────────────────────────
-- XP para pasar del nivel n al n+1: 100 + 40n + 12n² + ⌊3n³/5⌋.
-- Copia exacta en AEPT.py (xp_needed_for_next) y en la web (citizenRoutes.js).
create or replace function public.aept_xp_siguiente(n integer)
returns bigint language sql immutable parallel safe set search_path to '' as $$
  select 100 + 40 * greatest(n, 0)::bigint + 12 * greatest(n, 0)::bigint * greatest(n, 0)
       + (3 * greatest(n, 0)::bigint * greatest(n, 0) * greatest(n, 0)) / 5;
$$;

create or replace function public.aept_xp_total_nivel(n integer)
returns bigint language sql immutable parallel safe set search_path to '' as $$
  select coalesce(sum(public.aept_xp_siguiente(i)), 0)::bigint from generate_series(0, greatest(n, 0) - 1) i;
$$;

create or replace function public.aept_nivel_de_xp(p_total bigint)
returns integer language plpgsql immutable parallel safe set search_path to '' as $$
declare nivel integer := 0; acumulado bigint := 0;
begin
  loop
    exit when acumulado + public.aept_xp_siguiente(nivel) > greatest(p_total, 0);
    acumulado := acumulado + public.aept_xp_siguiente(nivel);
    nivel := nivel + 1;
  end loop;
  return nivel;
end $$;

-- ── Una sola función para sumar XP ──────────────────────────────────────────
-- origen: 'mensaje' | 'voz' | 'mision' | 'admin'.
-- p_xp: XP de actividad ya multiplicada por el bot (los roles solo los ve Discord).
-- La base de datos aplica el tope de voz (3 h/día), el antifarmeo (a partir de
-- 2.500 XP en el día, la mitad), recalcula nivel y progreso y deja constancia.
create or replace function public.aept_sumar_xp(
  p_user_id text, p_username text, p_origen text, p_xp integer,
  p_xp_misiones integer default 0, p_missions jsonb default null,
  p_mensaje jsonb default null, p_cuenta_mensaje boolean default false,
  p_minutos_voz integer default 0, p_motivo text default null, p_ahora bigint default null
) returns jsonb language plpgsql set search_path to '' as $$
declare
  fila public.user_levels%rowtype;
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_xp_hoy integer; v_voz_hoy integer;
  aplicada integer := 0; dentro integer;
  misiones integer := greatest(coalesce(p_xp_misiones, 0), 0);
  nuevo_total bigint; nuevo_nivel integer; nivel_anterior integer;
  evento_previo text := coalesce(current_setting('aept.evento', true), '');
  motivo_previo text := coalesce(current_setting('aept.motivo', true), '');
  ahora bigint := coalesce(p_ahora, extract(epoch from now())::bigint);
begin
  if p_user_id !~ '^\d{15,22}$' then raise exception 'AEPT: usuario no válido' using errcode = '22023'; end if;
  if p_origen not in ('mensaje', 'voz', 'mision', 'admin') then raise exception 'AEPT: origen no válido' using errcode = '22023'; end if;
  if p_origen = 'admin' then
    if abs(coalesce(p_xp, 0)) > 100000 then raise exception 'AEPT: como máximo 100.000 XP por ajuste' using errcode = '22023'; end if;
    if nullif(btrim(coalesce(p_motivo, '')), '') is null then raise exception 'AEPT: el ajuste necesita un motivo' using errcode = '22023'; end if;
  elsif coalesce(p_xp, 0) < 0 or coalesce(p_xp, 0) > 1000 then
    raise exception 'AEPT: XP de actividad fuera de rango' using errcode = '22023';
  end if;

  -- Mensajes: misma auditoría que antes (la usa también el bot de economía para los PB).
  if p_mensaje is not null then
    perform public.aept_preparar_auditoria(p_mensaje);
    update public.aept_auditoria_mensajes set xp_base = greatest(coalesce(p_xp, 0), 0), xp_actividad = 0,
        xp_misiones = misiones, xp_registrada = true
    where mensaje_id = p_mensaje->>'mensaje_id' and usuario_id = p_user_id
      and servidor_id = p_mensaje->>'servidor_id' and not xp_registrada;
    if not found then return jsonb_build_object('duplicado', true); end if;
  end if;

  insert into public.user_levels (user_id, username, xp, level, total_xp, messages, last_xp_gain, missions)
  values (p_user_id, coalesce(p_username, 'Usuario'), 0, 0, 0, 0, 0, '{}'::jsonb)
  on conflict (user_id) do nothing;
  select * into strict fila from public.user_levels where user_id = p_user_id for update;

  v_xp_hoy := case when fila.dia_contador = hoy then fila.xp_hoy else 0 end;
  v_voz_hoy := case when fila.dia_contador = hoy then fila.voz_hoy else 0 end;

  if p_origen = 'admin' then
    aplicada := coalesce(p_xp, 0);
  else
    aplicada := greatest(coalesce(p_xp, 0), 0);
    if p_origen = 'voz' then
      if v_voz_hoy >= 180 then aplicada := 0; end if;
      v_voz_hoy := least(v_voz_hoy + greatest(coalesce(p_minutos_voz, 0), 0), 1440);
    end if;
    if aplicada > 0 then
      if v_xp_hoy >= 2500 then
        aplicada := ceil(aplicada / 2.0)::integer;
      elsif v_xp_hoy + aplicada > 2500 then
        dentro := 2500 - v_xp_hoy;
        aplicada := dentro + ceil((aplicada - dentro) / 2.0)::integer;
      end if;
      v_xp_hoy := v_xp_hoy + aplicada;
    end if;
  end if;

  nivel_anterior := public.aept_nivel_de_xp(fila.total_xp);
  nuevo_total := greatest(0, fila.total_xp + aplicada + misiones);
  nuevo_nivel := public.aept_nivel_de_xp(nuevo_total);

  if p_mensaje is not null then
    update public.aept_auditoria_mensajes set xp_actividad = aplicada
    where mensaje_id = p_mensaje->>'mensaje_id' and servidor_id = p_mensaje->>'servidor_id';
  end if;

  perform set_config('aept.evento', jsonb_build_object('origen', 'xp_' || p_origen,
    'mensaje_id', p_mensaje->>'mensaje_id', 'servidor_id', p_mensaje->>'servidor_id')::text, true);
  if p_origen = 'admin' then perform set_config('aept.motivo', left(p_motivo, 300), true); end if;
  update public.user_levels set
    username = coalesce(p_username, username),
    total_xp = nuevo_total, level = nuevo_nivel, xp = nuevo_total - public.aept_xp_total_nivel(nuevo_nivel),
    messages = messages + case when p_cuenta_mensaje then 1 else 0 end,
    last_xp_gain = case when p_origen = 'mensaje' and aplicada > 0 then ahora else last_xp_gain end,
    missions = coalesce(p_missions, missions),
    xp_hoy = v_xp_hoy, voz_hoy = v_voz_hoy, dia_contador = hoy
  where user_id = p_user_id;
  perform set_config('aept.evento', evento_previo, true);
  perform set_config('aept.motivo', motivo_previo, true);

  return jsonb_build_object('duplicado', false, 'xp_aplicada', aplicada, 'xp_misiones', misiones,
    'total_xp', nuevo_total, 'level', nuevo_nivel, 'nivel_anterior', nivel_anterior,
    'xp', nuevo_total - public.aept_xp_total_nivel(nuevo_nivel),
    'messages', fila.messages + case when p_cuenta_mensaje then 1 else 0 end,
    'xp_hoy', v_xp_hoy, 'voz_hoy', v_voz_hoy);
end $$;

revoke all on function public.aept_sumar_xp(text, text, text, integer, integer, jsonb, jsonb, boolean, integer, text, bigint) from public, anon, authenticated;
grant execute on function public.aept_sumar_xp(text, text, text, integer, integer, jsonb, jsonb, boolean, integer, text, bigint) to service_role;

-- ── Privacidad de la auditoría: el texto solo se guarda 30 días ─────────────
create or replace function public.aept_purgar_auditoria()
returns integer language sql set search_path to '' as $$
  with borrados as (
    update public.aept_auditoria_mensajes set contenido = '', adjuntos = '[]'::jsonb
    where enviado_en < now() - interval '30 days' and (contenido <> '' or adjuntos <> '[]'::jsonb)
      and (pb_procesado_en is not null or enviado_en < now() - interval '45 days')
    returning 1)
  select count(*)::integer from borrados;
$$;
revoke all on function public.aept_purgar_auditoria() from public, anon, authenticated;
grant execute on function public.aept_purgar_auditoria() to service_role;

-- ── Al volver alguien que se fue, solo se recupera su XP de esta temporada ──
create or replace function aept_privado.validar_progreso()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
    valor_anterior bigint;
    valor_nuevo bigint;
    rango_anterior text;
    rango_nuevo text;
    archivado jsonb;
    inicio_temporada timestamptz;
    motivo text := nullif(current_setting('aept.motivo', true), '');
    ajuste_manual boolean := motivo is not null and session_user = 'postgres'
        and current_setting('role', true) in ('none', 'postgres');
begin
    if tg_table_name = 'usuarios' then
        if tg_op = 'UPDATE' and new.discord_id is distinct from old.discord_id then
            raise log 'AEPT: cambio de ID de ficha rechazado | usuario=%', old.discord_id;
            raise exception 'AEPT: el ID de la ficha Pokémon no se puede cambiar' using errcode = '23514';
        end if;
        if tg_op = 'UPDATE' and new.puntos_elo is not distinct from old.puntos_elo then
            return new;
        end if;
        valor_nuevo := aept_privado.extraer_pb(new.puntos_elo);
        if nullif(btrim(new.puntos_elo), '') is not null and (
            valor_nuevo is null or new.puntos_elo !~ '^[[:space:]]*[0-9]+[[:space:]]*(,[[:space:]]*[+-]?[0-9]+[[:space:]]*){5,9}$'
        ) then
            raise log 'AEPT: ficha PB inválida rechazada | usuario=%', new.discord_id;
            raise exception 'AEPT: formato de estadísticas Pokémon inválido' using errcode = '23514';
        end if;
        if tg_op = 'UPDATE' then
            valor_anterior := aept_privado.extraer_pb(old.puntos_elo);
            rango_anterior := btrim(split_part(old.puntos_elo, ',', 10));
            rango_nuevo := btrim(split_part(new.puntos_elo, ',', 10));
            if not ajuste_manual and (
                (valor_anterior is not null and valor_nuevo is null)
                or (rango_anterior ~ '^(10|[1-9])$' and case
                    when rango_nuevo ~ '^(10|[1-9])$' then rango_nuevo::int < rango_anterior::int
                    else true end)
            ) then
                raise log 'AEPT: pérdida de saldo o rango PB rechazada | usuario=%', new.discord_id;
                raise exception 'AEPT: la operación elimina el saldo o reduce el rango PB ya premiado' using errcode = '23514';
            end if;
        end if;
        return new;
    end if;

    if tg_op = 'INSERT' and new.total_xp = 0 and new.xp = 0 and new.level = 0 and new.messages = 0
       and not ajuste_manual then
        -- El bot puede retirar a un exmiembro del ranking y volver a crear su fila al regresar.
        -- Solo se recupera lo ganado en la temporada en curso.
        select t.inicio into inicio_temporada from public.aept_temporadas t
        where t.fin is null order by t.numero desc limit 1;
        select m.antes into archivado from aept_privado.movimientos m
        where m.usuario_id = new.user_id and m.tabla = 'user_levels' and m.operacion = 'DELETE'
          and m.registrado_en >= coalesce(inicio_temporada, '-infinity'::timestamptz)
        order by m.id desc limit 1;
        if archivado is not null then
            new.total_xp := (archivado->>'total_xp')::bigint;
            new.xp := (archivado->>'xp')::bigint;
            new.level := (archivado->>'level')::integer;
            new.messages := (archivado->>'messages')::integer;
            new.last_xp_gain := (archivado->>'last_xp_gain')::bigint;
            new.missions := archivado->'missions';
            new.created_at := (archivado->>'created_at')::timestamptz;
        end if;
    end if;
    if tg_op = 'UPDATE' and (new.user_id is distinct from old.user_id
        or (not ajuste_manual and new.messages < old.messages)) then
        raise log 'AEPT: cambio de ID o descenso del contador rechazado | usuario=%', old.user_id;
        raise exception 'AEPT: el ID es fijo y reducir el contador requiere un ajuste registrado' using errcode = '23514';
    end if;
    if new.total_xp < 0 or new.xp < 0 or new.messages < 0 or new.level < 0 then
        raise log 'AEPT: progreso negativo rechazado | usuario=%', new.user_id;
        raise exception 'AEPT: el progreso de nivel no puede ser negativo' using errcode = '23514';
    end if;
    return new;
end;
$function$;

-- ── Cerrar una temporada y abrir la siguiente ───────────────────────────────
-- Guarda la clasificación final en aept_historico y pone a cero el progreso.
-- Solo se ejecuta a mano (postgres), en 020_niveles_iniciar_temporada2.sql.
create or replace function public.aept_nueva_temporada(p_numero integer, p_nombre text, p_curva text default 't2')
returns jsonb language plpgsql set search_path to '' as $$
declare actual public.aept_temporadas%rowtype; archivados integer; reiniciados integer;
begin
  select * into actual from public.aept_temporadas where fin is null order by numero desc limit 1;
  if actual.numero is null or p_numero <> actual.numero + 1 then
    raise exception 'AEPT: la temporada nueva debe ser la %', coalesce(actual.numero, 0) + 1;
  end if;
  insert into public.aept_historico (temporada, user_id, username, posicion, level, total_xp, messages)
  select actual.numero, user_id, username,
         row_number() over (order by total_xp desc, messages desc, user_id::numeric asc),
         level, total_xp, messages
  from public.user_levels where total_xp > 0 or messages > 0;
  get diagnostics archivados = row_count;
  update public.aept_temporadas set fin = now() where numero = actual.numero;
  insert into public.aept_temporadas (numero, nombre, curva, inicio) values (p_numero, p_nombre, p_curva, now());

  perform set_config('aept.motivo', 'Inicio de ' || p_nombre, true);
  perform set_config('aept.evento', jsonb_build_object('origen', 'nueva_temporada')::text, true);
  update public.user_levels set total_xp = 0, xp = 0, level = 0, messages = 0, last_xp_gain = 0,
      missions = '{}'::jsonb, xp_hoy = 0, voz_hoy = 0, dia_contador = null;
  get diagnostics reiniciados = row_count;
  return jsonb_build_object('archivados', archivados, 'reiniciados', reiniciados);
end $$;
revoke all on function public.aept_nueva_temporada(integer, text, text) from public, anon, authenticated, service_role;
