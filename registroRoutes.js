/**
 * Registro General y Sede de Tramitación.
 *
 *  · /api/registro     (ciudadano con DPI verificado): instancia general y procedimientos,
 *                       justificante de presentación, aportar documentación, desistir.
 *  · /api/tramitacion  (staff, funcionarios y administradores, rol comprobado en vivo):
 *                       bandeja, asignación, notas internas, mensajes, cambios de estado,
 *                       derivación a administración, notificaciones firmadas con adjuntos.
 *
 * Cada expediente lleva un número correlativo por procedimiento y año
 * (0001/2026/PQUE) y abre un canal privado en Discord con ese número.
 */
import { Router, json } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { notificar } from './push.js';
import { rutaBuscarPersonas } from './buscarPersonas.js';
import { montarRegistroCivil } from './registroCivilTram.js';
import { canonico, fechaLarga, MAX_FIRMAS, montarFirma, montarNotificacionesEmisor, montarPortafirmasAdmin, PRESIDENTE_ID, origenPublico, pdfOficial, TIPOS_NOTIFICACION } from './firmaRoutes.js';
import { comprobarDocumentos, prepararSubida, urlDescarga, vincularDocumentos, limpiarSubidasHuerfanas, MAX_ARCHIVOS, MAX_BYTES, TIPOS_ADMITIDOS } from './registroDocs.js';
import { COLORES, CONCLUIDOS, crearCanalExpediente, eliminarCanal, estadoCanal, publicarEnCanal, revisarCanales, rolTramitador, sincronizarCanal } from './registroDiscord.js';

const DISCORD_ID = /^\d{15,22}$/;
const JUSTIFICANTE_RE = /^REG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
export const ABIERTOS = ['recibido', 'en_revision', 'requerido'];
const CERRADOS = ['resuelto', 'rechazado', 'cancelado', 'archivado'];
export const ESTADOS = {
  recibido: 'Recibido', en_revision: 'En tramitación', requerido: 'Pendiente de subsanar',
  resuelto: 'Resuelto', rechazado: 'Desestimado', cancelado: 'Desistido', archivado: 'Archivado',
};
const MAX_ABIERTOS = 5;
const MAX_AL_DIA = 8;
const ROLES_NOMBRE = { admin: 'Administración', staff: 'Staff', funcionario: 'Funcionario' };
const ORGANO = 'Registro General del Estado Paniense';

function appError(status, message) { const e = new Error(message); e.status = status; return e; }
const ok = ({ data, error }) => { if (error) throw error; return data; };
const ahora = () => new Date().toISOString();

function originOk(req) {
  const origin = req.get('origin');
  if (!origin) return false;
  const allowed = [process.env.CITIZEN_PUBLIC_ORIGIN, process.env.PUBLIC_URL, `${req.protocol}://${req.get('host')}`].filter(Boolean);
  try { return allowed.some(c => new URL(origin).origin === new URL(c).origin); } catch { return false; }
}
function texto(v, { min = 0, max, nombre }) {
  const t = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
  if (t.length < min) throw appError(400, min <= 1 ? `Falta ${nombre}.` : `${nombre[0].toUpperCase()}${nombre.slice(1)} necesita al menos ${min} caracteres.`);
  if (t.length > max) throw appError(400, `${nombre[0].toUpperCase()}${nombre.slice(1)} admite como mucho ${max} caracteres.`);
  return t;
}
function idNum(v) {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw appError(400, 'Expediente no válido.');
  return n;
}
const errores = etiqueta => (err, req, res, _next) => {
  const status = Number(err?.status) || 500;
  if (status >= 500) console.error(`[${etiqueta}]`, err?.message || err);
  res.status(status).json({ error: err?.status ? err.message : 'Error interno.' });
};

// ── Procedimientos (catálogo en la base de datos, con caché) ────────────────
let cacheProc = { hasta: 0, lista: [] };
export async function procedimientos(db) {
  if (cacheProc.hasta > Date.now()) return cacheProc.lista;
  const lista = ok(await db.from('registro_procedimientos').select('codigo,nombre,descripcion,categoria,emoji,campos,orden,activo')
    .order('orden', { ascending: true })) || [];
  cacheProc = { hasta: Date.now() + 5 * 60_000, lista };
  return lista;
}

/** Valida los campos propios del procedimiento contra su definición. */
function validarCampos(proc, bruto) {
  const entrada = bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {};
  const salida = {};
  for (const c of proc.campos || []) {
    let v = entrada[c.clave];
    v = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
    if (!v) { if (c.obligatorio) throw appError(400, `Falta «${c.etiqueta}».`); continue; }
    if (v.length > 300) throw appError(400, `«${c.etiqueta}» es demasiado largo.`);
    if (c.tipo === 'select' && !(c.opciones || []).includes(v)) throw appError(400, `Elige una opción válida en «${c.etiqueta}».`);
    if (c.tipo === 'url') {
      try { const u = new URL(v); if (!['https:', 'http:'].includes(u.protocol)) throw 0; }
      catch { throw appError(400, `«${c.etiqueta}» debe ser un enlace (https://…).`); }
    }
    salida[c.clave] = v;
  }
  return salida;
}

const generarJustificante = () => `REG-${randomBytes(6).toString('hex').toUpperCase().match(/.{4}/g).join('-')}`;

/** Huella del asiento registral: cambia si se altera cualquier dato presentado. */
function huellaAsiento(t, interesado, docs) {
  return createHash('sha256').update(canonico({
    numero: t.numero, justificante: t.justificante_csv, presentado: new Date(t.created_at).toISOString(), interesado,
    procedimiento: t.procedimiento, asunto: t.asunto, expone: t.expone, solicita: t.solicita, datos: t.datos || {},
    documentos: docs.map(d => ({ nombre: d.nombre, bytes: d.bytes, sha256: d.sha256 })),
  })).digest('hex');
}

async function interesadoDe(db, discordId) {
  const v = ok(await db.from('verificados').select('dpi').eq('discord_id', discordId).limit(1))?.[0];
  const d = v?.dpi ? ok(await db.from('dpis').select('dpi_number,nombre,apellidos,region').eq('dpi_number', v.dpi).limit(1))?.[0] : null;
  return d ? { nombre: `${d.nombre} ${d.apellidos}`.trim(), dpi: d.dpi_number, region: d.region || null } : null;
}

async function documentosPresentacion(db, tramiteId) {
  const act = ok(await db.from('registro_actuaciones').select('id').eq('tramite_id', tramiteId).eq('tipo', 'presentacion').order('id').limit(1))?.[0];
  if (!act) return [];
  return ok(await db.from('registro_documentos').select('id,nombre,mime,bytes,sha256,created_at').eq('actuacion_id', act.id).order('created_at')) || [];
}

async function pdfJustificante(db, t, origen) {
  const proc = (await procedimientos(db)).find(p => p.codigo === t.procedimiento);
  const interesado = await interesadoDe(db, String(t.discord_id)) || { nombre: '—', dpi: '—' };
  const docs = await documentosPresentacion(db, t.id);
  const huella = huellaAsiento(t, { nombre: interesado.nombre, dpi: interesado.dpi }, docs);
  const url = `${origen}/verificar/${t.justificante_csv}`;
  const campos = Object.entries(t.datos || {}).map(([k, v]) => `${(proc?.campos || []).find(c => c.clave === k)?.etiqueta || k}: ${v}`).join('\n');
  return pdfOficial({
    encabezado: 'JUSTIFICANTE DE PRESENTACIÓN', organo: `${ORGANO} · Sede electrónica`,
    meta: { titulo: `Justificante ${t.numero}`, asunto: t.asunto, autor: ORGANO, palabras: [`CSV:${t.justificante_csv}`, `registro:${t.numero}`] },
    filas: [
      ['Nº de registro', t.numero],
      ['Fecha y hora', fechaLarga(t.created_at)],
      ['Interesado', interesado.nombre],
      ['DPI', interesado.dpi],
      ['Procedimiento', `${t.procedimiento} · ${proc?.nombre || ''}`],
      ['Órgano', ORGANO],
      ['CSV', t.justificante_csv],
    ],
    bloques: [
      { titulo: `Asunto: ${t.asunto}`, texto: ' ', grande: true },
      { titulo: 'Expone', texto: t.expone },
      { titulo: 'Solicita', texto: t.solicita },
      { titulo: 'Datos del procedimiento', texto: campos },
    ],
    documentos: docs,
    cierre: { lineas: [
      ['ASIENTO DEL REGISTRO GENERAL', 'titulo'],
      ['El escrito y los documentos indicados han quedado registrados de entrada en la fecha y hora señaladas. Este justificante acredita la presentación, no la conformidad con lo solicitado.', 'normal'],
      [`Huella del asiento (SHA-256): ${huella.match(/.{1,16}/g).join(' ')}`, 'mini'],
      [`Verificable en ${url}`, 'enlace'],
    ] },
    urlVerificacion: url,
    selloAire: t.via === 'aire',
    pie: `Registro ${t.numero} · CSV ${t.justificante_csv}`,
  });
}

/** Verificación pública del justificante (REG-…). */
export async function verificarJustificante(db, csv) {
  const t = ok(await db.from('carpeta_tramites').select('id,numero,discord_id,procedimiento,asunto,expone,solicita,datos,justificante_csv,created_at,estado')
    .eq('justificante_csv', csv).limit(1))?.[0];
  if (!t) return null;
  const interesado = await interesadoDe(db, String(t.discord_id)) || { nombre: '—', dpi: '' };
  const docs = await documentosPresentacion(db, t.id);
  const proc = (await procedimientos(db)).find(p => p.codigo === t.procedimiento);
  const dpi = String(interesado.dpi || '');
  return {
    tipo: 'justificante', csv, numero: t.numero, presentado: t.created_at, asunto: t.asunto,
    procedimiento: { codigo: t.procedimiento, nombre: proc?.nombre || null }, estado: ESTADOS[t.estado] || t.estado,
    interesado: { nombre: interesado.nombre, dpi: dpi ? `${'•'.repeat(Math.max(0, dpi.length - 4))}${dpi.slice(-4)}` : null },
    documentos: docs.map(d => ({ nombre: d.nombre, bytes: d.bytes, sha256: d.sha256 })),
    huella: huellaAsiento(t, { nombre: interesado.nombre, dpi: interesado.dpi }, docs),
  };
}
export const esJustificante = c => JUSTIFICANTE_RE.test(c);

/** Avisa al ciudadano por la Bandeja / push. */
function avisar(db, discordId, titulo, cuerpo, id) {
  return notificar(db, { discordId: String(discordId), tipo: 'tramite', titulo: titulo.slice(0, 120), cuerpo: String(cuerpo || '').slice(0, 300), enlace: `/registro?exp=${id}` })
    .catch(e => console.error('[registro] aviso', e?.message));
}

async function actuacion(db, fila) {
  return ok(await db.from('registro_actuaciones').insert({ visible_ciudadano: true, texto: '', ...fila }).select('id,tipo,created_at').single());
}

async function nombresDe(db, ids) {
  const unicos = [...new Set(ids.filter(Boolean).map(String))];
  if (!unicos.length) return new Map();
  const filas = ok(await db.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', unicos)) || [];
  return new Map(filas.map(u => [String(u.discord_id), u]));
}

const CAMPOS_EXP = 'id,numero,discord_id,procedimiento,asunto,expone,solicita,datos,estado,respuesta,canal_id,asignado_a,asignado_at,derivado_admin,derivado_por,derivado_motivo,derivado_at,justificante_csv,plazo_hasta,ultima_actividad_at,created_at,updated_at,canal_cerrado_at,registrado_por,via';

/** Expediente completo. `interno` añade notas internas y datos de tramitación. */
async function detalleExpediente(db, t, { interno }) {
  const [acts, docs, notis] = await Promise.all([
    db.from('registro_actuaciones').select('id,tipo,autor_id,autor_tipo,texto,visible_ciudadano,notificacion_id,created_at')
      .eq('tramite_id', t.id).order('created_at', { ascending: true }).limit(300).then(ok),
    db.from('registro_documentos').select('id,nombre,mime,bytes,sha256,origen,actuacion_id,notificacion_id,created_at')
      .eq('tramite_id', t.id).order('created_at', { ascending: true }).then(ok),
    db.from('notificaciones_oficiales').select('id,csv,tipo,titulo,emitida_at,abierta_at,plazo_hasta,dm_estado')
      .eq('tramite_id', t.id).order('emitida_at', { ascending: true }).then(ok),
  ]);
  const visibles = (acts || []).filter(a => interno || a.visible_ciudadano);
  const idsVisibles = new Set(visibles.map(a => a.id));
  const docsVisibles = (docs || []).filter(d => interno || d.actuacion_id == null || idsVisibles.has(d.actuacion_id));
  const notiPorId = new Map((notis || []).map(n => [n.id, n]));
  const nombres = interno ? await nombresDe(db, [t.discord_id, t.asignado_a, t.derivado_por, t.registrado_por, ...visibles.map(a => a.autor_id)]) : new Map();
  const doc = d => ({ id: d.id, nombre: d.nombre, mime: d.mime, bytes: d.bytes, sha256: d.sha256 });
  const salida = {
    id: t.id, numero: t.numero, procedimiento: t.procedimiento, asunto: t.asunto, expone: t.expone, solicita: t.solicita,
    datos: t.datos || {}, estado: t.estado, estado_texto: ESTADOS[t.estado] || t.estado, respuesta: t.respuesta,
    justificante_csv: t.justificante_csv, plazo_hasta: t.plazo_hasta, created_at: t.created_at, ultima_actividad_at: t.ultima_actividad_at,
    en_administracion: !!t.derivado_admin,
    actuaciones: visibles.map(a => {
      const n = a.notificacion_id ? notiPorId.get(a.notificacion_id) : null;
      return {
        id: a.id, tipo: a.tipo, texto: a.texto, autor_tipo: a.autor_tipo, created_at: a.created_at,
        ...(interno ? { visible: a.visible_ciudadano, autor: a.autor_id ? { id: a.autor_id, nombre: nombres.get(String(a.autor_id))?.username || null } : null } : {}),
        notificacion: n ? { csv: n.csv, tipo: n.tipo, titulo: n.titulo, abierta_at: n.abierta_at, plazo_hasta: n.plazo_hasta, ...(interno ? { dm_estado: n.dm_estado } : {}) } : null,
        documentos: docsVisibles.filter(d => d.actuacion_id === a.id || (n && d.notificacion_id === n.id)).map(doc),
      };
    }),
  };
  if (interno) Object.assign(salida, {
    discord_id: t.discord_id, canal_id: t.canal_id, canal_estado: estadoCanal(t),
    ciudadano: { id: t.discord_id, usuario: nombres.get(String(t.discord_id))?.username || null, avatar: nombres.get(String(t.discord_id))?.avatar_url || null, ...(await interesadoDe(db, String(t.discord_id)) || {}) },
    asignado: t.asignado_a ? { id: t.asignado_a, nombre: nombres.get(String(t.asignado_a))?.username || null, desde: t.asignado_at } : null,
    registrado_por: t.registrado_por ? { id: t.registrado_por, nombre: nombres.get(String(t.registrado_por))?.username || null } : null,
    derivacion: t.derivado_admin ? { por: t.derivado_por, nombre: nombres.get(String(t.derivado_por))?.username || null, motivo: t.derivado_motivo, at: t.derivado_at } : null,
  });
  return salida;
}

function resumen(t, procs, nombres) {
  const p = procs.find(x => x.codigo === t.procedimiento);
  return {
    id: t.id, numero: t.numero, procedimiento: t.procedimiento, procedimiento_nombre: p?.nombre || null, emoji: p?.emoji || null,
    asunto: t.asunto, estado: t.estado, estado_texto: ESTADOS[t.estado] || t.estado, plazo_hasta: t.plazo_hasta,
    created_at: t.created_at, ultima_actividad_at: t.ultima_actividad_at, en_administracion: !!t.derivado_admin,
    ...(nombres ? {
      discord_id: t.discord_id, usuario: nombres.get(String(t.discord_id))?.username || null,
      asignado: t.asignado_a ? { id: t.asignado_a, nombre: nombres.get(String(t.asignado_a))?.username || null } : null,
    } : {}),
  };
}

/**
 * Registra un expediente nuevo (número, justificante, presentación, documentos,
 * canal de Discord y aviso al interesado). Lo usan el Registro (el ciudadano) y la
 * Sede (un tramitador que lo registra en nombre de alguien).
 */
async function registrarExpediente(db, req, { proc, discordId, asunto, expone, solicita, datos, docs, registradoPor = null, asignar = false, via = 'web' }) {
  const { data: numero, error } = await db.rpc('registro_siguiente_numero', { p_codigo: proc.codigo });
  if (error || !numero) throw error || appError(500, 'No se pudo asignar el número de registro.');
  const momento = ahora();
  const t = ok(await db.from('carpeta_tramites').insert({
    numero, discord_id: discordId, tipo: proc.codigo, procedimiento: proc.codigo, asunto,
    detalle: expone.slice(0, 2000), expone, solicita, datos, estado: asignar ? 'en_revision' : 'recibido',
    justificante_csv: generarJustificante(), via, created_at: momento, updated_at: momento, ultima_actividad_at: momento,
    ...(registradoPor ? { registrado_por: registradoPor } : {}),
    ...(asignar && registradoPor ? { asignado_a: registradoPor, asignado_at: momento } : {}),
  }).select(CAMPOS_EXP).single());
  const act = await actuacion(db, {
    tramite_id: t.id, tipo: 'presentacion', autor_id: registradoPor || discordId, autor_tipo: registradoPor ? 'tramitador' : 'ciudadano',
    texto: `${registradoPor ? 'Registrado por la Administración en nombre del interesado' : 'Presentación'}: ${asunto}${docs.length ? ` · ${docs.length} documento(s)` : ''}`,
  });
  await vincularDocumentos(db, docs, { tramite_id: t.id, actuacion_id: act.id });
  const origen = origenPublico(req);
  try {
    const canal = await crearCanalExpediente({ numero, discordId, asunto, procedimiento: `${proc.emoji || ''} ${proc.nombre}`.trim(), enlace: `${origen}/registro?exp=${t.id}` });
    if (canal) { await db.from('carpeta_tramites').update({ canal_id: canal }).eq('id', t.id); t.canal_id = canal; }
  } catch (e) { console.error('[registro] canal', numero, e?.message); }
  await avisar(db, discordId, `Registro de entrada ${numero}`,
    `${proc.nombre}: ${asunto}.${registradoPor ? ' Registrado por la Administración en tu nombre.' : ''} Descarga tu justificante en la sede.`, t.id);
  void limpiarSubidasHuerfanas(db).catch(() => {});
  return t;
}

/** Valida los datos comunes de un escrito contra su procedimiento. */
async function datosEscrito(db, b) {
  const proc = (await procedimientos(db)).find(p => p.codigo === b.procedimiento && p.activo);
  if (!proc) throw appError(400, 'Elige un procedimiento válido.');
  return {
    proc,
    asunto: texto(b.asunto, { min: 3, max: 120, nombre: 'el asunto' }),
    expone: texto(b.expone, { min: 10, max: 4000, nombre: 'el apartado «Expone»' }),
    solicita: texto(b.solicita, { min: proc.codigo === 'INSGE' ? 5 : 0, max: 2000, nombre: 'el apartado «Solicita»' }),
    datos: validarCampos(proc, b.campos),
  };
}

// ── Definición de procedimientos (gestión desde la Sede) ──
const TIPOS_CAMPO = ['texto', 'select', 'url'];
function definicionProcedimiento(b, { nuevo }) {
  const fila = {};
  if (nuevo) {
    const codigo = String(b.codigo || '').trim().toUpperCase();
    if (!/^[A-Z]{3,6}$/.test(codigo)) throw appError(400, 'El código debe tener de 3 a 6 letras mayúsculas, sin tildes (por ejemplo «LICEN»).');
    fila.codigo = codigo;
  }
  fila.nombre = texto(b.nombre, { min: 3, max: 80, nombre: 'el nombre' });
  fila.descripcion = texto(b.descripcion, { min: 0, max: 300, nombre: 'la descripción' });
  fila.categoria = texto(b.categoria, { min: 2, max: 40, nombre: 'la categoría' });
  const emoji = String(b.emoji || '📄').trim();
  if (!emoji || emoji.length > 16 || /[<>]/.test(emoji)) throw appError(400, 'El icono debe ser un emoji.');
  fila.emoji = emoji;
  const orden = Number(b.orden ?? 100);
  if (!Number.isInteger(orden) || orden < 0 || orden > 9999) throw appError(400, 'El orden debe ser un número entre 0 y 9999.');
  fila.orden = orden;
  fila.activo = b.activo !== false;
  const campos = Array.isArray(b.campos) ? b.campos : [];
  if (campos.length > 12) throw appError(400, 'Como mucho 12 campos propios.');
  const claves = new Set();
  fila.campos = campos.map((c, i) => {
    const etiqueta = texto(c?.etiqueta, { min: 2, max: 60, nombre: `la etiqueta del campo ${i + 1}` });
    let clave = String(c?.clave || '').trim().toLowerCase();
    if (!clave) clave = etiqueta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
    if (!/^[a-z][a-z0-9_]{1,29}$/.test(clave)) throw appError(400, `La clave del campo «${etiqueta}» no es válida.`);
    if (claves.has(clave)) throw appError(400, `Hay dos campos con la clave «${clave}».`);
    claves.add(clave);
    if (c?.tipo != null && c.tipo !== '' && !TIPOS_CAMPO.includes(c.tipo)) throw appError(400, `El campo «${etiqueta}» tiene un tipo no válido.`);
    const tipo = TIPOS_CAMPO.includes(c?.tipo) ? c.tipo : 'texto';
    const campo = { clave, etiqueta, tipo, obligatorio: !!c?.obligatorio };
    if (tipo === 'select') {
      const opciones = [...new Set((Array.isArray(c?.opciones) ? c.opciones : String(c?.opciones || '').split('\n')).map(o => String(o).trim()).filter(Boolean))];
      if (opciones.length < 2 || opciones.length > 30) throw appError(400, `El desplegable «${etiqueta}» necesita entre 2 y 30 opciones.`);
      if (opciones.some(o => o.length > 60)) throw appError(400, `Alguna opción de «${etiqueta}» es demasiado larga (máx. 60).`);
      campo.opciones = opciones;
    }
    const ayuda = texto(c?.ayuda, { min: 0, max: 150, nombre: `la ayuda de «${etiqueta}»` });
    if (ayuda) campo.ayuda = ayuda;
    return campo;
  });
  return fila;
}

// ═════════════════════════════════════════════════════════════════════════════
// Ciudadano: /api/registro
// ═════════════════════════════════════════════════════════════════════════════
export function createRegistroRouter({ supabaseAdmin: db, getViewerId }) {
  const router = Router();
  router.use(json({ limit: '64kb' }));
  router.use(async (req, res, next) => {
    try {
      const id = String(await getViewerId(req) || '');
      if (!DISCORD_ID.test(id)) throw appError(401, 'Inicia sesión con Discord.');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originOk(req)) throw appError(403, 'Origen no permitido.');
      const interesado = await interesadoDe(db, id);
      if (!interesado) throw appError(403, 'Necesitas un DPI verificado para usar el Registro General.');
      req.citizenId = id; req.interesado = interesado;
      res.set('Cache-Control', 'private, no-store');
      next();
    } catch (e) { next(e); }
  });

  router.get('/procedimientos', async (req, res, next) => {
    try {
      const lista = (await procedimientos(db)).filter(p => p.activo);
      res.json({ procedimientos: lista.map(({ activo, orden, ...p }) => p), limites: { archivos: MAX_ARCHIVOS, bytes: MAX_BYTES, tipos: TIPOS_ADMITIDOS }, estados: ESTADOS });
    } catch (e) { next(e); }
  });

  router.get('/expedientes', async (req, res, next) => {
    try {
      const filas = ok(await db.from('carpeta_tramites').select(CAMPOS_EXP).eq('discord_id', req.citizenId)
        .order('ultima_actividad_at', { ascending: false }).limit(60)) || [];
      const procs = await procedimientos(db);
      res.json({ expedientes: filas.map(t => resumen(t, procs)), interesado: req.interesado });
    } catch (e) { next(e); }
  });

  async function miExpediente(req) {
    const t = ok(await db.from('carpeta_tramites').select(CAMPOS_EXP).eq('id', idNum(req.params.id)).eq('discord_id', req.citizenId).limit(1))?.[0];
    if (!t) throw appError(404, 'No tienes ningún expediente con ese número.');
    return t;
  }

  router.get('/expedientes/:id', async (req, res, next) => {
    try { res.json({ expediente: await detalleExpediente(db, await miExpediente(req), { interno: false }) }); }
    catch (e) { next(e); }
  });

  router.post('/subidas', async (req, res, next) => {
    try {
      const { nombre, mime, bytes } = req.body || {};
      res.status(201).json({ subida: await prepararSubida(db, { usuario: req.citizenId, origen: 'ciudadano', nombre, mime, bytes }) });
    } catch (e) { next(e); }
  });

  router.post('/expedientes', async (req, res, next) => {
    try {
      const b = req.body || {};
      const { proc, asunto, expone, solicita, datos } = await datosEscrito(db, b);
      const desde = new Date(Date.now() - 864e5).toISOString();
      const [{ count: abiertos }, { count: hoy }] = await Promise.all([
        db.from('carpeta_tramites').select('id', { count: 'exact', head: true }).eq('discord_id', req.citizenId).in('estado', ABIERTOS),
        db.from('carpeta_tramites').select('id', { count: 'exact', head: true }).eq('discord_id', req.citizenId).gte('created_at', desde),
      ]);
      if ((abiertos || 0) >= MAX_ABIERTOS) throw appError(429, `Tienes ${abiertos} expedientes abiertos. Espera a que se resuelva alguno o aporta en uno de ellos.`);
      if ((hoy || 0) >= MAX_AL_DIA) throw appError(429, 'Has presentado demasiados escritos hoy. Vuelve a intentarlo mañana.');
      const docs = await comprobarDocumentos(db, b.documentos, req.citizenId);
      const via = req.body?.via === 'aire' ? 'aire' : 'web';
      const t = await registrarExpediente(db, req, { proc, discordId: req.citizenId, asunto, expone, solicita, datos, docs, via });
      res.status(201).json({ expediente: await detalleExpediente(db, t, { interno: false }) });
    } catch (e) { next(e); }
  });

  // Aportar documentación o información (responde a un requerimiento o añade algo nuevo).
  router.post('/expedientes/:id/aportar', async (req, res, next) => {
    try {
      const t = await miExpediente(req);
      if (!ABIERTOS.includes(t.estado)) throw appError(409, 'El expediente está cerrado: si necesitas algo más, presenta un escrito nuevo.');
      const escrito = texto(req.body?.texto, { min: 3, max: 4000, nombre: 'el texto' });
      const docs = await comprobarDocumentos(db, req.body?.documentos, req.citizenId);
      const momento = ahora();
      const act = await actuacion(db, { tramite_id: t.id, tipo: 'aportacion', autor_id: req.citizenId, autor_tipo: 'ciudadano', texto: escrito });
      await vincularDocumentos(db, docs, { tramite_id: t.id, actuacion_id: act.id });
      const cambios = { ultima_actividad_at: momento, updated_at: momento };
      if (t.estado === 'requerido') Object.assign(cambios, { estado: 'en_revision', plazo_hasta: null });
      await db.from('carpeta_tramites').update(cambios).eq('id', t.id);
      void publicarEnCanal(t.canal_id, {
        titulo: t.estado === 'requerido' ? '📎 El interesado ha contestado al requerimiento' : '📎 Nueva aportación del interesado',
        texto: escrito, color: COLORES.info,
        campos: docs.length ? [{ name: 'Documentos', value: docs.map(d => d.nombre).join('\n') }] : [],
        enlace: `${origenPublico(req)}/tramitacion?exp=${t.id}`,
      });
      res.status(201).json({ expediente: await detalleExpediente(db, { ...t, ...cambios }, { interno: false }) });
    } catch (e) { next(e); }
  });

  // Desistimiento: el interesado retira su solicitud mientras no esté resuelta.
  router.post('/expedientes/:id/desistir', async (req, res, next) => {
    try {
      const t = await miExpediente(req);
      const motivo = texto(req.body?.motivo, { max: 500, nombre: 'el motivo' });
      const momento = ahora();
      const filas = ok(await db.from('carpeta_tramites').update({ estado: 'cancelado', plazo_hasta: null, ultima_actividad_at: momento, updated_at: momento })
        .eq('id', t.id).in('estado', ABIERTOS).select('id'));
      if (!filas?.length) throw appError(409, 'Ese expediente ya está cerrado.');
      await actuacion(db, { tramite_id: t.id, tipo: 'cambio_estado', autor_id: req.citizenId, autor_tipo: 'ciudadano', texto: `Desistimiento del interesado${motivo ? `: ${motivo}` : ''}` });
      // Se espera a Discord (en Vercel, lo que queda en segundo plano puede no ejecutarse) y se comprueba el cierre.
      await publicarEnCanal(t.canal_id, { titulo: '↩️ El interesado ha desistido', texto: `${motivo ? `${motivo}\n\n` : ''}El canal queda cerrado.`, color: COLORES.aviso });
      await sincronizarCanal(db, { ...t, estado: 'cancelado' });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.get('/expedientes/:id/justificante', async (req, res, next) => {
    try {
      const t = await miExpediente(req);
      if (!t.justificante_csv) throw appError(404, 'Este expediente es anterior al Registro General y no tiene justificante.');
      const bytes = await pdfJustificante(db, t, origenPublico(req));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${req.query.descargar ? 'attachment' : 'inline'}; filename="justificante-${t.numero.replace(/\//g, '-')}.pdf"`);
      res.send(bytes);
    } catch (e) { next(e); }
  });

  // Descarga de un documento: los propios, los de sus expedientes visibles y los de sus notificaciones.
  router.get('/documentos/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/.test(id)) throw appError(400, 'Documento no válido.');
      const d = ok(await db.from('registro_documentos').select('id,ruta,nombre,subido_por,tramite_id,actuacion_id,notificacion_id,vinculado_at').eq('id', id).limit(1))?.[0];
      let permitido = false;
      if (d && d.subido_por === req.citizenId) permitido = true;
      else if (d?.notificacion_id) {
        permitido = !!ok(await db.from('notificaciones_oficiales').select('id').eq('id', d.notificacion_id).eq('discord_id', req.citizenId).limit(1))?.length;
      } else if (d?.tramite_id && d.vinculado_at) {
        const t = ok(await db.from('carpeta_tramites').select('id').eq('id', d.tramite_id).eq('discord_id', req.citizenId).limit(1))?.[0];
        const a = t && d.actuacion_id ? ok(await db.from('registro_actuaciones').select('visible_ciudadano').eq('id', d.actuacion_id).limit(1))?.[0] : null;
        permitido = !!t && (!d.actuacion_id || !!a?.visible_ciudadano);
      }
      if (!permitido) throw appError(404, 'No existe ese documento.');
      res.json({ url: await urlDescarga(db, d), nombre: d.nombre });
    } catch (e) { next(e); }
  });

  router.use(errores('registro'));
  return router;
}

// ═════════════════════════════════════════════════════════════════════════════
// Tramitadores: /api/tramitacion
// ═════════════════════════════════════════════════════════════════════════════
export function createTramitacionRouter({ supabaseAdmin: db, getViewerId }) {
  const router = Router();
  router.use(json({ limit: '64kb' }));
  router.use(async (req, res, next) => {
    try {
      const id = String(await getViewerId(req) || '');
      if (!DISCORD_ID.test(id)) throw appError(401, 'Inicia sesión con Discord.');
      let rol;
      try { rol = await rolTramitador(id); }
      catch (e) { throw appError(503, `No se pudo comprobar tu rol en Discord (${e.status || 'sin conexión'}).`); }
      if (!rol) throw appError(403, 'La Sede de Tramitación es solo para staff, funcionarios y administración.');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originOk(req)) throw appError(403, 'Origen no permitido.');
      req.tramitador = { id, rol };
      res.set('Cache-Control', 'private, no-store');
      next();
    } catch (e) { next(e); }
  });

  /** Lanza si el tramitador no puede actuar en el expediente. */
  function comprobarActuar(req, t, { cerrado = false } = {}) {
    if (t.derivado_admin && req.tramitador.rol !== 'admin') throw appError(403, 'Este expediente está derivado a administración: solo un administrador puede actuar.');
    if (!cerrado && !ABIERTOS.includes(t.estado)) throw appError(409, 'El expediente está cerrado. Reábrelo para seguir actuando.');
  }
  async function expediente(req) {
    const t = ok(await db.from('carpeta_tramites').select(CAMPOS_EXP).eq('id', idNum(req.params.id)).limit(1))?.[0];
    if (!t) throw appError(404, 'No existe ese expediente.');
    return t;
  }
  const enlaceCiudadano = (req, t) => `${origenPublico(req)}/registro?exp=${t.id}`;
  const enlaceSede = (req, t) => `${origenPublico(req)}/tramitacion?exp=${t.id}`;
  async function tocar(t, cambios = {}) {
    const m = ahora();
    await db.from('carpeta_tramites').update({ ...cambios, ultima_actividad_at: m, updated_at: m }).eq('id', t.id);
    return { ...t, ...cambios, ultima_actividad_at: m };
  }

  router.get('/yo', async (req, res, next) => {
    try {
      const u = (await nombresDe(db, [req.tramitador.id])).get(req.tramitador.id);
      res.json({ id: req.tramitador.id, rol: req.tramitador.rol, rol_nombre: ROLES_NOMBRE[req.tramitador.rol], usuario: u?.username || null, avatar: u?.avatar_url || null,
        presidencia: req.tramitador.id === PRESIDENTE_ID(), gestion: req.tramitador.rol === 'admin' || req.tramitador.id === PRESIDENTE_ID(),
        estados: ESTADOS, tipos_notificacion: TIPOS_NOTIFICACION, limites: { archivos: MAX_ARCHIVOS, bytes: MAX_BYTES, tipos: TIPOS_ADMITIDOS } });
    } catch (e) { next(e); }
  });

  router.get('/procedimientos', async (req, res, next) => {
    try { res.json({ procedimientos: await procedimientos(db) }); } catch (e) { next(e); }
  });

  // ── Registrar un expediente en nombre de alguien ──
  router.get('/personas', rutaBuscarPersonas(db));
  montarRegistroCivil(router, { db });
  router.get('/interesados/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!DISCORD_ID.test(id)) throw appError(400, 'Escribe un ID de Discord válido.');
      const interesado = await interesadoDe(db, id);
      if (!interesado) throw appError(404, 'Esa persona no tiene un DPI verificado: no se le puede abrir un expediente.');
      const usuario = (await nombresDe(db, [id])).get(id)?.username || null;
      const { count: abiertos } = await db.from('carpeta_tramites').select('id', { count: 'exact', head: true }).eq('discord_id', id).in('estado', ABIERTOS);
      res.json({ interesado: { id, usuario, ...interesado, abiertos: abiertos || 0 } });
    } catch (e) { next(e); }
  });

  router.post('/expedientes', async (req, res, next) => {
    try {
      const b = req.body || {};
      const discordId = String(b.discord_id || '').trim();
      if (!DISCORD_ID.test(discordId)) throw appError(400, 'Indica el ID de Discord del interesado.');
      if (!(await interesadoDe(db, discordId))) throw appError(400, 'Esa persona no tiene un DPI verificado: no se le puede abrir un expediente.');
      const { proc, asunto, expone, solicita, datos } = await datosEscrito(db, b);
      const desde = new Date(Date.now() - 864e5).toISOString();
      const { count: hoy } = await db.from('carpeta_tramites').select('id', { count: 'exact', head: true }).eq('registrado_por', req.tramitador.id).gte('created_at', desde);
      if ((hoy || 0) >= 40) throw appError(429, 'Has registrado muchos expedientes hoy. Vuelve a intentarlo mañana.');
      const docs = await comprobarDocumentos(db, b.documentos, req.tramitador.id);
      const t = await registrarExpediente(db, req, { proc, discordId, asunto, expone, solicita, datos, docs, registradoPor: req.tramitador.id, asignar: !!b.asignarme });
      res.status(201).json({ expediente: await detalleExpediente(db, t, { interno: true }) });
    } catch (e) { next(e); }
  });

  // ── Tipos de expediente (procedimientos): solo administración y Presidencia ──
  const soloGestion = (req, res, next) => (req.tramitador.rol === 'admin' || req.tramitador.id === PRESIDENTE_ID() ? next() : next(appError(403, 'Solo la administración puede editar los tipos de expediente.')));
  router.get('/gestion/procedimientos', soloGestion, async (req, res, next) => {
    try {
      const lista = ok(await db.from('registro_procedimientos').select('codigo,nombre,descripcion,categoria,emoji,campos,orden,activo').order('orden', { ascending: true })) || [];
      const usos = ok(await db.from('carpeta_tramites').select('procedimiento').not('procedimiento', 'is', null).limit(10000)) || [];
      const cuenta = new Map(); for (const u of usos) cuenta.set(u.procedimiento, (cuenta.get(u.procedimiento) || 0) + 1);
      res.json({ procedimientos: lista.map(p => ({ ...p, expedientes: cuenta.get(p.codigo) || 0 })) });
    } catch (e) { next(e); }
  });
  router.post('/gestion/procedimientos', soloGestion, async (req, res, next) => {
    try {
      const fila = definicionProcedimiento(req.body || {}, { nuevo: true });
      const existe = ok(await db.from('registro_procedimientos').select('codigo').eq('codigo', fila.codigo).limit(1))?.[0];
      if (existe) throw appError(409, `Ya existe un procedimiento con el código ${fila.codigo}.`);
      const creada = ok(await db.from('registro_procedimientos').insert(fila).select('codigo,nombre,descripcion,categoria,emoji,campos,orden,activo').single());
      cacheProc.hasta = 0;
      res.status(201).json({ procedimiento: { ...creada, expedientes: 0 } });
    } catch (e) { next(e); }
  });
  router.post('/gestion/procedimientos/:codigo', soloGestion, async (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').toUpperCase();
      if (!/^[A-Z]{3,6}$/.test(codigo)) throw appError(400, 'Código no válido.');
      const fila = definicionProcedimiento(req.body || {}, { nuevo: false });
      if (codigo === 'INSGE' && !fila.activo) throw appError(400, 'La instancia general no se puede desactivar: es el procedimiento para todo lo demás.');
      const filas = ok(await db.from('registro_procedimientos').update(fila).eq('codigo', codigo).select('codigo,nombre,descripcion,categoria,emoji,campos,orden,activo'));
      if (!filas?.length) throw appError(404, 'No existe ese procedimiento.');
      cacheProc.hasta = 0;
      res.json({ procedimiento: filas[0] });
    } catch (e) { next(e); }
  });

  // Bandeja: abiertos por defecto, con filtros.
  router.get('/bandeja', async (req, res, next) => {
    try {
      // De paso, reintenta los canales que quedaron pendientes de cerrar, borrar o reabrir.
      await revisarCanales(db).catch(e => console.error('[registro] revisar canales', e?.message));
      const estado = String(req.query.estado || 'abiertos');
      const vista = String(req.query.vista || 'todos');
      const proc = String(req.query.procedimiento || '');
      const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
      let consulta = db.from('carpeta_tramites').select(CAMPOS_EXP).order('ultima_actividad_at', { ascending: false }).limit(200);
      if (estado === 'abiertos') consulta = consulta.in('estado', ABIERTOS);
      else if (estado === 'cerrados') consulta = consulta.in('estado', CERRADOS);
      else if (Object.hasOwn(ESTADOS, estado)) consulta = consulta.eq('estado', estado);
      if (/^[A-Z]{3,6}$/.test(proc)) consulta = consulta.eq('procedimiento', proc);
      if (vista === 'mios') consulta = consulta.eq('asignado_a', req.tramitador.id);
      else if (vista === 'sin_asignar') consulta = consulta.is('asignado_a', null);
      else if (vista === 'derivados') consulta = consulta.eq('derivado_admin', true);
      let filas = ok(await consulta) || [];
      const nombres = await nombresDe(db, filas.flatMap(t => [t.discord_id, t.asignado_a]));
      if (q) filas = filas.filter(t => [t.numero, t.asunto, nombres.get(String(t.discord_id))?.username, t.discord_id].some(v => String(v || '').toLowerCase().includes(q)));
      const abiertos = ok(await db.from('carpeta_tramites').select('estado,derivado_admin,asignado_a').in('estado', ABIERTOS)) || [];
      const contadores = {
        abiertos: abiertos.length,
        recibido: abiertos.filter(t => t.estado === 'recibido').length,
        requerido: abiertos.filter(t => t.estado === 'requerido').length,
        mios: abiertos.filter(t => t.asignado_a === req.tramitador.id).length,
        sin_asignar: abiertos.filter(t => !t.asignado_a).length,
        derivados: abiertos.filter(t => t.derivado_admin).length,
      };
      const procs = await procedimientos(db);
      res.json({ expedientes: filas.slice(0, 100).map(t => resumen(t, procs, nombres)), contadores });
    } catch (e) { next(e); }
  });

  router.get('/expedientes/:id', async (req, res, next) => {
    try {
      const t = await expediente(req);
      const det = await detalleExpediente(db, t, { interno: true });
      det.puedo_actuar = !(t.derivado_admin && req.tramitador.rol !== 'admin');
      res.json({ expediente: det });
    } catch (e) { next(e); }
  });

  router.get('/expedientes/:id/justificante', async (req, res, next) => {
    try {
      const t = await expediente(req);
      if (!t.justificante_csv) throw appError(404, 'Expediente anterior al Registro General: no tiene justificante.');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="justificante-${t.numero.replace(/\//g, '-')}.pdf"`);
      res.send(await pdfJustificante(db, t, origenPublico(req)));
    } catch (e) { next(e); }
  });

  // Asignarse (o soltar) el expediente.
  router.post('/expedientes/:id/asignar', async (req, res, next) => {
    try {
      const t = await expediente(req);
      comprobarActuar(req, t);
      const soltar = req.body?.soltar === true;
      if (soltar && t.asignado_a !== req.tramitador.id && req.tramitador.rol !== 'admin') throw appError(403, 'Solo puedes soltar expedientes que lleves tú.');
      const cambios = soltar ? { asignado_a: null, asignado_at: null } : { asignado_a: req.tramitador.id, asignado_at: ahora() };
      if (!soltar && t.estado === 'recibido') cambios.estado = 'en_revision';
      const nuevo = await tocar(t, cambios);
      await actuacion(db, { tramite_id: t.id, tipo: 'asignacion', autor_id: req.tramitador.id, autor_tipo: 'tramitador', visible_ciudadano: false,
        texto: soltar ? 'Deja de tramitar el expediente' : 'Se encarga de tramitar el expediente' });
      if (cambios.estado === 'en_revision') {
        await actuacion(db, { tramite_id: t.id, tipo: 'cambio_estado', autor_id: req.tramitador.id, autor_tipo: 'tramitador', texto: 'Expediente en tramitación' });
        await avisar(db, t.discord_id, `Tu expediente ${t.numero} está en tramitación`, t.asunto, t.id);
        void publicarEnCanal(t.canal_id, { titulo: '🔎 Expediente en tramitación', texto: 'Un tramitador se ha hecho cargo del expediente.' });
      }
      res.json({ expediente: await detalleExpediente(db, nuevo, { interno: true }) });
    } catch (e) { next(e); }
  });

  router.post('/subidas', async (req, res, next) => {
    try {
      const { nombre, mime, bytes } = req.body || {};
      res.status(201).json({ subida: await prepararSubida(db, { usuario: req.tramitador.id, origen: 'tramitador', nombre, mime, bytes }) });
    } catch (e) { next(e); }
  });

  // Nota interna (no la ve el ciudadano) o mensaje al ciudadano, con adjuntos.
  for (const [ruta, tipo] of [['nota', 'nota_interna'], ['mensaje', 'mensaje']]) {
    router.post(`/expedientes/:id/${ruta}`, async (req, res, next) => {
      try {
        const t = await expediente(req);
        comprobarActuar(req, t, { cerrado: tipo === 'nota_interna' });
        const escrito = texto(req.body?.texto, { min: 2, max: 4000, nombre: 'el texto' });
        const docs = await comprobarDocumentos(db, req.body?.documentos, req.tramitador.id);
        const act = await actuacion(db, { tramite_id: t.id, tipo, autor_id: req.tramitador.id, autor_tipo: 'tramitador', texto: escrito, visible_ciudadano: tipo === 'mensaje' });
        await vincularDocumentos(db, docs, { tramite_id: t.id, actuacion_id: act.id });
        const nuevo = await tocar(t);
        if (tipo === 'mensaje') {
          await avisar(db, t.discord_id, `Mensaje sobre tu expediente ${t.numero}`, escrito, t.id);
          void publicarEnCanal(t.canal_id, { titulo: '💬 Mensaje de la Administración', texto: escrito,
            campos: docs.length ? [{ name: 'Documentos', value: docs.map(d => d.nombre).join('\n') }] : [], enlace: enlaceCiudadano(req, t) });
        }
        res.status(201).json({ expediente: await detalleExpediente(db, nuevo, { interno: true }) });
      } catch (e) { next(e); }
    });
  }

  // Cambio de estado sin documento firmado (en tramitación, resuelto, desestimado, archivado, reabrir).
  router.post('/expedientes/:id/estado', async (req, res, next) => {
    try {
      const t = await expediente(req);
      const estado = String(req.body?.estado || '');
      const motivo = texto(req.body?.texto, { max: 2000, nombre: 'el texto' });
      const permitidos = { en_revision: [...ABIERTOS, 'resuelto', 'rechazado'], resuelto: ABIERTOS, rechazado: ABIERTOS, archivado: [...ABIERTOS, 'resuelto', 'rechazado', 'cancelado'] };
      if (!permitidos[estado]) throw appError(400, 'Estado no válido.');
      comprobarActuar(req, t, { cerrado: true });
      if (!permitidos[estado].includes(t.estado) || t.estado === estado) throw appError(409, `No se puede pasar de «${ESTADOS[t.estado]}» a «${ESTADOS[estado]}».`);
      if (['rechazado'].includes(estado) && motivo.length < 5) throw appError(400, 'Explica al ciudadano por qué se desestima.');
      const reabre = CERRADOS.includes(t.estado) && estado === 'en_revision';
      const cambios = { estado, plazo_hasta: null };
      if (['resuelto', 'rechazado'].includes(estado)) Object.assign(cambios, { respuesta: motivo || null, resuelto_por: req.tramitador.id });
      const nuevo = await tocar(t, cambios);
      await actuacion(db, { tramite_id: t.id, tipo: 'cambio_estado', autor_id: req.tramitador.id, autor_tipo: 'tramitador',
        texto: `${reabre ? 'Expediente reabierto' : ESTADOS[estado]}${motivo ? `: ${motivo}` : ''}`.slice(0, 8000) });
      const titulos = { en_revision: reabre ? 'Expediente reabierto' : 'Expediente en tramitación', resuelto: 'Expediente resuelto', rechazado: 'Expediente desestimado', archivado: 'Expediente archivado' };
      await avisar(db, t.discord_id, `${titulos[estado]} · ${t.numero}`, motivo || t.asunto, t.id);
      const color = { resuelto: COLORES.ok, rechazado: COLORES.error, archivado: COLORES.aviso }[estado] || COLORES.info;
      // Canal de Discord: al concluir se cierra (solo lectura), al archivar se borra y al reabrir se vuelve a abrir.
      // Todo se espera y se comprueba; si Discord falla, queda «pendiente» y se reintenta.
      if (estado !== 'archivado') {
        const cierra = ['resuelto', 'rechazado'].includes(estado);
        await publicarEnCanal(t.canal_id, { titulo: `📌 ${titulos[estado]}`, texto: `${motivo || ''}${cierra ? `${motivo ? '\n\n' : ''}El canal queda cerrado: se puede leer, pero ya no escribir.` : reabre ? `${motivo ? '\n\n' : ''}El canal vuelve a estar abierto.` : ''}`, color, enlace: enlaceCiudadano(req, t) });
      }
      const canal = await sincronizarCanal(db, nuevo);
      res.json({ expediente: await detalleExpediente(db, nuevo, { interno: true }), canal });
    } catch (e) { next(e); }
  });

  // Comprobar (y reintentar) el estado del canal de Discord del expediente.
  router.post('/expedientes/:id/canal', async (req, res, next) => {
    try {
      const t = await expediente(req);
      const canal = await sincronizarCanal(db, t);
      res.json({ expediente: await detalleExpediente(db, t, { interno: true }), canal });
    } catch (e) { next(e); }
  });

  // Borrar el canal de Discord de un expediente ya concluido (resuelto, desestimado o desistido).
  // La historia sigue en la sede. Se comprueba que el canal ya no existe.
  router.post('/expedientes/:id/canal/borrar', async (req, res, next) => {
    try {
      const t = await expediente(req);
      comprobarActuar(req, t, { cerrado: true });
      if (!CONCLUIDOS.includes(t.estado)) throw appError(409, 'Solo se puede borrar el canal de un expediente concluido (resuelto, desestimado o desistido).');
      if (!t.canal_id) throw appError(409, 'Este expediente ya no tiene canal de Discord.');
      const r = await eliminarCanal(t.canal_id);
      if (!r.ok) throw appError(502, `Discord no ha borrado el canal: ${r.error}. Inténtalo de nuevo.`);
      const cambios = { canal_id: null, canal_cerrado_at: t.canal_cerrado_at || ahora() };
      const { error } = await db.from('carpeta_tramites').update(cambios).eq('id', t.id);
      if (error) throw error;
      await actuacion(db, { tramite_id: t.id, tipo: 'nota_interna', autor_id: req.tramitador.id, autor_tipo: 'tramitador', visible_ciudadano: false, texto: 'Canal de Discord borrado.' });
      res.json({ expediente: await detalleExpediente(db, { ...t, ...cambios }, { interno: true }), canal: { estado: 'borrado' } });
    } catch (e) { next(e); }
  });

  // Derivar a administración (sin competencia). Desde entonces solo actúan administradores.
  router.post('/expedientes/:id/derivar', async (req, res, next) => {
    try {
      const t = await expediente(req);
      if (t.derivado_admin) throw appError(409, 'Ya está derivado a administración.');
      if (req.tramitador.rol === 'admin') throw appError(400, 'Eres administrador: puedes tramitarlo directamente.');
      comprobarActuar(req, t);
      const motivo = texto(req.body?.motivo, { min: 5, max: 1000, nombre: 'el motivo' });
      const nuevo = await tocar(t, { derivado_admin: true, derivado_por: req.tramitador.id, derivado_motivo: motivo, derivado_at: ahora(), asignado_a: null, asignado_at: null });
      await actuacion(db, { tramite_id: t.id, tipo: 'derivacion', autor_id: req.tramitador.id, autor_tipo: 'tramitador', visible_ciudadano: false, texto: `Derivado a administración: ${motivo}` });
      await actuacion(db, { tramite_id: t.id, tipo: 'derivacion', autor_tipo: 'sistema', texto: 'Remitido al órgano competente (Administración)' });
      void publicarEnCanal(t.canal_id, { titulo: '📤 Remitido a Administración', texto: 'El expediente pasa a la Administración, que es la competente para resolverlo.', color: COLORES.aviso, enlace: enlaceSede(req, t) });
      res.json({ expediente: await detalleExpediente(db, nuevo, { interno: true }) });
    } catch (e) { next(e); }
  });

  // Un administrador devuelve el expediente a tramitación ordinaria.
  router.post('/expedientes/:id/devolver', async (req, res, next) => {
    try {
      if (req.tramitador.rol !== 'admin') throw appError(403, 'Solo un administrador puede devolverlo.');
      const t = await expediente(req);
      if (!t.derivado_admin) throw appError(409, 'Este expediente no está derivado.');
      const motivo = texto(req.body?.texto, { max: 1000, nombre: 'el texto' });
      const nuevo = await tocar(t, { derivado_admin: false });
      await actuacion(db, { tramite_id: t.id, tipo: 'devolucion', autor_id: req.tramitador.id, autor_tipo: 'tramitador', visible_ciudadano: false,
        texto: `Devuelto a tramitación ordinaria${motivo ? `: ${motivo}` : ''}` });
      res.json({ expediente: await detalleExpediente(db, nuevo, { interno: true }) });
    } catch (e) { next(e); }
  });

  router.get('/documentos/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/.test(id)) throw appError(400, 'Documento no válido.');
      const d = ok(await db.from('registro_documentos').select('id,ruta,nombre,subido_por,vinculado_at').eq('id', id).limit(1))?.[0];
      if (!d || (!d.vinculado_at && d.subido_por !== req.tramitador.id)) throw appError(404, 'No existe ese documento.');
      res.json({ url: await urlDescarga(db, d), nombre: d.nombre });
    } catch (e) { next(e); }
  });

  // Firmas (1 los funcionarios, hasta 3 staff y administración) y notificaciones / requerimientos / resoluciones firmadas.
  const idDe = req => req.tramitador.id;
  // Los funcionarios solo pueden tener una firma; staff y administración, hasta 3.
  montarFirma(router, { db, idDe, maximoDe: req => (req.tramitador.rol === 'funcionario' ? 1 : MAX_FIRMAS) });
  // Portafirmas: la Presidencia administra todas las firmas.
  montarPortafirmasAdmin(router, { db, idDe, rolDe: id => rolTramitador(id) });
  montarNotificacionesEmisor(router, { db, idDe, puede: async (req, t) => comprobarActuar(req, t) });

  router.use(errores('tramitacion'));
  return router;
}
