/**
 * Discord para el Registro General: roles de los tramitadores y un canal por expediente.
 *
 * Todo es "mejor esfuerzo": si Discord falla (sin permisos, categoría llena…), el
 * expediente se registra igual y el fallo queda en el log. El bot necesita, en la
 * categoría del registro, los permisos Gestionar canales y Gestionar permisos.
 */
const API = 'https://discord.com/api/v10';
const DISCORD_ID = /^\d{15,22}$/;

export const GUILD = () => String(process.env.GUILD_ID || '1559527103420965016');
export const ROLES = {
  get admin() { return process.env.ROLE_ADMIN || '1559527105509720080'; },
  get staff() { return process.env.ROLE_STAFF || '1559527105472106559'; },
  get funcionario() { return process.env.ROLE_FUNCIONARIO || '1559527104918585404'; },
};
const CATEGORIA = () => process.env.REGISTRO_CATEGORIA_ID || '1559527111046205456';
const token = () => String(process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || '').trim();
const EXTRA_ADMIN_IDS = () => new Set(String(process.env.ADMIN_DISCORD_IDS || '').split(',').map(s => s.trim()).filter(id => DISCORD_ID.test(id)));

// VIEW_CHANNEL | SEND_MESSAGES | EMBED_LINKS | ATTACH_FILES | READ_MESSAGE_HISTORY
const VER = 1n << 10n, ESCRIBIR = 1n << 11n;
const PARTICIPAR = String(VER | ESCRIBIR | (1n << 14n) | (1n << 15n) | (1n << 16n));
const SOLO_LEER = String(VER | (1n << 16n));

export const COLORES = { info: 0x6a4378, ok: 0x2e8b57, aviso: 0xd98e04, error: 0xc0392b };

function discordError(status, data) {
  const e = new Error(`Discord ${status}${data?.message ? `: ${data.message}` : ''}`);
  e.status = status; e.codigo = data?.code; return e;
}

export async function discord(method, path, body, { reintentar = true } = {}) {
  if (!token()) throw discordError(503, { message: 'falta DISCORD_TOKEN' });
  const r = await fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bot ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000),
  });
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 429 && reintentar) {
    await new Promise(ok => setTimeout(ok, Math.min(5000, (Number(data?.retry_after) || 1) * 1000)));
    return discord(method, path, body, { reintentar: false });
  }
  if (!r.ok) throw discordError(r.status, data);
  return data;
}

// ── Roles de tramitador (consulta en vivo con caché corta) ──────────────────
const cacheRoles = new Map();
export async function rolesDe(id) {
  const hit = cacheRoles.get(id);
  if (hit && hit.hasta > Date.now()) return hit.roles;
  let roles = null;
  try { roles = (await discord('GET', `/guilds/${GUILD()}/members/${id}`))?.roles || []; }
  catch (e) { if (e.status !== 404) throw e; roles = null; }
  cacheRoles.set(id, { roles, hasta: Date.now() + 30_000 });
  if (cacheRoles.size > 2000) cacheRoles.delete(cacheRoles.keys().next().value);
  return roles;
}

/** 'admin' | 'staff' | 'funcionario' | null (el de más rango). */
export async function rolTramitador(id) {
  if (EXTRA_ADMIN_IDS().has(id)) return 'admin';
  const roles = await rolesDe(id);
  if (!roles) return null;
  if (roles.includes(ROLES.admin)) return 'admin';
  if (roles.includes(ROLES.staff)) return 'staff';
  if (roles.includes(ROLES.funcionario)) return 'funcionario';
  return null;
}

let botId = null;
async function idDelBot() {
  if (!botId) botId = (await discord('GET', '/users/@me'))?.id || null;
  return botId;
}

/** "0001/2026/PQUE" → "0001-2026-pque" */
export const nombreCanal = numero => String(numero).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);

/**
 * Crea el canal del expediente en la categoría del registro.
 * Lo ven el ciudadano, staff, funcionarios y administradores; nadie más.
 */
export async function crearCanalExpediente({ numero, discordId, asunto, procedimiento, enlace }) {
  if (!token()) return null;
  const bot = await idDelBot().catch(() => null);
  const base = [
    { id: GUILD(), type: 0, deny: String(VER), allow: '0' },
    ...[ROLES.staff, ROLES.funcionario, ROLES.admin].map(id => ({ id, type: 0, allow: PARTICIPAR, deny: '0' })),
    ...(bot ? [{ id: bot, type: 1, allow: PARTICIPAR, deny: '0' }] : []),
  ];
  const datos = {
    name: nombreCanal(numero), type: 0, parent_id: CATEGORIA(),
    topic: `${numero} · ${procedimiento} · ${asunto}`.slice(0, 1024),
  };
  let canal;
  try {
    canal = await discord('POST', `/guilds/${GUILD()}/channels`, { ...datos, permission_overwrites: [...base, { id: discordId, type: 1, allow: PARTICIPAR, deny: '0' }] });
  } catch (e) {
    // Si el ciudadano ya no está en el servidor, Discord rechaza su permiso: se crea sin él.
    if (e.status !== 400) throw e;
    canal = await discord('POST', `/guilds/${GUILD()}/channels`, { ...datos, permission_overwrites: base });
  }
  await discord('POST', `/channels/${canal.id}/messages`, {
    content: `<@${discordId}> tu expediente **${numero}** ha quedado registrado. Aquí podrás hablar con la Administración sobre él.`,
    allowed_mentions: { users: [discordId] },
    embeds: [{
      title: `📥 Registro de entrada · ${numero}`, color: COLORES.info,
      description: `**${procedimiento}**\n${asunto}`.slice(0, 4000),
      fields: [{ name: 'Seguimiento', value: `[Abrir en la sede](${enlace})`, inline: true }],
      timestamp: new Date().toISOString(),
    }],
  }).catch(e => console.error('[registro] mensaje inicial', e?.message));
  return canal.id;
}

/** Publica un aviso en el canal del expediente (sin mencionar a nadie). */
export async function publicarEnCanal(canalId, { titulo, texto = '', color = COLORES.info, campos = [], enlace = null }) {
  if (!canalId || !token()) return;
  try {
    await discord('POST', `/channels/${canalId}/messages`, {
      allowed_mentions: { parse: [] },
      embeds: [{
        title: String(titulo).slice(0, 256), color,
        description: String(texto || '').slice(0, 3500) || undefined,
        fields: [...campos, ...(enlace ? [{ name: 'Sede', value: `[Abrir expediente](${enlace})`, inline: true }] : [])]
          .slice(0, 10).map(c => ({ name: String(c.name).slice(0, 256), value: String(c.value || '—').slice(0, 1024), inline: !!c.inline })),
        timestamp: new Date().toISOString(),
      }],
    });
  } catch (e) { console.error('[registro] publicar en canal', e?.message); }
}

/** El ciudadano deja de poder escribir (expediente cerrado) o vuelve a poder (reabierto). */
export async function permisoCiudadano(canalId, discordId, escribir) {
  if (!canalId || !token()) return;
  try {
    await discord('PUT', `/channels/${canalId}/permissions/${discordId}`,
      { type: 1, allow: escribir ? PARTICIPAR : SOLO_LEER, deny: escribir ? '0' : String(ESCRIBIR) });
  } catch (e) { console.error('[registro] permisos del canal', e?.message); }
}

export async function borrarCanal(canalId) {
  if (!canalId || !token()) return;
  try { await discord('DELETE', `/channels/${canalId}`); }
  catch (e) { if (e.status !== 404) console.error('[registro] borrar canal', e?.message); }
}
