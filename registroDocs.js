/**
 * Documentos adjuntos del Registro General (bucket privado `registro`).
 *
 * El navegador sube el archivo DIRECTAMENTE a Supabase Storage con una URL
 * firmada de un solo uso (así no pasa por Vercel, que limita el cuerpo a 4,5 MB).
 * Al presentar el escrito, el servidor descarga cada archivo, comprueba que el
 * tamaño y el tipo real coinciden con lo declarado y calcula su SHA-256: esa
 * huella queda en el expediente, en el justificante y en las notificaciones firmadas.
 */
import { createHash, randomUUID } from 'node:crypto';

export const BUCKET = 'registro';
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ARCHIVOS = 5;
const SUBIDAS_POR_HORA = 30;

// Tipo declarado → comprobación de la firma de los primeros bytes.
const TIPOS = {
  'application/pdf': { ext: 'pdf', firma: b => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  'image/png': { ext: 'png', firma: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/jpeg': { ext: 'jpg', firma: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/gif': { ext: 'gif', firma: b => /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1')) },
  'image/webp': { ext: 'webp', firma: b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  'video/mp4': { ext: 'mp4', firma: b => b.subarray(4, 8).toString('latin1') === 'ftyp' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', firma: b => b[0] === 0x50 && b[1] === 0x4b },
  'text/plain': { ext: 'txt', firma: b => !b.subarray(0, 4096).includes(0) },
};
export const TIPOS_ADMITIDOS = Object.keys(TIPOS);

function appError(status, message) { const e = new Error(message); e.status = status; return e; }
const ok = ({ data, error }) => { if (error) throw error; return data; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Nombre seguro para mostrar y para la ruta (sin barras ni caracteres raros). */
export function nombreSeguro(nombre) {
  const limpio = String(nombre || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  return (limpio || 'documento').slice(0, 160);
}

/**
 * Reserva un documento y devuelve la URL firmada para subirlo.
 * { usuario, origen: 'ciudadano'|'tramitador', nombre, mime, bytes }
 */
export async function prepararSubida(db, { usuario, origen, nombre, mime, bytes }) {
  const tipo = TIPOS[String(mime || '')];
  if (!tipo) throw appError(400, 'Tipo de archivo no admitido. Usa PDF, imagen (PNG, JPG, WEBP, GIF), MP4, DOCX o TXT.');
  const tam = Number(bytes);
  if (!Number.isSafeInteger(tam) || tam <= 0) throw appError(400, 'Tamaño de archivo no válido.');
  if (tam > MAX_BYTES) throw appError(413, 'Cada archivo puede ocupar como máximo 10 MB.');
  const hace1h = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from('registro_documentos').select('id', { count: 'exact', head: true })
    .eq('subido_por', usuario).gte('created_at', hace1h);
  if ((count || 0) >= SUBIDAS_POR_HORA) throw appError(429, 'Has subido demasiados archivos en la última hora. Espera un poco.');

  const visible = nombreSeguro(nombre);
  const id = randomUUID();
  const ruta = `${origen}/${usuario}/${id}.${tipo.ext}`;
  const firmada = await db.storage.from(BUCKET).createSignedUploadUrl(ruta);
  if (firmada.error) throw firmada.error;
  ok(await db.from('registro_documentos').insert({ id, ruta, nombre: visible, mime, bytes: tam, subido_por: usuario, origen }));
  return { id, nombre: visible, url: firmada.data.signedUrl, mime };
}

/**
 * Comprueba los documentos que el usuario quiere adjuntar (suyos, subidos y sin
 * usar) y calcula su huella. Devuelve [{ id, nombre, mime, bytes, sha256 }].
 */
export async function comprobarDocumentos(db, ids, usuario) {
  if (ids == null) return [];
  if (!Array.isArray(ids)) throw appError(400, 'Lista de documentos no válida.');
  const unicos = [...new Set(ids.map(String))];
  if (unicos.length > MAX_ARCHIVOS) throw appError(400, `Puedes adjuntar como máximo ${MAX_ARCHIVOS} archivos por envío.`);
  if (!unicos.length) return [];
  if (unicos.some(i => !UUID.test(i))) throw appError(400, 'Documento no válido.');
  const filas = ok(await db.from('registro_documentos').select('id,ruta,nombre,mime,bytes,sha256,subido_por,vinculado_at').in('id', unicos)) || [];
  if (filas.length !== unicos.length || filas.some(f => f.subido_por !== usuario || f.vinculado_at))
    throw appError(400, 'Algún documento no existe, no es tuyo o ya se ha usado en otro envío.');

  const salida = [];
  for (const f of filas) {
    const descarga = await db.storage.from(BUCKET).download(f.ruta);
    if (descarga.error || !descarga.data) throw appError(400, `«${f.nombre}» no se ha terminado de subir. Vuelve a adjuntarlo.`);
    const buf = Buffer.from(await descarga.data.arrayBuffer());
    if (buf.length !== f.bytes || buf.length > MAX_BYTES) throw appError(400, `«${f.nombre}» no coincide con el archivo declarado. Vuelve a adjuntarlo.`);
    if (!TIPOS[f.mime]?.firma(buf)) {
      await db.storage.from(BUCKET).remove([f.ruta]);
      await db.from('registro_documentos').delete().eq('id', f.id);
      throw appError(400, `«${f.nombre}» no es realmente un archivo ${TIPOS[f.mime]?.ext?.toUpperCase() || 'válido'}.`);
    }
    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (f.sha256 !== sha256) ok(await db.from('registro_documentos').update({ sha256 }).eq('id', f.id));
    salida.push({ id: f.id, nombre: f.nombre, mime: f.mime, bytes: f.bytes, sha256 });
  }
  // Mismo orden en el que los adjuntó el usuario.
  return unicos.map(i => salida.find(s => s.id === i));
}

/** Asocia los documentos comprobados al expediente / actuación / notificación. */
export async function vincularDocumentos(db, docs, destino) {
  if (!docs?.length) return;
  ok(await db.from('registro_documentos').update({ ...destino, vinculado_at: new Date().toISOString() })
    .in('id', docs.map(d => d.id)).is('vinculado_at', null));
}

/** URL temporal (2 min) para descargar un documento con su nombre. */
export async function urlDescarga(db, doc) {
  const r = await db.storage.from(BUCKET).createSignedUrl(doc.ruta, 120, { download: doc.nombre });
  if (r.error) throw r.error;
  return r.data.signedUrl;
}

/** Borra las subidas que nunca se llegaron a usar (más de 24 h). */
export async function limpiarSubidasHuerfanas(db) {
  const limite = new Date(Date.now() - 24 * 3600_000).toISOString();
  const filas = ok(await db.from('registro_documentos').select('id,ruta').is('vinculado_at', null).lt('created_at', limite).limit(100)) || [];
  if (!filas.length) return 0;
  await db.storage.from(BUCKET).remove(filas.map(f => f.ruta));
  ok(await db.from('registro_documentos').delete().in('id', filas.map(f => f.id)));
  return filas.length;
}
