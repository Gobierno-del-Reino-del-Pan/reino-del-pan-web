/**
 * Firma electrónica de los administradores y notificaciones oficiales en PDF.
 *
 * Cada administrador crea su firma: un par de claves Ed25519. La clave pública se
 * publica (cualquiera puede comprobar una firma); la privada se guarda cifrada con
 * AES-256-GCM usando una clave derivada (scrypt) de su PIN + FIRMA_SECRETO del
 * servidor. Para firmar hace falta el PIN: ni la base de datos sola ni el servidor
 * solo pueden firmar en nombre de un administrador.
 *
 * Lo firmado es un JSON canónico con el contenido de la notificación (destinatario,
 * texto, firmante y fecha). El PDF lleva ese contenido, la firma, la huella de la
 * clave y un Código Seguro de Verificación (CSV) con QR a /verificar/CSV.
 */
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey,
  generateKeyPairSync, randomBytes, scryptSync, sign, verify } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { LOGO_PNG_BASE64 } from './docs_logo.js';
import { notificar } from './push.js';

const DISCORD_ID = /^\d{15,22}$/;
const CSV_RE = /^NOT-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function appError(status, message) { const e = new Error(message); e.status = status; return e; }
const ok = ({ data, error }) => { if (error) throw error; return data; };
const secreto = () => process.env.FIRMA_SECRETO || process.env.JWT_SECRET || '';
const origenPublico = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

/** JSON con las claves ordenadas: el mismo contenido produce siempre el mismo texto. */
export function canonico(v) {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonico(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

function claveCifrado(pin, sal) {
  const s = secreto();
  if (!s) throw appError(503, 'Falta FIRMA_SECRETO (o JWT_SECRET) en el servidor: no se puede usar la firma electrónica.');
  return scryptSync(`${pin}\u0000${s}`, sal, 32, SCRYPT);
}
function validarPin(pin) {
  const p = String(pin ?? '');
  if (!/^\S{6,32}$/.test(p)) throw appError(400, 'El PIN debe tener entre 6 y 32 caracteres, sin espacios.');
  return p;
}

export function crearClaves(pin) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' });
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' });
  const sal = randomBytes(16), iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', claveCifrado(pin, sal), iv);
  const cifrada = Buffer.concat([cifrador.update(priv), cifrador.final()]);
  return {
    clave_publica: pub.toString('base64'),
    huella: createHash('sha256').update(pub).digest('hex'),
    clave_privada_cifrada: cifrada.toString('base64'),
    sal: sal.toString('base64'), iv: iv.toString('base64'), etiqueta: cifrador.getAuthTag().toString('base64'),
  };
}

/** Descifra la clave privada; lanza 'PIN' si el PIN no es correcto. */
export function abrirClave(firma, pin) {
  try {
    const d = createDecipheriv('aes-256-gcm', claveCifrado(pin, Buffer.from(firma.sal, 'base64')), Buffer.from(firma.iv, 'base64'));
    d.setAuthTag(Buffer.from(firma.etiqueta, 'base64'));
    const der = Buffer.concat([d.update(Buffer.from(firma.clave_privada_cifrada, 'base64')), d.final()]);
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  } catch (e) {
    if (e?.status) throw e;
    const err = new Error('PIN'); err.pin = true; throw err;
  }
}

export function firmar(clavePrivada, texto) { return sign(null, Buffer.from(texto, 'utf8'), clavePrivada).toString('base64'); }
export function comprobarFirma(clavePublicaB64, texto, firmaB64) {
  try {
    const pub = createPublicKey({ key: Buffer.from(clavePublicaB64, 'base64'), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(texto, 'utf8'), pub, Buffer.from(firmaB64, 'base64'));
  } catch { return false; }
}

// ── PDF ─────────────────────────────────────────────────────────────────────
// Las fuentes estándar del PDF solo cubren WinAnsi: se sustituyen los caracteres que no caben.
const EXTRA_WINANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
function winansi(t) {
  return String(t ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
    .replace(/[​-‍️]/g, '')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '')  // emojis y otros símbolos fuera del PDF estándar
    .split('').map(c => (c === '\n' || (c >= ' ' && c.charCodeAt(0) <= 0xff && !(c.charCodeAt(0) >= 0x7f && c.charCodeAt(0) < 0xa0)) || EXTRA_WINANSI.has(c)) ? c : '?').join('');
}
function partirLineas(texto, fuente, tam, ancho) {
  const lineas = [];
  for (const parrafo of winansi(texto).split('\n')) {
    if (!parrafo.trim()) { lineas.push(''); continue; }
    let actual = '';
    for (const palabra of parrafo.split(/ +/)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(prueba, tam) <= ancho) { actual = prueba; continue; }
      if (actual) lineas.push(actual);
      // Palabras más largas que la línea (enlaces): se cortan.
      let resto = palabra;
      while (fuente.widthOfTextAtSize(resto, tam) > ancho) {
        let n = resto.length;
        while (n > 1 && fuente.widthOfTextAtSize(resto.slice(0, n), tam) > ancho) n--;
        lineas.push(resto.slice(0, n)); resto = resto.slice(n);
      }
      actual = resto;
    }
    lineas.push(actual);
  }
  return lineas;
}
const fechaLarga = iso => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(iso));

/**
 * Genera el PDF de una notificación. Sin `firma` es un borrador con marca de agua.
 * datos: { csv, expediente, titulo, cuerpo, destinatario:{nombre,dpi}, firmante:{nombre,cargo,huella}, emitida_at, firma, urlVerificacion }
 */
export async function pdfNotificacion(datos) {
  const pdf = await PDFDocument.create();
  const borrador = !datos.firma;
  pdf.setTitle(winansi(`${borrador ? 'BORRADOR · ' : ''}Notificación ${datos.csv || ''}`.trim()));
  pdf.setAuthor(winansi(`${datos.firmante?.nombre || 'Administración'} · Estado Paniense`));
  pdf.setSubject(winansi(datos.titulo));
  pdf.setCreator('Carpeta Ciudadana del Estado Paniense');
  pdf.setProducer('Estado Paniense');
  if (!borrador) pdf.setKeywords([`CSV:${datos.csv}`, `firma:ed25519`, `huella:${datos.firmante.huella}`]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));
  const qr = datos.urlVerificacion ? await pdf.embedPng(await QRCode.toBuffer(datos.urlVerificacion, { margin: 1, width: 240 })) : null;
  const morado = rgb(0.39, 0.25, 0.44), gris = rgb(0.42, 0.37, 0.45), tinta = rgb(0.12, 0.09, 0.14);
  const A4 = [595.28, 841.89], M = 56, ANCHO = A4[0] - M * 2;
  const paginas = [];
  let pag, y;

  function nuevaPagina() {
    pag = pdf.addPage(A4); paginas.push(pag); y = A4[1] - M;
    if (borrador) pag.drawText('BORRADOR', { x: 120, y: 330, size: 96, font: negrita, color: rgb(0.85, 0.8, 0.88), rotate: { type: 'degrees', angle: 35 }, opacity: 0.5 });
    if (paginas.length === 1) {
      pag.drawImage(logo, { x: M, y: y - 52, width: 52, height: 52 });
      pag.drawText('ESTADO PANIENSE', { x: M + 66, y: y - 18, size: 15, font: negrita, color: morado });
      pag.drawText('Administración del Estado · Sede electrónica de la Carpeta Ciudadana', { x: M + 66, y: y - 34, size: 9, font: normal, color: gris });
      y -= 66;
      pag.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 1.5, color: morado });
      y -= 30;
    } else y -= 10;
  }
  function espacio(alto) { if (y - alto < M + 40) nuevaPagina(); }
  function texto(t, { fuente = serif, tam = 11.5, color = tinta, interlinea = 1.45, x = M, ancho = ANCHO } = {}) {
    for (const l of partirLineas(t, fuente, tam, ancho)) {
      espacio(tam * interlinea);
      if (l) pag.drawText(l, { x, y: y - tam, size: tam, font: fuente, color });
      y -= tam * interlinea;
    }
  }

  nuevaPagina();
  pag.drawText('NOTIFICACIÓN', { x: M, y: y - 20, size: 20, font: negrita, color: tinta });
  y -= 36;
  const filas = [
    ['Destinatario', datos.destinatario?.nombre || '—'],
    ['DPI', datos.destinatario?.dpi || '—'],
    ['Expediente', datos.expediente || 'Sin expediente asociado'],
    ['Fecha', fechaLarga(datos.emitida_at)],
    ['CSV', borrador ? 'Se asignará al firmar' : datos.csv],
  ];
  const altoTabla = filas.length * 18 + 14;
  pag.drawRectangle({ x: M, y: y - altoTabla, width: ANCHO, height: altoTabla, color: rgb(0.97, 0.95, 0.98), borderColor: rgb(0.87, 0.82, 0.9), borderWidth: 0.8 });
  let fy = y - 20;
  for (const [k, v] of filas) {
    pag.drawText(winansi(k), { x: M + 12, y: fy, size: 9.5, font: negrita, color: gris });
    pag.drawText(winansi(v).slice(0, 90), { x: M + 110, y: fy, size: 10, font: normal, color: tinta });
    fy -= 18;
  }
  y -= altoTabla + 24;
  texto(`Asunto: ${datos.titulo}`, { fuente: negrita, tam: 12.5 });
  y -= 6;
  texto(datos.cuerpo);
  y -= 14;

  // Bloque de firma.
  const altoFirma = 128;
  espacio(altoFirma + 10);
  const fx = M, fyTop = y;
  pag.drawRectangle({ x: fx, y: fyTop - altoFirma, width: ANCHO, height: altoFirma, borderColor: morado, borderWidth: 1, color: rgb(1, 1, 1) });
  if (qr) pag.drawImage(qr, { x: fx + ANCHO - 112, y: fyTop - altoFirma + 10, width: 102, height: 102 });
  let by = fyTop - 18;
  const linea = (t, f = normal, tam = 9, c = tinta) => { for (const l of partirLineas(t, f, tam, ANCHO - 140)) { pag.drawText(l, { x: fx + 12, y: by, size: tam, font: f, color: c }); by -= tam + 4; } };
  if (borrador) {
    linea('DOCUMENTO SIN FIRMAR · VISTA PREVIA', negrita, 10.5, morado);
    linea('Este borrador no tiene validez. Al firmarlo con el PIN se añadirán la firma electrónica, el CSV y el código QR de verificación.');
  } else {
    linea('DOCUMENTO FIRMADO ELECTRÓNICAMENTE', negrita, 10.5, morado);
    linea(`Firmante: ${datos.firmante.nombre} · ${datos.firmante.cargo}`, negrita);
    linea(`Fecha de firma: ${fechaLarga(datos.emitida_at)}`);
    linea(`Huella de la clave (SHA-256): ${datos.firmante.huella.match(/.{1,16}/g).join(' ')}`, normal, 7.5, gris);
    linea(`Firma Ed25519: ${datos.firma}`, normal, 6.5, gris);
    linea(`Verificable en ${datos.urlVerificacion}`, negrita, 8.5);
  }
  y = fyTop - altoFirma - 10;

  // Pie en todas las páginas.
  paginas.forEach((p, i) => {
    const pie = winansi(`${borrador ? 'BORRADOR sin validez' : `CSV ${datos.csv} · Comprueba la autenticidad en ${datos.urlVerificacion}`} · Página ${i + 1} de ${paginas.length}`);
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: A4[0] - M, y: M - 6 }, thickness: 0.5, color: rgb(0.85, 0.8, 0.88) });
    p.drawText(pie, { x: M, y: M - 20, size: 7.5, font: normal, color: gris });
    p.drawText('Documento del juego de rol del Estado Paniense en Discord. Sin validez legal real.', { x: M, y: M - 31, size: 7, font: normal, color: rgb(0.6, 0.55, 0.62) });
  });
  return Buffer.from(await pdf.save());
}

// ── Rutas ───────────────────────────────────────────────────────────────────
const PUBLICA = 'id,admin_id,nombre,cargo,huella,creada_at,revocada_at';

function limpiarTexto(v, min, max, nombre) {
  const t = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
  if (t.length < min || t.length > max) throw appError(400, `${nombre} debe tener entre ${min} y ${max} caracteres.`);
  return t;
}

async function datosNotificacion(db, body, guildId) {
  const discordId = String(body?.discord_id || '').trim();
  if (!DISCORD_ID.test(discordId)) throw appError(400, 'Indica el ID de Discord del ciudadano.');
  const titulo = limpiarTexto(body?.titulo, 3, 140, 'El asunto');
  const cuerpo = limpiarTexto(body?.cuerpo, 10, 8000, 'El texto');
  let tramite = null;
  if (body?.tramite_id != null && body.tramite_id !== '') {
    const id = Number(body.tramite_id);
    if (!Number.isSafeInteger(id)) throw appError(400, 'Trámite no válido.');
    tramite = ok(await db.from('carpeta_tramites').select('id,numero,discord_id,estado').eq('id', id).limit(1))?.[0];
    if (!tramite || String(tramite.discord_id) !== discordId) throw appError(400, 'El trámite no pertenece a ese ciudadano.');
  }
  const v = ok(await db.from('verificados').select('dpi').eq('discord_id', discordId).limit(1))?.[0];
  const d = v?.dpi ? ok(await db.from('dpis').select('dpi_number,nombre,apellidos').eq('dpi_number', v.dpi).limit(1))?.[0] : null;
  if (!d) throw appError(404, 'Ese ciudadano no tiene un DPI verificado.');
  void guildId;
  return { discordId, titulo, cuerpo, tramite, destinatario: { discord_id: discordId, nombre: `${d.nombre} ${d.apellidos}`.trim(), dpi: d.dpi_number } };
}

/** Rutas de administración: /api/admin/firma y /api/admin/notificaciones. */
export function montarFirmaAdmin(router, { supabaseAdmin: db, guildId }) {
  async function miFirma(adminId) {
    return ok(await db.from('firmas_electronicas').select('*').eq('admin_id', adminId).is('revocada_at', null).limit(1))?.[0] || null;
  }

  router.get('/firma', async (req, res, next) => {
    try {
      const f = await miFirma(req.adminId);
      res.json({ firma: f ? { nombre: f.nombre, cargo: f.cargo, huella: f.huella, creada_at: f.creada_at, bloqueada_hasta: f.bloqueada_hasta } : null,
        disponible: !!secreto() });
    } catch (e) { next(e); }
  });

  router.post('/firma', async (req, res, next) => {
    try {
      if (await miFirma(req.adminId)) throw appError(409, 'Ya tienes una firma activa. Revócala antes de crear otra.');
      const nombre = limpiarTexto(req.body?.nombre, 3, 80, 'El nombre');
      const cargo = limpiarTexto(req.body?.cargo, 2, 80, 'El cargo');
      const pin = validarPin(req.body?.pin);
      const claves = crearClaves(pin);
      const fila = ok(await db.from('firmas_electronicas').insert({ admin_id: req.adminId, nombre, cargo, ...claves })
        .select('nombre,cargo,huella,creada_at').single());
      res.status(201).json({ firma: fila });
    } catch (e) { next(e); }
  });

  // Revocar no necesita PIN (sirve también si se ha olvidado). Lo ya firmado sigue siendo válido.
  router.post('/firma/revocar', async (req, res, next) => {
    try {
      const filas = ok(await db.from('firmas_electronicas').update({ revocada_at: new Date().toISOString() })
        .eq('admin_id', req.adminId).is('revocada_at', null).select('huella'));
      if (!filas?.length) throw appError(404, 'No tienes una firma activa.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/notificaciones/vista-previa', async (req, res, next) => {
    try {
      const n = await datosNotificacion(db, req.body, guildId);
      const f = await miFirma(req.adminId);
      const bytes = await pdfNotificacion({ expediente: n.tramite?.numero, titulo: n.titulo, cuerpo: n.cuerpo, destinatario: n.destinatario,
        firmante: f ? { nombre: f.nombre, cargo: f.cargo, huella: f.huella } : null, emitida_at: new Date().toISOString() });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="borrador-notificacion.pdf"');
      res.send(bytes);
    } catch (e) { next(e); }
  });

  router.post('/notificaciones', async (req, res, next) => {
    try {
      const n = await datosNotificacion(db, req.body, guildId);
      const estadoTramite = req.body?.estado_tramite || null;
      if (estadoTramite && !['en_revision', 'resuelto', 'rechazado'].includes(estadoTramite)) throw appError(400, 'Estado del trámite no válido.');
      if (estadoTramite && !n.tramite) throw appError(400, 'Para cambiar el estado hay que elegir un trámite.');
      if (estadoTramite && !['recibido', 'en_revision'].includes(n.tramite.estado)) throw appError(409, 'Ese trámite ya está cerrado.');
      const pin = validarPin(req.body?.pin);
      const f = await miFirma(req.adminId);
      if (!f) throw appError(409, 'Primero crea tu firma electrónica.');
      if (f.bloqueada_hasta && new Date(f.bloqueada_hasta).getTime() > Date.now())
        throw appError(423, `Firma bloqueada por demasiados intentos. Prueba después de las ${new Date(f.bloqueada_hasta).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}.`);
      let clave;
      try { clave = abrirClave(f, pin); }
      catch (e) {
        if (!e.pin) throw e;
        const intentos = (f.intentos_fallidos || 0) + 1;
        const bloqueo = intentos >= MAX_INTENTOS ? new Date(Date.now() + BLOQUEO_MIN * 60_000).toISOString() : null;
        await db.from('firmas_electronicas').update({ intentos_fallidos: bloqueo ? 0 : intentos, bloqueada_hasta: bloqueo }).eq('id', f.id);
        throw appError(403, bloqueo ? `PIN incorrecto. La firma queda bloqueada ${BLOQUEO_MIN} minutos.` : `PIN incorrecto. Te quedan ${MAX_INTENTOS - intentos} intentos.`);
      }
      if (f.intentos_fallidos) await db.from('firmas_electronicas').update({ intentos_fallidos: 0, bloqueada_hasta: null }).eq('id', f.id);

      const csv = `NOT-${randomBytes(6).toString('hex').toUpperCase().match(/.{4}/g).join('-')}`;
      const emitida_at = new Date().toISOString();
      const firmante = { admin_id: req.adminId, nombre: f.nombre, cargo: f.cargo, huella: f.huella };
      const contenido = canonico({ version: 1, tipo: 'notificacion', csv, expediente: n.tramite?.numero || null,
        destinatario: n.destinatario, titulo: n.titulo, cuerpo: n.cuerpo, firmante, emitida_at });
      const firma = firmar(clave, contenido);
      const urlVerificacion = `${origenPublico(req)}/verificar/${csv}`;
      const bytes = await pdfNotificacion({ csv, expediente: n.tramite?.numero, titulo: n.titulo, cuerpo: n.cuerpo,
        destinatario: n.destinatario, firmante, emitida_at, firma, urlVerificacion });
      const fila = ok(await db.from('notificaciones_oficiales').insert({
        csv, discord_id: n.discordId, tramite_id: n.tramite?.id || null, expediente: n.tramite?.numero || null,
        titulo: n.titulo, cuerpo: n.cuerpo, destinatario: n.destinatario, firma_id: f.id,
        contenido_firmado: contenido, firma, pdf: bytes.toString('base64'),
        pdf_sha256: createHash('sha256').update(bytes).digest('hex'), emitida_at,
        dm_estado: req.body?.enviar_dm === false ? 'no_solicitado' : 'pendiente',
        web_origen: origenPublico(req),
      }).select('id,csv,emitida_at,dm_estado').single());

      if (estadoTramite) {
        await db.from('carpeta_tramites').update({ estado: estadoTramite, respuesta: `${n.titulo} (notificación ${csv})`.slice(0, 2000),
          resuelto_por: req.adminId, updated_at: emitida_at }).eq('id', n.tramite.id);
      }
      await notificar(db, { discordId: n.discordId, tipo: 'oficial', titulo: `Notificación oficial: ${n.titulo}`.slice(0, 120),
        cuerpo: `Firmada por ${f.nombre} (${f.cargo})${n.tramite ? ` · ${n.tramite.numero}` : ''}. Ábrela en tu Bandeja.`,
        enlace: '/carpeta?tab=bandeja' }).catch(e => console.error('[firma] aviso', e?.message));
      res.status(201).json({ notificacion: fila });
    } catch (e) { next(e); }
  });

  router.get('/notificaciones', async (req, res, next) => {
    try {
      let q = db.from('notificaciones_oficiales').select('id,csv,discord_id,expediente,titulo,destinatario,emitida_at,abierta_at,firma_id,dm_estado,dm_enviada_at,dm_error')
        .order('emitida_at', { ascending: false }).limit(40);
      if (req.query.discord_id && DISCORD_ID.test(String(req.query.discord_id))) q = q.eq('discord_id', String(req.query.discord_id));
      const filas = ok(await q) || [];
      const ids = [...new Set(filas.map(f => f.firma_id))];
      const firmas = ids.length ? ok(await db.from('firmas_electronicas').select('id,nombre,cargo').in('id', ids)) : [];
      const porId = new Map((firmas || []).map(f => [f.id, f]));
      res.json({ notificaciones: filas.map(({ firma_id, ...f }) => ({ ...f, firmante: porId.get(firma_id) || null })) });
    } catch (e) { next(e); }
  });

  // Vuelve a poner en cola el MD (por ejemplo, si el ciudadano tenía los MD cerrados y ya los abrió).
  router.post('/notificaciones/:csv/reenviar-dm', async (req, res, next) => {
    try {
      const csv = String(req.params.csv || '').toUpperCase();
      if (!esCsvNotificacion(csv)) throw appError(400, 'Código no válido.');
      const filas = ok(await db.from('notificaciones_oficiales')
        .update({ dm_estado: 'pendiente', dm_intentos: 0, dm_error: null, dm_reclamada_at: null })
        .eq('csv', csv).neq('dm_estado', 'enviando').select('csv,dm_estado'));
      if (!filas?.length) throw appError(409, 'No existe o se está enviando ahora mismo.');
      res.json({ notificacion: filas[0] });
    } catch (e) { next(e); }
  });

  router.get('/notificaciones/:csv/pdf', async (req, res, next) => {
    try {
      const csv = String(req.params.csv || '').toUpperCase();
      if (!CSV_RE.test(csv)) throw appError(400, 'CSV no válido.');
      const fila = ok(await db.from('notificaciones_oficiales').select('pdf').eq('csv', csv).limit(1))?.[0];
      if (!fila) throw appError(404, 'No existe esa notificación.');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="notificacion-${csv}.pdf"`);
      res.send(Buffer.from(fila.pdf, 'base64'));
    } catch (e) { next(e); }
  });
}

/** Rutas del ciudadano (dentro de /api/citizen). */
export function montarNotificacionesCiudadano(router, { supabaseAdmin: db, registrarAcceso }) {
  router.get('/notificaciones-oficiales', async (req, res, next) => {
    try {
      const filas = ok(await db.from('notificaciones_oficiales').select('csv,expediente,titulo,emitida_at,abierta_at,firma_id')
        .eq('discord_id', req.citizenId).order('emitida_at', { ascending: false }).limit(60)) || [];
      const ids = [...new Set(filas.map(f => f.firma_id))];
      const firmas = ids.length ? ok(await db.from('firmas_electronicas').select('id,nombre,cargo').in('id', ids)) : [];
      const porId = new Map((firmas || []).map(f => [f.id, f]));
      res.json({ notificaciones: filas.map(({ firma_id, ...f }) => ({ ...f, firmante: porId.get(firma_id) || null })) });
    } catch (e) { next(e); }
  });

  router.get('/notificaciones-oficiales/:csv/pdf', async (req, res, next) => {
    try {
      const csv = String(req.params.csv || '').toUpperCase();
      if (!CSV_RE.test(csv)) throw appError(400, 'CSV no válido.');
      const fila = ok(await db.from('notificaciones_oficiales').select('id,pdf,abierta_at')
        .eq('csv', csv).eq('discord_id', req.citizenId).limit(1))?.[0];
      if (!fila) throw appError(404, 'No tienes ninguna notificación con ese código.');
      // Acuse de recibo: la primera apertura queda registrada.
      if (!fila.abierta_at) await db.from('notificaciones_oficiales').update({ abierta_at: new Date().toISOString() }).eq('id', fila.id).is('abierta_at', null);
      void registrarAcceso?.(req, `Apertura de la notificación ${csv}`);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${req.query.descargar ? 'attachment' : 'inline'}; filename="notificacion-${csv}.pdf"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(Buffer.from(fila.pdf, 'base64'));
    } catch (e) { next(e); }
  });
}

/** Verificación pública de una notificación por su CSV. */
export async function verificarNotificacion(db, csv) {
  const fila = ok(await db.from('notificaciones_oficiales')
    .select('csv,expediente,titulo,destinatario,contenido_firmado,firma,pdf_sha256,emitida_at,abierta_at,firma_id').eq('csv', csv).limit(1))?.[0];
  if (!fila) return null;
  const f = ok(await db.from('firmas_electronicas').select(`${PUBLICA},clave_publica`).eq('id', fila.firma_id).limit(1))?.[0];
  const valida = !!f && comprobarFirma(f.clave_publica, fila.contenido_firmado, fila.firma);
  const dpi = String(fila.destinatario?.dpi || '');
  return {
    tipo: 'notificacion', csv: fila.csv, expediente: fila.expediente, titulo: fila.titulo,
    destinatario: { nombre: fila.destinatario?.nombre, dpi: dpi ? `${'•'.repeat(Math.max(0, dpi.length - 4))}${dpi.slice(-4)}` : null },
    emitida: fila.emitida_at, notificada: fila.abierta_at,
    firmante: f ? { nombre: f.nombre, cargo: f.cargo, huella: f.huella, creada: f.creada_at, revocada: f.revocada_at } : null,
    firma_valida: valida,
    // Todo lo necesario para comprobar la firma por cuenta propia.
    comprobacion: f ? { algoritmo: 'Ed25519', clave_publica_spki_b64: f.clave_publica, contenido_firmado: fila.contenido_firmado, firma_b64: fila.firma } : null,
    pdf_sha256: fila.pdf_sha256,
  };
}
export const esCsvNotificacion = c => CSV_RE.test(c);
