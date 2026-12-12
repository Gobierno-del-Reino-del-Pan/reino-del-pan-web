-- Registro General: expedientes registrados desde la Sede por un tramitador
-- en nombre del interesado. Guarda quién lo registró.
alter table public.carpeta_tramites add column if not exists registrado_por text;
create index if not exists carpeta_tramites_registrado_por_idx
  on public.carpeta_tramites (registrado_por, created_at) where registrado_por is not null;
