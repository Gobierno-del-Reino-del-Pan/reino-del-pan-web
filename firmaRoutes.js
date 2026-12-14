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
import { SELLO_AIRE_PNG_BASE64 } from './selloAire.js';
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey,
  generateKeyPairSync, randomBytes, scryptSync, sign, verify } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { LOGO_PNG_BASE64 } from './docs_logo.js';
import { notificar } from './push.js';
import { comprobarDocumentos, vincularDocumentos } from './registroDocs.js';
import { COLORES, publicarEnCanal, sincronizarCanal } from './registroDiscord.js';

const DISCORD_ID = /^\d{15,22}$/;
const CSV_RE = /^NOT-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function appError(status, message) { const e = new Error(message); e.status = status; return e; }
const ok = ({ data, error }) => { if (error) throw error; return data; };
const secreto = () => process.env.FIRMA_SECRETO || process.env.JWT_SECRET || '';
export const origenPublico = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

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

/** Cifra la clave privada con el PIN (sal e IV nuevos). */
function cifrarClave(privateKey, pin) {
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' });
  const sal = randomBytes(16), iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', claveCifrado(pin, sal), iv);
  const cifrada = Buffer.concat([cifrador.update(priv), cifrador.final()]);
  return { clave_privada_cifrada: cifrada.toString('base64'), sal: sal.toString('base64'), iv: iv.toString('base64'), etiqueta: cifrador.getAuthTag().toString('base64') };
}

export function crearClaves(pin) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' });
  return {
    clave_publica: pub.toString('base64'),
    huella: createHash('sha256').update(pub).digest('hex'),
    ...cifrarClave(privateKey, pin),
  };
}

/** PIN temporal de 8 cifras para las firmas que crea la Presidencia. */
export const pinTemporal = () => Array.from(randomBytes(8), b => String(b % 10)).join('');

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
export function winansi(t) {
  return String(t ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
    .replace(/[​-‍️]/g, '')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '')  // emojis y otros símbolos fuera del PDF estándar
    .split('').map(c => (c === '\n' || (c >= ' ' && c.charCodeAt(0) <= 0xff && !(c.charCodeAt(0) >= 0x7f && c.charCodeAt(0) < 0xa0)) || EXTRA_WINANSI.has(c)) ? c : '?').join('');
}
export function partirLineas(texto, fuente, tam, ancho) {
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
export const fechaLarga = iso => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(iso));
export const tamLegible = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * PDF oficial genérico con membrete, tabla de datos, cuerpo, documentos y bloque final.
 * { encabezado, meta:{titulo,asunto,palabras}, filas:[[k,v]], bloques:[{titulo?,texto}],
 *   documentos:[{nombre,bytes,sha256}], cierre:{lineas:[[texto,'titulo'|'negrita'|'normal'|'mini'|'micro'|'enlace']]},
 *   borrador, pie, urlVerificacion }
 */
export async function pdfOficial(d) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winansi(d.meta?.titulo || d.encabezado));
  pdf.setAuthor(winansi(d.meta?.autor || 'Estado Paniense'));
  if (d.meta?.asunto) pdf.setSubject(winansi(d.meta.asunto));
  pdf.setCreator('Sede electrónica del Estado Paniense');
  pdf.setProducer('Estado Paniense');
  if (d.meta?.palabras) pdf.setKeywords(d.meta.palabras);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));
  const qr = d.urlVerificacion ? await pdf.embedPng(await QRCode.toBuffer(d.urlVerificacion, { margin: 1, width: 240 })) : null;
  const morado = rgb(0.39, 0.25, 0.44), gris = rgb(0.42, 0.37, 0.45), tinta = rgb(0.12, 0.09, 0.14);
  const A4 = [595.28, 841.89], M = 56, ANCHO = A4[0] - M * 2;
  const paginas = [];
  let pag, y;

  function nuevaPagina() {
    pag = pdf.addPage(A4); paginas.push(pag); y = A4[1] - M;
    if (d.borrador) pag.drawText('BORRADOR', { x: 120, y: 330, size: 96, font: negrita, color: rgb(0.85, 0.8, 0.88), rotate: { type: 'degrees', angle: 35 }, opacity: 0.5 });
    if (paginas.length === 1) {
      pag.drawImage(logo, { x: M, y: y - 52, width: 52, height: 52 });
      pag.drawText('ESTADO PANIENSE', { x: M + 66, y: y - 18, size: 15, font: negrita, color: morado });
      pag.drawText(winansi(d.organo || 'Administración del Estado · Sede electrónica de la Carpeta Ciudadana'), { x: M + 66, y: y - 34, size: 9, font: normal, color: gris });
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
  for (const l of partirLineas(d.encabezado, negrita, 20, ANCHO)) { pag.drawText(l, { x: M, y: y - 20, size: 20, font: negrita, color: tinta }); y -= 26; }
  y -= 10;
  const filas = d.filas || [];
  const altoTabla = filas.length * 18 + 14;
  pag.drawRectangle({ x: M, y: y - altoTabla, width: ANCHO, height: altoTabla, color: rgb(0.97, 0.95, 0.98), borderColor: rgb(0.87, 0.82, 0.9), borderWidth: 0.8 });
  let fy = y - 20;
  for (const [k, v] of filas) {
    pag.drawText(winansi(k), { x: M + 12, y: fy, size: 9.5, font: negrita, color: gris });
    pag.drawText(winansi(v).slice(0, 88), { x: M + 120, y: fy, size: 10, font: normal, color: tinta });
    fy -= 18;
  }
  y -= altoTabla + 24;
  for (const b of d.bloques || []) {
    if (!b?.texto) continue;
    if (b.titulo) { texto(b.titulo, { fuente: negrita, tam: b.grande ? 12.5 : 10.5, color: b.grande ? tinta : morado }); y -= 3; }
    texto(b.texto, b.mini ? { fuente: normal, tam: 9, color: gris } : {});
    y -= 12;
  }
  if (d.documentos?.length) {
    texto('Documentos adjuntos', { fuente: negrita, tam: 10.5, color: morado });
    y -= 3;
    d.documentos.forEach((doc, i) => {
      texto(`${i + 1}. ${doc.nombre} (${tamLegible(doc.bytes)})`, { fuente: negrita, tam: 9.5 });
      texto(`SHA-256: ${doc.sha256}`, { fuente: normal, tam: 7.5, color: gris, x: M + 14, ancho: ANCHO - 14 });
      y -= 3;
    });
    y -= 10;
  }

  // Bloque final (firma o sello del registro).
  const tam = { titulo: [negrita, 10.5, morado], negrita: [negrita, 9, tinta], normal: [normal, 9, tinta], mini: [normal, 7.5, gris], micro: [normal, 6.5, gris], enlace: [negrita, 8.5, tinta] };
  const lineasCierre = (d.cierre?.lineas || []).flatMap(([t, estilo]) => {
    const [f, s, c] = tam[estilo] || tam.normal;
    return partirLineas(t, f, s, ANCHO - 140).map(l => [l, f, s, c]);
  });
  const altoFirma = Math.max(122, lineasCierre.reduce((a, [, , s]) => a + s + 4, 0) + 26);
  espacio(altoFirma + 10);
  const fyTop = y;
  pag.drawRectangle({ x: M, y: fyTop - altoFirma, width: ANCHO, height: altoFirma, borderColor: morado, borderWidth: 1, color: rgb(1, 1, 1) });
  if (qr) pag.drawImage(qr, { x: M + ANCHO - 112, y: fyTop - altoFirma + 10, width: 102, height: 102 });
  let by = fyTop - 18;
  for (const [l, f, s, c] of lineasCierre) { pag.drawText(l, { x: M + 12, y: by, size: s, font: f, color: c }); by -= s + 4; }
  y = fyTop - altoFirma;

  // Trámite hecho desde Aiяǝ: logo doble Estado + Aiяǝ, centrado al final.
  if (d.selloAire) {
    const sello = await pdf.embedPng(Buffer.from(SELLO_AIRE_PNG_BASE64, 'base64'));
    const ancho = 130, alto = ancho * sello.height / sello.width;
    espacio(alto + 34);
    pag.drawImage(sello, { x: (A4[0] - ancho) / 2, y: y - 14 - alto, width: ancho, height: alto });
    const t = 'Trámite realizado desde la app del Estado Paniense';
    const w = normal.widthOfTextAtSize(t, 7.5);
    pag.drawText(t, { x: (A4[0] - w) / 2, y: y - 26 - alto, size: 7.5, font: normal, color: gris });
  }

  paginas.forEach((p, i) => {
    const pie = winansi(`${d.pie || ''} · Página ${i + 1} de ${paginas.length}`.replace(/^ · /, ''));
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: A4[0] - M, y: M - 6 }, thickness: 0.5, color: rgb(0.85, 0.8, 0.88) });
    p.drawText(pie.slice(0, 140), { x: M, y: M - 20, size: 7.5, font: normal, color: gris });
    p.drawText('Documento del juego de rol del Estado Paniense en Discord. Sin validez legal real.', { x: M, y: M - 31, size: 7, font: normal, color: rgb(0.6, 0.55, 0.62) });
  });
  return Buffer.from(await pdf.save());
}

export const TIPOS_NOTIFICACION = { notificacion: 'Notificación', requerimiento: 'Requerimiento', resolucion: 'Resolución' };
const ENCABEZADO = { notificacion: 'NOTIFICACIÓN', requerimiento: 'REQUERIMIENTO DE SUBSANACIÓN', resolucion: 'RESOLUCIÓN' };

/**
 * PDF de una notificación / requerimiento / resolución. Sin `firma` es un borrador.
 * datos: { tipo, csv, expediente, titulo, cuerpo, destinatario:{nombre,dpi}, firmante:{nombre,cargo,huella},
 *          emitida_at, plazo_dias, plazo_hasta, documentos, firma, urlVerificacion }
 */
export async function pdfNotificacion(datos) {
  const tipo = datos.tipo || 'notificacion';
  const borrador = !datos.firma;
  const filas = [
    ['Destinatario', datos.destinatario?.nombre || '—'],
    ['DPI', datos.destinatario?.dpi || '—'],
    ['Expediente', datos.expediente || 'Sin expediente asociado'],
    ['Fecha', fechaLarga(datos.emitida_at)],
    ...(datos.plazo_dias ? [['Plazo', `${datos.plazo_dias} días naturales · hasta el ${fechaLarga(datos.plazo_hasta)}`]] : []),
    ['CSV', borrador ? 'Se asignará al firmar' : datos.csv],
  ];
  const avisoPlazo = tipo === 'requerimiento' && datos.plazo_dias
    ? `Dispone de ${datos.plazo_dias} días naturales para subsanar la falta o aportar los documentos indicados desde el Registro General de la sede (${datos.expediente ? `expediente ${datos.expediente}, opción «Aportar documentación»` : 'opción «Aportar documentación»'}). Si no lo hace en plazo, se le podrá tener por desistido de su solicitud y se archivará el expediente.`
    : null;
  const cierre = borrador
    ? [['DOCUMENTO SIN FIRMAR · VISTA PREVIA', 'titulo'], ['Este borrador no tiene validez. Al firmarlo con el PIN se añadirán la firma electrónica, el CSV y el código QR de verificación.', 'normal']]
    : [
      ['DOCUMENTO FIRMADO ELECTRÓNICAMENTE', 'titulo'],
      [`Firmante: ${datos.firmante.nombre} · ${datos.firmante.cargo}`, 'negrita'],
      [`Fecha de firma: ${fechaLarga(datos.emitida_at)}`, 'normal'],
      [`Huella de la clave (SHA-256): ${datos.firmante.huella.match(/.{1,16}/g).join(' ')}`, 'mini'],
      [`Firma Ed25519: ${datos.firma}`, 'micro'],
      [`Verificable en ${datos.urlVerificacion}`, 'enlace'],
    ];
  return pdfOficial({
    encabezado: ENCABEZADO[tipo] || 'NOTIFICACIÓN', borrador, filas,
    meta: { titulo: `${borrador ? 'BORRADOR · ' : ''}${TIPOS_NOTIFICACION[tipo]} ${datos.csv || ''}`.trim(),
      autor: `${datos.firmante?.nombre || 'Administración'} · Estado Paniense`, asunto: datos.titulo,
      palabras: borrador ? undefined : [`CSV:${datos.csv}`, 'firma:ed25519', `huella:${datos.firmante.huella}`] },
    bloques: [{ titulo: `Asunto: ${datos.titulo}`, texto: datos.cuerpo, grande: true }, ...(avisoPlazo ? [{ titulo: 'Plazo para subsanar', texto: avisoPlazo }] : [])],
    documentos: datos.documentos,
    cierre: { lineas: cierre },
    urlVerificacion: datos.urlVerificacion,
    pie: borrador ? 'BORRADOR sin validez' : `CSV ${datos.csv} · Comprueba la autenticidad en ${datos.urlVerificacion}`,
  });
}

// ── Firmas de cada tramitador (hasta 3) ─────────────────────────────────────
const PUBLICA = 'id,admin_id,nombre,cargo,huella,creada_at,revocada_at';
export const MAX_FIRMAS = 3;
// Solo Panini puede firmar como Presidente/Presidenta (cuenta de Discord fija, configurable).
export const PRESIDENTE_ID = () => String(process.env.PRESIDENTE_DISCORD_ID || '1396303514120228956');
// «Presidente», «Presidenta», «Presidencia»… pero no «Vicepresidente».
export const esCargoPresidencial = cargo => /(?<!vice[\s-]?)presiden/i.test(String(cargo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
function comprobarCargo(id, cargo) {
  if (esCargoPresidencial(cargo) && String(id) !== PRESIDENTE_ID()) throw appError(403, 'El cargo de Presidente solo lo puede usar Panini.');
}
const ABIERTOS = ['recibido', 'en_revision', 'requerido'];

function limpiarTexto(v, min, max, nombre) {
  const t = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
  if (t.length < min || t.length > max) throw appError(400, `${nombre} debe tener entre ${min} y ${max} caracteres.`);
  return t;
}

async function misFirmas(db, id) {
  return ok(await db.from('firmas_electronicas').select('*').eq('admin_id', id).is('revocada_at', null).order('creada_at', { ascending: true })) || [];
}
const firmaPublica = f => ({ id: f.id, nombre: f.nombre, cargo: f.cargo, huella: f.huella, creada_at: f.creada_at, bloqueada_hasta: f.bloqueada_hasta, pin_temporal: !!f.pin_temporal });

/** Abre la clave con el PIN, contando los intentos fallidos y bloqueando la firma si hace falta. */
async function abrirConPin(db, f, pin) {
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
  return clave;
}

/** Elige la firma con la que se firma: la indicada o, si solo hay una, esa. */
async function elegirFirma(db, id, firmaId) {
  const lista = await misFirmas(db, id);
  if (!lista.length) return null;
  if (firmaId == null || firmaId === '') {
    if (lista.length > 1) throw appError(400, 'Elige con cuál de tus firmas quieres firmar.');
    comprobarCargo(id, lista[0].cargo);
    return lista[0];
  }
  const f = lista.find(x => String(x.id) === String(firmaId));
  if (!f) throw appError(400, 'Esa firma no es tuya o está revocada.');
  comprobarCargo(id, f.cargo);
  return f;
}

/**
 * /firma: listar, crear y revocar. idDe(req) = ID de Discord del firmante;
 * maximoDe(req) = cuántas firmas activas puede tener (los funcionarios, 1).
 */
export function montarFirma(router, { db, idDe, maximoDe = () => MAX_FIRMAS }) {
  router.get('/firma', async (req, res, next) => {
    try {
      const lista = await misFirmas(db, idDe(req));
      res.json({ firmas: lista.map(firmaPublica), firma: lista[0] ? firmaPublica(lista[0]) : null, maximo: maximoDe(req),
        presidente: String(idDe(req)) === PRESIDENTE_ID(), disponible: !!secreto() });
    } catch (e) { next(e); }
  });

  router.post('/firma', async (req, res, next) => {
    try {
      const id = idDe(req);
      const maximo = maximoDe(req);
      if ((await misFirmas(db, id)).length >= maximo)
        throw appError(409, maximo === 1 ? 'Solo puedes tener una firma electrónica activa. Revócala antes de crear otra.' : `Ya tienes ${maximo} firmas activas. Revoca una antes de crear otra.`);
      const nombre = limpiarTexto(req.body?.nombre, 3, 80, 'El nombre');
      const cargo = limpiarTexto(req.body?.cargo, 2, 80, 'El cargo');
      comprobarCargo(id, cargo);
      const pin = validarPin(req.body?.pin);
      const claves = crearClaves(pin);
      const fila = ok(await db.from('firmas_electronicas').insert({ admin_id: id, nombre, cargo, ...claves })
        .select('id,nombre,cargo,huella,creada_at,bloqueada_hasta,pin_temporal').single());
      res.status(201).json({ firma: firmaPublica(fila) });
    } catch (e) { next(e); }
  });

  // Revocar no necesita PIN (sirve también si se ha olvidado). Lo ya firmado sigue siendo válido.
  async function revocar(req, res, next, firmaId) {
    try {
      const id = idDe(req);
      let q = db.from('firmas_electronicas').update({ revocada_at: new Date().toISOString(), revocada_por: id }).eq('admin_id', id).is('revocada_at', null);
      if (firmaId != null) {
        if (!/^\d{1,18}$/.test(String(firmaId))) throw appError(400, 'Firma no válida.');
        q = q.eq('id', Number(firmaId));
      } else if ((await misFirmas(db, id)).length > 1) throw appError(400, 'Indica qué firma quieres revocar.');
      const filas = ok(await q.select('huella'));
      if (!filas?.length) throw appError(404, 'No tienes esa firma activa.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  }
  // Cambiar el PIN (obligatorio si la firma la creó la Presidencia con un PIN temporal).
  router.post('/firma/:id/pin', async (req, res, next) => {
    try {
      const id = idDe(req);
      const f = (await misFirmas(db, id)).find(x => String(x.id) === String(req.params.id));
      if (!f) throw appError(404, 'No tienes esa firma activa.');
      const actual = validarPin(req.body?.pin_actual);
      const nuevo = validarPin(req.body?.pin_nuevo);
      if (nuevo === actual) throw appError(400, 'El PIN nuevo tiene que ser distinto del actual.');
      const clave = await abrirConPin(db, f, actual);
      const filas = ok(await db.from('firmas_electronicas').update({ ...cifrarClave(clave, nuevo), pin_temporal: false, intentos_fallidos: 0, bloqueada_hasta: null })
        .eq('id', f.id).eq('admin_id', id).is('revocada_at', null).select('id,nombre,cargo,huella,creada_at,bloqueada_hasta,pin_temporal'));
      if (!filas?.length) throw appError(404, 'No tienes esa firma activa.');
      res.json({ firma: firmaPublica(filas[0]) });
    } catch (e) { next(e); }
  });
  router.post('/firma/revocar', (req, res, next) => revocar(req, res, next, req.body?.firma_id ?? null));
  router.post('/firma/:id/revocar', (req, res, next) => revocar(req, res, next, req.params.id));
}

// ── Portafirmas: administración de todas las firmas (solo la Presidencia) ──
const esPresidencia = id => String(id) === PRESIDENTE_ID();

/**
 * /portafirmas/firmas: lista de todas las firmas con su titular y su uso,
 * revocar cualquiera (con motivo) y desbloquear las bloqueadas por PIN.
 * rolDe(id) devuelve el rol actual del titular en Discord (o null).
 */
export function montarPortafirmasAdmin(router, { db, idDe, rolDe = async () => null }) {
  const soloPresidencia = (req, res, next) => (esPresidencia(idDe(req)) ? next() : next(appError(403, 'La administración del Portafirmas es solo para la Presidencia.')));

  router.get('/portafirmas/firmas', soloPresidencia, async (req, res, next) => {
    try {
      const estado = String(req.query.estado || 'activas');
      let q = db.from('firmas_electronicas').select('id,admin_id,nombre,cargo,huella,creada_at,revocada_at,revocada_por,revocada_motivo,intentos_fallidos,bloqueada_hasta,pin_temporal,creada_por')
        .order('creada_at', { ascending: false }).limit(300);
      if (estado === 'activas') q = q.is('revocada_at', null);
      else if (estado === 'revocadas') q = q.not('revocada_at', 'is', null);
      const firmas = ok(await q) || [];
      const ids = firmas.map(f => f.id);
      const usos = ids.length ? ok(await db.from('notificaciones_oficiales').select('firma_id,emitida_at').in('firma_id', ids).order('emitida_at', { ascending: false }).limit(5000)) || [] : [];
      const uso = new Map();
      for (const u of usos) { const x = uso.get(u.firma_id) || { total: 0, ultima: null }; x.total++; x.ultima ||= u.emitida_at; uso.set(u.firma_id, x); }
      const personas = [...new Set(firmas.flatMap(f => [f.admin_id, f.revocada_por, f.creada_por]).filter(Boolean))];
      const usuarios = personas.length ? ok(await db.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', personas)) || [] : [];
      const porId = new Map(usuarios.map(u => [String(u.discord_id), u]));
      const titulares = [...new Set(firmas.filter(f => !f.revocada_at).map(f => f.admin_id))];
      const roles = new Map(await Promise.all(titulares.map(async id => [id, await rolDe(id).catch(() => null)])));
      res.json({
        firmas: firmas.map(f => ({
          id: f.id, nombre: f.nombre, cargo: f.cargo, huella: f.huella, creada_at: f.creada_at,
          revocada_at: f.revocada_at, revocada_motivo: f.revocada_motivo,
          revocada_por: f.revocada_por ? { id: f.revocada_por, usuario: porId.get(String(f.revocada_por))?.username || null } : null,
          bloqueada_hasta: f.bloqueada_hasta && new Date(f.bloqueada_hasta) > new Date() ? f.bloqueada_hasta : null, intentos_fallidos: f.intentos_fallidos || 0,
          titular: { id: f.admin_id, usuario: porId.get(String(f.admin_id))?.username || null, avatar: porId.get(String(f.admin_id))?.avatar_url || null,
            rol: f.revocada_at ? undefined : roles.get(f.admin_id) ?? null },
          presidencial: esCargoPresidencial(f.cargo), pin_temporal: !!f.pin_temporal,
          creada_por: f.creada_por ? { id: f.creada_por, usuario: porId.get(String(f.creada_por))?.username || null } : null,
          usos: uso.get(f.id)?.total || 0, ultimo_uso: uso.get(f.id)?.ultima || null,
        })),
      });
    } catch (e) { next(e); }
  });

  // Crear una firma a otra persona: se genera un PIN temporal que se le da al titular,
  // y no podrá firmar hasta cambiarlo en su Portafirmas.
  router.post('/portafirmas/firmas', soloPresidencia, async (req, res, next) => {
    try {
      const titular = String(req.body?.titular_id ?? '').trim();
      if (!/^\d{17,20}$/.test(titular)) throw appError(400, 'Escribe el ID de Discord del titular (17 a 20 cifras).');
      const rol = await rolDe(titular).catch(() => null);
      if (!rol) throw appError(400, 'Esa persona no es staff, funcionario ni administración: no puede tener firma.');
      const maximo = rol === 'funcionario' ? 1 : MAX_FIRMAS;
      if ((await misFirmas(db, titular)).length >= maximo)
        throw appError(409, maximo === 1 ? 'Es funcionario y ya tiene su firma activa. Revócala antes de crearle otra.' : `Ya tiene ${maximo} firmas activas.`);
      const nombre = limpiarTexto(req.body?.nombre, 3, 80, 'El nombre');
      const cargo = limpiarTexto(req.body?.cargo, 2, 80, 'El cargo');
      comprobarCargo(titular, cargo);
      const pin = pinTemporal();
      const fila = ok(await db.from('firmas_electronicas').insert({ admin_id: titular, nombre, cargo, ...crearClaves(pin), pin_temporal: true, creada_por: idDe(req) })
        .select('id,nombre,cargo,huella,creada_at,bloqueada_hasta,pin_temporal').single());
      if (titular !== String(idDe(req))) {
        await notificar(db, { discordId: titular, tipo: 'aviso', titulo: `Nueva firma electrónica: ${cargo}`.slice(0, 120),
          cuerpo: 'La Presidencia te ha creado una firma en el Portafirmas. Pide el PIN temporal a Panini y cámbialo en el Portafirmas antes de firmar.'.slice(0, 300), enlace: '/portafirmas' }).catch(() => {});
      }
      res.status(201).json({ firma: firmaPublica(fila), pin_temporal: pin });
    } catch (e) { next(e); }
  });

  router.post('/portafirmas/firmas/:id/revocar', soloPresidencia, async (req, res, next) => {
    try {
      if (!/^\d{1,18}$/.test(String(req.params.id))) throw appError(400, 'Firma no válida.');
      const motivo = limpiarTexto(req.body?.motivo, 5, 500, 'El motivo');
      const filas = ok(await db.from('firmas_electronicas').update({ revocada_at: new Date().toISOString(), revocada_por: idDe(req), revocada_motivo: motivo })
        .eq('id', Number(req.params.id)).is('revocada_at', null).select('admin_id,cargo'));
      if (!filas?.length) throw appError(404, 'Esa firma no existe o ya estaba revocada.');
      const f = filas[0];
      if (String(f.admin_id) !== String(idDe(req))) {
        await notificar(db, { discordId: String(f.admin_id), tipo: 'aviso', titulo: `Firma revocada: ${f.cargo}`.slice(0, 120),
          cuerpo: `La Presidencia ha revocado tu firma electrónica. Motivo: ${motivo}`.slice(0, 300), enlace: '/portafirmas' }).catch(() => {});
      }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/portafirmas/firmas/:id/desbloquear', soloPresidencia, async (req, res, next) => {
    try {
      if (!/^\d{1,18}$/.test(String(req.params.id))) throw appError(400, 'Firma no válida.');
      const filas = ok(await db.from('firmas_electronicas').update({ intentos_fallidos: 0, bloqueada_hasta: null })
        .eq('id', Number(req.params.id)).is('revocada_at', null).select('id'));
      if (!filas?.length) throw appError(404, 'Esa firma no existe o está revocada.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}

// ── Emisión de notificaciones ───────────────────────────────────────────────
async function destinatarioDe(db, discordId) {
  const v = ok(await db.from('verificados').select('dpi').eq('discord_id', discordId).limit(1))?.[0];
  const d = v?.dpi ? ok(await db.from('dpis').select('dpi_number,nombre,apellidos').eq('dpi_number', v.dpi).limit(1))?.[0] : null;
  if (!d) throw appError(404, 'Ese ciudadano no tiene un DPI verificado.');
  return { discord_id: discordId, nombre: `${d.nombre} ${d.apellidos}`.trim(), dpi: d.dpi_number };
}

/** Valida lo que se va a notificar (sin firmar ni comprobar adjuntos). */
async function datosNotificacion(db, body) {
  const tipo = body?.tipo || 'notificacion';
  if (!Object.hasOwn(TIPOS_NOTIFICACION, tipo)) throw appError(400, 'Tipo de documento no válido.');
  const titulo = limpiarTexto(body?.titulo, 3, 140, 'El asunto');
  const cuerpo = limpiarTexto(body?.cuerpo, 10, 8000, 'El texto');
  let tramite = null;
  if (body?.tramite_id != null && body.tramite_id !== '') {
    const id = Number(body.tramite_id);
    if (!Number.isSafeInteger(id)) throw appError(400, 'Expediente no válido.');
    tramite = ok(await db.from('carpeta_tramites').select('id,numero,discord_id,estado,canal_id,canal_cerrado_at,derivado_admin').eq('id', id).limit(1))?.[0];
    if (!tramite) throw appError(404, 'No existe ese expediente.');
  }
  let discordId = String(body?.discord_id || '').trim() || (tramite ? String(tramite.discord_id) : '');
  if (!DISCORD_ID.test(discordId)) throw appError(400, 'Indica el ID de Discord del ciudadano.');
  if (tramite && String(tramite.discord_id) !== discordId) throw appError(400, 'El expediente no pertenece a ese ciudadano.');
  let plazoDias = null;
  if (tipo === 'requerimiento') {
    plazoDias = Number(body?.plazo_dias ?? 10);
    if (!Number.isInteger(plazoDias) || plazoDias < 1 || plazoDias > 60) throw appError(400, 'El plazo debe ser de 1 a 60 días.');
  }
  let estadoTramite = body?.estado_tramite || null;
  if (tramite) {
    if (tipo === 'requerimiento') estadoTramite = 'requerido';
    if (tipo === 'resolucion') estadoTramite = estadoTramite || 'resuelto';
    if (estadoTramite && !['en_revision', 'requerido', 'resuelto', 'rechazado'].includes(estadoTramite)) throw appError(400, 'Estado del expediente no válido.');
    if (tipo === 'resolucion' && !['resuelto', 'rechazado'].includes(estadoTramite)) throw appError(400, 'Una resolución cierra el expediente: elige estimada (resuelto) o desestimada (rechazado).');
    if (estadoTramite && !ABIERTOS.includes(tramite.estado)) throw appError(409, 'Ese expediente ya está cerrado.');
  } else if (estadoTramite) throw appError(400, 'Para cambiar el estado hay que elegir un expediente.');
  if (tipo === 'requerimiento' && !tramite) throw appError(400, 'Un requerimiento siempre va dentro de un expediente.');
  const destinatario = await destinatarioDe(db, discordId);
  const docIds = Array.isArray(body?.documentos) ? body.documentos : [];
  return { tipo, discordId, titulo, cuerpo, tramite, plazoDias, estadoTramite, destinatario, docIds };
}

function plazoHasta(dias, desde = Date.now()) { return dias ? new Date(desde + dias * 864e5).toISOString() : null; }

/** Borrador en PDF (sin firma ni CSV). */
export async function vistaPreviaNotificacion(db, { emisorId, body }) {
  const n = await datosNotificacion(db, body);
  const f = await elegirFirma(db, emisorId, body?.firma_id).catch(() => null);
  const ahora = new Date().toISOString();
  const docs = n.docIds.length ? await comprobarDocumentos(db, n.docIds, emisorId) : [];
  return pdfNotificacion({ tipo: n.tipo, expediente: n.tramite?.numero, titulo: n.titulo, cuerpo: n.cuerpo, destinatario: n.destinatario,
    firmante: f ? { nombre: f.nombre, cargo: f.cargo, huella: f.huella } : null, emitida_at: ahora,
    plazo_dias: n.plazoDias, plazo_hasta: plazoHasta(n.plazoDias), documentos: docs });
}

/**
 * Firma con PIN un contenido cualquiera (p. ej. una multa) con la firma
 * electrónica de `id`. Devuelve lo necesario para comprobarla después.
 */
export async function firmarContenido(db, id, { firmaId, pin, contenido }) {
  const p = validarPin(pin);
  const f = await elegirFirma(db, id, firmaId);
  if (!f) throw appError(409, 'Primero crea tu firma electrónica en la Sede de Tramitación.');
  if (f.pin_temporal) throw appError(409, 'Esta firma tiene un PIN temporal. Cámbialo en el Portafirmas antes de firmar.');
  const clave = await abrirConPin(db, f, p);
  const texto = canonico(contenido);
  return { firma_id: f.id, nombre: f.nombre, cargo: f.cargo, huella: f.huella, texto, firma: firmar(clave, texto) };
}
/** Firmas activas de `id` (sin claves). */
export async function firmasDe(db, id) { return (await misFirmas(db, id)).map(firmaPublica); }

/**
 * Firma y emite una notificación / requerimiento / resolución.
 * Devuelve la fila creada. Si va dentro de un expediente, deja la actuación,
 * cambia su estado y lo publica en su canal de Discord.
 */
export async function emitirNotificacion(db, { emisorId, body, origen, puede = () => true }) {
  const n = await datosNotificacion(db, body);
  if (n.tramite) await puede(n.tramite);
  const pin = validarPin(body?.pin);
  const f = await elegirFirma(db, emisorId, body?.firma_id);
  if (!f) throw appError(409, 'Primero crea tu firma electrónica.');
  if (f.pin_temporal) throw appError(409, 'Esta firma tiene un PIN temporal. Cámbialo en el Portafirmas antes de firmar.');
  const clave = await abrirConPin(db, f, pin);
  const docs = n.docIds.length ? await comprobarDocumentos(db, n.docIds, emisorId) : [];

  const csv = `NOT-${randomBytes(6).toString('hex').toUpperCase().match(/.{4}/g).join('-')}`;
  const emitida_at = new Date().toISOString();
  const plazo_hasta = plazoHasta(n.plazoDias, Date.parse(emitida_at));
  const firmante = { admin_id: emisorId, nombre: f.nombre, cargo: f.cargo, huella: f.huella };
  const documentos = docs.map(d => ({ nombre: d.nombre, mime: d.mime, bytes: d.bytes, sha256: d.sha256 }));
  const contenido = canonico({ version: 2, tipo: n.tipo, csv, expediente: n.tramite?.numero || null,
    destinatario: n.destinatario, titulo: n.titulo, cuerpo: n.cuerpo, firmante, emitida_at,
    plazo_dias: n.plazoDias, plazo_hasta, documentos });
  const firma = firmar(clave, contenido);
  const urlVerificacion = `${origen}/verificar/${csv}`;
  const bytes = await pdfNotificacion({ tipo: n.tipo, csv, expediente: n.tramite?.numero, titulo: n.titulo, cuerpo: n.cuerpo,
    destinatario: n.destinatario, firmante, emitida_at, plazo_dias: n.plazoDias, plazo_hasta, documentos, firma, urlVerificacion });
  const fila = ok(await db.from('notificaciones_oficiales').insert({
    csv, discord_id: n.discordId, tramite_id: n.tramite?.id || null, expediente: n.tramite?.numero || null,
    titulo: n.titulo, cuerpo: n.cuerpo, destinatario: n.destinatario, firma_id: f.id,
    tipo: n.tipo, plazo_dias: n.plazoDias, plazo_hasta, documentos: docs,
    contenido_firmado: contenido, firma, pdf: bytes.toString('base64'),
    pdf_sha256: createHash('sha256').update(bytes).digest('hex'), emitida_at,
    dm_estado: body?.enviar_dm === false ? 'no_solicitado' : 'pendiente',
    web_origen: origen,
  }).select('id,csv,tipo,emitida_at,plazo_hasta,dm_estado').single());
  await vincularDocumentos(db, docs, { notificacion_id: fila.id, ...(n.tramite ? { tramite_id: n.tramite.id } : {}) });

  if (n.tramite) {
    const cambios = { ultima_actividad_at: emitida_at, updated_at: emitida_at };
    if (n.estadoTramite) {
      cambios.estado = n.estadoTramite;
      cambios.plazo_hasta = n.estadoTramite === 'requerido' ? plazo_hasta : null;
      if (['resuelto', 'rechazado'].includes(n.estadoTramite)) {
        cambios.respuesta = `${n.titulo} (${TIPOS_NOTIFICACION[n.tipo].toLowerCase()} ${csv})`.slice(0, 2000);
        cambios.resuelto_por = emisorId;
      }
    }
    await db.from('carpeta_tramites').update(cambios).eq('id', n.tramite.id);
    await db.from('registro_actuaciones').insert({ tramite_id: n.tramite.id, tipo: n.tipo, autor_id: emisorId, autor_tipo: 'tramitador',
      texto: `${n.titulo}${n.plazoDias ? ` · plazo de ${n.plazoDias} días` : ''}`.slice(0, 8000), visible_ciudadano: true, notificacion_id: fila.id });
    const icono = { notificacion: '📨', requerimiento: '⚠️', resolucion: '⚖️' }[n.tipo];
    const cierra = ['resuelto', 'rechazado'].includes(n.estadoTramite);
    await publicarEnCanal(n.tramite.canal_id, {
      titulo: `${icono} ${TIPOS_NOTIFICACION[n.tipo]} firmad${n.tipo === 'requerimiento' ? 'o' : 'a'} · ${n.titulo}`,
      texto: n.tipo === 'requerimiento' ? `Hay que subsanar antes del **${fechaLarga(plazo_hasta)}**. Se responde desde la sede con «Aportar documentación».` : `El documento firmado está en la sede y en la Bandeja de la Carpeta.${cierra ? '\n\nEl expediente ha concluido: el canal queda cerrado (se puede leer, pero ya no escribir).' : ''}`,
      color: n.tipo === 'requerimiento' ? COLORES.aviso : n.estadoTramite === 'rechazado' ? COLORES.error : n.tipo === 'resolucion' ? COLORES.ok : COLORES.info,
      campos: [{ name: 'Firmante', value: `${f.nombre} · ${f.cargo}`, inline: true }, { name: 'CSV', value: csv, inline: true },
        ...(docs.length ? [{ name: 'Adjuntos', value: docs.map(d => d.nombre).join('\n') }] : [])],
      enlace: `${origen}/registro?exp=${n.tramite.id}`,
    });
    if (n.estadoTramite) await sincronizarCanal(db, { ...n.tramite, estado: n.estadoTramite });
  }
  const titulos = { notificacion: 'Notificación oficial', requerimiento: 'Requerimiento', resolucion: 'Resolución' };
  await notificar(db, { discordId: n.discordId, tipo: 'oficial', titulo: `${titulos[n.tipo]}: ${n.titulo}`.slice(0, 120),
    cuerpo: `Firmada por ${f.nombre} (${f.cargo})${n.tramite ? ` · ${n.tramite.numero}` : ''}.${n.plazoDias ? ` Tienes ${n.plazoDias} días para responder.` : ''} Ábrela en tu Bandeja.`,
    enlace: n.tramite ? `/registro?exp=${n.tramite.id}` : '/carpeta?tab=bandeja' }).catch(e => console.error('[firma] aviso', e?.message));
  return fila;
}

/**
 * Rutas de notificaciones para quien emite (admin y tramitadores).
 * idDe(req) = emisor; puede(req, tramite) lanza si no puede actuar en ese expediente.
 */
export function montarNotificacionesEmisor(router, { db, idDe, puede = async () => {} }) {
  router.post('/notificaciones/vista-previa', async (req, res, next) => {
    try {
      const bytes = await vistaPreviaNotificacion(db, { emisorId: idDe(req), body: req.body });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="borrador.pdf"');
      res.send(bytes);
    } catch (e) { next(e); }
  });

  router.post('/notificaciones', async (req, res, next) => {
    try {
      const fila = await emitirNotificacion(db, { emisorId: idDe(req), body: req.body, origen: origenPublico(req), puede: t => puede(req, t) });
      res.status(201).json({ notificacion: fila });
    } catch (e) { next(e); }
  });

  router.get('/notificaciones', async (req, res, next) => {
    try {
      let q = db.from('notificaciones_oficiales').select('id,csv,tipo,discord_id,expediente,tramite_id,titulo,destinatario,emitida_at,abierta_at,plazo_hasta,firma_id,dm_estado,dm_enviada_at,dm_error')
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

/** Rutas de administración: /api/admin/firma y /api/admin/notificaciones. */
export function montarFirmaAdmin(router, { supabaseAdmin: db }) {
  const idDe = req => req.adminId;
  montarFirma(router, { db, idDe });
  montarNotificacionesEmisor(router, { db, idDe });
}

/** Rutas del ciudadano (dentro de /api/citizen). */
export function montarNotificacionesCiudadano(router, { supabaseAdmin: db, registrarAcceso }) {
  router.get('/notificaciones-oficiales', async (req, res, next) => {
    try {
      const filas = ok(await db.from('notificaciones_oficiales').select('csv,tipo,expediente,tramite_id,titulo,emitida_at,abierta_at,plazo_hasta,documentos,firma_id')
        .eq('discord_id', req.citizenId).order('emitida_at', { ascending: false }).limit(60)) || [];
      const ids = [...new Set(filas.map(f => f.firma_id))];
      const firmas = ids.length ? ok(await db.from('firmas_electronicas').select('id,nombre,cargo').in('id', ids)) : [];
      const porId = new Map((firmas || []).map(f => [f.id, f]));
      res.json({ notificaciones: filas.map(({ firma_id, documentos, ...f }) => ({ ...f, firmante: porId.get(firma_id) || null,
        documentos: (documentos || []).map(d => ({ id: d.id, nombre: d.nombre, mime: d.mime, bytes: d.bytes, sha256: d.sha256 })) })) });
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
    .select('csv,tipo,expediente,titulo,destinatario,contenido_firmado,firma,pdf_sha256,emitida_at,abierta_at,plazo_hasta,documentos,firma_id').eq('csv', csv).limit(1))?.[0];
  if (!fila) return null;
  const f = ok(await db.from('firmas_electronicas').select(`${PUBLICA},clave_publica`).eq('id', fila.firma_id).limit(1))?.[0];
  const valida = !!f && comprobarFirma(f.clave_publica, fila.contenido_firmado, fila.firma);
  const dpi = String(fila.destinatario?.dpi || '');
  return {
    tipo: 'notificacion', clase: fila.tipo || 'notificacion', csv: fila.csv, expediente: fila.expediente, titulo: fila.titulo,
    destinatario: { nombre: fila.destinatario?.nombre, dpi: dpi ? `${'•'.repeat(Math.max(0, dpi.length - 4))}${dpi.slice(-4)}` : null },
    emitida: fila.emitida_at, notificada: fila.abierta_at, plazo_hasta: fila.plazo_hasta,
    documentos: (fila.documentos || []).map(d => ({ nombre: d.nombre, bytes: d.bytes, sha256: d.sha256 })),
    firmante: f ? { nombre: f.nombre, cargo: f.cargo, huella: f.huella, creada: f.creada_at, revocada: f.revocada_at } : null,
    firma_valida: valida,
    // Todo lo necesario para comprobar la firma por cuenta propia.
    comprobacion: f ? { algoritmo: 'Ed25519', clave_publica_spki_b64: f.clave_publica, contenido_firmado: fila.contenido_firmado, firma_b64: fila.firma } : null,
    pdf_sha256: fila.pdf_sha256,
  };
}
export const esCsvNotificacion = c => CSV_RE.test(c);
