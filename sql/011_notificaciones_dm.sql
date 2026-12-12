-- Envío por MD de Discord de las notificaciones oficiales firmadas.
-- La web deja la notificación en cola (dm_estado = 'pendiente') y el Bot del
-- Estado (mainmed, módulo bot/notificaciones_dm.py) la envía con el PDF adjunto.
alter table public.notificaciones_oficiales
  add column if not exists dm_estado text not null default 'no_solicitado',
  add column if not exists dm_intentos integer not null default 0,
  add column if not exists dm_enviada_at timestamptz,
  add column if not exists dm_error text,
  add column if not exists dm_reclamada_at timestamptz,
  add column if not exists web_origen text;

do $$ begin
  alter table public.notificaciones_oficiales
    add constraint notificaciones_oficiales_dm_estado_chk
    check (dm_estado in ('no_solicitado', 'pendiente', 'enviando', 'enviado', 'fallido'));
exception when duplicate_object then null; end $$;

create index if not exists notificaciones_oficiales_dm_cola_idx
  on public.notificaciones_oficiales (emitida_at)
  where dm_estado in ('pendiente', 'enviando');
