-- WhatUP · enviar Pokémon de Rotomi desde un chat directo.
-- El Pokémon se transfiere con transferir_captura_paniense (como en Rotomi);
-- en el chat queda un mensaje tipo 'pokemon' con su ficha en `datos`.
alter table public.whatup_mensajes drop constraint if exists whatup_mensajes_tipo_check;
alter table public.whatup_mensajes add constraint whatup_mensajes_tipo_check
  check (tipo in ('texto', 'foto', 'sistema', 'pago', 'solicitud', 'pokemon'));
alter table public.whatup_mensajes drop constraint if exists whatup_mensajes_pokemon_check;
alter table public.whatup_mensajes add constraint whatup_mensajes_pokemon_check
  check (tipo <> 'pokemon' or coalesce(datos ? 'pokemon_id', false));
