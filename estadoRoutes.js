/**
 * Carpeta Ciudadana: lo que el Estado sabe de ti y lo que puedes hacer.
 *
 * Se monta dentro del router de /api/citizen (ya exige sesión y DPI
 * verificado), así que aquí req.citizenId es siempre un ciudadano válido.
 *
 * Bandeja · Historial · Antecedentes y certificado de buena conducta ·
 * Trámites con número de expediente · Hacienda · Registro de accesos ·
 * Descarga de mis datos · Suscripciones push de la PWA.
 */
import { randomBytes } from 'node:crypto';
import { clavePublicaPush, pushDisponible } from './push.js';
import { esCsvNotificacion, montarNotificacionesCiudadano, verificarNotificacion } from './firmaRoutes.js';

const DISCORD_ID = /^\d{15,22}$/;

// Tipos de casos del bot de moderación que cuentan como antecedente.
export const TIPOS_SANCION = {
  advertencia_manual: 'Advertencia',
  silencio_manual: 'Silencio',
  timeout_externo: 'Aislamiento temporal',
  mencion_masiva: 'Mención masiva',
  enlace_invitacion: 'Enlace de invitación no permitido',
  palabra_prohibida: 'Lenguaje prohibido',
  spam: 'Spam',
  nsfw_bot: 'Contenido inapropiado',
  expulsion: 'Expulsión',
  baneo: 'Expulsión definitiva',
  baneo_externo: 'Expulsión definitiva',
};

export const TIPOS_TRAMITE = {
  cambio_datos: 'Cambio de datos personales',
  cambio_region: 'Cambio de región',
  matrimonio: 'Solicitud de matrimonio',
  adopcion: 'Solicitud de adopción',
  denuncia: 'Denuncia a la CPNP',
  reclamacion: 'Reclamación',
  afiliacion: 'Afiliación a un partido',
  baja_partido: 'Baja de un partido',
  candidatura: 'Presentar candidatura',
  borrado_datos: 'Supresión de mis datos',
  otro: 'Otra solicitud',
};
const MAX_TRAMITES_ABIERTOS = 5;

/** "12/02/2028" (formato del bot) o ISO → Date | null */
export function fechaDpi(texto) {
  if (!texto) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texto).trim());
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Descripción breve y no identificable del dispositivo. */
export function dispositivo(ua = '') {
  const s = String(ua);
  const so = /iPhone|iPad|iPod/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : 'otro sistema';
  const nav = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox'
    : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'navegador';
  const app = /\(display-mode: standalone\)|standalone/i.test(s) ? ' (app)' : '';
  return `${nav} en ${so}${app}`;
}

export function montarEstado(router, { supabaseAdmin: db, guildId, appError, requireResult }) {
  const guild = guildId ? String(guildId) : null;

  async function registrarAcceso(req, accion, { cadaMinutos = 0 } = {}) {
    try {
      if (cadaMinutos) {
        const desde = new Date(Date.now() - cadaMinutos * 60_000).toISOString();
        const { data } = await db.from('carpeta_accesos').select('id')
          .eq('discord_id', req.citizenId).eq('accion', accion).gte('created_at', desde).limit(1);
        if (data?.length) return;
      }
      const modo = req.get('x-app-mode') === 'standalone' ? ' (app)' : '';
      await db.from('carpeta_accesos').insert({
        discord_id: req.citizenId, accion,
        dispositivo: dispositivo(req.get('user-agent')) + modo,
        pais: String(req.get('x-vercel-ip-country') || '').slice(0, 2) || null,
      });
    } catch (e) { console.error('[accesos]', e?.message); }
  }

  async function datosDpi(id) {
    const v = requireResult(await db.from('verificados').select('dpi,verified_at').eq('discord_id', id).limit(1))?.[0];
    if (!v?.dpi) return { verificado: null, dpi: null };
    const d = requireResult(await db.from('dpis')
      .select('dpi_number,nombre,apellidos,region,issued_at,valid_until,created_at').eq('dpi_number', v.dpi).limit(1))?.[0];
    return { verificado: v, dpi: d || null };
  }

  async function sanciones(id) {
    if (!/^\d+$/.test(id)) return [];
    const filas = requireResult(await db.from('casos_auditoria')
      .select('numero_caso,tipo,motivo,creado_en').eq('usuario_id', id)
      .in('tipo', Object.keys(TIPOS_SANCION)).order('creado_en', { ascending: false }).limit(100));
    return (filas || []).map(f => ({
      numero: f.numero_caso, tipo: f.tipo, nombre: TIPOS_SANCION[f.tipo] || f.tipo,
      motivo: f.motivo ? String(f.motivo).slice(0, 300) : null, fecha: f.creado_en,
    }));
  }

  async function notificacionesVisibles(id, limite = 50) {
    const filas = requireResult(await db.from('carpeta_notificaciones')
      .select('id,discord_id,tipo,titulo,cuerpo,enlace,created_at')
      .or(`discord_id.eq.${id},discord_id.is.null`).order('created_at', { ascending: false }).limit(limite)) || [];
    const ids = filas.map(f => f.id);
    const leidas = ids.length ? requireResult(await db.from('carpeta_notificaciones_leidas')
      .select('notificacion_id').eq('discord_id', id).in('notificacion_id', ids)) : [];
    const set = new Set((leidas || []).map(l => l.notificacion_id));
    return filas.map(f => ({ id: f.id, tipo: f.tipo, titulo: f.titulo, cuerpo: f.cuerpo, enlace: f.enlace,
      general: f.discord_id == null, fecha: f.created_at, leida: set.has(f.id) }));
  }

  // ── Resumen de lo pendiente (cabecera y Bandeja) ──────────────────────────
  router.get('/resumen', async (req, res, next) => {
    try {
      const id = req.citizenId;
      let procesosQ = db.from('electa_procesos_electorales').select('id,titulo,tipo,region_id,fecha_fin')
        .eq('estado', 'abierto').order('fecha_fin', { ascending: true }).limit(10);
      if (guild) procesosQ = procesosQ.eq('guild_id', guild);
      const [procesos, { dpi }, lista, notis, tramites] = await Promise.all([
        procesosQ.then(requireResult),
        datosDpi(id),
        sanciones(id),
        notificacionesVisibles(id, 50),
        db.from('carpeta_tramites').select('id', { count: 'exact', head: true }).eq('discord_id', id)
          .in('estado', ['recibido', 'en_revision']),
      ]);
      const ids = (procesos || []).map(p => p.id);
      const votos = ids.length ? requireResult(await db.from('electa_votos').select('proceso_id')
        .eq('voter_id', id).in('proceso_id', ids)) : [];
      const votados = new Set((votos || []).map(v => v.proceso_id));
      const caduca = fechaDpi(dpi?.valid_until);
      const hace12m = Date.now() - 365 * 864e5;
      void registrarAcceso(req, 'Apertura de la carpeta', { cadaMinutos: 30 });
      res.json({
        votaciones: (procesos || []).map(p => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, region: p.region_id,
          fecha_fin: p.fecha_fin, votado: votados.has(p.id) })),
        dpi: dpi ? { valido_hasta: caduca ? caduca.toISOString() : null,
          dias: caduca ? Math.ceil((caduca.getTime() - Date.now()) / 864e5) : null } : null,
        sanciones: { total: lista.length, ultimoAno: lista.filter(s => new Date(s.fecha).getTime() > hace12m).length },
        noLeidas: notis.filter(n => !n.leida).length,
        tramitesAbiertos: tramites.count || 0,
        push: pushDisponible(),
      });
    } catch (e) { next(e); }
  });

  // ── Bandeja de notificaciones ─────────────────────────────────────────────
  router.get('/bandeja', async (req, res, next) => {
    try { res.json({ notificaciones: await notificacionesVisibles(req.citizenId, 60) }); }
    catch (e) { next(e); }
  });
  router.post('/bandeja/leer', async (req, res, next) => {
    try {
      const pedidas = Array.isArray(req.body?.ids) ? req.body.ids.filter(Number.isSafeInteger).slice(0, 100) : null;
      const visibles = await notificacionesVisibles(req.citizenId, 100);
      const ids = visibles.filter(n => !n.leida && (!pedidas || pedidas.includes(n.id))).map(n => n.id);
      if (ids.length) requireResult(await db.from('carpeta_notificaciones_leidas')
        .upsert(ids.map(nid => ({ notificacion_id: nid, discord_id: req.citizenId })), { ignoreDuplicates: true }));
      res.json({ ok: true, marcadas: ids.length });
    } catch (e) { next(e); }
  });

  // ── Historial del ciudadano ───────────────────────────────────────────────
  router.get('/historial', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const columnasPartido = 'siglas,nombre,color_hex,logo_url,lider_id,afiliaciones,activo';
      let liderQ = db.from('electa_partidos').select(columnasPartido).eq('lider_id', id);
      let afiliadoQ = db.from('electa_partidos').select(columnasPartido).contains('afiliaciones', [{ user_id: id }]);
      let parlQ = db.from('electa_miembros_parlamento').select('partido_siglas,rol,activo,desde,hasta')
        .eq('discord_user_id', id).order('desde', { ascending: false }).limit(20);
      if (guild) { liderQ = liderQ.eq('guild_id', guild); afiliadoQ = afiliadoQ.eq('guild_id', guild); parlQ = parlQ.eq('guild_id', guild); }
      const [{ verificado, dpi }, comoLider, comoAfiliado, parlamento, candidaturas, insignias, ministro, personal] = await Promise.all([
        datosDpi(id),
        liderQ.then(requireResult),
        afiliadoQ.then(requireResult),
        parlQ.then(requireResult),
        db.from('electa_candidaturas').select('siglas,lema,validado,votos_totales,timestamp,proceso_id')
          .or(`candidato_user_id.eq.${id},vicepresidente_user_id.eq.${id}`).limit(20).then(requireResult),
        db.from('user_badges').select('awarded_at,badge_id').eq('user_id', id).limit(50).then(requireResult),
        db.from('ministros').select('created_at').eq('id_discord', id).limit(1).then(requireResult),
        db.from('personal').select('rango,created_at').eq('user_id', id).limit(1).then(requireResult),
      ]);
      const procIds = [...new Set((candidaturas || []).map(c => c.proceso_id).filter(Boolean))];
      const procs = procIds.length ? requireResult(await db.from('electa_procesos_electorales')
        .select('id,titulo').in('id', procIds)) : [];
      const tituloProc = new Map((procs || []).map(p => [p.id, p.titulo]));
      const badgeIds = [...new Set((insignias || []).map(i => i.badge_id).filter(Boolean))];
      const badges = badgeIds.length ? requireResult(await db.from('badges').select('id,name,description,emoji').in('id', badgeIds)) : [];
      const badgePorId = new Map((badges || []).map(b => [b.id, b]));
      const partidos = [...new Map([...(comoLider || []), ...(comoAfiliado || [])].map(p => [p.siglas, p])).values()];
      const cargos = [];
      if (ministro?.length) cargos.push({ cargo: 'Ministro del Gobierno', desde: ministro[0].created_at });
      if (personal?.length) cargos.push({ cargo: `Personal del Estado · rango ${personal[0].rango}`, desde: personal[0].created_at });
      for (const p of parlamento || []) cargos.push({ cargo: `${p.rol || 'Miembro'} del Parlamento (${p.partido_siglas || 'independiente'})`,
        desde: p.desde, hasta: p.activo ? null : p.hasta });
      res.json({
        alta: verificado?.verified_at || dpi?.created_at || null,
        dpi_emitido: fechaDpi(dpi?.issued_at)?.toISOString() || null,
        partidos: partidos.filter(p => p.activo !== false).map(p => {
          const af = (Array.isArray(p.afiliaciones) ? p.afiliaciones : []).find(a => String(a?.user_id) === id);
          return { siglas: p.siglas, nombre: p.nombre, color: p.color_hex, logo: p.logo_url,
            lider: String(p.lider_id) === id, desde: af?.joined_at || null };
        }),
        cargos,
        candidaturas: (candidaturas || []).map(c => ({ siglas: c.siglas, lema: c.lema, validada: c.validado,
          votos: c.votos_totales, fecha: c.timestamp, proceso: tituloProc.get(c.proceso_id) || null })),
        condecoraciones: (insignias || []).map(i => { const b = badgePorId.get(i.badge_id);
          return { nombre: b?.name, descripcion: b?.description, emoji: b?.emoji, fecha: i.awarded_at }; }).filter(i => i.nombre),
      });
    } catch (e) { next(e); }
  });

  // ── Antecedentes y certificado de buena conducta ──────────────────────────
  router.get('/antecedentes', async (req, res, next) => {
    try {
      const [lista, emitidos] = await Promise.all([
        sanciones(req.citizenId),
        db.from('carpeta_certificados').select('codigo,tipo,datos,emitido_at,caduca_at')
          .eq('discord_id', req.citizenId).order('emitido_at', { ascending: false }).limit(10).then(requireResult),
      ]);
      res.json({ sanciones: lista, certificados: (emitidos || []).map(c => ({ codigo: c.codigo, tipo: c.tipo,
        resultado: c.datos?.resultado, emitido: c.emitido_at, caduca: c.caduca_at })) });
    } catch (e) { next(e); }
  });

  router.post('/certificados/buena-conducta', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const hoy = new Date(Date.now() - 864e5).toISOString();
      const reciente = requireResult(await db.from('carpeta_certificados').select('codigo')
        .eq('discord_id', id).eq('tipo', 'buena_conducta').gte('emitido_at', hoy).limit(3));
      if ((reciente || []).length >= 3) throw appError(429, 'Ya has emitido 3 certificados hoy. Usa uno de los anteriores.');
      const [{ dpi }, lista] = await Promise.all([datosDpi(id), sanciones(id)]);
      if (!dpi) throw appError(403, 'Necesitas un DPI vigente.');
      const hace12m = Date.now() - 365 * 864e5;
      const recientes = lista.filter(s => new Date(s.fecha).getTime() > hace12m);
      const codigo = randomBytes(6).toString('hex').toUpperCase().match(/.{4}/g).join('-');
      const datos = {
        nombre: `${dpi.nombre} ${dpi.apellidos}`.trim(), dpi: dpi.dpi_number, region: dpi.region,
        resultado: recientes.length ? 'con_anotaciones' : 'sin_antecedentes',
        anotaciones: recientes.length, periodo_meses: 12,
      };
      requireResult(await db.from('carpeta_certificados').insert({ codigo, discord_id: id, tipo: 'buena_conducta', datos }));
      void registrarAcceso(req, 'Emisión de certificado de buena conducta');
      res.status(201).json({ codigo, ...datos });
    } catch (e) { next(e); }
  });

  // ── Trámites con número de expediente ─────────────────────────────────────
  router.get('/tramites', async (req, res, next) => {
    try {
      const filas = requireResult(await db.from('carpeta_tramites')
        .select('id,numero,tipo,asunto,detalle,datos,estado,respuesta,created_at,updated_at')
        .eq('discord_id', req.citizenId).order('created_at', { ascending: false }).limit(50)) || [];
      const ids = filas.map(f => f.id);
      const notis = ids.length ? requireResult(await db.from('notificaciones_oficiales').select('csv,titulo,emitida_at,tramite_id')
        .eq('discord_id', req.citizenId).in('tramite_id', ids)) : [];
      res.json({ tipos: TIPOS_TRAMITE, tramites: filas.map(({ id, ...f }) => ({ ...f,
        notificaciones: (notis || []).filter(x => x.tramite_id === id).map(({ tramite_id, ...x }) => x) })) });
    } catch (e) { next(e); }
  });

  router.post('/tramites', async (req, res, next) => {
    try {
      const { tipo, asunto, detalle = '', datos = {} } = req.body || {};
      if (!Object.hasOwn(TIPOS_TRAMITE, tipo)) throw appError(400, 'Tipo de trámite no válido.');
      const a = typeof asunto === 'string' ? asunto.trim() : '';
      const d = typeof detalle === 'string' ? detalle.trim() : '';
      if (a.length < 3 || a.length > 120) throw appError(400, 'El asunto debe tener entre 3 y 120 caracteres.');
      if (d.length > 2000) throw appError(400, 'La descripción admite como mucho 2000 caracteres.');
      if (['denuncia', 'reclamacion'].includes(tipo) && d.length < 20) throw appError(400, 'Explica lo ocurrido con al menos 20 caracteres.');
      // Solo se guardan datos auxiliares conocidos (IDs y textos cortos).
      const limpio = {};
      if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
        for (const [k, v] of Object.entries(datos)) {
          if (!['persona_id', 'partido', 'region', 'campo', 'valor_nuevo'].includes(k)) continue;
          const s = String(v ?? '').trim().slice(0, 120);
          if (!s) continue;
          if (k === 'persona_id' && !DISCORD_ID.test(s)) throw appError(400, 'El ID de Discord de la otra persona no es válido.');
          limpio[k] = s;
        }
      }
      if (['matrimonio', 'adopcion'].includes(tipo) && !limpio.persona_id)
        throw appError(400, 'Indica el ID de Discord de la otra persona.');
      if (['afiliacion', 'baja_partido'].includes(tipo) && !limpio.partido) throw appError(400, 'Elige el partido.');
      const { count } = await db.from('carpeta_tramites').select('id', { count: 'exact', head: true })
        .eq('discord_id', req.citizenId).in('estado', ['recibido', 'en_revision']);
      if ((count || 0) >= MAX_TRAMITES_ABIERTOS) throw appError(429, `Tienes ${count} trámites abiertos. Espera a que se resuelva alguno.`);
      const fila = requireResult(await db.from('carpeta_tramites')
        .insert({ discord_id: req.citizenId, tipo, asunto: a, detalle: d, datos: limpio })
        .select('numero,tipo,asunto,detalle,datos,estado,respuesta,created_at,updated_at').single());
      res.status(201).json({ tramite: fila });
    } catch (e) { next(e); }
  });

  router.post('/tramites/:numero/cancelar', async (req, res, next) => {
    try {
      const numero = String(req.params.numero || '');
      if (!/^EXP-\d{4}-\d{6}$/.test(numero)) throw appError(400, 'Expediente no válido.');
      const filas = requireResult(await db.from('carpeta_tramites')
        .update({ estado: 'cancelado', updated_at: new Date().toISOString() })
        .eq('discord_id', req.citizenId).eq('numero', numero).eq('estado', 'recibido').select('numero'));
      if (!filas?.length) throw appError(409, 'Solo puedes cancelar trámites que aún no se están revisando.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.get('/partidos', async (req, res, next) => {
    try {
      let q = db.from('electa_partidos').select('siglas,nombre,color_hex').eq('activo', true).order('nombre');
      if (guild) q = q.eq('guild_id', guild);
      res.json({ partidos: (requireResult(await q) || []).map(p => ({ siglas: p.siglas, nombre: p.nombre, color: p.color_hex })) });
    } catch (e) { next(e); }
  });

  // ── Hacienda: movimientos de Panedas ──────────────────────────────────────
  async function movimientos(id, limite = 80) {
    const [apuestas, pokemon, envios, recibos] = await Promise.all([
      db.from('betpan_ledger').select('delta,reason,created_at').eq('user_id', id)
        .order('created_at', { ascending: false }).limit(limite).then(requireResult),
      db.from('pokemon_panedas_ledger').select('amount,reason,created_at').eq('discord_id', id)
        .order('created_at', { ascending: false }).limit(limite).then(requireResult),
      db.from('caixapan_transactions').select('amount,kind,created_at,recipient_id').eq('sender_id', id)
        .order('created_at', { ascending: false }).limit(limite).then(requireResult),
      db.from('caixapan_transactions').select('amount,kind,created_at,sender_id').eq('recipient_id', id)
        .order('created_at', { ascending: false }).limit(limite).then(requireResult),
    ]);
    const motivo = r => {
      const s = String(r || '');
      const m = /^betpan:([a-z_]+):([a-z_]+)/.exec(s);
      const JUEGOS = { roulette: 'ruleta', slots: 'tragaperras', blackjack: 'blackjack', deportes: 'apuestas deportivas' };
      if (m) return `BetPan · ${JUEGOS[m[1]] || m[1].replace(/_/g, ' ')} · ${m[2].replace(/_/g, ' ')}`;
      return s.slice(0, 140) || 'Movimiento';
    };
    const lista = [
      ...(apuestas || []).map(m => ({ fecha: m.created_at, importe: Number(m.delta) || 0, concepto: motivo(m.reason), origen: 'BetPan' })),
      ...(pokemon || []).map(m => ({ fecha: m.created_at, importe: Number(m.amount) || 0, concepto: motivo(m.reason), origen: 'Pokémon' })),
      ...(envios || []).map(m => ({ fecha: m.created_at, importe: -Math.abs(Number(m.amount) || 0),
        concepto: m.kind === 'nfc_payment' ? 'Pago con CaixaPan' : 'Transferencia enviada', origen: 'CaixaPan' })),
      ...(recibos || []).map(m => ({ fecha: m.created_at, importe: Math.abs(Number(m.amount) || 0),
        concepto: m.kind === 'nfc_payment' ? 'Cobro con CaixaPan' : 'Transferencia recibida', origen: 'CaixaPan' })),
    ].filter(m => m.importe !== 0);
    lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return lista.slice(0, limite);
  }
  router.get('/hacienda', async (req, res, next) => {
    try {
      const lista = await movimientos(req.citizenId);
      const hace30 = Date.now() - 30 * 864e5;
      const mes = lista.filter(m => new Date(m.fecha).getTime() > hace30);
      res.json({
        movimientos: lista,
        mes: { ingresos: mes.filter(m => m.importe > 0).reduce((a, m) => a + m.importe, 0),
          gastos: mes.filter(m => m.importe < 0).reduce((a, m) => a - m.importe, 0) },
      });
    } catch (e) { next(e); }
  });

  // ── Transparencia: accesos y descarga de mis datos ────────────────────────
  router.get('/accesos', async (req, res, next) => {
    try {
      const filas = requireResult(await db.from('carpeta_accesos').select('accion,dispositivo,pais,created_at')
        .eq('discord_id', req.citizenId).order('created_at', { ascending: false }).limit(40));
      res.json({ accesos: filas || [] });
    } catch (e) { next(e); }
  });

  router.get('/mis-datos', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const uno = async q => requireResult(await q)?.[0] || null;
      const [{ verificado, dpi }, usuario, nivel, economia, tramites, accesos, lista, certificados, capturas, hacienda] = await Promise.all([
        datosDpi(id),
        uno(db.from('usuarios').select('username,avatar_url,insta,tiktok,x_twitter,cantante_favorito,pokemon_favorito,animal_favorito,equipo_futbol,puntos_elo,carpeta_tema,updated_at').eq('discord_id', id).limit(1)),
        uno(db.from('user_levels').select('level,xp,total_xp').eq('user_id', id).limit(1)),
        uno(db.from('users_economy').select('cash,bank').eq('id', id).limit(1)),
        db.from('carpeta_tramites').select('numero,tipo,asunto,detalle,estado,respuesta,created_at').eq('discord_id', id).then(requireResult),
        db.from('carpeta_accesos').select('accion,dispositivo,pais,created_at').eq('discord_id', id).limit(500).then(requireResult),
        sanciones(id),
        db.from('carpeta_certificados').select('codigo,tipo,datos,emitido_at').eq('discord_id', id).then(requireResult),
        db.from('capturas').select('pokemon_id,pokemon_name,level,is_shiny,ball_used').eq('discord_id', id).limit(1000).then(requireResult),
        movimientos(id, 500),
      ]);
      const dpiCompleto = dpi ? requireResult(await db.from('dpis')
        .select('dpi_number,nombre,apellidos,genero,fecha_nac,region,issued_at,valid_until').eq('dpi_number', dpi.dpi_number).limit(1))?.[0] : null;
      void registrarAcceso(req, 'Descarga de todos mis datos');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="mis-datos-estado-paniense.json"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(JSON.stringify({
        generado: new Date().toISOString(),
        aviso: 'Copia de los datos que el Estado Paniense guarda sobre ti. Es ficticio y sin validez legal.',
        discord_id: id, verificacion: verificado, dpi: dpiCompleto, perfil: usuario, nivel, economia,
        movimientos: hacienda, antecedentes: lista, certificados, tramites, accesos, capturas,
      }, null, 2));
    } catch (e) { next(e); }
  });

  // Notificaciones oficiales firmadas (PDF) del ciudadano.
  montarNotificacionesCiudadano(router, { supabaseAdmin: db, registrarAcceso });

  // ── Notificaciones push (PWA) ─────────────────────────────────────────────
  router.get('/push/clave', (req, res) => res.json({ clave: clavePublicaPush() }));
  router.post('/push/suscripcion', async (req, res, next) => {
    try {
      const { endpoint, keys } = req.body || {};
      let url;
      try { url = new URL(String(endpoint || '')); } catch { throw appError(400, 'Suscripción no válida.'); }
      if (url.protocol !== 'https:' || String(endpoint).length > 800) throw appError(400, 'Suscripción no válida.');
      const p256dh = String(keys?.p256dh || ''), auth = String(keys?.auth || '');
      if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{10,60}$/.test(auth)) throw appError(400, 'Claves de suscripción no válidas.');
      const { count } = await db.from('push_suscripciones').select('endpoint', { count: 'exact', head: true }).eq('discord_id', req.citizenId);
      if ((count || 0) >= 10) {
        // Limpia la más antigua para no acumular dispositivos viejos.
        const viejas = requireResult(await db.from('push_suscripciones').select('endpoint').eq('discord_id', req.citizenId)
          .order('created_at', { ascending: true }).limit(1));
        if (viejas?.length) await db.from('push_suscripciones').delete().eq('endpoint', viejas[0].endpoint);
      }
      requireResult(await db.from('push_suscripciones').upsert({
        endpoint: String(endpoint), discord_id: req.citizenId, p256dh, auth, dispositivo: dispositivo(req.get('user-agent')),
      }));
      res.status(201).json({ ok: true });
    } catch (e) { next(e); }
  });
  router.delete('/push/suscripcion', async (req, res, next) => {
    try {
      const endpoint = String(req.body?.endpoint || '');
      if (endpoint) requireResult(await db.from('push_suscripciones').delete().eq('endpoint', endpoint).eq('discord_id', req.citizenId));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}

/** Verificación pública de certificados (sin sesión): /api/verificar/:codigo */
export function verificarCertificado(db) {
  return async (req, res) => {
    const codigo = String(req.params.codigo || '').toUpperCase();
    res.setHeader('Cache-Control', 'no-store');
    if (esCsvNotificacion(codigo)) {
      try {
        const n = await verificarNotificacion(db, codigo);
        return n ? res.json({ notificacion: n }) : res.status(404).json({ error: 'No existe ninguna notificación con ese código.' });
      } catch { return res.status(500).json({ error: 'No se pudo comprobar ahora mismo.' }); }
    }
    if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(codigo)) return res.status(400).json({ error: 'Código no válido.' });
    const { data, error } = await db.from('carpeta_certificados').select('tipo,datos,emitido_at,caduca_at').eq('codigo', codigo).maybeSingle();
    if (error) return res.status(500).json({ error: 'No se pudo comprobar ahora mismo.' });
    if (!data) return res.status(404).json({ error: 'No existe ningún certificado con ese código.' });
    const d = data.datos || {};
    // Solo lo imprescindible para comprobar el papel: nombre, DPI parcial y resultado.
    const dpi = String(d.dpi || '');
    res.json({ certificado: {
      tipo: data.tipo, nombre: d.nombre, dpi: dpi ? `${'•'.repeat(Math.max(0, dpi.length - 4))}${dpi.slice(-4)}` : null,
      region: d.region || null, resultado: d.resultado, anotaciones: d.anotaciones ?? 0, periodo_meses: d.periodo_meses ?? 12,
      emitido: data.emitido_at, caduca: data.caduca_at, vigente: new Date(data.caduca_at).getTime() > Date.now(),
    } });
  };
}
