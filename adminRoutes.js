/**
 * Administración desde la Carpeta Ciudadana.
 *
 * Solo para quien tenga el rol de administrador del servidor (el mismo
 * ROLE_ADMIN que comprueban los bots). El rol se consulta EN VIVO a Discord en
 * cada petición: la sesión JWT no basta, porque los roles pueden cambiar.
 *
 * Los comandos NO se imitan en la web: se encolan en `admin_comandos` y los
 * ejecuta el propio bot con su mismo código (bot/puente_web_admin.py). Cada
 * bot publica en `admin_comandos_catalogo` sus comandos de admin y parámetros,
 * y la web valida lo enviado contra ese catálogo antes de encolarlo.
 */
import { Router } from 'express';
import { notificar, pushDisponible } from './push.js';
import { TIPOS_TRAMITE } from './estadoRoutes.js';
import { montarFirmaAdmin } from './firmaRoutes.js';

const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_ID = /^\d{15,22}$/;

// Rol de administrador por servidor (config/<guild>.env de los bots).
const ROLE_ADMIN_POR_GUILD = {
  '1559527103420965016': '1559527105509720080',
  '1381359904731693056': '1538934973548208239',
};
const EXTRA_ADMIN_IDS = new Set(String(process.env.ADMIN_DISCORD_IDS || '')
  .split(',').map(s => s.trim()).filter(id => DISCORD_ID.test(id)));

export const NOMBRES_BOT = {
  niveles: 'Bot de Niveles y Pokémon',
  estado: 'Bot del Estado',
  cpnp: 'CPNP · DPI',
  irene: 'IRENE',
};
const ESTADOS_FINALES = new Set(['hecho', 'error', 'cancelado']);
const COMANDO_COMPONENTE = '__componente__';
// El catálogo se republica cada 30 min: si lleva más de 40 sin tocarse, el bot no está conectado.
const BOT_ACTIVO_MS = 40 * 60 * 1000;

function appError(status, message) { const e = new Error(message); e.status = status; return e; }

/** Comprueba un argumento contra el esquema que publicó el bot. Devuelve el valor normalizado. */
export function validarArgumento(param, bruto) {
  const n = param.nombre;
  if (bruto === undefined || bruto === null || bruto === '') {
    if (param.obligatorio) throw appError(400, `Falta «${n}».`);
    return undefined;
  }
  let v = bruto;
  switch (param.tipo) {
    case 'entero':
      v = Number(bruto);
      if (!Number.isInteger(v)) throw appError(400, `«${n}» debe ser un número entero.`);
      break;
    case 'decimal':
      v = Number(bruto);
      if (!Number.isFinite(v)) throw appError(400, `«${n}» debe ser un número.`);
      break;
    case 'booleano':
      v = bruto === true || bruto === 'true';
      break;
    case 'usuario': case 'rol': case 'canal': case 'mencionable':
      v = String(bruto).trim();
      if (!DISCORD_ID.test(v)) throw appError(400, `«${n}» debe ser un ID de Discord.`);
      break;
    case 'adjunto':
      throw appError(400, `«${n}» es un archivo adjunto: este comando solo puede usarse en Discord.`);
    default:
      v = String(bruto);
      if (v.length > 4000) throw appError(400, `«${n}» es demasiado largo.`);
  }
  if (Array.isArray(param.opciones) && param.opciones.length) {
    const ok = param.opciones.some(o => String(o.valor) === String(v));
    if (!ok) throw appError(400, `«${n}» debe ser una de las opciones.`);
    const op = param.opciones.find(o => String(o.valor) === String(v));
    v = op.valor;
  }
  if (typeof v === 'number') {
    if (param.min != null && v < param.min) throw appError(400, `«${n}» debe ser como mínimo ${param.min}.`);
    if (param.max != null && v > param.max) throw appError(400, `«${n}» debe ser como máximo ${param.max}.`);
  } else if (typeof v === 'string' && param.tipo === 'texto') {
    if (param.min != null && v.length < param.min) throw appError(400, `«${n}» necesita al menos ${param.min} caracteres.`);
    if (param.max != null && v.length > param.max) throw appError(400, `«${n}» admite como mucho ${param.max} caracteres.`);
  }
  return v;
}

export function createAdminRouter({ supabaseAdmin, getViewerId, guildId, botToken }) {
  const router = Router();
  const token = String(botToken || '').trim();
  const roleAdmin = process.env.ROLE_ADMIN || ROLE_ADMIN_POR_GUILD[String(guildId)] || '';
  const cache = new Map(); // discordId -> { admin, until }

  async function discord(method, path) {
    if (!token || !guildId) throw appError(503, 'Falta el token del bot o GUILD_ID en el servidor.');
    const r = await fetch(`${DISCORD_API}${path}`, { method, headers: { Authorization: `Bot ${token}` } });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const e = appError(r.status === 404 ? 404 : 502, r.status === 404 ? 'Discord no encuentra ese usuario en el servidor.' : `Discord respondió ${r.status}.`);
      throw e;
    }
    return data;
  }
  const member = id => discord('GET', `/guilds/${guildId}/members/${id}`);

  async function esAdmin(id) {
    const hit = cache.get(id);
    if (hit && hit.until > Date.now()) return hit.admin;
    let admin = EXTRA_ADMIN_IDS.has(id);
    if (!admin && roleAdmin) {
      try { admin = (await member(id))?.roles?.includes(roleAdmin) || false; }
      catch { admin = false; }
    }
    cache.set(id, { admin, until: Date.now() + 30_000 });
    return admin;
  }

  function originOk(req) {
    const origin = req.get('origin');
    if (!origin) return false;
    const allowed = [process.env.CITIZEN_PUBLIC_ORIGIN, process.env.PUBLIC_URL, `${req.protocol}://${req.get('host')}`].filter(Boolean);
    try { return allowed.some(c => new URL(origin).origin === new URL(c).origin); } catch { return false; }
  }

  const requireResult = ({ data, error }) => { if (error) throw error; return data; };

  // Todas las rutas exigen administrador.
  router.use(async (req, res, next) => {
    try {
      const id = String(getViewerId(req) || '');
      if (!DISCORD_ID.test(id)) throw appError(401, 'Inicia sesión con Discord.');
      if (!(await esAdmin(id))) throw appError(403, 'Solo para administradores.');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originOk(req)) throw appError(403, 'Origen no permitido.');
      req.adminId = id;
      res.set('Cache-Control', 'private, no-store');
      next();
    } catch (e) { next(e); }
  });

  async function catalogo() {
    const filas = requireResult(await supabaseAdmin.from('admin_comandos_catalogo')
      .select('bot,comando,descripcion,parametros,actualizado').eq('guild_id', String(guildId)).order('comando'));
    return filas || [];
  }

  // Catálogo agrupado por bot + estado de conexión de cada bot.
  router.get('/estado', async (req, res, next) => {
    try {
      const filas = await catalogo();
      const bots = {};
      for (const f of filas) {
        const b = bots[f.bot] ||= { id: f.bot, nombre: NOMBRES_BOT[f.bot] || f.bot, actualizado: f.actualizado, comandos: [] };
        if (f.actualizado > b.actualizado) b.actualizado = f.actualizado;
        b.comandos.push({ comando: f.comando, descripcion: f.descripcion, parametros: f.parametros || [] });
      }
      const ahora = Date.now();
      const lista = Object.values(bots).map(b => ({ ...b, conectado: ahora - new Date(b.actualizado).getTime() < BOT_ACTIVO_MS }));
      res.json({ admin: true, bots: lista, esperados: Object.keys(NOMBRES_BOT).filter(k => !bots[k]).map(k => ({ id: k, nombre: NOMBRES_BOT[k] })) });
    } catch (e) { next(e); }
  });

  // Roles y canales del servidor, para los desplegables de los formularios.
  router.get('/servidor', async (req, res, next) => {
    try {
      const [roles, canales] = await Promise.all([
        discord('GET', `/guilds/${guildId}/roles`), discord('GET', `/guilds/${guildId}/channels`),
      ]);
      const TIPO = { 0: 'texto', 2: 'voz', 4: 'categoria', 5: 'anuncios', 13: 'escenario', 15: 'foro', 16: 'media' };
      res.json({
        roles: (roles || []).filter(r => r.name !== '@everyone').sort((a, b) => b.position - a.position).map(r => ({ id: r.id, nombre: r.name })),
        canales: (canales || []).filter(c => TIPO[c.type]).sort((a, b) => a.position - b.position).map(c => ({ id: c.id, nombre: c.name, tipo: TIPO[c.type] })),
      });
    } catch (e) { next(e); }
  });

  // Procesos de Electa para el panel de elecciones (abiertos, en recuento y los últimos cerrados).
  router.get('/electa', async (req, res, next) => {
    try {
      const filas = requireResult(await supabaseAdmin.from('electa_procesos_electorales')
        .select('id,titulo,descripcion,tipo,estado,region_id,fecha_inicio,fecha_fin,resultado')
        .eq('guild_id', String(guildId)).order('fecha_inicio', { ascending: false }).limit(40));
      res.json({ procesos: filas || [] });
    } catch (e) { next(e); }
  });

  // Ficha rápida de un miembro (para confirmar a quién va dirigido un comando).
  router.get('/miembro/:id', async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!DISCORD_ID.test(id)) throw appError(400, 'ID de Discord no válido.');
      const m = await member(id).catch(e => { if (e.status === 404) return null; throw e; });
      const [{ data: nivel }, { data: verif }] = await Promise.all([
        supabaseAdmin.from('user_levels').select('level,total_xp').eq('user_id', id).maybeSingle(),
        supabaseAdmin.from('verificados').select('dpi').eq('discord_id', id).maybeSingle(),
      ]);
      res.json({
        id, enServidor: !!m,
        username: m?.user?.username || null,
        nombre: m?.nick || m?.user?.global_name || m?.user?.username || null,
        avatar: m?.user?.avatar ? `https://cdn.discordapp.com/avatars/${id}/${m.user.avatar}.png?size=64` : null,
        nivel: nivel?.level ?? 0, totalXp: nivel?.total_xp ?? 0, dpi: verif?.dpi || null,
      });
    } catch (e) { next(e); }
  });

  // Encolar un comando para que lo ejecute el bot.
  router.post('/comandos', async (req, res, next) => {
    try {
      const { bot, comando, argumentos = {}, canal_id } = req.body || {};
      if (typeof bot !== 'string' || typeof comando !== 'string') throw appError(400, 'Comando no válido.');
      if (argumentos === null || typeof argumentos !== 'object' || Array.isArray(argumentos)) throw appError(400, 'Argumentos no válidos.');
      const def = requireResult(await supabaseAdmin.from('admin_comandos_catalogo').select('parametros')
        .eq('guild_id', String(guildId)).eq('bot', bot).eq('comando', comando).maybeSingle());
      if (!def) throw appError(404, 'Ese bot no ha publicado ese comando de administración.');
      const limpios = {};
      for (const p of def.parametros || []) {
        const v = validarArgumento(p, argumentos[p.nombre]);
        if (v !== undefined) limpios[p.nombre] = v;
      }
      if (canal_id != null && canal_id !== '' && !DISCORD_ID.test(String(canal_id))) throw appError(400, 'Canal no válido.');
      const fila = requireResult(await supabaseAdmin.from('admin_comandos').insert({
        bot, guild_id: String(guildId), comando, argumentos: limpios,
        canal_id: canal_id ? String(canal_id) : null, admin_id: req.adminId,
      }).select('id').single());
      res.status(201).json({ id: fila.id });
    } catch (e) { next(e); }
  });

  const sinArchivos = f => ({ ...f, archivos: (f.archivos || []).map((a, i) => ({ indice: i, nombre: a.nombre, omitido: a.omitido || null })) });

  // Últimas ejecuciones (sin el contenido de los archivos).
  router.get('/comandos', async (req, res, next) => {
    try {
      const filas = requireResult(await supabaseAdmin.from('admin_comandos')
        .select('id,creado_en,terminado_en,bot,comando,argumentos,admin_id,estado,respuesta,archivos,requiere_discord,error')
        .eq('guild_id', String(guildId)).order('creado_en', { ascending: false }).limit(40));
      res.json({ comandos: (filas || []).map(sinArchivos) });
    } catch (e) { next(e); }
  });

  router.get('/comandos/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw appError(400, 'ID no válido.');
      const f = requireResult(await supabaseAdmin.from('admin_comandos')
        .select('id,creado_en,terminado_en,bot,comando,argumentos,admin_id,estado,respuesta,archivos,requiere_discord,error')
        .eq('guild_id', String(guildId)).eq('id', id).maybeSingle());
      if (!f) throw appError(404, 'No existe esa ejecución.');
      res.json({ ...sinArchivos(f), final: ESTADOS_FINALES.has(f.estado) });
    } catch (e) { next(e); }
  });

  router.get('/comandos/:id/archivo/:n', async (req, res, next) => {
    try {
      const id = Number(req.params.id), n = Number(req.params.n);
      if (!Number.isInteger(id) || !Number.isInteger(n)) throw appError(400, 'Petición no válida.');
      const f = requireResult(await supabaseAdmin.from('admin_comandos').select('archivos')
        .eq('guild_id', String(guildId)).eq('id', id).maybeSingle());
      const a = f?.archivos?.[n];
      if (!a?.base64) throw appError(404, 'Archivo no disponible.');
      const nombre = String(a.nombre || 'archivo').replace(/[^\w.\-]+/g, '_').slice(0, 120) || 'archivo';
      res.set('Content-Type', 'application/octet-stream');
      res.set('Content-Disposition', `attachment; filename="${nombre}"`);
      res.set('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(a.base64, 'base64'));
    } catch (e) { next(e); }
  });

  // Pulsar un botón o elegir en un menú de la respuesta de un comando (lo ejecuta el bot).
  router.post('/comandos/:id/componente', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw appError(400, 'ID no válido.');
      const { clave, valores = [] } = req.body || {};
      if (typeof clave !== 'string' || !/^\d{1,3}:\d{1,3}$/.test(clave)) throw appError(400, 'Botón no válido.');
      if (!Array.isArray(valores) || valores.length > 25 || valores.some(v => typeof v !== 'string' || v.length > 100)) throw appError(400, 'Opciones no válidas.');
      const padre = requireResult(await supabaseAdmin.from('admin_comandos').select('id,bot,canal_id,estado,respuesta')
        .eq('guild_id', String(guildId)).eq('id', id).maybeSingle());
      if (!padre) throw appError(404, 'No existe esa ejecución.');
      if (!['hecho', 'en_curso'].includes(padre.estado)) throw appError(409, 'Esa ejecución no tiene botones activos.');
      const e = Number(clave.split(':')[0]);
      const entrada = Array.isArray(padre.respuesta) ? padre.respuesta[e] : null;
      const comp = Array.isArray(entrada?.componentes) ? entrada.componentes.find(c => c?.clave === clave) : null;
      if (!comp || !['boton', 'menu'].includes(comp.tipo) || comp.deshabilitado) throw appError(400, 'Ese botón no se puede usar.');
      if (entrada.caduca && new Date(entrada.caduca) < new Date()) throw appError(410, 'Estos botones han caducado. Vuelve a ejecutar el comando.');
      if (comp.tipo === 'menu') {
        const validos = new Set((comp.opciones || []).map(o => String(o.valor)));
        if (!valores.length || valores.some(v => !validos.has(v))) throw appError(400, 'Elige una opción de la lista.');
        if (valores.length < (comp.minimo ?? 1) || valores.length > (comp.maximo ?? 1)) throw appError(400, 'Número de opciones no válido.');
      }
      const fila = requireResult(await supabaseAdmin.from('admin_comandos').insert({
        bot: padre.bot, guild_id: String(guildId), comando: COMANDO_COMPONENTE,
        argumentos: { padre: id, clave, valores: comp.tipo === 'menu' ? valores : [], etiqueta: String(comp.etiqueta || '').slice(0, 100) },
        canal_id: padre.canal_id, admin_id: req.adminId,
      }).select('id').single());
      res.status(201).json({ id: fila.id });
    } catch (e) { next(e); }
  });

  router.post('/comandos/:id/cancelar', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw appError(400, 'ID no válido.');
      const filas = requireResult(await supabaseAdmin.from('admin_comandos').update({ estado: 'cancelado', terminado_en: new Date().toISOString() })
        .eq('guild_id', String(guildId)).eq('id', id).eq('estado', 'pendiente').select('id'));
      if (!filas?.length) throw appError(409, 'Ya no se puede cancelar: el bot lo ha recogido o ya terminó.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });


  // ── Trámites de la Carpeta: bandeja de entrada de la Administración ───────
  const ESTADOS_TRAMITE = ['recibido', 'en_revision', 'resuelto', 'rechazado'];
  router.get('/tramites', async (req, res, next) => {
    try {
      const estado = String(req.query.estado || 'abiertos');
      let q = supabaseAdmin.from('carpeta_tramites')
        .select('id,numero,discord_id,tipo,asunto,detalle,datos,estado,respuesta,resuelto_por,created_at,updated_at')
        .order('created_at', { ascending: estado === 'abiertos' }).limit(100);
      if (estado === 'abiertos') q = q.in('estado', ['recibido', 'en_revision']);
      else if (ESTADOS_TRAMITE.includes(estado) || estado === 'cancelado') q = q.eq('estado', estado);
      const filas = requireResult(await q) || [];
      const ids = [...new Set(filas.flatMap(f => [f.discord_id, f.datos?.persona_id]).filter(Boolean))];
      const personas = ids.length ? requireResult(await supabaseAdmin.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', ids)) : [];
      const porId = new Map((personas || []).map(p => [String(p.discord_id), p]));
      res.json({ tipos: TIPOS_TRAMITE, tramites: filas.map(f => ({ ...f,
        username: porId.get(String(f.discord_id))?.username || null, avatar: porId.get(String(f.discord_id))?.avatar_url || null,
        persona_username: f.datos?.persona_id ? porId.get(String(f.datos.persona_id))?.username || null : null })) });
    } catch (e) { next(e); }
  });

  router.post('/tramites/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { estado, respuesta = '' } = req.body || {};
      if (!Number.isSafeInteger(id)) throw appError(400, 'Trámite no válido.');
      if (!['en_revision', 'resuelto', 'rechazado'].includes(estado)) throw appError(400, 'Estado no válido.');
      const texto = typeof respuesta === 'string' ? respuesta.trim().slice(0, 2000) : '';
      if (estado === 'rechazado' && texto.length < 5) throw appError(400, 'Explica al ciudadano por qué se rechaza.');
      const filas = requireResult(await supabaseAdmin.from('carpeta_tramites')
        .update({ estado, respuesta: texto || null, resuelto_por: req.adminId, updated_at: new Date().toISOString() })
        .eq('id', id).in('estado', ['recibido', 'en_revision']).select('numero,discord_id,asunto'));
      if (!filas?.length) throw appError(409, 'Ese trámite ya está cerrado o no existe.');
      const t = filas[0];
      const titulos = { en_revision: 'Tu trámite se está revisando', resuelto: 'Trámite resuelto', rechazado: 'Trámite rechazado' };
      await notificar(supabaseAdmin, { discordId: String(t.discord_id), tipo: 'tramite', titulo: `${titulos[estado]} · ${t.numero}`,
        cuerpo: texto || t.asunto, enlace: '/carpeta?tab=tramites' }).catch(e => console.error('[admin] aviso trámite', e?.message));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // ── Avisos a la Bandeja (y push) ──────────────────────────────────────────
  router.get('/avisos', async (req, res, next) => {
    try {
      const filas = requireResult(await supabaseAdmin.from('carpeta_notificaciones')
        .select('id,discord_id,tipo,titulo,cuerpo,enlace,created_at').neq('tipo', 'tramite')
        .order('created_at', { ascending: false }).limit(20));
      const { count } = await supabaseAdmin.from('push_suscripciones').select('endpoint', { count: 'exact', head: true });
      res.json({ avisos: filas || [], push: pushDisponible(), dispositivos: count || 0 });
    } catch (e) { next(e); }
  });

  router.post('/avisos', async (req, res, next) => {
    try {
      const { titulo, cuerpo = '', enlace = '', destino = 'todos', tipo = 'aviso' } = req.body || {};
      const t = typeof titulo === 'string' ? titulo.trim() : '';
      const c = typeof cuerpo === 'string' ? cuerpo.trim() : '';
      const e = typeof enlace === 'string' ? enlace.trim() : '';
      if (t.length < 3 || t.length > 120) throw appError(400, 'El título debe tener entre 3 y 120 caracteres.');
      if (c.length > 600) throw appError(400, 'El texto admite como mucho 600 caracteres.');
      if (e && !/^\/[^/]/.test(e)) throw appError(400, 'El enlace debe ser una página de la web (empieza por /).');
      if (destino !== 'todos' && !DISCORD_ID.test(String(destino))) throw appError(400, 'Destino no válido.');
      if (!['aviso', 'votacion'].includes(tipo)) throw appError(400, 'Tipo no válido.');
      const id = await notificar(supabaseAdmin, { discordId: destino === 'todos' ? null : String(destino), tipo,
        titulo: t, cuerpo: c, enlace: e || (tipo === 'votacion' ? '/electa' : '/carpeta?tab=bandeja') });
      res.status(201).json({ ok: true, id });
    } catch (e) { next(e); }
  });

  // Firma electrónica del administrador y notificaciones oficiales en PDF.
  montarFirmaAdmin(router, { supabaseAdmin, guildId });

  router.use((err, req, res, _next) => {
    const status = Number(err?.status) || 500;
    if (status >= 500) console.error('[admin]', err?.message || err);
    res.status(status).json({ error: err?.status ? err.message : 'Error interno.' });
  });

  return router;
}
