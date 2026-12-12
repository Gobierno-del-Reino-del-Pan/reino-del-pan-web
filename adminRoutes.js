/**
 * Administración desde la Carpeta Ciudadana.
 *
 * Solo para quien tenga el rol de administrador del servidor (el mismo
 * ROLE_ADMIN que comprueban los bots). El rol se consulta EN VIVO a Discord en
 * cada petición: la sesión JWT no basta, porque los roles pueden cambiar.
 *
 * Acciones ejecutables desde la web, replicando la lógica de los bots:
 *   · XP (bot de Niveles, AEPT.py /addxp y /quitxp): misma curva de niveles y
 *     sincronización de los roles de nivel.
 *   · Moderación (bot de seguridad, /expulsar, /banear, /unban, /silenciar):
 *     mediante la API de Discord, con el motivo en el registro de auditoría.
 * El resto de comandos de admin se listan con su uso para lanzarlos en Discord.
 */
import { Router } from 'express';

const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_ID = /^\d{15,22}$/;

// Mismos IDs que config/<guild>.env de los bots. Se pueden sobrescribir por entorno.
const ROLE_ADMIN = process.env.ROLE_ADMIN || '1559527105509720080';
const LEVEL_ROLE_LEVELS = [2, 5, 10, 20, 30, 40, 45, 50];
const LEVEL_ROLE_DEFAULTS = {
  2: '1559527104201097334', 5: '1559527104201097335', 10: '1559527104201097336',
  20: '1559527104276856893', 30: '1559527104276856894', 40: '1559527104276856895',
  45: '1559527104276856896', 50: '1559527104276856897',
};
const levelRole = lvl => process.env[`LEVEL_ROLE_${lvl}`] || LEVEL_ROLE_DEFAULTS[lvl];
const EXTRA_ADMIN_IDS = new Set(String(process.env.ADMIN_DISCORD_IDS || '')
  .split(',').map(s => s.trim()).filter(id => DISCORD_ID.test(id)));

// ── Curva de niveles: copia exacta de AEPT.py ───────────────────────────────
export function totalXpForLevel(level) {
  const l = Math.max(0, Math.trunc(level));
  return Math.floor((5 * l * (l - 1) * (2 * l - 1)) / 6) + 25 * l * (l - 1) + 100 * l;
}
export function levelFromTotalXp(total) {
  const t = Math.max(0, Math.trunc(total));
  let lo = 0, hi = 1;
  while (totalXpForLevel(hi) <= t) hi *= 2;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (totalXpForLevel(mid) <= t) lo = mid; else hi = mid;
  }
  return lo;
}
const progressXp = (total, level) => Math.max(0, total - totalXpForLevel(level));

// ── Catálogo de comandos de administración de los dos bots ──────────────────
const BOT_NIVELES = 'Bot de Niveles y Pokémon';
const BOT_ESTADO = 'Bot del Estado';
export const COMANDOS_ADMIN = [
  { bot: BOT_NIVELES, modulo: 'Niveles', comando: '/addxp', descripcion: 'Añade XP a un usuario.', web: 'xp' },
  { bot: BOT_NIVELES, modulo: 'Niveles', comando: '/quitxp', descripcion: 'Quita XP a un usuario.', web: 'xp' },
  { bot: BOT_NIVELES, modulo: 'Niveles', comando: '/leveldebug', descripcion: 'Diagnóstico del sistema de niveles.' },
  { bot: BOT_NIVELES, modulo: 'Niveles', comando: '/auditoria-xp', descripcion: 'Descarga un registro privado de mensajes, PB y XP.' },
  { bot: BOT_NIVELES, modulo: 'Mensajería', comando: '/mensaje_directo', descripcion: 'Envía un DM filtrando por estado y excluyendo un rol.' },
  { bot: BOT_NIVELES, modulo: 'Mensajería', comando: '/mensaje_directo_estado', descripcion: 'Consulta o detén tu envío de mensajes directos.' },
  { bot: BOT_NIVELES, modulo: 'Pokémon', comando: '/sync', descripcion: 'Fuerza la sincronización de comandos slash.' },
  { bot: BOT_NIVELES, modulo: 'Pokémon', comando: '/pokemonestado', descripcion: 'Diagnóstico del módulo Pokémon y sus eventos.' },
  { bot: BOT_NIVELES, modulo: 'Pokémon', comando: '/forzar_showdown', descripcion: 'Fuerza el inicio de un combate Showdown ahora mismo.' },
  { bot: BOT_NIVELES, modulo: 'Pokémon', comando: '/forzar_spawn', descripcion: 'Fuerza un spawn normal, legendario o singular.' },

  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/expulsar', descripcion: 'Expulsa (kick) a un usuario del servidor.', web: 'moderacion' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/banear', descripcion: 'Banea permanentemente a un usuario.', web: 'moderacion' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/unban', descripcion: 'Desbanea una cuenta por ID.', web: 'moderacion' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/silenciar', descripcion: 'Silencia temporalmente a un miembro.', web: 'moderacion' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/bloquear', descripcion: 'Aísla a un usuario y lo envía al Aula de Castigo.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/desbloquear', descripcion: 'Retira el aislamiento y restaura roles y permisos previos.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/advertir', descripcion: 'Añade una advertencia formal a un usuario.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/limpiar-infracciones', descripcion: 'Reinicia contadores de spam, NSFW y advertencias.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/hack', descripcion: 'Marca usuarios como hackeados y los banea.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/deshack', descripcion: 'Retira una cuenta de la lista de comprometidas.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/expediente', descripcion: 'Expediente de auditoría completo de un usuario.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/caso', descripcion: 'Consulta un caso concreto de la auditoría.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/incidentes', descripcion: 'Lista privada de incidentes pendientes.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/revisar-incidente', descripcion: 'Marca un incidente tras revisión administrativa.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/palabra-add', descripcion: 'Añade una palabra al filtro automático.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/palabra-del', descripcion: 'Elimina una palabra del filtro automático.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/palabras', descripcion: 'Estado del filtro de palabras prohibidas.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/seguridad-status', descripcion: 'Estado interno del sistema de seguridad.' },
  { bot: BOT_ESTADO, modulo: 'Seguridad', comando: '/verificar-cadena', descripcion: 'Comprueba la integridad de la cadena de auditoría.' },

  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/dpi-crear', descripcion: 'Crea y verifica el DPI de un miembro con datos del rol.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/regularización', descripcion: 'Expide y verifica DPI a ciudadanos de las seis regiones.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/dpi-bienvenida', descripcion: 'Envía una bienvenida por DM o en el canal actual.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/dpi-recordatorio', descripcion: 'Una pasada de bienvenidas, una cada 30 segundos.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/verificacion-panel', descripcion: 'Publica el panel de DPI y sus instrucciones.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/adaptroles', descripcion: 'Adapta DPI, regularización y región según Supabase.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/comunicar-sin-dpi', descripcion: 'Comunicado privado a los miembros sin DPI.' },
  { bot: BOT_ESTADO, modulo: 'DPI', comando: '/detener-comunicado-dpi', descripcion: 'Detiene el envío de comunicados DPI.' },
  { bot: BOT_ESTADO, modulo: 'Partidos', comando: '/asignar-aleatorio-partido', descripcion: 'Afilia N ciudadanos aleatorios a un partido.' },
  { bot: BOT_ESTADO, modulo: 'Partidos', comando: '/asignar-region-aleatoria', descripcion: 'Asigna una región aleatoria a ciudadanos sin región.' },
  { bot: BOT_ESTADO, modulo: 'Registro Civil', comando: '/probarcertificado', descripcion: 'Previsualiza un certificado PDF con datos ficticios.' },
  { bot: BOT_ESTADO, modulo: 'Música', comando: '/musica-depurar', descripcion: 'Detecta y corrige comandos musicales duplicados.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/noticias', descripcion: 'Publica una noticia paniense como reportero.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/noticia-reenviar', descripcion: 'Reintenta publicar una noticia guardada.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/mensaje_directo', descripcion: 'Mensajes privados por tandas con filtros de estado y roles.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/mensaje_directo_estado', descripcion: 'Consulta o detén tu envío de mensajes privados.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/tpie', descripcion: 'Emite TPIE para miembros que cumplen la antigüedad.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/registrar', descripcion: 'Registra un streamer por usuario o enlace de perfil.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/retirar', descripcion: 'Desactiva el seguimiento de un streamer.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/lista', descripcion: 'Cuentas de streamers registradas y plataformas.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/arena-estado', descripcion: 'Estado de Spotify en MasOrange Arena.' },
  { bot: BOT_ESTADO, modulo: 'IRENE', comando: '/irene-sincronizar', descripcion: 'Actualiza los comandos de IRENE.' },
];

function appError(status, message) { const e = new Error(message); e.status = status; return e; }

export function createAdminRouter({ supabaseAdmin, getViewerId, guildId, botToken }) {
  const router = Router();
  const token = String(botToken || '').trim();
  const cache = new Map(); // discordId -> { admin, until }

  async function discord(method, path, { body, reason } = {}) {
    if (!token || !guildId) throw appError(503, 'Falta el token del bot o GUILD_ID en el servidor.');
    const headers = { Authorization: `Bot ${token}` };
    if (body) headers['Content-Type'] = 'application/json';
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason).slice(0, 500);
    const r = await fetch(`${DISCORD_API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 204) return null;
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = r.status === 403 ? 'Discord no permite la acción: revisa la jerarquía de roles y los permisos del bot.'
        : r.status === 404 ? 'Discord no encuentra ese usuario en el servidor.'
        : data?.message || `Discord respondió ${r.status}.`;
      throw appError(r.status === 404 ? 404 : 502, msg);
    }
    return data;
  }

  const member = id => discord('GET', `/guilds/${guildId}/members/${id}`);

  async function esAdmin(id) {
    const hit = cache.get(id);
    if (hit && hit.until > Date.now()) return hit.admin;
    let admin = EXTRA_ADMIN_IDS.has(id);
    if (!admin) {
      try { admin = (await member(id))?.roles?.includes(ROLE_ADMIN) || false; }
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

  async function registrar(adminId, accion, objetivo, detalle) {
    // Registro propio de la web; si la tabla no existe la acción no se bloquea.
    try {
      await supabaseAdmin.from('admin_acciones_web').insert({
        admin_id: adminId, accion, objetivo_id: objetivo, detalle, guild_id: guildId,
      });
    } catch { /* tabla opcional */ }
  }

  // Todas las rutas exigen administrador.
  router.use(async (req, res, next) => {
    try {
      const id = String(getViewerId(req) || '');
      if (!DISCORD_ID.test(id)) throw appError(401, 'Inicia sesión con Discord.');
      if (!(await esAdmin(id))) throw appError(403, 'Solo para administradores.');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originOk(req)) throw appError(403, 'Origen no permitido.');
      req.adminId = id;
      next();
    } catch (e) { next(e); }
  });

  router.get('/estado', (req, res) => {
    res.json({ admin: true, comandos: COMANDOS_ADMIN });
  });

  // Ficha rápida de un miembro: perfil de Discord, nivel y DPI.
  router.get('/miembro/:id', async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!DISCORD_ID.test(id)) throw appError(400, 'ID de Discord no válido.');
      const m = await member(id).catch(e => { if (e.status === 404) return null; throw e; });
      const [{ data: nivel }, { data: verif }] = await Promise.all([
        supabaseAdmin.from('user_levels').select('level,total_xp,messages').eq('user_id', id).maybeSingle(),
        supabaseAdmin.from('verificados').select('dpi').eq('discord_id', id).maybeSingle(),
      ]);
      res.json({
        id,
        enServidor: !!m,
        username: m?.user?.username || null,
        nombre: m?.nick || m?.user?.global_name || m?.user?.username || null,
        avatar: m?.user?.avatar ? `https://cdn.discordapp.com/avatars/${id}/${m.user.avatar}.png?size=128` : null,
        silenciadoHasta: m?.communication_disabled_until || null,
        esAdmin: !!m?.roles?.includes(ROLE_ADMIN),
        nivel: nivel?.level ?? 0,
        totalXp: nivel?.total_xp ?? 0,
        mensajes: nivel?.messages ?? 0,
        dpi: verif?.dpi || null,
      });
    } catch (e) { next(e); }
  });

  // /addxp y /quitxp del bot de Niveles.
  router.post('/xp', async (req, res, next) => {
    try {
      const { usuario, cantidad, accion } = req.body || {};
      const id = String(usuario || '');
      const n = Number(cantidad);
      if (!DISCORD_ID.test(id)) throw appError(400, 'ID de Discord no válido.');
      if (!Number.isInteger(n) || n < 1 || n > 10_000_000) throw appError(400, 'La cantidad debe estar entre 1 y 10.000.000.');
      if (accion !== 'add' && accion !== 'quit') throw appError(400, 'Acción no válida.');
      const m = await member(id);
      const nombre = m?.nick || m?.user?.global_name || m?.user?.username || 'Usuario';

      const { data: row, error } = await supabaseAdmin.from('user_levels').select('*').eq('user_id', id).maybeSingle();
      if (error) throw error;
      const antes = Number(row?.total_xp) || 0;
      const nivelAntes = levelFromTotalXp(antes);
      const total = Math.max(0, antes + (accion === 'add' ? n : -n));
      const nivel = levelFromTotalXp(total);
      const payload = { username: nombre, total_xp: total, level: nivel, xp: progressXp(total, nivel) };
      if (row) {
        const { error: e2 } = await supabaseAdmin.from('user_levels').update(payload).eq('user_id', id);
        if (e2) throw e2;
      } else {
        const { error: e3 } = await supabaseAdmin.from('user_levels')
          .insert({ user_id: id, messages: 0, last_xp_gain: 0, ...payload });
        if (e3) throw e3;
      }

      // Igual que _sync_level_roles: roles de nivel según el nivel resultante.
      let rolesError = null;
      if (nivel !== nivelAntes) {
        const tiene = new Set(m?.roles || []);
        for (const umbral of LEVEL_ROLE_LEVELS) {
          const rol = levelRole(umbral);
          if (!rol) continue;
          const debe = nivel >= umbral;
          try {
            if (debe && !tiene.has(rol)) await discord('PUT', `/guilds/${guildId}/members/${id}/roles/${rol}`, { reason: `Ajuste automático por nivel ${nivel}` });
            if (!debe && tiene.has(rol)) await discord('DELETE', `/guilds/${guildId}/members/${id}/roles/${rol}`, { reason: `Ajuste automático por nivel ${nivel}` });
          } catch (e) { rolesError = e.message; }
        }
      }
      await registrar(req.adminId, accion === 'add' ? 'addxp' : 'quitxp', id, { cantidad: n, antes, despues: total });
      res.json({ ok: true, nombre, nivelAntes, nivel, totalXp: total, rolesError });
    } catch (e) { next(e); }
  });

  // Moderación del bot de seguridad.
  router.post('/moderacion', async (req, res, next) => {
    try {
      const { accion, usuario, motivo, minutos } = req.body || {};
      const id = String(usuario || '');
      const razon = String(motivo || '').trim().slice(0, 400);
      if (!DISCORD_ID.test(id)) throw appError(400, 'ID de Discord no válido.');
      if (id === req.adminId) throw appError(400, 'No puedes aplicarte una sanción a ti mismo.');
      if (!['expulsar', 'banear', 'desbanear', 'silenciar', 'quitar-silencio'].includes(accion)) throw appError(400, 'Acción no válida.');
      if (accion !== 'desbanear' && accion !== 'quitar-silencio' && razon.length < 3) throw appError(400, 'Indica el motivo (mínimo 3 caracteres).');
      const reason = `[Web · admin ${req.adminId}] ${razon || accion}`;

      if (accion !== 'desbanear') {
        const objetivo = await member(id).catch(e => { if (e.status === 404 && accion === 'banear') return null; throw e; });
        if (objetivo?.roles?.includes(ROLE_ADMIN)) throw appError(403, 'No se puede sancionar a otro administrador desde la web.');
      }

      let detalle = { motivo: razon };
      if (accion === 'expulsar') await discord('DELETE', `/guilds/${guildId}/members/${id}`, { reason });
      if (accion === 'banear') await discord('PUT', `/guilds/${guildId}/bans/${id}`, { reason, body: { delete_message_seconds: 0 } });
      if (accion === 'desbanear') await discord('DELETE', `/guilds/${guildId}/bans/${id}`, { reason });
      if (accion === 'silenciar') {
        const min = Number(minutos);
        if (!Number.isInteger(min) || min < 1 || min > 40320) throw appError(400, 'Duración entre 1 minuto y 28 días.');
        const hasta = new Date(Date.now() + min * 60_000).toISOString();
        await discord('PATCH', `/guilds/${guildId}/members/${id}`, { reason, body: { communication_disabled_until: hasta } });
        detalle = { ...detalle, minutos: min, hasta };
      }
      if (accion === 'quitar-silencio') await discord('PATCH', `/guilds/${guildId}/members/${id}`, { reason, body: { communication_disabled_until: null } });

      await registrar(req.adminId, accion, id, detalle);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // Últimas acciones hechas desde la web.
  router.get('/historial', async (req, res, next) => {
    try {
      const { data, error } = await supabaseAdmin.from('admin_acciones_web')
        .select('creado_en,admin_id,accion,objetivo_id,detalle').order('creado_en', { ascending: false }).limit(30);
      res.json({ acciones: error ? [] : data || [], disponible: !error });
    } catch (e) { next(e); }
  });

  router.use((err, req, res, _next) => {
    const status = Number(err?.status) || 500;
    if (status >= 500) console.error('[admin]', err?.message || err);
    res.status(status).json({ error: status >= 500 && !err?.status ? 'Error interno.' : err.message });
  });

  return router;
}
