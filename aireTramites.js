/**
 * Aiяǝ · fase IV: trámites que se resuelven solos, al momento.
 *
 *   GET  /aire/certificados/:codigo/pdf   Certificado de antecedentes en PDF.
 *   POST /aire/dpi/renovar                Renueva el DPI: 10 años desde hoy.
 *   POST /aire/carnet/renovar             Renueva el carnet B: 10 años desde hoy.
 *
 * Se monta dentro de /api/citizen (sesión + DPI verificado ya comprobados).
 */
import { fechaLarga, origenPublico, pdfOficial } from './firmaRoutes.js';
import { fechaDpi } from './estadoRoutes.js';

export const AÑOS_RENOVACION = 10;
/** Solo se puede renovar si quedan menos de 2 años (o ya ha caducado). */
export const MARGEN_RENOVACION_DIAS = 730;

const CODIGO = /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

/** dd/mm/aaaa, el formato que usa el bot en la tabla dpis. */
export const fechaBot = d => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

/** Fecha de hoy + n años (UTC, sin hora). Un 29 de febrero pasa al 28. */
export function dentroDeAños(n, desde = new Date()) {
  const d = new Date(Date.UTC(desde.getUTCFullYear() + n, desde.getUTCMonth(), desde.getUTCDate()));
  if (d.getUTCMonth() !== desde.getUTCMonth()) d.setUTCDate(0);
  return d;
}

/** ¿Se puede renovar algo que caduca en `caduca`? */
export function renovable(caduca, ahora = Date.now()) {
  if (!caduca) return true;
  const t = caduca instanceof Date ? caduca.getTime() : new Date(caduca).getTime();
  if (Number.isNaN(t)) return true;
  return t - ahora < MARGEN_RENOVACION_DIAS * 864e5;
}

export function montarAireTramites(router, { supabaseAdmin: db, appError, requireResult }) {
  async function miDpi(id) {
    const v = requireResult(await db.from('verificados').select('dpi').eq('discord_id', id).limit(1))?.[0];
    if (!v?.dpi) throw appError(403, 'No tienes un DPI vinculado.');
    const d = requireResult(await db.from('dpis').select('id,dpi_number,nombre,apellidos,region,issued_at,valid_until')
      .eq('dpi_number', v.dpi).limit(1))?.[0];
    if (!d) throw appError(404, 'No encontramos tu DPI en el registro.');
    return d;
  }

  // ── Certificado de antecedentes en PDF ────────────────────────────────────
  router.get('/aire/certificados/:codigo/pdf', async (req, res, next) => {
    try {
      const codigo = String(req.params.codigo || '').toUpperCase();
      if (!CODIGO.test(codigo)) throw appError(400, 'Código no válido.');
      const c = requireResult(await db.from('carpeta_certificados').select('codigo,tipo,datos,emitido_at,caduca_at')
        .eq('codigo', codigo).eq('discord_id', req.citizenId).limit(1))?.[0];
      if (!c) throw appError(404, 'No tienes ningún certificado con ese código.');
      const d = c.datos || {};
      const limpio = d.resultado === 'sin_antecedentes';
      const url = `${origenPublico(req)}/verificar/${codigo}`;
      const emitido = c.emitido_at || new Date().toISOString();
      const pdf = await pdfOficial({
        selloAire: true,
        encabezado: 'CERTIFICADO DE ANTECEDENTES',
        organo: 'Ministerio del Interior · Registro Central de Antecedentes',
        meta: { titulo: `Certificado de antecedentes ${codigo}`, asunto: 'Certificado de antecedentes', palabras: ['antecedentes', codigo] },
        filas: [
          ['Titular', d.nombre || '—'],
          ['DPI', d.dpi || '—'],
          ['Región', d.region || '—'],
          ['Periodo', `Últimos ${d.periodo_meses || 12} meses`],
          ['Resultado', limpio ? 'SIN ANTECEDENTES' : `CON ${d.anotaciones || 0} ANOTACIÓN${d.anotaciones === 1 ? '' : 'ES'}`],
          ['Emitido', fechaLarga(emitido)],
          ['Código', codigo],
        ],
        bloques: [
          { titulo: 'Certifica', grande: true, texto: limpio
            ? `Que, consultado el Registro Central de Antecedentes del Estado Paniense, a nombre de ${d.nombre || 'la persona titular'}, con DPI ${d.dpi || '—'}, NO CONSTAN sanciones en los últimos ${d.periodo_meses || 12} meses.`
            : `Que, consultado el Registro Central de Antecedentes del Estado Paniense, a nombre de ${d.nombre || 'la persona titular'}, con DPI ${d.dpi || '—'}, CONSTAN ${d.anotaciones || 0} anotación${d.anotaciones === 1 ? '' : 'es'} en los últimos ${d.periodo_meses || 12} meses.` },
          { texto: 'Y para que conste a los efectos oportunos, se expide este certificado de forma automatizada en la Sede electrónica.' },
          { mini: true, texto: `Cualquiera puede comprobar su autenticidad escaneando el código QR o en ${url}` },
        ],
        cierre: { lineas: [
          ['Sello electrónico', 'titulo'],
          ['Ministerio del Interior del Estado Paniense', 'negrita'],
          [`Emitido el ${fechaLarga(emitido)}`, 'normal'],
          [`Código seguro de verificación: ${codigo}`, 'normal'],
          [url, 'enlace'],
        ] },
        pie: `Certificado de antecedentes · ${codigo}`,
        urlVerificacion: url,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${req.query.descargar ? 'attachment' : 'inline'}; filename="antecedentes-${codigo}.pdf"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdf);
    } catch (e) { next(e); }
  });

  // ── Renovar el DPI ────────────────────────────────────────────────────────
  router.post('/aire/dpi/renovar', async (req, res, next) => {
    try {
      const d = await miDpi(req.citizenId);
      const caduca = fechaDpi(d.valid_until);
      if (!renovable(caduca)) throw appError(409, `Tu DPI vale hasta el ${d.valid_until}. Podrás renovarlo cuando le queden menos de 2 años.`);
      const hoy = new Date();
      const nueva = fechaBot(dentroDeAños(AÑOS_RENOVACION, hoy));
      // Condicional: si otra petición lo renovó a la vez, no se pisa.
      const q = db.from('dpis').update({ valid_until: nueva, issued_at: fechaBot(hoy) }).eq('id', d.id);
      const filas = requireResult(await (d.valid_until == null ? q.is('valid_until', null) : q.eq('valid_until', d.valid_until)).select('valid_until,issued_at'));
      if (!filas?.length) throw appError(409, 'Tu DPI acaba de cambiar. Vuelve a intentarlo.');
      res.json({ dpi: { valido_hasta: filas[0].valid_until, expedido: filas[0].issued_at } });
    } catch (e) { next(e); }
  });

  // ── Renovar el carnet de conducir ─────────────────────────────────────────
  router.post('/aire/carnet/renovar', async (req, res, next) => {
    try {
      const c = requireResult(await db.from('aire_carnets').select('numero,caduca').eq('discord_id', req.citizenId).limit(1))?.[0];
      if (!c) throw appError(404, 'Todavía no tienes carnet. Aprueba el examen para obtenerlo.');
      if (!renovable(c.caduca)) throw appError(409, 'Tu carnet tiene más de 2 años de validez. Podrás renovarlo más adelante.');
      const hoy = new Date();
      const filas = requireResult(await db.from('aire_carnets')
        .update({ expedido: hoy.toISOString().slice(0, 10), caduca: dentroDeAños(AÑOS_RENOVACION, hoy).toISOString().slice(0, 10) })
        .eq('discord_id', req.citizenId).eq('caduca', c.caduca).select('numero,clase,expedido,caduca'));
      if (!filas?.length) throw appError(409, 'Tu carnet acaba de cambiar. Vuelve a intentarlo.');
      res.json({ carnet: filas[0] });
    } catch (e) { next(e); }
  });
}
