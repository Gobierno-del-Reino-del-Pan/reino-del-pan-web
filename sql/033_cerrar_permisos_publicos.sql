-- 033 · Cerrar permisos públicos de la base de datos (Fase VI · seguridad)
--
-- La clave «anon» de Supabase es pública: va dentro de la web. Con ella, cualquiera
-- podía llamar a funciones y tocar tablas que solo deberían usar los bots y el
-- servidor, que trabajan con la clave de servicio (service_role) y no se ven
-- afectados por nada de esto.
--
-- Bloque A (funciones) y bloque B (tablas sin control) son independientes.
-- No mueve dinero ni cambia datos: solo permisos.
-- Aplicado en producción el 28/12/2026, tras probarlo en una transacción deshecha.

begin;

-- ── A. Funciones SECURITY DEFINER que ejecutaba cualquiera ──────────────────────
-- p. ej. rotomi_transferir_captura permitía pasar a tu nombre la captura de otra
-- persona sabiendo su ID de Discord y el número de captura.
do $$
declare f text;
begin
  foreach f in array array[
    'public.rotomi_transferir_captura(bigint, text, text)',
    'public.rotomi_reclamar_objeto_dpi(text, text)',
    'public.emitir_o_renovar_tarjeta(text)',
    'public.consultar_tarjeta(text, text)',
    'public.padron_reactivar_por_expediente(bigint)',
    'public.padron_procesar_caducidades()',
    'public.increment_dpi_counter()',
    'public.rls_auto_enable()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Las funciones nuevas no se podrán ejecutar desde fuera salvo que se conceda a mano.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ── B. Tablas que cualquiera podía leer o modificar ─────────────────────────────
-- antibots: cualquiera podía leer y cambiar las puntuaciones del antibots
-- (por ejemplo, marcarse como humano verificado) o borrarlas.
drop policy if exists "Enable all operations" on public.antibots;
-- prestamos: cualquiera podía crear, cambiar o borrar préstamos.
drop policy if exists "Enable all operations" on public.prestamos;
-- masa: cualquiera podía leer los hash de contraseña y cambiar o borrar filas.
drop policy if exists "update_own_masa" on public.masa;
drop policy if exists "insert_masa" on public.masa;
drop policy if exists "select_own_masa" on public.masa;
drop policy if exists "Permitir lectura publica de masa" on public.masa;
drop policy if exists "delete_own_masa" on public.masa;
-- profiles (perfiles de citas: edad, orientación…): cualquiera podía modificar
-- el perfil de otra persona. Se mantiene la lectura pública solo si se decide.
drop policy if exists "Users can update their own profile" on public.profiles;
drop policy if exists "Users can insert their own profile" on public.profiles;
-- Con una cuenta de Supabase Auth se podía cambiar el saldo del Gobierno y de las
-- empresas o editar el padrón (si el registro de cuentas está abierto, cualquiera).
drop policy if exists "update_gobierno" on public.gobierno;
drop policy if exists "insert_gobierno" on public.gobierno;
drop policy if exists "delete_gobierno" on public.gobierno;
drop policy if exists "update_empresas" on public.empresas;
drop policy if exists "insert_empresas" on public.empresas;
drop policy if exists "delete_empresas" on public.empresas;
drop policy if exists "update_entidades" on public.entidades;
drop policy if exists "insert_entidades" on public.entidades;
drop policy if exists "update_entidad_shop" on public.entidad_shop;
drop policy if exists "insert_entidad_shop" on public.entidad_shop;
drop policy if exists "delete_entidad_shop" on public.entidad_shop;
drop policy if exists "ePOB - Modificar personas" on public.padron_personas;
drop policy if exists "ePOB - Crear personas" on public.padron_personas;

-- Sin políticas, solo la clave de servicio puede escribir en estas tablas.
revoke insert, update, delete, truncate on
  public.antibots, public.prestamos, public.masa, public.profiles,
  public.gobierno, public.empresas, public.entidades, public.entidad_shop
from anon, authenticated;
revoke select on public.antibots, public.prestamos, public.masa from anon, authenticated;

commit;
