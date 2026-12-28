-- 035 · Fase VI · datos: search_path fijo e índices duplicados
--
-- 1. 20 funciones no fijaban search_path: dependían del que tuviera quien las
--    llamaba. Se fija al que ya usan por defecto (public, extensions), así que
--    su comportamiento no cambia; solo deja de poder cambiarse desde fuera.
-- 2. Se borran 6 índices que eran copia exacta de otro (se conserva uno de cada
--    par). Escribir en esas tablas costaba el doble sin ganar nada.
--
-- No toca datos ni dinero.
-- Aplicado en producción el 28/12/2026, tras probarlo en una transacción deshecha.

begin;

do $$
declare f text;
begin
  foreach f in array array[
    'public.aire_ibi_trimestral(bigint)',
    'public.aire_ivtm_anual(text,bigint)',
    'public.consultar_tarjeta(text,text)',
    'public.create_bank_account_for_citizen()',
    'public.electa_conteo_votos(uuid)',
    'public.electa_participacion(uuid)',
    'public.electa_ya_voto(uuid,text)',
    'public.emitir_o_renovar_tarjeta(text)',
    'public.generate_dpi(text)',
    'public.generate_pan_iban()',
    'public.increment_dpi_counter()',
    'public.padron_actualizar_updated_at()',
    'public.padron_fecha_proxima_actuacion(text,date,date)',
    'public.padron_regimen_documento(text)',
    'public.padron_validar_expediente()',
    'public.set_actualizado_en()',
    'public.set_dpi()',
    'public.set_updated_at()',
    'public.trg_calcular_caduca_at()',
    'public.update_updated_at_column()'
  ] loop
    execute format('alter function %s set search_path = public, extensions', f);
  end loop;
end $$;

drop index if exists public.idx_rotomi_capturas_owner;   -- igual que idx_capturas_user
drop index if exists public.idx_partidos_guild;          -- igual que idx_electa_partidos_guild
drop index if exists public.idx_procesos_estado;         -- igual que idx_electa_procesos_estado
drop index if exists public.idx_procesos_fecha_fin;      -- igual que idx_electa_procesos_fin
drop index if exists public.idx_votos_proceso;           -- igual que idx_electa_votos_proceso
drop index if exists public.idx_votos_voter;             -- igual que idx_electa_votos_voter

commit;
