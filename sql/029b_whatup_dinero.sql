-- Aiяǝ · fase V (e): dinero dentro de WhatUP.
--
-- El dinero sigue moviéndose SOLO con /aire/banco/enviar (aire_transferir,
-- PIN o passkey). Esto solo añade al chat un mensaje que lo refleja:
--   pago       datos = { importe, concepto, movimiento }
--   solicitud  datos = { importe, concepto, solicitud }  (el estado se lee
--              de aire_solicitudes al pintar el chat)
-- Los escribe el servidor después de la operación; nadie puede fabricarlos.

alter table public.whatup_mensajes add column if not exists datos jsonb;
alter table public.whatup_mensajes drop constraint if exists whatup_mensajes_tipo_check;
alter table public.whatup_mensajes add constraint whatup_mensajes_tipo_check
  check (tipo in ('texto', 'foto', 'sistema', 'pago', 'solicitud'));
alter table public.whatup_mensajes drop constraint if exists whatup_mensajes_dinero_check;
alter table public.whatup_mensajes add constraint whatup_mensajes_dinero_check
  check (tipo not in ('pago', 'solicitud') or coalesce(datos ? 'importe', false));
