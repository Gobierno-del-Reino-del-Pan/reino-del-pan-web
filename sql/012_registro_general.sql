-- Registro General del Estado Paniense y Sede de Tramitación.
--
-- · Catálogo de procedimientos con código (PQUE, ERRPI, REGPI, NOGPI, PARTI…).
-- · Número de expediente NÚMERO/AÑO/CÓDIGO con un contador por código y año.
-- · Actuaciones del expediente (presentación, aportaciones, notas internas,
--   notificaciones, requerimientos, derivaciones…) y documentos adjuntos.
-- · Hasta 3 firmas electrónicas activas por tramitador.
-- Todo con RLS activado y sin políticas: solo el servidor (service_role) accede.

-- ───────────── Catálogo de procedimientos ─────────────
create table if not exists public.registro_procedimientos (
  codigo text primary key check (codigo ~ '^[A-Z]{3,6}$'),
  nombre text not null check (char_length(nombre) between 3 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 300),
  categoria text not null check (char_length(categoria) between 2 and 40),
  emoji text not null default '📄',
  -- Campos propios del procedimiento: [{clave, etiqueta, tipo, opciones?, obligatorio?, ayuda?}]
  campos jsonb not null default '[]'::jsonb check (jsonb_typeof(campos) = 'array'),
  orden integer not null default 100,
  activo boolean not null default true
);
alter table public.registro_procedimientos enable row level security;

insert into public.registro_procedimientos (codigo, nombre, descripcion, categoria, emoji, campos, orden) values
  ('INSGE', 'Instancia general', 'Cualquier solicitud, escrito o comunicación dirigida a la Administración que no tenga un procedimiento propio.', 'General', '📝', '[]', 1),
  ('PQUE', 'Reclamaciones, quejas y sugerencias', 'Reclama, quéjate o propón mejoras sobre cualquier servicio del Estado.', 'General', '📣',
    '[{"clave":"clase","etiqueta":"Tipo de escrito","tipo":"select","opciones":["Reclamación","Queja","Sugerencia"],"obligatorio":true}]', 2),
  ('SOPOR', 'Soporte general', 'Cualquier otra duda o problema con el servidor, la web o los bots.', 'General', '🛠️', '[]', 3),
  ('ERRPI', 'Error en el DPI', 'Tu DPI tiene un error técnico: no aparece, no se genera, no se puede verificar…', 'DPI', '🪪', '[]', 10),
  ('REGPI', 'Región errónea en el DPI', 'La región que figura en tu DPI no es la que te corresponde.', 'DPI', '🗺️',
    '[{"clave":"region_correcta","etiqueta":"Región correcta","tipo":"select","opciones":["Baguette","Pimbo","Pretzel","Croissant","Sin Gluten","Pan Plano","Capital"],"obligatorio":true}]', 11),
  ('NOGPI', 'Nombre o datos incorrectos en el DPI', 'Algún dato de tu DPI es incorrecto, o el DPI entero está mal.', 'DPI', '✏️',
    '[{"clave":"alcance","etiqueta":"¿Qué está mal?","tipo":"select","opciones":["Nombre o apellidos","Fecha de nacimiento","Género","Otro dato","Todo el DPI es erróneo"],"obligatorio":true},{"clave":"dato_correcto","etiqueta":"Dato correcto","tipo":"texto","ayuda":"Escribe cómo debería figurar."}]', 12),
  ('RENPI', 'Renovación del DPI', 'Renueva tu DPI caducado o a punto de caducar.', 'DPI', '🔄', '[]', 13),
  ('CONPI', 'Dudas sobre el DPI', 'Consultas sobre cómo obtener, usar o verificar tu DPI.', 'DPI', '❔', '[]', 14),
  ('REPOR', 'Reportar a un usuario', 'Denuncia a otro usuario por incumplir las normas del servidor.', 'Reportes', '🚨',
    '[{"clave":"usuario_reportado","etiqueta":"ID de Discord o nombre del usuario","tipo":"texto","obligatorio":true},{"clave":"enlace","etiqueta":"Enlace al mensaje (si lo hay)","tipo":"url"}]', 20),
  ('DENUN', 'Denuncia ante la CPNP', 'Presenta una denuncia ante el Cuerpo de Policía Nacional Paniense (rol).', 'Reportes', '👮', '[]', 21),
  ('EQUIP', 'Equipos y mafias', 'Consultas o solicitudes relacionadas con equipos y mafias.', 'Comunidad', '🛡️',
    '[{"clave":"equipo","etiqueta":"Equipo o mafia","tipo":"texto"}]', 30),
  ('ROLPE', 'Roles personales', 'Solicita o consulta sobre un rol personal.', 'Comunidad', '🎭',
    '[{"clave":"nombre_rol","etiqueta":"Nombre del rol","tipo":"texto"},{"clave":"color","etiqueta":"Color (#RRGGBB)","tipo":"texto"}]', 31),
  ('STREA', 'Streamer / Creador de contenido', 'Solicita el rol de creador o información sobre el programa de streamers.', 'Comunidad', '🎥',
    '[{"clave":"canal","etiqueta":"Enlace a tu canal","tipo":"url","obligatorio":true},{"clave":"plataforma","etiqueta":"Plataforma","tipo":"select","opciones":["Twitch","YouTube","TikTok","Kick","Otra"]}]', 32),
  ('PARTI', 'Partidos políticos', 'Afiliación, baja, creación o consultas sobre partidos políticos.', 'Política', '🏛️',
    '[{"clave":"solicitud","etiqueta":"Solicitud","tipo":"select","opciones":["Afiliación","Baja","Crear un partido","Modificar un partido","Consulta"],"obligatorio":true},{"clave":"partido","etiqueta":"Partido","tipo":"texto"}]', 40),
  ('CANDI', 'Candidaturas electorales', 'Presenta una candidatura o consulta sobre procesos electorales.', 'Política', '🗳️', '[]', 41),
  ('MATRI', 'Matrimonio', 'Solicitud de matrimonio en el Registro Civil.', 'Registro Civil', '💍',
    '[{"clave":"pareja","etiqueta":"ID de Discord o nombre de tu pareja","tipo":"texto","obligatorio":true}]', 50),
  ('ADOPC', 'Adopción', 'Solicitud de adopción en el Registro Civil.', 'Registro Civil', '👶', '[]', 51),
  ('CAREG', 'Cambio de región', 'Solicita trasladar tu residencia a otra región.', 'Registro Civil', '🧭',
    '[{"clave":"region_nueva","etiqueta":"Región de destino","tipo":"select","opciones":["Baguette","Pimbo","Pretzel","Croissant","Sin Gluten","Pan Plano","Capital"],"obligatorio":true}]', 52),
  ('PRODA', 'Protección de datos', 'Acceso, rectificación o supresión de tus datos personales.', 'Datos', '🔐',
    '[{"clave":"derecho","etiqueta":"Derecho que ejerces","tipo":"select","opciones":["Acceso","Rectificación","Supresión","Oposición"],"obligatorio":true}]', 60)
on conflict (codigo) do update set nombre = excluded.nombre, descripcion = excluded.descripcion,
  categoria = excluded.categoria, emoji = excluded.emoji, campos = excluded.campos, orden = excluded.orden;

-- ───────────── Numeración: un contador por código y año ─────────────
create table if not exists public.registro_contadores (
  codigo text not null references public.registro_procedimientos(codigo),
  anio integer not null,
  ultimo integer not null default 0,
  primary key (codigo, anio)
);
alter table public.registro_contadores enable row level security;

-- Devuelve el siguiente número, p. ej. 0007/2026/PQUE. Atómico: dos expedientes
-- simultáneos nunca reciben el mismo número.
create or replace function public.registro_siguiente_numero(p_codigo text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_anio integer := extract(year from (now() at time zone 'Europe/Madrid'))::integer;
  v_num integer;
begin
  if not exists (select 1 from public.registro_procedimientos where codigo = p_codigo and activo) then
    raise exception 'Procedimiento no válido: %', p_codigo using errcode = '22023';
  end if;
  insert into public.registro_contadores as c (codigo, anio, ultimo) values (p_codigo, v_anio, 1)
  on conflict (codigo, anio) do update set ultimo = c.ultimo + 1
  returning ultimo into v_num;
  return lpad(v_num::text, 4, '0') || '/' || v_anio || '/' || p_codigo;
end $$;
revoke all on function public.registro_siguiente_numero(text) from public, anon, authenticated;

-- ───────────── Expedientes (evoluciona carpeta_tramites) ─────────────
alter table public.carpeta_tramites
  add column if not exists procedimiento text references public.registro_procedimientos(codigo),
  add column if not exists expone text not null default '',
  add column if not exists solicita text not null default '',
  add column if not exists canal_id text,
  add column if not exists asignado_a text,
  add column if not exists asignado_at timestamptz,
  add column if not exists derivado_admin boolean not null default false,
  add column if not exists derivado_por text,
  add column if not exists derivado_motivo text,
  add column if not exists derivado_at timestamptz,
  add column if not exists justificante_csv text unique,
  add column if not exists plazo_hasta timestamptz,
  add column if not exists ultima_actividad_at timestamptz not null default now();

alter table public.carpeta_tramites drop constraint if exists carpeta_tramites_tipo_check;
alter table public.carpeta_tramites drop constraint if exists carpeta_tramites_estado_check;
alter table public.carpeta_tramites add constraint carpeta_tramites_estado_check
  check (estado in ('recibido', 'en_revision', 'requerido', 'resuelto', 'rechazado', 'cancelado', 'archivado'));
alter table public.carpeta_tramites drop constraint if exists carpeta_tramites_expone_check;
alter table public.carpeta_tramites add constraint carpeta_tramites_expone_check check (char_length(expone) <= 4000);
alter table public.carpeta_tramites drop constraint if exists carpeta_tramites_solicita_check;
alter table public.carpeta_tramites add constraint carpeta_tramites_solicita_check check (char_length(solicita) <= 2000);
alter table public.carpeta_tramites drop constraint if exists carpeta_tramites_derivado_motivo_check;
alter table public.carpeta_tramites add constraint carpeta_tramites_derivado_motivo_check check (char_length(derivado_motivo) <= 1000);

-- Los trámites antiguos pasan a su procedimiento equivalente (conservan su número EXP-…).
update public.carpeta_tramites set procedimiento = case tipo
    when 'cambio_datos' then 'NOGPI' when 'cambio_region' then 'CAREG' when 'matrimonio' then 'MATRI'
    when 'adopcion' then 'ADOPC' when 'denuncia' then 'DENUN' when 'reclamacion' then 'PQUE'
    when 'afiliacion' then 'PARTI' when 'baja_partido' then 'PARTI' when 'candidatura' then 'CANDI'
    when 'borrado_datos' then 'PRODA' else 'INSGE' end,
  expone = case when expone = '' then coalesce(detalle, '') else expone end
where procedimiento is null;

create index if not exists carpeta_tramites_bandeja_idx on public.carpeta_tramites (estado, derivado_admin, ultima_actividad_at desc);
create index if not exists carpeta_tramites_procedimiento_idx on public.carpeta_tramites (procedimiento, created_at desc);

-- ───────────── Actuaciones del expediente ─────────────
create table if not exists public.registro_actuaciones (
  id bigint generated always as identity primary key,
  tramite_id bigint not null references public.carpeta_tramites(id) on delete cascade,
  tipo text not null check (tipo in ('presentacion', 'aportacion', 'nota_interna', 'mensaje', 'notificacion',
    'requerimiento', 'resolucion', 'cambio_estado', 'asignacion', 'derivacion', 'devolucion')),
  autor_id text,
  autor_tipo text not null check (autor_tipo in ('ciudadano', 'tramitador', 'sistema')),
  texto text not null default '' check (char_length(texto) <= 8000),
  visible_ciudadano boolean not null default true,
  notificacion_id bigint references public.notificaciones_oficiales(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists registro_actuaciones_tramite_idx on public.registro_actuaciones (tramite_id, created_at);
alter table public.registro_actuaciones enable row level security;

-- La presentación de los trámites antiguos también queda en su historial.
insert into public.registro_actuaciones (tramite_id, tipo, autor_id, autor_tipo, texto, created_at)
select t.id, 'presentacion', t.discord_id, 'ciudadano', coalesce(nullif(t.detalle, ''), t.asunto), t.created_at
from public.carpeta_tramites t
where not exists (select 1 from public.registro_actuaciones a where a.tramite_id = t.id and a.tipo = 'presentacion');

-- ───────────── Notificaciones: tipo, plazo y documentos ─────────────
alter table public.notificaciones_oficiales
  add column if not exists tipo text not null default 'notificacion',
  add column if not exists plazo_dias integer,
  add column if not exists plazo_hasta timestamptz,
  add column if not exists documentos jsonb not null default '[]'::jsonb;
alter table public.notificaciones_oficiales drop constraint if exists notificaciones_oficiales_tipo_check;
alter table public.notificaciones_oficiales add constraint notificaciones_oficiales_tipo_check
  check (tipo in ('notificacion', 'requerimiento', 'resolucion'));
alter table public.notificaciones_oficiales drop constraint if exists notificaciones_oficiales_plazo_check;
alter table public.notificaciones_oficiales add constraint notificaciones_oficiales_plazo_check
  check (plazo_dias is null or plazo_dias between 1 and 60);

-- ───────────── Documentos adjuntos ─────────────
create table if not exists public.registro_documentos (
  id uuid primary key default gen_random_uuid(),
  ruta text not null unique,
  nombre text not null check (char_length(nombre) between 1 and 160),
  mime text not null,
  bytes integer not null check (bytes > 0 and bytes <= 10485760),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  subido_por text not null,
  origen text not null check (origen in ('ciudadano', 'tramitador')),
  tramite_id bigint references public.carpeta_tramites(id) on delete cascade,
  actuacion_id bigint references public.registro_actuaciones(id) on delete set null,
  notificacion_id bigint references public.notificaciones_oficiales(id) on delete set null,
  vinculado_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists registro_documentos_tramite_idx on public.registro_documentos (tramite_id);
create index if not exists registro_documentos_pendientes_idx on public.registro_documentos (subido_por, created_at) where vinculado_at is null;
alter table public.registro_documentos enable row level security;

-- Bucket privado: solo el servidor firma URLs de subida y descarga.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('registro', 'registro', false, 10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ───────────── Firmas: hasta 3 activas por tramitador ─────────────
drop index if exists public.firmas_una_activa_por_admin;
create index if not exists firmas_activas_por_admin_idx on public.firmas_electronicas (admin_id) where revocada_at is null;

create or replace function public.firmas_maximo_tres()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.revocada_at is null and (select count(*) from public.firmas_electronicas
      where admin_id = new.admin_id and revocada_at is null and id is distinct from new.id) >= 3 then
    raise exception 'Máximo 3 firmas activas por tramitador' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists firmas_maximo_tres on public.firmas_electronicas;
create trigger firmas_maximo_tres before insert or update of revocada_at on public.firmas_electronicas
  for each row execute function public.firmas_maximo_tres();
