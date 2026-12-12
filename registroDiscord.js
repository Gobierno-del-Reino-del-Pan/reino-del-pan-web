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
// Al cerrar: nadie escribe (mensajes, hilos ni mensajes en hilos); se puede seguir leyendo.
const NO_ESCRIBIR = ESCRIBIR | (1n << 35n) | (1n << 36n) | (1n << 38n);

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

// ── Cierre del canal del expediente (comprobado contra Discord) ─────────────
export const CONCLUIDOS = ['resuelto', 'rechazado', 'cancelado'];
const ABIERTOS_EXP = ['recibido', 'en_revision', 'requerido'];
const rolesTramitadores = () => [ROLES.staff, ROLES.funcionario, ROLES.admin];
const bits = v => { try { return BigInt(v || 0); } catch { return 0n; } };

/** Lee el canal: null si ya no existe. */
async function leerCanal(canalId) {
  try { return await discord('GET', `/channels/${canalId}`); }
  catch (e) { if (e.status === 404) return null; throw e; }
}

/** Pone los permisos de escritura (true: participar; false: solo leer) y comprueba que han quedado así. */
async function permisosCanal(canalId, discordId, escribir) {
  if (!token()) return { ok: false, error: 'falta DISCORD_TOKEN' };
  try {
    const actual = await leerCanal(canalId);
    if (!actual) return { ok: !escribir, inexistente: true, error: escribir ? 'el canal ya no existe' : undefined };
    const cuerpo = escribir ? { allow: PARTICIPAR, deny: '0' } : { allow: SOLO_LEER, deny: String(NO_ESCRIBIR) };
    for (const rol of rolesTramitadores()) await discord('PUT', `/channels/${canalId}/permissions/${rol}`, { type: 0, ...cuerpo });
    // Si el ciudadano ya no está en el servidor, Discord puede rechazar su permiso: entonces no ve el canal.
    if (discordId) await discord('PUT', `/channels/${canalId}/permissions/${discordId}`, { type: 1, ...cuerpo }).catch(e => { if (![400, 404].includes(e.status)) throw e; });
    // Comprobación: se vuelve a leer el canal y se mira cada permiso.
    const canal = await leerCanal(canalId);
    if (!canal) return { ok: !escribir, inexistente: true };
    const porId = new Map((canal.permission_overwrites || []).map(o => [String(o.id), o]));
    const bien = o => (escribir ? (bits(o?.allow) & ESCRIBIR) !== 0n && (bits(o?.deny) & ESCRIBIR) === 0n : (bits(o?.deny) & ESCRIBIR) !== 0n && (bits(o?.allow) & ESCRIBIR) === 0n);
    const mal = rolesTramitadores().filter(r => !bien(porId.get(r)));
    const ciudadano = discordId ? porId.get(String(discordId)) : null;
    if (ciudadano && !bien(ciudadano)) mal.push('ciudadano');
    return mal.length ? { ok: false, error: `permisos sin aplicar (${mal.join(', ')})` } : { ok: true };
  } catch (e) { return { ok: false, error: e?.message || 'error de Discord' }; }
}
export const cerrarCanal = (canalId, discordId) => permisosCanal(canalId, discordId, false);
export const abrirCanal = (canalId, discordId) => permisosCanal(canalId, discordId, true);

/** Borra el canal y comprueba que ya no existe. */
export async function eliminarCanal(canalId) {
  if (!token()) return { ok: false, error: 'falta DISCORD_TOKEN' };
  try {
    await discord('DELETE', `/channels/${canalId}`).catch(e => { if (e.status !== 404) throw e; });
    return (await leerCanal(canalId)) ? { ok: false, error: 'el canal sigue existiendo' } : { ok: true };
  } catch (e) { return { ok: false, error: e?.message || 'error de Discord' }; }
}

/**
 * Estado del canal según el expediente:
 * abierto · cerrado (solo lectura) · borrado (archivado) · pendiente (Discord no lo ha aplicado aún) · sin_canal.
 */
export function estadoCanal(t) {
  if (t.estado === 'archivado') return t.canal_id ? 'pendiente' : 'borrado';
  // Sin canal: «borrado» si se borró a mano (queda la fecha de cierre), «sin_canal» si nunca lo tuvo.
  if (!t.canal_id) return t.canal_cerrado_at ? 'borrado' : 'sin_canal';
  if (CONCLUIDOS.includes(t.estado)) return t.canal_cerrado_at ? 'cerrado' : 'pendiente';
  return t.canal_cerrado_at ? 'pendiente' : 'abierto';
}

/**
 * Deja el canal como corresponde al estado del expediente y lo comprueba:
 * concluido → cerrado; archivado → borrado; reabierto → abierto.
 * Guarda el resultado en la base de datos. Devuelve { estado, error? }.
 */
export async function sincronizarCanal(db, t) {
  const antes = estadoCanal(t);
  if (antes !== 'pendiente') return { estado: antes };
  let r, cambios;
  if (t.estado === 'archivado') { r = await eliminarCanal(t.canal_id); cambios = { canal_id: null, canal_cerrado_at: null }; }
  else if (CONCLUIDOS.includes(t.estado)) { r = await cerrarCanal(t.canal_id, t.discord_id); cambios = r.inexistente ? { canal_id: null, canal_cerrado_at: null } : { canal_cerrado_at: new Date().toISOString() }; }
  else if (ABIERTOS_EXP.includes(t.estado)) { r = await abrirCanal(t.canal_id, t.discord_id); cambios = { canal_cerrado_at: null }; }
  else return { estado: antes };
  if (!r.ok) {
    console.error('[registro] canal', t.numero || t.id, r.error);
    return { estado: 'pendiente', error: r.error };
  }
  const { error } = await db.from('carpeta_tramites').update(cambios).eq('id', t.id);
  if (error) return { estado: 'pendiente', error: error.message };
  Object.assign(t, cambios);
  return { estado: estadoCanal(t) };
}

let ultimaRevision = 0;
/**
 * Repasa los expedientes con el canal pendiente (cerrar, borrar o reabrir) y lo reintenta.
 * Como mucho cada 5 minutos y unos pocos cada vez.
 */
export async function revisarCanales(db, { forzar = false } = {}) {
  if (!token() || (!forzar && Date.now() - ultimaRevision < 5 * 60_000)) return [];
  ultimaRevision = Date.now();
  const campos = 'id,numero,discord_id,estado,canal_id,canal_cerrado_at';
  const consultas = await Promise.all([
    db.from('carpeta_tramites').select(campos).in('estado', CONCLUIDOS).not('canal_id', 'is', null).is('canal_cerrado_at', null).limit(5),
    db.from('carpeta_tramites').select(campos).eq('estado', 'archivado').not('canal_id', 'is', null).limit(5),
    db.from('carpeta_tramites').select(campos).in('estado', ABIERTOS_EXP).not('canal_id', 'is', null).not('canal_cerrado_at', 'is', null).limit(5),
  ]);
  const hechos = [];
  for (const { data } of consultas) for (const t of data || []) hechos.push({ numero: t.numero, ...(await sincronizarCanal(db, t)) });
  return hechos;
}
