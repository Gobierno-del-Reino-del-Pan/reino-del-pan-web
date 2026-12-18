/**
 * Aiяǝ · fase IV: partidos y Registro Civil sin pasar por la administración.
 *
 *   GET  /aire/partidos                    Partidos activos (con logo) y el mío.
 *   POST /aire/partidos/afiliarme {siglas} Alta inmediata (reglas de Electoral.py).
 *   POST /aire/partidos/baja               Baja inmediata (el líder no puede).
 *
 *   GET  /aire/civil                        Mi matrimonio y propuestas.
 *   GET  /aire/civil/personas?q=            Buscar a alguien con DPI verificado.
 *   POST /aire/civil/proponer {tipo,para,mensaje}
 *   POST /aire/civil/propuestas/:id/(aceptar|rechazar|cancelar)
 *   POST /aire/civil/divorcio {confirmar:true}
 *
 * El rol de Discord del partido se pone (o se quita) en el momento; si Discord
 * falla, el bot lo corrige en su sincronización (cada 5 min).
 * Las actas se guardan igual que las del bot (AEAT.py) y su certificado se
 * notifica a las dos personas.
 */
import { randomBytes } from 'node:crypto';
import { notificar } from './push.js';
import { buscarPersonas } from './buscarPersonas.js';
import { fotosDe } from './fotos.js';
import { discord } from './registroDiscord.js';

const DISCORD_ID = /^\d{15,22}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AVATAR_DEFECTO = 'https://cdn.discordapp.com/embed/avatars/0.png';
const MAX_PROPUESTAS = 5;
const TIPO = { matrimonio: 'matrimonio', adopcion: 'adopción' };

/** Igual que numero_asiento() del bot: RC-MAT-20261214-1A2B3C4D5E */
export const numeroAsiento = tipo =>
  `RC-${tipo.slice(0, 3).toUpperCase()}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(5).toString('hex').toUpperCase()}`;

/** Solo los hosts que acepta el bot para los logos. */
export function logoSeguro(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'https:') return null;
    const ok = u.hostname.endsWith('.supabase.co') ? u.pathname.startsWith('/storage/v1/')
      : ['cdn.discordapp.com', 'media.discordapp.net', 'i.imgur.com'].includes(u.hostname);
    return ok ? u.toString() : null;
  } catch { return null; }
}
const color = c => { const v = String(c || '').replace(/^#/, '').toUpperCase(); return /^[0-9A-F]{6}$/.test(v) ? `#${v}` : '#5865F2'; };

/** IDs de afiliados (incluye al líder), como _afiliados_ids() del bot. */
export function afiliados(p) {
  const ids = new Set((Array.isArray(p.afiliaciones) ? p.afiliaciones : []).map(a => String(a?.user_id || '')).filter(id => DISCORD_ID.test(id)));
  if (DISCORD_ID.test(String(p.lider_id || ''))) ids.add(String(p.lider_id));
  return ids;
}

const ERRORES = {
  YA_AFILIADO: [409, s => `Ya estás en ${s}. Date de baja antes de afiliarte a otro partido.`],
  NO_EXISTE: [404, () => 'No existe o ya no está disponible.'],
  SIN_PARTIDO: [409, () => 'No estás afiliado a ningún partido.'],
  ES_LIDER: [409, s => `Lideras ${s}: transfiere el liderazgo o disuelve el partido desde Discord antes de salir.`],
  YA_RESUELTA: [409, () => 'Esta propuesta ya está resuelta.'],
  YA_CASADO: [409, () => 'Alguna de las dos personas ya está casada.'],
  YA_ADOPTADO: [409, () => 'Esa adopción ya consta en el Registro.'],
  SIN_MATRIMONIO: [409, () => 'No consta ningún matrimonio vigente a tu nombre.'],
  VARIOS: [409, () => 'Constan varios matrimonios a tu nombre: tiene que revisarlo la administración.'],
  CAMBIADO: [409, () => 'Tu matrimonio acaba de cambiar. Vuelve a intentarlo.'],
};

export function montarAireCivil(router, { supabaseAdmin: db, guildId, appError, requireResult }) {
  const guild = String(guildId || process.env.GUILD_ID || '');

  async function rpc(nombre, args) {
    const { data, error } = await db.rpc(nombre, args);
    if (error) {
      const [codigo, extra] = String(error.message || '').split(':');
      const e = ERRORES[codigo];
      if (e) throw appError(e[0], e[1](extra));
      throw error;
    }
    return data;
  }

  /** Nombre y DPI vinculados (lo mismo que _identidad_por_id del bot). */
  async function identidad(id) {
    const v = requireResult(await db.from('verificados').select('dpi,discord_username').eq('discord_id', id).limit(1))?.[0];
    if (!v?.dpi) return null;
    const d = requireResult(await db.from('dpis').select('dpi_number,nombre,apellidos,region').eq('dpi_number', v.dpi).limit(1))?.[0];
    if (!d) return null;
    return { id, dpi: String(d.dpi_number), nombre: `${d.nombre || ''} ${d.apellidos || ''}`.trim() || v.discord_username || 'Sin nombre',
      region: d.region || 'No registrada', usuario: v.discord_username || null };
  }

  /** Las tablas matrimonios e hijos exigen fila en usuarios (el bot la crea igual). */
  async function asegurarUsuario(p) {
    await db.from('usuarios').upsert({ discord_id: p.id, username: p.usuario || `usuario${p.id.slice(-4)}`, avatar_url: AVATAR_DEFECTO },
      { onConflict: 'discord_id', ignoreDuplicates: true });
  }

  async function nombresDe(ids) {
    const lista = [...new Set(ids.filter(Boolean).map(String))];
    if (!lista.length) return new Map();
    const [usuarios, ver] = await Promise.all([
      db.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', lista).then(requireResult),
      db.from('verificados').select('discord_id,discord_username').in('discord_id', lista).then(requireResult),
    ]);
    const fotos = await fotosDe(db, lista);
    const m = new Map();
    for (const v of ver || []) m.set(String(v.discord_id), { id: String(v.discord_id), usuario: v.discord_username, avatar: null });
    for (const u of usuarios || []) m.set(String(u.discord_id), { id: String(u.discord_id), usuario: u.username || m.get(String(u.discord_id))?.usuario, avatar: u.avatar_url || null });
    // La foto elegida en Aiяǝ manda sobre la de Discord.
    for (const [id, url] of fotos) if (m.has(id)) m.get(id).avatar = url;
    return m;
  }
  const persona = (m, id) => m.get(String(id)) || { id: String(id), usuario: null, avatar: null };

  // ── Partidos ──────────────────────────────────────────────────────────────
  router.get('/aire/partidos', async (req, res, next) => {
    try {
      const filas = requireResult(await db.from('electa_partidos')
        .select('id,siglas,nombre,ideologia,descripcion,color_hex,logo_url,lider_id,lider_username,afiliaciones,creado_at')
        .eq('guild_id', guild).eq('activo', true).order('creado_at')) || [];
      const yo = req.citizenId;
      let mio = null;
      const partidos = filas.map(p => {
        const ids = afiliados(p);
        if (ids.has(yo)) mio = { siglas: p.siglas, lider: String(p.lider_id) === yo };
        return { siglas: p.siglas, nombre: p.nombre, ideologia: p.ideologia || null, descripcion: p.descripcion ? String(p.descripcion).slice(0, 400) : null,
          color: color(p.color_hex), logo: logoSeguro(p.logo_url), lider: p.lider_username || null, afiliados: ids.size, fundado: p.creado_at };
      }).sort((a, b) => b.afiliados - a.afiliados || a.siglas.localeCompare(b.siglas));
      res.json({ partidos, mio });
    } catch (e) { next(e); }
  });

  /** Pone o quita el rol del partido. Devuelve false si no se pudo (lo arregla el bot). */
  async function rolPartido(usuario, siglas, poner) {
    try {
      const fila = requireResult(await db.from('electa_partidos').select('discord_role_id')
        .eq('guild_id', guild).eq('siglas', siglas).limit(1))?.[0];
      const rol = String(fila?.discord_role_id || '');
      if (!DISCORD_ID.test(rol) || rol === String(guild)) return false;
      await discord(poner ? 'PUT' : 'DELETE', `/guilds/${guild}/members/${usuario}/roles/${rol}`);
      return true;
    } catch (e) {
      console.warn('[partidos] rol', poner ? 'alta' : 'baja', siglas, e.status || e.message);
      return false;
    }
  }

  router.post('/aire/partidos/afiliarme', async (req, res, next) => {
    try {
      const siglas = String(req.body?.siglas || '').toUpperCase();
      if (!/^[A-Z0-9-]{2,10}$/.test(siglas)) throw appError(400, 'Elige un partido.');
      const r = await rpc('aire_partido_afiliar', { p_usuario: req.citizenId, p_siglas: siglas, p_guild: guild });
      const rol = await rolPartido(req.citizenId, r.siglas, true);
      res.status(201).json({ partido: r, rol });
    } catch (e) { next(e); }
  });

  router.post('/aire/partidos/baja', async (req, res, next) => {
    try {
      const r = await rpc('aire_partido_baja', { p_usuario: req.citizenId, p_guild: guild });
      const rol = await rolPartido(req.citizenId, r.siglas, false);
      res.json({ partido: r, rol });
    } catch (e) { next(e); }
  });

  // ── Registro Civil ────────────────────────────────────────────────────────
  async function miMatrimonio(id) {
    return requireResult(await db.from('matrimonios').select('user_id_1,user_id_2,fecha_boda')
      .or(`user_id_1.eq.${id},user_id_2.eq.${id}`).limit(2)) || [];
  }

  router.get('/aire/civil', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      // Las propuestas pendientes caducadas se cierran al consultarlas.
      await db.from('aire_rc_propuestas').update({ estado: 'caducada', resuelta_at: new Date().toISOString() })
        .eq('estado', 'pendiente').lt('expira', new Date().toISOString()).or(`de.eq.${yo},para.eq.${yo}`);
      const [mats, props] = await Promise.all([
        miMatrimonio(yo),
        db.from('aire_rc_propuestas').select('id,tipo,de,para,mensaje,estado,created_at,expira')
          .eq('estado', 'pendiente').or(`de.eq.${yo},para.eq.${yo}`).order('created_at', { ascending: false }).limit(20).then(requireResult),
      ]);
      const m = mats[0];
      const otro = m ? (String(m.user_id_1) === yo ? m.user_id_2 : m.user_id_1) : null;
      const nombres = await nombresDe([otro, ...(props || []).flatMap(p => [p.de, p.para])]);
      let acta = null;
      if (otro) {
        acta = requireResult(await db.from('registro_civil_actas').select('numero').eq('tipo', 'matrimonio').eq('guild_id', guild)
          .or(`and(discord_id_1.eq.${yo},discord_id_2.eq.${otro}),and(discord_id_1.eq.${otro},discord_id_2.eq.${yo})`)
          .order('created_at', { ascending: false }).limit(1))?.[0]?.numero || null;
      }
      const ver = p => ({ id: p.id, tipo: p.tipo, mensaje: p.mensaje, fecha: p.created_at, expira: p.expira });
      res.json({
        matrimonio: m ? { con: persona(nombres, otro), desde: m.fecha_boda, acta, varios: mats.length > 1 } : null,
        recibidas: (props || []).filter(p => p.para === yo).map(p => ({ ...ver(p), de: persona(nombres, p.de) })),
        enviadas: (props || []).filter(p => p.de === yo).map(p => ({ ...ver(p), para: persona(nombres, p.para) })),
      });
    } catch (e) { next(e); }
  });

  router.get('/aire/civil/personas', async (req, res, next) => {
    try {
      const lista = (await buscarPersonas(db, String(req.query.q || ''), { soloVerificados: true })).filter(p => p.id !== req.citizenId);
      const caras = await nombresDe(lista.map(p => p.id));
      res.json({ personas: lista.map(p => ({ id: p.id, usuario: p.usuario, nombre: p.nombre, avatar: caras.get(p.id)?.avatar || null })) });
    } catch (e) { next(e); }
  });

  router.post('/aire/civil/proponer', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const tipo = String(req.body?.tipo || '');
      const para = String(req.body?.para || '');
      const mensaje = String(req.body?.mensaje || '').trim().slice(0, 200) || null;
      if (!TIPO[tipo]) throw appError(400, 'Tipo no válido.');
      if (!DISCORD_ID.test(para) || para === yo) throw appError(400, 'Elige a otra persona.');
      const [quien, otro] = await Promise.all([identidad(yo), identidad(para)]);
      if (!quien) throw appError(403, 'Necesitas un DPI verificado.');
      if (!otro) throw appError(409, 'Esa persona no tiene un DPI verificado.');
      if (tipo === 'matrimonio') {
        const [a, b] = await Promise.all([miMatrimonio(yo), miMatrimonio(para)]);
        if (a.length) throw appError(409, 'Ya estás casado/a. Primero tendrías que divorciarte.');
        if (b.length) throw appError(409, 'Esa persona ya está casada.');
      } else {
        const ya = requireResult(await db.from('hijos').select('id').eq('padre_id', yo).eq('hijo_discord_id', para).limit(1));
        if (ya?.length) throw appError(409, 'Esa adopción ya consta en el Registro.');
      }
      const { count } = await db.from('aire_rc_propuestas').select('id', { count: 'exact', head: true }).eq('de', yo).eq('estado', 'pendiente');
      if ((count || 0) >= MAX_PROPUESTAS) throw appError(429, 'Tienes demasiadas propuestas pendientes. Cancela alguna.');
      const { data, error } = await db.from('aire_rc_propuestas').insert({ tipo, de: yo, para, mensaje }).select('id').single();
      if (error) {
        if (error.code === '23505') throw appError(409, 'Ya le has enviado esa propuesta. Espera su respuesta.');
        throw error;
      }
      await notificar(db, { discordId: para, tipo: 'aviso',
        titulo: tipo === 'matrimonio' ? `💍 ${quien.nombre} te propone matrimonio` : `👪 ${quien.nombre} quiere adoptarte`,
        cuerpo: `${mensaje ? `«${mensaje}» · ` : ''}Responde en Aiяǝ › Trámites › Registro Civil. Tienes 7 días.`,
        enlace: '/app/tramites?civil=1' }).catch(e => console.error('[civil] aviso', e?.message));
      res.status(201).json({ id: data.id });
    } catch (e) { next(e); }
  });

  async function propuesta(req, campo) {
    if (!UUID.test(req.params.id)) throw appError(400, 'Propuesta no válida.');
    const p = requireResult(await db.from('aire_rc_propuestas').select('*').eq('id', req.params.id).eq(campo, req.citizenId).limit(1))?.[0];
    if (!p) throw appError(404, 'Esa propuesta no existe.');
    if (p.estado !== 'pendiente') throw appError(409, 'Esta propuesta ya está resuelta.');
    return p;
  }

  router.post('/aire/civil/propuestas/:id/aceptar', async (req, res, next) => {
    try {
      const p = await propuesta(req, 'para');
      const [a, b] = await Promise.all([identidad(p.de), identidad(p.para)]);
      if (!a || !b) throw appError(409, 'Las dos personas necesitan un DPI verificado.');
      await Promise.all([asegurarUsuario(a), asegurarUsuario(b)]);
      const ahora = new Date().toISOString();
      const numero = numeroAsiento(p.tipo);
      const datos = p.tipo === 'matrimonio'
        ? { numero, fecha: ahora, fecha_emision: ahora, nombre_1: a.nombre, dpi_1: a.dpi, nombre_2: b.nombre, dpi_2: b.dpi }
        : { numero, fecha: ahora, fecha_emision: ahora, nombre_progenitor: a.nombre, dpi_progenitor: a.dpi, nombre_hijo: b.nombre, dpi_hijo: b.dpi, region: a.region };
      const r = await rpc('aire_rc_aceptar', { p_id: p.id, p_usuario: req.citizenId, p_guild: guild, p_numero: numero, p_datos: datos });
      if (r?.caducada) throw appError(410, 'La propuesta ha caducado (7 días).');
      const cert = `/api/citizen/certificates/${encodeURIComponent(numero)}`;
      const titulo = p.tipo === 'matrimonio' ? '💍 Matrimonio inscrito' : '👪 Adopción inscrita';
      const cuerpo = p.tipo === 'matrimonio'
        ? `${a.nombre} y ${b.nombre} ya constáis casados en el Registro Civil. Acta ${numero}. Toca para descargar el certificado.`
        : `${a.nombre} ha adoptado a ${b.nombre}. Acta ${numero}. Toca para descargar el certificado.`;
      await Promise.all([p.de, p.para].map(id => notificar(db, { discordId: id, tipo: 'aviso', titulo, cuerpo, enlace: cert })
        .catch(e => console.error('[civil] aviso', e?.message))));
      res.json({ numero, tipo: p.tipo, certificado: cert });
    } catch (e) { next(e); }
  });

  for (const [accion, campo, estado] of [['rechazar', 'para', 'rechazada'], ['cancelar', 'de', 'cancelada']]) {
    router.post(`/aire/civil/propuestas/:id/${accion}`, async (req, res, next) => {
      try {
        const p = await propuesta(req, campo);
        const filas = requireResult(await db.from('aire_rc_propuestas').update({ estado, resuelta_at: new Date().toISOString() })
          .eq('id', p.id).eq('estado', 'pendiente').select('id'));
        if (!filas?.length) throw appError(409, 'Esta propuesta ya está resuelta.');
        if (accion === 'rechazar') {
          const quien = await identidad(p.para);
          await notificar(db, { discordId: p.de, tipo: 'aviso', titulo: p.tipo === 'matrimonio' ? '💔 Propuesta de matrimonio rechazada' : 'Adopción rechazada',
            cuerpo: `${quien?.nombre || 'La otra persona'} ha dicho que no.`, enlace: '/app/tramites?civil=1' }).catch(() => {});
        }
        res.json({ ok: true });
      } catch (e) { next(e); }
    });
  }

  router.post('/aire/civil/divorcio', async (req, res, next) => {
    try {
      if (req.body?.confirmar !== true) throw appError(400, 'Confirma el divorcio.');
      const yo = req.citizenId;
      const mats = await miMatrimonio(yo);
      if (!mats.length) throw appError(409, ERRORES.SIN_MATRIMONIO[1]());
      if (mats.length > 1) throw appError(409, ERRORES.VARIOS[1]());
      const m = mats[0];
      const otroId = String(String(m.user_id_1) === yo ? m.user_id_2 : m.user_id_1);
      const yoId = await identidad(yo);
      if (!yoId) throw appError(403, 'Necesitas un DPI verificado.');
      // Como el bot: datos actuales del otro o, si ya no los tiene, los del acta de matrimonio.
      let otro = await identidad(otroId);
      const previa = requireResult(await db.from('registro_civil_actas').select('numero,datos').eq('tipo', 'matrimonio').eq('guild_id', guild)
        .or(`and(discord_id_1.eq.${yo},discord_id_2.eq.${otroId}),and(discord_id_1.eq.${otroId},discord_id_2.eq.${yo})`)
        .order('created_at', { ascending: false }).limit(1))?.[0];
      if (!otro && previa?.datos) {
        const d = previa.datos; const soy1 = d.dpi_1 === yoId.dpi;
        otro = { nombre: soy1 ? d.nombre_2 : d.nombre_1, dpi: soy1 ? d.dpi_2 : d.dpi_1 };
      }
      if (!otro) throw appError(409, 'No se pueden acreditar los datos de la otra persona. Lo tiene que revisar la administración.');
      const ahora = new Date().toISOString();
      const numero = numeroAsiento('divorcio');
      const datos = { numero, fecha: ahora, fecha_emision: ahora, nombre_1: yoId.nombre, dpi_1: yoId.dpi, nombre_2: otro.nombre, dpi_2: otro.dpi,
        region: yoId.region, referencia_matrimonio: previa?.numero || 'Registro anterior' };
      await rpc('aire_rc_divorcio', { p_usuario: yo, p_otro: otroId, p_guild: guild, p_numero: numero, p_datos: datos });
      const cert = `/api/citizen/certificates/${encodeURIComponent(numero)}`;
      await Promise.all([yo, otroId].map(id => notificar(db, { discordId: id, tipo: 'aviso', titulo: '📄 Divorcio inscrito',
        cuerpo: `Se ha inscrito el divorcio entre ${yoId.nombre} y ${otro.nombre}. Acta ${numero}. Toca para descargar el certificado.`, enlace: cert })
        .catch(e => console.error('[civil] aviso', e?.message))));
      res.json({ numero, certificado: cert });
    } catch (e) { next(e); }
  });
}
