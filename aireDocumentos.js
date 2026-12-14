/**
 * Aiяǝ · fase V (b): más documentos en la Cartera.
 *
 *   GET  /aire/entrenador                    Tarjeta de Entrenador Pokémon y último examen.
 *   POST /aire/entrenador/examen             Empieza un examen: 4 preguntas sencillas + 1 muy difícil.
 *   POST /aire/entrenador/examen/:id         Corrige; con 4 aciertos se expide la tarjeta.
 *
 *   GET  /aire/sanitaria                     Tarjeta sanitaria (se expide sola la primera vez).
 *   POST /aire/sanitaria/renovar             Renueva la tarjeta 5 años.
 *
 *   GET    /aire/certificado                 Certificados digitales y documentos firmados.
 *   POST   /aire/certificado                 Emite uno para la clave pública del móvil.
 *   DELETE /aire/certificado/:id             Lo revoca.
 *   POST   /aire/certificado/firmar          Registra la firma de un documento (solo su huella).
 *   GET    /aire/certificado/firmas/:csv/pdf Justificante de firma en PDF.
 *
 * Se monta dentro de /api/citizen (sesión + DPI verificado ya comprobados).
 */
import { createHash, createPublicKey, randomBytes, randomInt, verify } from 'node:crypto';
import { origenPublico, pdfOficial } from './firmaRoutes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
export const CSV_FIRMA = /^FIR-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

// ── Entrenador Pokémon ─────────────────────────────────────────────────────
// 16 sencillas y 4 muy difíciles. La respuesta correcta (c) nunca sale del servidor.
export const PREGUNTAS_ENTRENADOR = {
  sencillas: [
    { texto: '¿De qué tipo es Pikachu?', opciones: ['Fuego', 'Eléctrico', 'Planta'], c: 1 },
    { texto: '¿Con qué se capturan los Pokémon?', opciones: ['Con una Poké Ball', 'Con una red', 'Con una caja'], c: 0 },
    { texto: '¿Qué tipo es fuerte contra el tipo Fuego?', opciones: ['Planta', 'Bicho', 'Agua'], c: 2 },
    { texto: '¿Qué tipo es fuerte contra el tipo Planta?', opciones: ['Fuego', 'Agua', 'Tierra'], c: 0 },
    { texto: '¿Dónde se curan los Pokémon gratis?', opciones: ['En la Tienda', 'En el Centro Pokémon', 'En el Gimnasio'], c: 1 },
    { texto: '¿Cuántos Pokémon puedes llevar a la vez en tu equipo?', opciones: ['4', '10', '6'], c: 2 },
    { texto: '¿Cómo se llama el aparato que guarda los datos de cada Pokémon?', opciones: ['Pokédex', 'Pokégear', 'Pokénav'], c: 0 },
    { texto: '¿En qué evoluciona Charmander?', opciones: ['Charizard', 'Charmeleon', 'Vulpix'], c: 1 },
    { texto: '¿En qué evoluciona Squirtle?', opciones: ['Blastoise', 'Psyduck', 'Wartortle'], c: 2 },
    { texto: '¿De qué tipo es Magikarp?', opciones: ['Agua', 'Dragón', 'Normal'], c: 0 },
    { texto: '¿De qué tipo es Gengar?', opciones: ['Siniestro', 'Fantasma', 'Psíquico'], c: 1 },
    { texto: '¿Qué Pokémon se pasa el día durmiendo y bloquea caminos?', opciones: ['Slowpoke', 'Jigglypuff', 'Snorlax'], c: 2 },
    { texto: '¿Qué piedra hace evolucionar a Pikachu?', opciones: ['Piedra Trueno', 'Piedra Fuego', 'Piedra Lunar'], c: 0 },
    { texto: '¿Qué Pokémon es el número 1 de la Pokédex nacional?', opciones: ['Pikachu', 'Bulbasaur', 'Mew'], c: 1 },
    { texto: '¿A qué tipo no le hacen nada los ataques de tipo Normal?', opciones: ['Roca', 'Acero', 'Fantasma'], c: 2 },
    { texto: '¿Qué tienes que ganar en los Gimnasios para llegar a la Liga?', opciones: ['Medallas', 'Copas', 'Monedas'], c: 0 },
  ],
  dificiles: [
    { texto: '¿Cuántos puntos de esfuerzo (EV) puede acumular como máximo un Pokémon en total?', opciones: ['512', '510', '508'], c: 1 },
    { texto: '¿Qué Pokémon tiene la habilidad Superguarda, que solo le dejan dañar los ataques supereficaces?', opciones: ['Spiritomb', 'Ninjask', 'Shedinja'], c: 2 },
    { texto: '¿Cuáles son los PS base de Blissey?', opciones: ['255', '250', '240'], c: 0 },
    { texto: '¿Qué movimiento usa Smeargle para copiar para siempre el último ataque del rival?', opciones: ['Mimético', 'Esquema', 'Metrónomo'], c: 1 },
  ],
};
export const ENTRENADOR_APROBAR = 4;
const preguntaEntrenador = n => n < 100 ? PREGUNTAS_ENTRENADOR.sencillas[n] : PREGUNTAS_ENTRENADOR.dificiles[n - 100];

function barajar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** 4 sencillas + 1 difícil, en orden aleatorio. Las difíciles van con índice 100+. */
export function elegirPreguntasEntrenador() {
  const faciles = barajar([...PREGUNTAS_ENTRENADOR.sencillas.keys()]).slice(0, 4);
  const dificil = 100 + randomInt(PREGUNTAS_ENTRENADOR.dificiles.length);
  return barajar([...faciles, dificil]);
}
const numeroEntrenador = () => Array.from({ length: 3 }, () => String(randomInt(10000)).padStart(4, '0')).join('-');

// ── Tarjeta sanitaria ──────────────────────────────────────────────────────
export const SISTEMAS_SALUD = {
  salut:   { nombre: '/Salut', largo: 'Servei de Salut de Pimbo', logo: '/app/salud-salut.png', prefijo: 'PIMB' },
  sabag:   { nombre: 'SaBag', largo: 'Salud de Baguette', logo: '/app/salud-sabag.png', prefijo: 'BAGU' },
  sps:     { nombre: 'SPS', largo: 'Servicio Pretzel de Salud', logo: '/app/salud-sps.png', prefijo: 'PRTZ' },
  insalud: { nombre: 'InSalud', largo: 'Instituto Nacional de la Salud', logo: '/app/salud-insalud.png', prefijo: 'INSA' },
};
const CODIGO_REGION = { 'BAGUETTE': '11', 'PIMBO': '12', 'CROISSANT': '13', 'PAN PLANO': '14', 'PRETZEL': '15', 'SIN GLUTEN': '16' };
export function sistemaDeRegion(region) {
  const r = String(region || '').trim().toUpperCase();
  return r === 'PIMBO' ? 'salut' : r === 'BAGUETTE' ? 'sabag' : r === 'PRETZEL' ? 'sps' : 'insalud';
}
/** NSS de 12 cifras: región (2) + número (8) + control (2), como el español: (región·10⁸ + número) mod 97. */
export function crearNss(region) {
  const rr = CODIGO_REGION[String(region || '').trim().toUpperCase()] || '10';
  const n = String(randomInt(1e8)).padStart(8, '0');
  const cc = String(Number(BigInt(rr + n) % 97n)).padStart(2, '0');
  return `${rr}${n}${cc}`;
}
export const nssValido = nss => /^\d{12}$/.test(nss) && Number(BigInt(nss.slice(0, 10)) % 97n) === Number(nss.slice(10));
export const formatoNss = nss => `${nss.slice(0, 2)}/${nss.slice(2, 10)}/${nss.slice(10)}`;
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const crearCip = prefijo => `${prefijo}${Array.from({ length: 6 }, () => randomInt(10)).join('')}${Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join('')}`;
const AÑOS_SANITARIA = 5;

// ── Certificado digital ────────────────────────────────────────────────────
const AÑOS_CERTIFICADO = 2;
const MAX_CERTIFICADOS = 3;
const hexAleatorio = n => randomBytes(n).toString('hex').toUpperCase();
export const crearCsvFirma = () => `FIR-${hexAleatorio(6).match(/.{4}/g).join('-')}`;

/** Solo una clave PÚBLICA ECDSA P-256 en JWK (sin la parte privada). */
export function clavePublicaValida(jwk) {
  if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || 'd' in jwk) return null;
  if (typeof jwk.x !== 'string' || typeof jwk.y !== 'string' || jwk.x.length > 64 || jwk.y.length > 64) return null;
  try {
    const k = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' });
    return { jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, huella: createHash('sha256').update(k.export({ type: 'spki', format: 'der' })).digest('hex') };
  } catch { return null; }
}
/** La app firma con WebCrypto (ECDSA, SHA-256) los 32 bytes de la huella del documento. */
export function firmaValida(jwk, sha256Hex, firmaB64) {
  try {
    const k = createPublicKey({ key: jwk, format: 'jwk' });
    return verify('sha256', Buffer.from(sha256Hex, 'hex'), { key: k, dsaEncoding: 'ieee-p1363' }, Buffer.from(firmaB64, 'base64'));
  } catch { return false; }
}

export function montarAireDocumentos(router, { supabaseAdmin: db, appError, requireResult }) {
  async function identidad(id) {
    const v = requireResult(await db.from('verificados').select('dpi').eq('discord_id', id).limit(1))?.[0];
    if (!v?.dpi) throw appError(403, 'No tienes un DPI vinculado.');
    const d = requireResult(await db.from('dpis').select('dpi_number,nombre,apellidos,region,fecha_nac').eq('dpi_number', v.dpi).limit(1))?.[0];
    if (!d) throw appError(403, 'Tu DPI no existe.');
    return { dpi: String(d.dpi_number), nombre: `${d.nombre || ''} ${d.apellidos || ''}`.trim(), region: d.region || null, nacimiento: d.fecha_nac || null };
  }

  // ── Entrenador Pokémon ──
  router.get('/aire/entrenador', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [tarjeta, ultimo] = await Promise.all([
        db.from('aire_entrenadores').select('numero,expedido').eq('discord_id', id).limit(1).then(requireResult),
        db.from('aire_examenes').select('aciertos,aprobado,corregido_at').eq('discord_id', id).eq('tipo', 'entrenador')
          .not('corregido_at', 'is', null).order('created_at', { ascending: false }).limit(1).then(requireResult),
      ]);
      res.json({ tarjeta: tarjeta?.[0] || null, ultimoExamen: ultimo?.[0] || null,
        examen: { preguntas: 5, aprobar: ENTRENADOR_APROBAR, banco: PREGUNTAS_ENTRENADOR.sencillas.length + PREGUNTAS_ENTRENADOR.dificiles.length } });
    } catch (e) { next(e); }
  });
  router.post('/aire/entrenador/examen', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const ya = requireResult(await db.from('aire_entrenadores').select('numero').eq('discord_id', id).limit(1));
      if (ya?.length) throw appError(409, 'Ya tienes la tarjeta de Entrenador Pokémon.');
      const elegidas = elegirPreguntasEntrenador();
      const fila = requireResult(await db.from('aire_examenes').insert({ discord_id: id, tipo: 'entrenador', preguntas: elegidas }).select('id'));
      res.status(201).json({
        id: fila[0].id, aprobar: ENTRENADOR_APROBAR,
        preguntas: elegidas.map(n => ({ texto: preguntaEntrenador(n).texto, opciones: preguntaEntrenador(n).opciones, dificil: n >= 100 })),
      });
    } catch (e) { next(e); }
  });
  router.post('/aire/entrenador/examen/:id', async (req, res, next) => {
    try {
      const id = req.citizenId;
      if (!UUID.test(req.params.id)) throw appError(400, 'Examen no válido.');
      const ex = requireResult(await db.from('aire_examenes').select('*').eq('id', req.params.id).eq('discord_id', id).eq('tipo', 'entrenador').limit(1))?.[0];
      if (!ex) throw appError(404, 'Ese examen no existe.');
      if (ex.corregido_at) throw appError(409, 'Este examen ya está corregido. Empieza otro.');
      if (Date.now() - new Date(ex.created_at).getTime() > 30 * 60_000) throw appError(410, 'El examen ha caducado (30 min). Empieza otro.');
      const resp = req.body?.respuestas;
      if (!Array.isArray(resp) || resp.length !== ex.preguntas.length || !resp.every(r => Number.isInteger(r) && r >= 0 && r <= 2))
        throw appError(400, 'Responde todas las preguntas.');
      const correctas = ex.preguntas.map(n => preguntaEntrenador(n).c);
      const aciertos = resp.filter((r, i) => r === correctas[i]).length;
      const aprobado = aciertos >= ENTRENADOR_APROBAR;
      const marcado = requireResult(await db.from('aire_examenes')
        .update({ respuestas: resp, aciertos, aprobado, corregido_at: new Date().toISOString() })
        .eq('id', ex.id).is('corregido_at', null).select('id'));
      if (!marcado?.length) throw appError(409, 'Este examen ya está corregido.');
      let tarjeta = null;
      if (aprobado) {
        for (let intento = 0; intento < 5 && !tarjeta; intento++) {
          const r = await db.from('aire_entrenadores').insert({ discord_id: id, numero: numeroEntrenador(), examen: ex.id }).select('numero,expedido');
          if (!r.error) tarjeta = r.data?.[0] || null;
          else if (r.error.code !== '23505') throw r.error;
          else {   // número repetido… o ya la tenía (doble envío)
            const ya = requireResult(await db.from('aire_entrenadores').select('numero,expedido').eq('discord_id', id).limit(1));
            if (ya?.length) tarjeta = ya[0];
          }
        }
      }
      res.json({ aciertos, total: ex.preguntas.length, aprobado, correctas, tarjeta });
    } catch (e) { next(e); }
  });

  // ── Tarjeta sanitaria ──
  function fichaSanitaria(t, quien) {
    const s = SISTEMAS_SALUD[t.sistema];
    return { nss: t.nss, nssFormato: formatoNss(t.nss), cip: t.cip, sistema: t.sistema, sistemaNombre: s.nombre, sistemaLargo: s.largo, logo: s.logo,
      region: t.region, expedida: t.expedida, caduca: t.caduca, titular: quien.nombre, dpi: quien.dpi, nacimiento: quien.nacimiento };
  }
  router.get('/aire/sanitaria', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const quien = await identidad(id);
      const sistema = sistemaDeRegion(quien.region);
      let t = requireResult(await db.from('aire_sanitarias').select('*').eq('discord_id', id).limit(1))?.[0];
      if (!t) {
        const caduca = new Date(); caduca.setUTCFullYear(caduca.getUTCFullYear() + AÑOS_SANITARIA);
        for (let intento = 0; intento < 5 && !t; intento++) {
          const r = await db.from('aire_sanitarias').insert({ discord_id: id, nss: crearNss(quien.region), cip: crearCip(SISTEMAS_SALUD[sistema].prefijo),
            sistema, region: quien.region, caduca: caduca.toISOString().slice(0, 10) }).select('*');
          if (!r.error) t = r.data?.[0];
          else if (r.error.code === '23505') t = requireResult(await db.from('aire_sanitarias').select('*').eq('discord_id', id).limit(1))?.[0];
          else throw r.error;
        }
      } else if (t.sistema !== sistema || t.region !== quien.region) {
        // Se ha mudado de región: cambia de sistema de salud y de tarjeta, pero conserva el NSS.
        t = requireResult(await db.from('aire_sanitarias').update({ sistema, region: quien.region, cip: crearCip(SISTEMAS_SALUD[sistema].prefijo), updated_at: new Date().toISOString() })
          .eq('discord_id', id).select('*'))?.[0] || t;
      }
      res.set('Cache-Control', 'private, no-store');
      res.json({ tarjeta: fichaSanitaria(t, quien) });
    } catch (e) { next(e); }
  });
  router.post('/aire/sanitaria/renovar', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const quien = await identidad(id);
      const t = requireResult(await db.from('aire_sanitarias').select('*').eq('discord_id', id).limit(1))?.[0];
      if (!t) throw appError(404, 'Aún no tienes tarjeta sanitaria.');
      if (new Date(t.caduca).getTime() - Date.now() > 365 * 864e5) throw appError(409, 'Tu tarjeta sanitaria aún vale más de un año.');
      const caduca = new Date(); caduca.setUTCFullYear(caduca.getUTCFullYear() + AÑOS_SANITARIA);
      const n = requireResult(await db.from('aire_sanitarias').update({ caduca: caduca.toISOString().slice(0, 10), expedida: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })
        .eq('discord_id', id).select('*'))?.[0];
      res.json({ tarjeta: fichaSanitaria(n, quien) });
    } catch (e) { next(e); }
  });

  // ── Certificado digital ──
  router.get('/aire/certificado', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [certs, firmas] = await Promise.all([
        db.from('aire_certificados').select('id,serie,huella,dispositivo,emitido_at,caduca,revocado_at').eq('discord_id', id)
          .order('emitido_at', { ascending: false }).limit(20).then(requireResult),
        db.from('aire_firmas').select('csv,nombre,bytes,sha256,certificado,created_at').eq('discord_id', id)
          .order('created_at', { ascending: false }).limit(30).then(requireResult),
      ]);
      res.set('Cache-Control', 'private, no-store');
      res.json({
        certificados: (certs || []).map(c => ({ id: c.id, serie: c.serie, huella: c.huella, dispositivo: c.dispositivo, emitido: c.emitido_at, caduca: c.caduca,
          revocado: c.revocado_at, vigente: !c.revocado_at && new Date(c.caduca).getTime() > Date.now() })),
        firmas: (firmas || []).map(f => ({ csv: f.csv, nombre: f.nombre, bytes: f.bytes, sha256: f.sha256, certificado: f.certificado, fecha: f.created_at })),
      });
    } catch (e) { next(e); }
  });
  router.post('/aire/certificado', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const clave = clavePublicaValida(req.body?.clave);
      if (!clave) throw appError(400, 'La clave del dispositivo no es válida.');
      const activos = requireResult(await db.from('aire_certificados').select('id').eq('discord_id', id).is('revocado_at', null).gte('caduca', new Date().toISOString().slice(0, 10))) || [];
      if (activos.length >= MAX_CERTIFICADOS) throw appError(409, `Ya tienes ${MAX_CERTIFICADOS} certificados en vigor. Revoca uno que no uses.`);
      await identidad(id);
      const caduca = new Date(); caduca.setUTCFullYear(caduca.getUTCFullYear() + AÑOS_CERTIFICADO);
      const fila = requireResult(await db.from('aire_certificados').insert({
        discord_id: id, serie: `CPAN-${hexAleatorio(8)}`, clave_publica: clave.jwk, huella: clave.huella,
        dispositivo: String(req.body?.dispositivo || '').slice(0, 60) || null, caduca: caduca.toISOString().slice(0, 10),
      }).select('id,serie,huella,dispositivo,emitido_at,caduca'))?.[0];
      res.status(201).json({ certificado: { id: fila.id, serie: fila.serie, huella: fila.huella, dispositivo: fila.dispositivo, emitido: fila.emitido_at, caduca: fila.caduca, revocado: null, vigente: true } });
    } catch (e) { next(e); }
  });
  router.delete('/aire/certificado/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(400, 'Certificado no válido.');
      const r = requireResult(await db.from('aire_certificados').update({ revocado_at: new Date().toISOString() })
        .eq('id', req.params.id).eq('discord_id', req.citizenId).is('revocado_at', null).select('id'));
      if (!r?.length) throw appError(404, 'Ese certificado no existe o ya estaba revocado.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  router.post('/aire/certificado/firmar', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const b = req.body || {};
      const sha256 = String(b.sha256 || '').toLowerCase();
      const nombre = String(b.nombre || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
      if (!UUID.test(String(b.certificado || ''))) throw appError(400, 'Elige un certificado.');
      if (!SHA256.test(sha256)) throw appError(400, 'La huella del documento no es válida.');
      if (!nombre) throw appError(400, 'Falta el nombre del documento.');
      if (typeof b.firma !== 'string' || b.firma.length > 200) throw appError(400, 'La firma no es válida.');
      const c = requireResult(await db.from('aire_certificados').select('id,clave_publica,caduca,revocado_at').eq('id', b.certificado).eq('discord_id', id).limit(1))?.[0];
      if (!c) throw appError(404, 'Ese certificado no es tuyo.');
      if (c.revocado_at || new Date(c.caduca).getTime() < Date.now()) throw appError(409, 'Ese certificado ya no está en vigor.');
      if (!firmaValida(c.clave_publica, sha256, b.firma)) throw appError(400, 'La firma no corresponde a tu certificado.');
      const bytes = Number.isSafeInteger(b.bytes) && b.bytes >= 0 ? b.bytes : null;
      let fila = null;
      for (let intento = 0; intento < 3 && !fila; intento++) {
        const r = await db.from('aire_firmas').insert({ csv: crearCsvFirma(), discord_id: id, certificado: c.id, nombre, bytes, sha256, firma: b.firma }).select('csv,nombre,bytes,sha256,certificado,created_at');
        if (!r.error) fila = r.data?.[0]; else if (r.error.code !== '23505') throw r.error;
      }
      if (!fila) throw appError(500, 'No se pudo registrar la firma.');
      res.status(201).json({ firma: { csv: fila.csv, nombre: fila.nombre, bytes: fila.bytes, sha256: fila.sha256, certificado: fila.certificado, fecha: fila.created_at } });
    } catch (e) { next(e); }
  });
  router.get('/aire/certificado/firmas/:csv/pdf', async (req, res, next) => {
    try {
      const csv = String(req.params.csv || '').toUpperCase();
      if (!CSV_FIRMA.test(csv)) throw appError(400, 'Código no válido.');
      const f = requireResult(await db.from('aire_firmas').select('*').eq('csv', csv).eq('discord_id', req.citizenId).limit(1))?.[0];
      if (!f) throw appError(404, 'No tienes ninguna firma con ese código.');
      const [c, quien] = await Promise.all([
        db.from('aire_certificados').select('serie,huella,emitido_at,caduca').eq('id', f.certificado).limit(1).then(requireResult).then(r => r?.[0]),
        identidad(req.citizenId),
      ]);
      const url = `${origenPublico(req)}/verificar/${csv}`;
      const pdf = await pdfOficial({
        selloAire: true,
        encabezado: 'JUSTIFICANTE DE FIRMA ELECTRÓNICA',
        organo: 'Autoridad de Certificación del Estado Paniense',
        meta: { titulo: `Firma ${csv}`, asunto: f.nombre, palabras: ['firma', csv] },
        filas: [
          ['Documento', f.nombre],
          ['Tamaño', f.bytes != null ? `${f.bytes.toLocaleString('es-ES')} bytes` : '—'],
          ['Firmante', quien.nombre],
          ['DPI', quien.dpi],
          ['Fecha y hora', new Date(f.created_at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })],
          ['Certificado', c?.serie || '—'],
          ['CSV', csv],
        ],
        bloques: [
          { titulo: 'Huella SHA-256 del documento', texto: f.sha256 },
          { titulo: 'Firma (ECDSA P-256 · SHA-256)', texto: f.firma },
          { titulo: 'Cómo comprobarlo', texto: 'Entra en la dirección de verificación o escanea el QR y sube el documento: si su huella coincide con la de arriba, es exactamente el que se firmó. La firma se comprueba con la clave pública del certificado.' },
        ],
        cierre: { lineas: [
          ['FIRMA ELECTRÓNICA CON CERTIFICADO DEL ESTADO PANIENSE', 'titulo'],
          [`El documento indicado ha sido firmado por ${quien.nombre} con su certificado digital ${c?.serie || ''}, cuya clave privada solo existe en su dispositivo.`, 'normal'],
          [`Huella del certificado: ${(c?.huella || '').match(/.{1,16}/g)?.join(' ') || '—'}`, 'mini'],
          [`Verificable en ${url}`, 'enlace'],
        ] },
        urlVerificacion: url,
        pie: `Firma ${csv}`,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${req.query.descargar !== undefined ? 'attachment' : 'inline'}; filename="firma-${csv}.pdf"`);
      res.send(pdf);
    } catch (e) { next(e); }
  });
}

/** Verificación pública de una firma (FIR-…): datos mínimos + lo necesario para comprobarla en el navegador. */
export async function verificarFirma(db, csv) {
  const f = (await db.from('aire_firmas').select('csv,discord_id,certificado,nombre,bytes,sha256,firma,created_at').eq('csv', csv).limit(1)).data?.[0];
  if (!f) return null;
  const c = (await db.from('aire_certificados').select('serie,clave_publica,huella,emitido_at,caduca,revocado_at').eq('id', f.certificado).limit(1)).data?.[0];
  const v = (await db.from('verificados').select('dpi').eq('discord_id', f.discord_id).limit(1)).data?.[0];
  const d = v?.dpi ? (await db.from('dpis').select('nombre,apellidos,dpi_number').eq('dpi_number', v.dpi).limit(1)).data?.[0] : null;
  const dpi = String(d?.dpi_number || '');
  return {
    tipo: 'firma', csv: f.csv, documento: f.nombre, bytes: f.bytes, sha256: f.sha256, firmada: f.created_at,
    firmante: { nombre: d ? `${d.nombre} ${d.apellidos}`.trim() : '—', dpi: dpi ? `${'•'.repeat(Math.max(0, dpi.length - 4))}${dpi.slice(-4)}` : null },
    certificado: c ? { serie: c.serie, huella: c.huella, emitido: c.emitido_at, caduca: c.caduca, revocado: c.revocado_at,
      vigenteAlFirmar: !c.revocado_at || new Date(c.revocado_at) > new Date(f.created_at) } : null,
    firma_valida: c ? firmaValida(c.clave_publica, f.sha256, f.firma) : false,
    comprobacion: c ? { algoritmo: 'ECDSA P-256 · SHA-256 sobre los 32 bytes de la huella', jwk: c.clave_publica, firma_b64: f.firma } : null,
  };
}
