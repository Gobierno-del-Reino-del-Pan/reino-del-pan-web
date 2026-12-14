/**
 * Aiяǝ · fase V (f): multas, puntos del carnet y panel de staff en el móvil.
 *
 * Ciudadano
 *   GET  /aire/multas                 Sus multas firmadas y los puntos del carnet.
 *   POST /aire/multas/:id/pagar       Pagar desde el banco (PIN o passkey). El dinero va al Gobierno.
 *
 * Staff (comprobado con los roles de Discord en cada petición)
 *   GET  /aire/staff                  Qué puede hacer y cuántas cosas tiene pendientes.
 *   GET  /aire/staff/multas           Multas propuestas / resueltas.
 *   POST /aire/staff/multas           Proponer (tramitadores, Policía y Guardia Panadera).
 *   POST /aire/staff/multas/:id/firmar    Firmar con la firma electrónica (staff y administración).
 *   POST /aire/staff/multas/:id/rechazar  Rechazar (staff y administración).
 *   GET  /aire/staff/denuncias        Denuncias de WhatUP.
 *   POST /aire/staff/denuncias/:id    Marcar como revisada o descartada.
 *
 * Nadie firma una multa que propuso (también lo impide la base de datos).
 * SQL en sql/031_multas.sql.
 */
import { rolTramitador, rolesDe } from './registroDiscord.js';
import { firmarContenido, firmasDe } from './firmaRoutes.js';

const DISCORD_ID = /^\d{15,22}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ROLES_ORDEN = {
  get policia() { return process.env.ROLE_POLICIA || '1559527104624722006'; },
  get guardia() { return process.env.ROLE_GUARDIA || '1559527104624722005'; },
};
export const CUERPOS = { policia: 'Policía', guardia: 'Guardia Panadera', tramitacion: 'Administración' };
const MAX_IMPORTE = 1000000;
const MAX_PUNTOS = 6;
const PROPUESTAS_DIA = 30;
const ERRORES = {
  MULTA_PROPIA: [403, 'No puedes resolver una multa que propusiste tú (ni una tuya).'],
  MULTA_RESUELTA: [409, 'Esa multa ya está resuelta.'],
  MULTA: [404, 'Esa multa no existe.'],
  FIRMA: [400, 'Falta la firma.'],
  SALDO_INSUFICIENTE: [409, 'No tienes saldo suficiente en el banco.'],
  SIN_CUENTA: [409, 'Aún no tienes cuenta en la economía del Estado.'],
  SIN_GOBIERNO: [503, 'La cuenta del Gobierno no está disponible ahora.'],
};
const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '') || null;

/** Qué puede hacer `id`: { rol, cuerpos, proponer, firmar, denuncias }. */
export async function permisosStaff(id) {
  const [rol, roles] = await Promise.all([rolTramitador(id), rolesDe(id).catch(() => null)]);
  const cuerpos = [];
  if (roles?.includes(ROLES_ORDEN.policia)) cuerpos.push('policia');
  if (roles?.includes(ROLES_ORDEN.guardia)) cuerpos.push('guardia');
  if (rol) cuerpos.push('tramitacion');
  const firmar = rol === 'admin' || rol === 'staff';
  return { rol, cuerpos, proponer: cuerpos.length > 0, firmar, denuncias: firmar };
}

export function montarMultas(router, ctx) {
  const { db, appError, requireResult, exigirCuenta, autorizar, personas } = ctx;
  const errorSql = error => {
    const k = Object.keys(ERRORES).find(x => String(error?.message || '').includes(x));
    return k ? appError(...ERRORES[k]) : error;
  };
  const vistaMulta = (m, gente, interno) => ({
    id: m.id, numero: m.numero, importe: Number(m.importe), puntos: m.puntos, motivo: m.motivo, lugar: m.lugar,
    cuerpo: m.cuerpo, cuerpoNombre: CUERPOS[m.cuerpo] || m.cuerpo, estado: m.estado, fecha: m.created_at,
    vence: m.vence, pagada: m.pagada_at, firmada: m.revisada_at && m.estado !== 'rechazada' ? m.revisada_at : null,
    firmante: m.firma ? { nombre: m.firma.nombre, cargo: m.firma.cargo, huella: m.firma.huella } : null,
    ...(interno ? {
      multado: gente.get(String(m.discord_id)) || { id: m.discord_id, usuario: null, avatar: null },
      propone: gente.get(String(m.propuesta_por)) || { id: m.propuesta_por, usuario: null, avatar: null },
      revisa: m.revisada_por ? gente.get(String(m.revisada_por)) || { id: m.revisada_por, usuario: null, avatar: null } : null,
      rechazo: m.rechazo,
    } : {}),
  });

  // ── Ciudadano ────────────────────────────────────────────────────────────
  router.get('/aire/multas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [multas, carnet, historial] = await Promise.all([
        db.from('aire_multas').select('*').eq('discord_id', id).in('estado', ['firmada', 'pagada', 'anulada'])
          .order('created_at', { ascending: false }).limit(50).then(requireResult),
        db.from('aire_carnets').select('numero,puntos,sin_puntos_at,caduca').eq('discord_id', id).limit(1).then(requireResult),
        db.from('aire_carnet_puntos').select('id,delta,puntos,motivo,created_at').eq('discord_id', id)
          .order('created_at', { ascending: false }).limit(20).then(requireResult),
      ]);
      const c = carnet?.[0];
      res.set('Cache-Control', 'private, no-store');
      res.json({
        multas: (multas || []).map(m => vistaMulta(m)),
        carnet: c ? { numero: c.numero, puntos: c.puntos, sinPuntos: !!c.sin_puntos_at, caduca: c.caduca } : null,
        historial: (historial || []).map(h => ({ id: h.id, delta: h.delta, puntos: h.puntos, motivo: h.motivo, fecha: h.created_at })),
      });
    } catch (e) { next(e); }
  });

  router.post('/aire/multas/:id/pagar', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'Esa multa no existe.');
      const cuenta = await exigirCuenta(req.citizenId);
      const m = requireResult(await db.from('aire_multas').select('estado').eq('id', req.params.id).eq('discord_id', req.citizenId).limit(1))?.[0];
      if (!m) throw appError(404, 'Esa multa no existe.');
      if (m.estado !== 'firmada') throw appError(...ERRORES.MULTA_RESUELTA);
      await autorizar(req, cuenta);
      const { data, error } = await db.rpc('aire_multa_pagar', { p_usuario: req.citizenId, p_multa: req.params.id });
      if (error) throw errorSql(error);
      res.json({ pagado: Number(data) });
    } catch (e) { next(e); }
  });

  // ── Staff ────────────────────────────────────────────────────────────────
  async function staff(req, que) {
    let p;
    try { p = await permisosStaff(req.citizenId); }
    catch (e) { throw appError(503, `No se pudo comprobar tu rol en Discord (${e.status || 'sin conexión'}).`); }
    if (que && !p[que]) throw appError(403, 'No tienes permiso para esto.');
    if (!que && !p.proponer && !p.firmar) throw appError(403, 'Esta sección es solo para el staff y los cuerpos de seguridad.');
    return p;
  }

  router.get('/aire/staff', async (req, res, next) => {
    try {
      const p = await permisosStaff(req.citizenId).catch(() => ({ rol: null, cuerpos: [], proponer: false, firmar: false, denuncias: false }));
      res.set('Cache-Control', 'private, no-store');
      if (!p.proponer && !p.firmar) return res.json({ ...p, pendientes: null });
      const [multas, denuncias, firmas] = await Promise.all([
        p.firmar ? db.from('aire_multas').select('id', { count: 'exact', head: true }).eq('estado', 'propuesta').neq('propuesta_por', req.citizenId) : { count: 0 },
        p.denuncias ? db.from('whatup_denuncias').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente') : { count: 0 },
        p.firmar ? firmasDe(db, req.citizenId) : [],
      ]);
      res.json({ ...p, firmas, pendientes: { multas: multas.count || 0, denuncias: denuncias.count || 0 } });
    } catch (e) { next(e); }
  });

  router.get('/aire/staff/multas', async (req, res, next) => {
    try {
      const p = await staff(req);
      const vista = String(req.query.vista || 'pendientes');
      let q = db.from('aire_multas').select('*').order('created_at', { ascending: false }).limit(60);
      if (vista === 'pendientes') q = q.eq('estado', 'propuesta');
      else if (vista !== 'todas') throw appError(400, 'Vista no válida.');
      // Quien solo propone ve las suyas; staff y administración, todas.
      if (!p.firmar) q = q.eq('propuesta_por', req.citizenId);
      const filas = requireResult(await q) || [];
      const gente = await personas(filas.flatMap(m => [m.discord_id, m.propuesta_por, m.revisada_por].filter(Boolean)));
      res.set('Cache-Control', 'private, no-store');
      res.json({ multas: filas.map(m => ({ ...vistaMulta(m, gente, true), mia: m.propuesta_por === req.citizenId })) });
    } catch (e) { next(e); }
  });

  router.post('/aire/staff/multas', async (req, res, next) => {
    try {
      const p = await staff(req, 'proponer');
      const b = req.body || {};
      const destino = String(b.destino || '');
      const importe = Number(b.importe), puntos = Number(b.puntos ?? 0);
      const motivo = texto(b.motivo, 300), lugar = texto(b.lugar, 100);
      const cuerpo = b.cuerpo ? String(b.cuerpo) : p.cuerpos[0];
      if (!DISCORD_ID.test(destino)) throw appError(400, 'Elige a quién multar.');
      if (destino === req.citizenId) throw appError(400, 'No puedes multarte a ti mismo.');
      if (!Number.isSafeInteger(importe) || importe < 1 || importe > MAX_IMPORTE) throw appError(400, `El importe tiene que estar entre 1 y ${MAX_IMPORTE.toLocaleString('es-ES')} Ᵽ.`);
      if (!Number.isInteger(puntos) || puntos < 0 || puntos > MAX_PUNTOS) throw appError(400, `Los puntos van de 0 a ${MAX_PUNTOS}.`);
      if (!motivo || motivo.length < 5) throw appError(400, 'Explica el motivo (5 caracteres o más).');
      if (!p.cuerpos.includes(cuerpo)) throw appError(403, 'No puedes multar en nombre de ese cuerpo.');
      const desde = new Date(Date.now() - 864e5).toISOString();
      const { count } = await db.from('aire_multas').select('id', { count: 'exact', head: true }).eq('propuesta_por', req.citizenId).gte('created_at', desde);
      if ((count || 0) >= PROPUESTAS_DIA) throw appError(429, `Como mucho ${PROPUESTAS_DIA} multas al día.`);
      const fila = requireResult(await db.from('aire_multas').insert({
        discord_id: destino, importe, puntos, motivo, lugar, propuesta_por: req.citizenId, cuerpo,
      }).select('id,numero').single());
      res.status(201).json(fila);
    } catch (e) { next(e); }
  });

  router.post('/aire/staff/multas/:id/firmar', async (req, res, next) => {
    try {
      await staff(req, 'firmar');
      if (!UUID.test(req.params.id)) throw appError(404, 'Esa multa no existe.');
      const m = requireResult(await db.from('aire_multas').select('*').eq('id', req.params.id).limit(1))?.[0];
      if (!m) throw appError(...ERRORES.MULTA);
      if (m.estado !== 'propuesta') throw appError(...ERRORES.MULTA_RESUELTA);
      if (m.propuesta_por === req.citizenId || m.discord_id === req.citizenId) throw appError(...ERRORES.MULTA_PROPIA);
      const firma = await firmarContenido(db, req.citizenId, {
        firmaId: req.body?.firma_id ?? null, pin: req.body?.pin,
        contenido: {
          version: 1, tipo: 'multa', numero: m.numero, multado: m.discord_id, importe: Number(m.importe), puntos: m.puntos,
          motivo: m.motivo, lugar: m.lugar, cuerpo: m.cuerpo, propuesta_por: m.propuesta_por, propuesta_at: m.created_at,
          firmante: req.citizenId, firmada_at: new Date().toISOString(),
        },
      });
      const { error } = await db.rpc('aire_multa_resolver', { p_multa: m.id, p_revisor: req.citizenId, p_firmar: true, p_firma: firma, p_rechazo: null });
      if (error) throw errorSql(error);
      res.json({ ok: true, numero: m.numero });
    } catch (e) { next(e); }
  });

  router.post('/aire/staff/multas/:id/rechazar', async (req, res, next) => {
    try {
      await staff(req, 'firmar');
      if (!UUID.test(req.params.id)) throw appError(404, 'Esa multa no existe.');
      const { error } = await db.rpc('aire_multa_resolver', {
        p_multa: req.params.id, p_revisor: req.citizenId, p_firmar: false, p_firma: null, p_rechazo: texto(req.body?.motivo, 300),
      });
      if (error) throw errorSql(error);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.get('/aire/staff/denuncias', async (req, res, next) => {
    try {
      await staff(req, 'denuncias');
      const vista = String(req.query.vista || 'pendientes');
      let q = db.from('whatup_denuncias').select('*').order('created_at', { ascending: false }).limit(60);
      if (vista === 'pendientes') q = q.eq('estado', 'pendiente');
      const filas = requireResult(await q) || [];
      const gente = await personas(filas.flatMap(d => [d.denunciante, d.denunciado, d.revisada_por].filter(Boolean)));
      const p = id => gente.get(String(id)) || { id, usuario: null, avatar: null };
      res.set('Cache-Control', 'private, no-store');
      res.json({
        denuncias: filas.map(d => ({
          id: d.id, motivo: d.motivo, texto: d.texto, estado: d.estado, fecha: d.created_at, conMensaje: !!d.mensaje,
          denunciante: p(d.denunciante), denunciado: p(d.denunciado), revisa: d.revisada_por ? p(d.revisada_por) : null, revisada: d.revisada_at,
        })),
      });
    } catch (e) { next(e); }
  });

  router.post('/aire/staff/denuncias/:id', async (req, res, next) => {
    try {
      await staff(req, 'denuncias');
      const id = Number(req.params.id);
      const estado = String(req.body?.estado || '');
      if (!Number.isSafeInteger(id) || id < 1) throw appError(404, 'Esa denuncia no existe.');
      if (!['revisada', 'descartada'].includes(estado)) throw appError(400, 'Estado no válido.');
      const filas = requireResult(await db.from('whatup_denuncias').update({ estado, revisada_por: req.citizenId, revisada_at: new Date().toISOString() })
        .eq('id', id).eq('estado', 'pendiente').select('id'));
      if (!filas?.length) throw appError(409, 'Esa denuncia ya está revisada.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}
