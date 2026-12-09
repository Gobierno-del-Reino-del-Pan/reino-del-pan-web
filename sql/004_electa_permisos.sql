-- Electa: cerrar permisos excesivos.
-- Antes, la política "service_full_access" daba ALL (leer, insertar, editar y borrar)
-- al rol "authenticated" sobre votos, partidos, parlamento, constitución y procesos.
-- El servidor web y el bot usan la clave de servicio, que no se ve afectada.
-- Se mantiene la lectura pública que ya existía (partidos, parlamento, constitución,
-- procesos y votos marcados como públicos).

begin;

drop policy if exists service_full_access on public.electa_constitucion;
drop policy if exists service_full_access on public.electa_parlamento;
drop policy if exists service_full_access on public.electa_partidos;
drop policy if exists service_full_access on public.electa_procesos;
drop policy if exists service_full_access on public.electa_votos;

-- Quien tiene sesión de Supabase (M@SA) conserva la misma lectura que el público.
create policy authenticated_read_electa_partidos on public.electa_partidos for select to authenticated using (true);
create policy authenticated_read_electa_parlamento on public.electa_parlamento for select to authenticated using (true);
create policy authenticated_read_electa_constitucion on public.electa_constitucion for select to authenticated using (true);
create policy authenticated_read_electa_procesos on public.electa_procesos for select to authenticated using (true);
create policy authenticated_read_electa_votos_publicos on public.electa_votos for select to authenticated using (voto_publico = true);

-- Ningún rol público necesita escribir directamente en las tablas electorales.
do $$
declare t record;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public' and tablename like 'electa\_%'
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated',
      t.tablename
    );
  end loop;
end $$;

-- Saber quién ha votado o el recuento parcial solo desde el servidor.
revoke execute on function public.electa_ya_voto(uuid, text) from public, anon, authenticated;
revoke execute on function public.electa_conteo_votos(uuid) from public, anon, authenticated;
revoke execute on function public.electa_participacion(uuid) from public, anon, authenticated;
grant execute on function public.electa_ya_voto(uuid, text) to service_role;
grant execute on function public.electa_conteo_votos(uuid) to service_role;
grant execute on function public.electa_participacion(uuid) to service_role;

commit;
