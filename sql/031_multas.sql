-- Aiяǝ · fase V (f): multas y puntos del carnet.
--
-- QUIÉN
--   Proponen multas: tramitadores (staff, administración, funcionarios),
--   Policía y Guardia Panadera (lo comprueba el servidor con los roles de Discord).
--   Una multa solo es válida cuando la FIRMA un miembro del staff o de la
--   administración con su firma electrónica (PIN), y nunca quien la propuso.
--
-- DINERO
--   El multado la paga desde su cuenta del banco (aire_multa_pagar) y el importe
--   entra en la cuenta del Gobierno (gobierno.balance y total_earned).
--
-- PUNTOS
--   El carnet B tiene 12 puntos. Al firmarse una multa con puntos, se restan
--   (nunca bajan de 0). Con 0 puntos el carnet queda sin validez hasta aprobar
--   otra vez el examen, que lo devuelve a 12.

-- ── Puntos del carnet ───────────────────────────────────────────────────────
alter table public.aire_carnets add column if not exists puntos int not null default 12;
alter table public.aire_carnets drop constraint if exists aire_carnets_puntos_check;
alter table public.aire_carnets add constraint aire_carnets_puntos_check check (puntos between 0 and 15);
alter table public.aire_carnets add column if not exists sin_puntos_at timestamptz;

create table if not exists public.aire_carnet_puntos (
  id          bigserial primary key,
  discord_id  text not null,
  delta       int not null,
  puntos      int not null,          -- puntos después del cambio
  motivo      text not null,
  multa       uuid,
  created_at  timestamptz not null default now()
);
create index if not exists aire_carnet_puntos_persona on public.aire_carnet_puntos (discord_id, created_at desc);

-- ── Multas ──────────────────────────────────────────────────────────────────
create sequence if not exists public.aire_multas_numero;
create table if not exists public.aire_multas (
  id              uuid primary key default gen_random_uuid(),
  numero          text not null unique default ('M-' || to_char(now() at time zone 'Europe/Madrid', 'YYYY') || '-' || lpad(nextval('public.aire_multas_numero')::text, 6, '0')),
  discord_id      text not null,
  importe         bigint not null check (importe between 1 and 1000000),
  puntos          int not null default 0 check (puntos between 0 and 6),
  motivo          text not null check (char_length(motivo) between 5 and 300),
  lugar           text check (lugar is null or char_length(lugar) <= 100),
  propuesta_por   text not null,
  cuerpo          text not null check (cuerpo in ('policia', 'guardia', 'tramitacion')),
  estado          text not null default 'propuesta' check (estado in ('propuesta', 'firmada', 'rechazada', 'pagada', 'anulada')),
  revisada_por    text,
  revisada_at     timestamptz,
  rechazo         text check (rechazo is null or char_length(rechazo) <= 300),
  firma           jsonb,               -- { firma_id, nombre, cargo, huella, texto, firma }
  vence           date,
  pagada_at       timestamptz,
  created_at      timestamptz not null default now(),
  check (discord_id <> propuesta_por),
  check (revisada_por is null or revisada_por <> propuesta_por),
  check (estado not in ('firmada', 'pagada') or firma is not null)
);
create index if not exists aire_multas_persona on public.aire_multas (discord_id, created_at desc);
create index if not exists aire_multas_pendientes on public.aire_multas (created_at) where estado = 'propuesta';

/** Firma (o rechaza) una multa propuesta. La firma criptográfica la hace el servidor con el PIN. */
create or replace function public.aire_multa_resolver(p_multa uuid, p_revisor text, p_firmar boolean, p_firma jsonb, p_rechazo text)
returns text
language plpgsql security definer set search_path = pg_catalog, public as $$
declare m record; c record; v_puntos int;
begin
  select * into m from aire_multas where id = p_multa for update;
  if not found then raise exception 'MULTA'; end if;
  if m.estado <> 'propuesta' then raise exception 'MULTA_RESUELTA'; end if;
  if m.propuesta_por = p_revisor then raise exception 'MULTA_PROPIA'; end if;
  if m.discord_id = p_revisor then raise exception 'MULTA_PROPIA'; end if;

  if not p_firmar then
    update aire_multas set estado = 'rechazada', revisada_por = p_revisor, revisada_at = now(), rechazo = nullif(trim(p_rechazo), '') where id = p_multa;
    return 'rechazada';
  end if;
  if p_firma is null or not (p_firma ? 'firma') then raise exception 'FIRMA'; end if;

  update aire_multas set estado = 'firmada', revisada_por = p_revisor, revisada_at = now(), firma = p_firma,
    vence = (now() at time zone 'Europe/Madrid')::date + 15 where id = p_multa;

  if m.puntos > 0 then
    select * into c from aire_carnets where discord_id = m.discord_id for update;
    if found then
      v_puntos := greatest(0, c.puntos - m.puntos);
      update aire_carnets set puntos = v_puntos, sin_puntos_at = case when v_puntos = 0 then coalesce(sin_puntos_at, now()) else sin_puntos_at end
        where discord_id = m.discord_id;
      insert into aire_carnet_puntos (discord_id, delta, puntos, motivo, multa)
        values (m.discord_id, v_puntos - c.puntos, v_puntos, 'Multa ' || m.numero, m.id);
    end if;
  end if;

  begin
    insert into carpeta_notificaciones (discord_id, tipo, titulo, cuerpo, enlace)
    values (m.discord_id, 'multa', format('Multa de %s Ᵽ', public.aire_pd(m.importe)),
            left(m.motivo, 200) || case when m.puntos > 0 then format(' · −%s puntos del carnet', m.puntos) else '' end || '. Tienes 15 días para pagarla.',
            '/app/multas');
  exception when others then null;
  end;
  return 'firmada';
end $$;

/** El multado paga desde su banco; el dinero va a la cuenta del Gobierno. */
create or replace function public.aire_multa_pagar(p_usuario text, p_multa uuid)
returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare m record; v_bank bigint;
begin
  select * into m from aire_multas where id = p_multa and discord_id = p_usuario for update;
  if not found then raise exception 'MULTA'; end if;
  if m.estado <> 'firmada' then raise exception 'MULTA_RESUELTA'; end if;
  select coalesce(bank, 0) into v_bank from users_economy where id = p_usuario for update;
  if not found then raise exception 'SIN_CUENTA'; end if;
  if v_bank < m.importe then raise exception 'SALDO_INSUFICIENTE'; end if;
  update users_economy set bank = coalesce(bank, 0) - m.importe, updated_at = now() where id = p_usuario;
  update gobierno set balance = coalesce(balance, 0) + m.importe, total_earned = coalesce(total_earned, 0) + m.importe where id = 'gobierno';
  if not found then raise exception 'SIN_GOBIERNO'; end if;
  update aire_multas set estado = 'pagada', pagada_at = now() where id = p_multa;
  return m.importe;
end $$;

-- ── Permisos ────────────────────────────────────────────────────────────────
alter table public.aire_multas        enable row level security;
alter table public.aire_carnet_puntos enable row level security;
revoke all on public.aire_multas, public.aire_carnet_puntos from anon, authenticated;
grant all on public.aire_multas, public.aire_carnet_puntos to service_role;
grant usage, select on sequence public.aire_multas_numero, public.aire_carnet_puntos_id_seq to service_role;
revoke all on function public.aire_multa_resolver(uuid, text, boolean, jsonb, text), public.aire_multa_pagar(text, uuid) from public, anon, authenticated;
grant execute on function public.aire_multa_resolver(uuid, text, boolean, jsonb, text), public.aire_multa_pagar(text, uuid) to service_role;
