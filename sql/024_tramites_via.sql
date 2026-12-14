-- Aiяǝ · fase V: saber si un trámite se presentó desde la app.
-- Los presentados desde Aiяǝ llevan al pie del justificante el logo doble Estado + Aiяǝ.
alter table public.carpeta_tramites add column if not exists via text check (via in ('web', 'aire'));
comment on column public.carpeta_tramites.via is 'Por dónde se presentó: web (Carpeta/Sede) o aire (la app). Los de la app llevan el logo Estado + Aiяǝ en el justificante.';
