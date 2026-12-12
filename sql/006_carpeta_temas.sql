-- 006 · Temas personalizados de la Carpeta Ciudadana (aplicada en Supabase el 2026-12-12).
-- Formato: {"activo": "p-oceano", "personalizados": [{"id","nombre","acento","fondo","oscuro"}]}
-- Solo lo escribe el servidor web (service_role) tras validar el contenido.
alter table public.usuarios add column if not exists carpeta_tema jsonb;
comment on column public.usuarios.carpeta_tema is 'Temas de la Carpeta Ciudadana: {activo, personalizados[]}. Lo escribe solo el servidor web.';
