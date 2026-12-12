-- Registro General: cuándo se cerró (solo lectura) el canal de Discord del expediente.
-- Los expedientes ya concluidos que aún tienen canal quedan con NULL: la Sede los detecta
-- como «pendientes» y cierra su canal (o lo borra si están archivados).
alter table public.carpeta_tramites add column if not exists canal_cerrado_at timestamptz;
create index if not exists carpeta_tramites_canal_pendiente_idx
  on public.carpeta_tramites (estado) where canal_id is not null;
