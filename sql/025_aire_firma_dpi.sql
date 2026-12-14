-- Aiяǝ · fase V: firma manuscrita en el DPI, dibujada desde la app.
alter table public.aire_fotos add column if not exists firma_url text, add column if not exists firma_at timestamptz;
comment on column public.aire_fotos.firma_url is 'Firma manuscrita del ciudadano para su DPI, dibujada en Aiяǝ (PNG en el bucket aire-fotos).';

alter table public.aire_fotos_registro drop constraint aire_fotos_registro_accion_check,
  add constraint aire_fotos_registro_accion_check check (accion in ('cambio', 'retirada', 'firma'));
alter table public.aire_fotos_registro drop constraint aire_fotos_registro_destino_check,
  add constraint aire_fotos_registro_destino_check check (destino in ('perfil', 'documentos', 'ambos', 'firma'));
