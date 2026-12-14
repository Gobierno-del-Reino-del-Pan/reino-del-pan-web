/**
 * Aiяǝ · fase V (e): WhatUP, mensajería entre ciudadanos con DPI verificado.
 *
 *   GET    /aire/whatup                         Lista de chats con no leídos.
 *   POST   /aire/whatup/directo                 Abre (o recupera) el chat con alguien.
 *   POST   /aire/whatup/grupos                  Crea un grupo.
 *   GET    /aire/whatup/:id?despues=|antes=     Chat, miembros y mensajes (marca leídos).
 *   POST   /aire/whatup/:id/mensajes            Envía un texto.
 *   POST   /aire/whatup/:id/fotos?pie=          Envía una foto (cuerpo: la imagen).
 *   DELETE /aire/whatup/:id/mensajes/:m         Borra un mensaje propio.
 *   POST   /aire/whatup/:id/escribiendo         «Escribiendo…».
 *   PATCH  /aire/whatup/:id                     Nombre/descripción (admin) o silenciar.
 *   POST   /aire/whatup/:id/foto                Foto del grupo (admin).
 *   POST   /aire/whatup/:id/miembros            Añadir personas (admin).
 *   DELETE /aire/whatup/:id/miembros/:uid       Echar (admin) o salir (uno mismo).
 *   POST   /aire/whatup/:id/admins/:uid         Hacer o quitar admin.
 *   POST   /aire/whatup/bloqueos                Bloquear o desbloquear a alguien.
 *   POST   /aire/whatup/denuncias               Denunciar un mensaje o a una persona.
 *
 * Dinero: /aire/banco/enviar y /aire/banco/pedir aceptan `chat` y, después de
 * mover el dinero, llaman a apuntarDinero() para dejar el mensaje en el chat.
 *
 * Tablas y bandeja en sql/029_whatup.sql. Los mensajes NO van cifrados de
 * extremo a extremo; las fotos están en un bucket privado con URL firmada.
 * No hay conexión abierta (Vercel no la mantiene): la app pregunta cada pocos
 * segundos con ?despues=<último id>.
 */
import { randomUUID } from 'node:crypto';
import { raw } from 'express';
import { avisarPush } from './push.js';
import { fotosDe } from './fotos.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCORD_ID = /^\d{15,22}$/;
const BUCKET = 'whatup';
const MAX_GRUPO = 100;
const MAX_TEXTO = 2000;
const POR_PAGINA = 50;
const MENSAJES_MINUTO = 30;
const FOTOS_HORA = 20;
const GRUPOS_DIA = 10;
const URL_HORAS = 6;
const ESCRIBIENDO_S = 6;
const ACTIVO_S = 12;   // con el chat abierto en los últimos 12 s no se manda push

const limpio = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const linea = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const claveDirecto = (a, b) => [String(a), String(b)].sort().join(':');

/** Comprueba la cabecera de la imagen: devuelve la extensión o null. */
export function tipoImagen(buf, ct) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  if (ct === 'image/png' && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (ct === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (ct === 'image/webp' && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Texto corto para la lista de chats y el aviso push. */
export function resumen(m) {
  if (!m) return null;
  if (m.borrado) return 'Mensaje eliminado';
  if (m.tipo === 'foto') return m.texto ? `📷 ${m.texto}` : '📷 Foto';
  if (m.tipo === 'pago') return `💸 ${m.texto || 'Pago'}`;
  if (m.tipo === 'solicitud') return `🧾 ${m.texto || 'Solicitud de dinero'}`;
  if (m.tipo === 'pokemon') return `🎁 ${m.texto || 'Pokémon'}`;
  return m.texto || '';
}

const pd = n => `${Number(n || 0).toLocaleString('es-ES')} Ᵽ`;

/**
 * Deja en un chat directo el rastro de un envío o una solicitud de dinero ya
 * hecha. Solo si `chat` es el chat directo entre autor y otro; si no, nada.
 * No manda push: el Banco ya avisa con notificar().
 */
export async function apuntarDinero(db, { chat, autor, otro, tipo, importe, concepto, movimiento = null, solicitud = null }) {
  if (!UUID.test(String(chat || '')) || !['pago', 'solicitud'].includes(tipo)) return null;
  const { data: c } = await db.from('whatup_chats').select('id,clave').eq('id', chat).limit(1);
  if (!c?.[0] || c[0].clave !== claveDirecto(autor, otro)) return null;
  const datos = { importe: Number(importe), concepto: concepto || null, ...(movimiento ? { movimiento: String(movimiento) } : {}), ...(solicitud ? { solicitud: String(solicitud) } : {}) };
  const texto = `${tipo === 'pago' ? 'Pago' : 'Solicitud'} de ${pd(importe)}${concepto ? ` · ${concepto}` : ''}`.slice(0, 300);
  const { data, error } = await db.from('whatup_mensajes').insert({ chat, autor, tipo, texto, datos }).select('id');
  if (error) throw error;
  await db.from('whatup_miembros').update({ salido_at: null }).eq('chat', chat).not('salido_at', 'is', null);
  await db.from('whatup_miembros').update({ leido_hasta: data[0].id }).eq('chat', chat).eq('discord_id', autor);
  return data[0].id;
}

/** ¿Es `chat` el chat directo entre a y b? (y ninguno ha bloqueado al otro) */
export async function chatDirectoEntre(db, chat, a, b) {
  if (!UUID.test(String(chat || ''))) return { ok: false };
  const { data: c } = await db.from('whatup_chats').select('id,clave').eq('id', chat).limit(1);
  if (!c?.[0] || c[0].clave !== claveDirecto(a, b)) return { ok: false };
  const { data: bl } = await db.from('whatup_bloqueos').select('quien').or(`and(quien.eq.${a},a.eq.${b}),and(quien.eq.${b},a.eq.${a})`);
  return { ok: true, bloqueado: !!bl?.length };
}

/**
 * Deja en el chat directo la tarjeta de un Pokémon ya transferido.
 * `captura`: { pokemon_id, pokemon_name, level, is_shiny, ball_used }.
 */
export async function apuntarPokemon(db, { chat, autor, otro, captura }) {
  if (!(await chatDirectoEntre(db, chat, autor, otro)).ok) return null;
  const datos = {
    pokemon_id: Number(captura.pokemon_id) || 0, nombre: String(captura.pokemon_name || 'Pokémon').slice(0, 60),
    nivel: Number(captura.level) || 1, shiny: !!captura.is_shiny, ball: String(captura.ball_used || 'pokeball').slice(0, 30),
  };
  const texto = `${datos.shiny ? '✨ ' : ''}${datos.nombre} (Nv. ${datos.nivel})`;
  const { data, error } = await db.from('whatup_mensajes').insert({ chat, autor, tipo: 'pokemon', texto, datos }).select('id');
  if (error) throw error;
  await db.from('whatup_miembros').update({ salido_at: null }).eq('chat', chat).not('salido_at', 'is', null);
  await db.from('whatup_miembros').update({ leido_hasta: data[0].id }).eq('chat', chat).eq('discord_id', autor);
  return data[0].id;
}

export function montarAireWhatup(router, { supabaseAdmin: db, appError, requireResult }) {
  // ── Ayudas ────────────────────────────────────────────────────────────────
  /** Map id → { id, usuario, nombre, avatar } (nombre del DPI si lo hay). */
  async function personas(ids) {
    const lista = [...new Set(ids.filter(Boolean).map(String))];
    const m = new Map();
    if (!lista.length) return m;
    const [usuarios, ver, fotos] = await Promise.all([
      db.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', lista).then(requireResult),
      db.from('verificados').select('discord_id,discord_username,dpi').in('discord_id', lista).then(requireResult),
      fotosDe(db, lista),
    ]);
    const numeros = [...new Set((ver || []).map(v => v.dpi).filter(Boolean))];
    const fichas = numeros.length ? requireResult(await db.from('dpis').select('dpi_number,nombre,apellidos').in('dpi_number', numeros)) || [] : [];
    const ficha = new Map(fichas.map(d => [d.dpi_number, `${d.nombre || ''} ${d.apellidos || ''}`.trim()]));
    for (const id of lista) m.set(id, { id, usuario: null, nombre: null, avatar: null });
    for (const v of ver || []) Object.assign(m.get(String(v.discord_id)), { usuario: v.discord_username || null, nombre: ficha.get(v.dpi) || null });
    for (const u of usuarios || []) {
      const p = m.get(String(u.discord_id));
      p.usuario = u.username || p.usuario; p.avatar = u.avatar_url || null;
    }
    for (const [id, url] of fotos) if (m.has(id)) m.get(id).avatar = url;
    return m;
  }
  const persona = (m, id) => m.get(String(id)) || { id: String(id), usuario: null, nombre: null, avatar: null };
  const llamar = p => p?.nombre || (p?.usuario ? `@${p.usuario}` : 'Alguien');

  async function verificados(ids) {
    const filas = requireResult(await db.from('verificados').select('discord_id,dpi').in('discord_id', ids)) || [];
    return new Set(filas.filter(f => f.dpi).map(f => String(f.discord_id)));
  }

  async function firmar(rutas) {
    const unicas = [...new Set(rutas.filter(Boolean))];
    if (!unicas.length) return new Map();
    const { data, error } = await db.storage.from(BUCKET).createSignedUrls(unicas, URL_HORAS * 3600);
    if (error) return new Map();
    return new Map((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
  }

  /** El chat y mi fila de miembro; 404 si no estoy dentro. */
  async function miChat(id, yo, { soloActivo = true } = {}) {
    if (!UUID.test(String(id))) throw appError(404, 'Ese chat no existe.');
    const [chat, yoM] = await Promise.all([
      db.from('whatup_chats').select('id,tipo,clave,nombre,descripcion,foto,creado_por,created_at').eq('id', id).limit(1).then(requireResult),
      db.from('whatup_miembros').select('rol,leido_hasta,silenciado,salido_at').eq('chat', id).eq('discord_id', yo).limit(1).then(requireResult),
    ]);
    const c = chat?.[0], m = yoM?.[0];
    if (!c || !m || (soloActivo && m.salido_at && c.tipo === 'grupo')) throw appError(404, 'Ese chat no existe o ya no estás en él.');
    return { c, m };
  }
  const exigirAdmin = m => { if (m.rol !== 'admin') throw appError(403, 'Solo los administradores del grupo pueden hacer eso.'); };

  async function bloqueoEntre(a, b) {
    const filas = requireResult(await db.from('whatup_bloqueos').select('quien,a')
      .or(`and(quien.eq.${a},a.eq.${b}),and(quien.eq.${b},a.eq.${a})`)) || [];
    return { yoBloqueo: filas.some(f => f.quien === a), meBloquea: filas.some(f => f.quien === b) };
  }

  async function sistema(chat, autor, texto) {
    requireResult(await db.from('whatup_mensajes').insert({ chat, autor, tipo: 'sistema', texto: texto.slice(0, 300) }).select('id'));
  }

  async function limiteMensajes(yo) {
    const desde = new Date(Date.now() - 60_000).toISOString();
    const { count, error } = await db.from('whatup_mensajes').select('id', { count: 'exact', head: true }).eq('autor', yo).gte('created_at', desde);
    if (error) throw error;
    if ((count || 0) >= MENSAJES_MINUTO) throw appError(429, 'Vas muy rápido. Espera un momento antes de seguir escribiendo.');
  }

  /** Antes de escribir: en un directo, nadie bloqueado; el otro vuelve a ver el chat. */
  async function puedoEscribir(c, yo) {
    if (c.tipo !== 'directo') return;
    const otro = c.clave.split(':').find(x => x !== yo);
    const b = await bloqueoEntre(yo, otro);
    if (b.yoBloqueo) throw appError(403, 'Has bloqueado a esta persona. Desbloquéala para escribirle.');
    if (b.meBloquea) throw appError(403, 'No puedes escribir a esta persona.');
    requireResult(await db.from('whatup_miembros').update({ salido_at: null }).eq('chat', c.id).not('salido_at', 'is', null).select('discord_id'));
  }

  function mensajeVista(x, gente, urls, citados) {
    const borrado = !!x.borrado_at;
    const r = x.responde_a ? citados.get(x.responde_a) : null;
    const d = x.datos || {};
    return {
      dinero: x.tipo === 'pago' || x.tipo === 'solicitud' ? { importe: Number(d.importe) || 0, concepto: d.concepto || null, solicitud: d.solicitud || null } : null,
      pokemon: x.tipo === 'pokemon' ? { id: Number(d.pokemon_id) || 0, nombre: d.nombre || 'Pokémon', nivel: Number(d.nivel) || 1, shiny: !!d.shiny, ball: d.ball || 'pokeball' } : null,
      id: x.id, autor: String(x.autor), tipo: x.tipo, fecha: x.created_at, borrado,
      texto: borrado ? null : x.texto, foto: borrado || !x.foto ? null : urls.get(x.foto) || null,
      respondeA: r ? { id: r.id, autor: persona(gente, r.autor), tipo: r.tipo, texto: r.borrado_at ? 'Mensaje eliminado' : resumen(r) } : null,
    };
  }

  /** Avisos push a quien no tenga el chat abierto ni silenciado. */
  async function avisar(c, yo, texto) {
    const desde = new Date(Date.now() - ACTIVO_S * 1000).toISOString();
    const filas = requireResult(await db.from('whatup_miembros').select('discord_id,silenciado,activo_at')
      .eq('chat', c.id).is('salido_at', null).neq('discord_id', yo)) || [];
    const ids = filas.filter(f => !f.silenciado && !(f.activo_at && f.activo_at > desde)).map(f => f.discord_id);
    if (!ids.length) return;
    const yoP = persona(await personas([yo]), yo);
    const grupo = c.tipo === 'grupo';
    await avisarPush(db, ids, {
      titulo: grupo ? c.nombre : llamar(yoP),
      cuerpo: grupo ? `${llamar(yoP)}: ${texto}` : texto,
      enlace: `/app/whatup/${c.id}`, tag: `whatup-${c.id}`, icono: '/app/whatup.png',
    });
  }

  async function publicar(c, yo, fila) {
    const m = requireResult(await db.from('whatup_mensajes').insert({ chat: c.id, autor: yo, ...fila })
      .select('id,autor,tipo,texto,foto,responde_a,created_at,borrado_at'))?.[0];
    requireResult(await db.from('whatup_miembros').update({ leido_hasta: m.id, escribiendo_at: null }).eq('chat', c.id).eq('discord_id', yo).select('discord_id'));
    // Se espera al push: en Vercel la función se congela al responder.
    await avisar(c, yo, resumen({ tipo: m.tipo, texto: m.texto })).catch(e => console.error('[whatup push]', e?.message || e));
    return m;
  }

  async function respondeA(chat, valor) {
    const n = Number(valor);
    if (!valor || !Number.isSafeInteger(n)) return null;
    const r = requireResult(await db.from('whatup_mensajes').select('id').eq('id', n).eq('chat', chat).limit(1))?.[0];
    return r ? r.id : null;
  }

  // ── Lista de chats ────────────────────────────────────────────────────────
  router.get('/aire/whatup', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const [filas, bloq] = await Promise.all([
        db.rpc('whatup_bandeja', { p_usuario: yo }).then(requireResult),
        db.from('whatup_bloqueos').select('a').eq('quien', yo).then(requireResult),
      ]);
      const lista = filas || [];
      const gente = await personas(lista.flatMap(f => [f.otro, f.ult_autor]));
      const urls = await firmar(lista.map(f => f.foto));
      res.set('Cache-Control', 'private, no-store');
      res.json({
        chats: lista.map(f => ({
          id: f.chat, tipo: f.tipo, nombre: f.tipo === 'grupo' ? f.nombre : null,
          foto: f.foto ? urls.get(f.foto) || null : null,
          con: f.otro ? persona(gente, f.otro) : null,
          miembros: f.miembros, sinLeer: f.sin_leer, silenciado: f.silenciado, rol: f.rol, fecha: f.ultimo_at,
          ultimo: f.ult_id ? { autor: persona(gente, f.ult_autor), mio: f.ult_autor === yo, tipo: f.ult_tipo,
            texto: resumen({ tipo: f.ult_tipo, texto: f.ult_texto, borrado: f.ult_borrado }) } : null,
        })),
        bloqueados: (bloq || []).map(b => String(b.a)),
      });
    } catch (e) { next(e); }
  });

  // ── Crear chats ───────────────────────────────────────────────────────────
  router.post('/aire/whatup/directo', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const con = String(req.body?.con || '');
      if (!DISCORD_ID.test(con) || con === yo) throw appError(400, 'Elige a otra persona.');
      if (!(await verificados([con])).has(con)) throw appError(409, 'Esa persona no tiene un DPI verificado.');
      if ((await bloqueoEntre(yo, con)).meBloquea) throw appError(403, 'No puedes escribir a esta persona.');
      const clave = claveDirecto(yo, con);
      let c = requireResult(await db.from('whatup_chats').select('id').eq('clave', clave).limit(1))?.[0];
      if (!c) {
        const { data, error } = await db.from('whatup_chats').insert({ tipo: 'directo', clave, creado_por: yo }).select('id');
        if (error && error.code !== '23505') throw error;
        c = data?.[0] || requireResult(await db.from('whatup_chats').select('id').eq('clave', clave).limit(1))?.[0];
        requireResult(await db.from('whatup_miembros').upsert([{ chat: c.id, discord_id: yo }, { chat: c.id, discord_id: con }],
          { onConflict: 'chat,discord_id', ignoreDuplicates: true }).select('discord_id'));
      }
      // Si lo había quitado de mi lista, vuelve.
      requireResult(await db.from('whatup_miembros').update({ salido_at: null }).eq('chat', c.id).eq('discord_id', yo).select('discord_id'));
      res.status(201).json({ id: c.id });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/grupos', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const nombre = linea(req.body?.nombre, 60);
      if (!nombre) throw appError(400, 'Ponle un nombre al grupo.');
      const pedidos = [...new Set((Array.isArray(req.body?.miembros) ? req.body.miembros : []).map(String))].filter(id => DISCORD_ID.test(id) && id !== yo);
      if (!pedidos.length) throw appError(400, 'Añade al menos a una persona.');
      if (pedidos.length + 1 > MAX_GRUPO) throw appError(400, `Un grupo puede tener ${MAX_GRUPO} personas como mucho.`);
      const desde = new Date(Date.now() - 86_400_000).toISOString();
      const { count } = await db.from('whatup_chats').select('id', { count: 'exact', head: true }).eq('creado_por', yo).eq('tipo', 'grupo').gte('created_at', desde);
      if ((count || 0) >= GRUPOS_DIA) throw appError(429, 'Has creado muchos grupos hoy. Prueba mañana.');
      const ok = await verificados(pedidos);
      const meBloquean = new Set((requireResult(await db.from('whatup_bloqueos').select('quien').eq('a', yo).in('quien', pedidos)) || []).map(b => String(b.quien)));
      const entran = pedidos.filter(id => ok.has(id) && !meBloquean.has(id));
      if (!entran.length) throw appError(409, 'Ninguna de esas personas puede entrar en el grupo.');
      const c = requireResult(await db.from('whatup_chats').insert({ tipo: 'grupo', nombre, descripcion: linea(req.body?.descripcion, 300) || null, creado_por: yo }).select('id,tipo,nombre'))[0];
      // Todas las filas con las mismas columnas: en un insert múltiple, la que falta llega como NULL.
      const alta = await db.from('whatup_miembros')
        .insert([{ chat: c.id, discord_id: yo, rol: 'admin' }, ...entran.map(id => ({ chat: c.id, discord_id: id, rol: 'miembro' }))]).select('discord_id');
      if (alta.error) { await db.from('whatup_chats').delete().eq('id', c.id); throw alta.error; }
      const yoP = persona(await personas([yo]), yo);
      await sistema(c.id, yo, `${llamar(yoP)} ha creado el grupo «${nombre}»`);
      await avisar(c, yo, `${llamar(yoP)} te ha añadido al grupo`).catch(() => {});
      res.status(201).json({ id: c.id, fuera: pedidos.length - entran.length });
    } catch (e) { next(e); }
  });

  // ── Bloqueos y denuncias (antes de /:id para que no choquen) ──────────────
  router.post('/aire/whatup/bloqueos', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const a = String(req.body?.a || '');
      if (!DISCORD_ID.test(a) || a === yo) throw appError(400, 'Persona no válida.');
      if (req.body?.bloquear === false) await db.from('whatup_bloqueos').delete().eq('quien', yo).eq('a', a).then(requireResult);
      else requireResult(await db.from('whatup_bloqueos').upsert({ quien: yo, a }, { onConflict: 'quien,a', ignoreDuplicates: true }).select('a'));
      res.json({ bloqueado: req.body?.bloquear !== false });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/denuncias', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const motivo = linea(req.body?.motivo, 500);
      if (motivo.length < 3) throw appError(400, 'Cuenta brevemente qué ha pasado.');
      const { c } = await miChat(req.body?.chat, yo, { soloActivo: false });
      let denunciado = String(req.body?.denunciado || ''), texto = null, mensaje = null;
      if (req.body?.mensaje) {
        const m = requireResult(await db.from('whatup_mensajes').select('id,autor,tipo,texto,foto').eq('id', Number(req.body.mensaje)).eq('chat', c.id).limit(1))?.[0];
        if (!m) throw appError(404, 'Ese mensaje no existe.');
        mensaje = m.id; denunciado = String(m.autor); texto = m.tipo === 'foto' ? `[foto ${m.foto}] ${m.texto || ''}`.trim() : m.texto;
      }
      if (!DISCORD_ID.test(denunciado) || denunciado === yo) throw appError(400, 'Elige qué denuncias.');
      const desde = new Date(Date.now() - 86_400_000).toISOString();
      const { count } = await db.from('whatup_denuncias').select('id', { count: 'exact', head: true }).eq('denunciante', yo).gte('created_at', desde);
      if ((count || 0) >= 20) throw appError(429, 'Has enviado muchas denuncias hoy.');
      requireResult(await db.from('whatup_denuncias').insert({ denunciante: yo, denunciado, chat: c.id, mensaje, texto, motivo }).select('id'));
      res.status(201).json({ ok: true });
    } catch (e) { next(e); }
  });

  // ── Un chat ───────────────────────────────────────────────────────────────
  router.get('/aire/whatup/:id', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c, m } = await miChat(req.params.id, yo);
      const despues = Number(req.query.despues) || 0, antes = Number(req.query.antes) || 0;
      let q = db.from('whatup_mensajes').select('id,autor,tipo,texto,foto,datos,responde_a,created_at,borrado_at').eq('chat', c.id);
      if (despues) q = q.gt('id', despues).order('id', { ascending: true }).limit(200);
      else { if (antes) q = q.lt('id', antes); q = q.order('id', { ascending: false }).limit(POR_PAGINA + 1); }
      const [filasM, miembros] = await Promise.all([
        q.then(requireResult),
        db.from('whatup_miembros').select('discord_id,rol,leido_hasta,escribiendo_at,salido_at,unido_at').eq('chat', c.id).then(requireResult),
      ]);
      let filas = filasM || [];
      const hayMas = !despues && filas.length > POR_PAGINA;
      if (!despues) filas = filas.slice(0, POR_PAGINA).reverse();
      // Mensajes borrados desde la última consulta (para quitarlos en pantalla).
      const borrados = despues ? (requireResult(await db.from('whatup_mensajes').select('id').eq('chat', c.id)
        .not('borrado_at', 'is', null).gte('borrado_at', new Date(Date.now() - 60_000).toISOString())) || []).map(b => b.id) : [];
      const citadosIds = [...new Set(filas.map(f => f.responde_a).filter(Boolean))];
      const citados = new Map((citadosIds.length ? requireResult(await db.from('whatup_mensajes').select('id,autor,tipo,texto,borrado_at').in('id', citadosIds)) || [] : []).map(x => [x.id, x]));
      const activos = (miembros || []).filter(x => !x.salido_at);
      const gente = await personas([...(miembros || []).map(x => x.discord_id), ...filas.map(f => f.autor), ...[...citados.values()].map(x => x.autor)]);
      const urls = await firmar([...filas.map(f => f.foto), c.foto]);
      // Estado de las solicitudes de dinero del chat (cambia sin mensaje nuevo).
      const solMsgs = requireResult(await db.from('whatup_mensajes').select('datos').eq('chat', c.id).eq('tipo', 'solicitud')
        .order('id', { ascending: false }).limit(100)) || [];
      const solIds = solMsgs.map(x => x.datos?.solicitud).filter(v => UUID.test(String(v || '')));
      const estados = solIds.length ? Object.fromEntries((requireResult(await db.from('aire_solicitudes').select('id,estado').in('id', solIds)) || []).map(x => [x.id, x.estado])) : {};

      // Leído hasta el último mensaje y «tengo el chat abierto».
      const ultimo = filas.length ? filas[filas.length - 1].id : 0;
      const cambios = { activo_at: new Date().toISOString() };
      if (ultimo > m.leido_hasta) cambios.leido_hasta = ultimo;
      requireResult(await db.from('whatup_miembros').update(cambios).eq('chat', c.id).eq('discord_id', yo).select('discord_id'));

      const otros = activos.filter(x => x.discord_id !== yo);
      const limite = new Date(Date.now() - ESCRIBIENDO_S * 1000).toISOString();
      const otroId = c.tipo === 'directo' ? c.clave.split(':').find(x => x !== yo) : null;
      const bloqueo = otroId ? await bloqueoEntre(yo, otroId) : { yoBloqueo: false, meBloquea: false };
      res.set('Cache-Control', 'private, no-store');
      res.json({
        chat: {
          id: c.id, tipo: c.tipo, nombre: c.nombre, descripcion: c.descripcion, foto: c.foto ? urls.get(c.foto) || null : null,
          creado: c.created_at, con: otroId ? persona(gente, otroId) : null,
          miembros: activos.map(x => ({ ...persona(gente, x.discord_id), rol: x.rol, desde: x.unido_at }))
            .sort((a, b) => (a.rol === 'admin' ? 0 : 1) - (b.rol === 'admin' ? 0 : 1) || llamar(a).localeCompare(llamar(b), 'es')),
          yo: { rol: m.rol, silenciado: m.silenciado },
          bloqueado: bloqueo.yoBloqueo, meBloquea: bloqueo.meBloquea,
          // Hasta dónde lo han leído todos los demás (doble check azul).
          leidoOtros: otros.length ? Math.min(...otros.map(x => Number(x.leido_hasta) || 0)) : 0,
        },
        mensajes: filas.map(f => mensajeVista(f, gente, urls, citados)),
        borrados, hayMas, estados,
        escribiendo: otros.filter(x => x.escribiendo_at && x.escribiendo_at > limite).map(x => persona(gente, x.discord_id)),
      });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/:id/mensajes', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c } = await miChat(req.params.id, yo);
      const texto = limpio(req.body?.texto, MAX_TEXTO + 1);
      if (!texto) throw appError(400, 'Escribe algo.');
      if (texto.length > MAX_TEXTO) throw appError(400, `Un mensaje puede tener ${MAX_TEXTO} caracteres como mucho.`);
      await puedoEscribir(c, yo);
      await limiteMensajes(yo);
      const m = await publicar(c, yo, { tipo: 'texto', texto, responde_a: await respondeA(c.id, req.body?.respondeA) });
      res.status(201).json({ id: m.id, fecha: m.created_at });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/:id/fotos', raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '4mb' }), async (req, res, next) => {
    let ruta = null;
    try {
      const yo = req.citizenId;
      const { c } = await miChat(req.params.id, yo);
      const ct = (req.get('content-type') || '').split(';')[0].toLowerCase();
      const ext = tipoImagen(req.body, ct);
      if (!ext) throw appError(400, 'El archivo no es una imagen JPG, PNG o WebP válida.');
      await puedoEscribir(c, yo);
      await limiteMensajes(yo);
      const desde = new Date(Date.now() - 3_600_000).toISOString();
      const { count } = await db.from('whatup_mensajes').select('id', { count: 'exact', head: true }).eq('autor', yo).eq('tipo', 'foto').gte('created_at', desde);
      if ((count || 0) >= FOTOS_HORA) throw appError(429, 'Has enviado muchas fotos en la última hora. Espera un poco.');
      ruta = `${c.id}/${randomUUID()}.${ext}`;
      const { error } = await db.storage.from(BUCKET).upload(ruta, req.body, { contentType: ct, upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      const pie = limpio(req.query.pie, 500) || null;
      const m = await publicar(c, yo, { tipo: 'foto', foto: ruta, texto: pie, responde_a: await respondeA(c.id, req.query.respondeA) });
      ruta = null;
      res.status(201).json({ id: m.id, fecha: m.created_at });
    } catch (e) {
      if (ruta) await db.storage.from(BUCKET).remove([ruta]).catch(() => {});
      next(e);
    }
  });

  router.delete('/aire/whatup/:id/mensajes/:m', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c } = await miChat(req.params.id, yo, { soloActivo: false });
      const m = requireResult(await db.from('whatup_mensajes').select('id,autor,tipo,foto,borrado_at').eq('id', Number(req.params.m)).eq('chat', c.id).limit(1))?.[0];
      if (!m || m.tipo === 'sistema') throw appError(404, 'Ese mensaje no existe.');
      if (m.tipo === 'pago' || m.tipo === 'solicitud') throw appError(400, 'Los pagos y las solicitudes de dinero no se pueden borrar.');
      if (m.tipo === 'pokemon') throw appError(400, 'Los envíos de Pokémon no se pueden borrar.');
      if (String(m.autor) !== yo) throw appError(403, 'Solo puedes eliminar tus propios mensajes.');
      if (!m.borrado_at) {
        requireResult(await db.from('whatup_mensajes').update({ borrado_at: new Date().toISOString(), texto: m.tipo === 'foto' ? null : '' }).eq('id', m.id).select('id'));
        if (m.foto) await db.storage.from(BUCKET).remove([m.foto]).catch(() => {});
      }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/:id/escribiendo', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c } = await miChat(req.params.id, yo);
      requireResult(await db.from('whatup_miembros').update({ escribiendo_at: req.body?.parar ? null : new Date().toISOString() })
        .eq('chat', c.id).eq('discord_id', yo).select('discord_id'));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.patch('/aire/whatup/:id', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c, m } = await miChat(req.params.id, yo);
      const b = req.body || {};
      if (typeof b.silenciado === 'boolean') {
        requireResult(await db.from('whatup_miembros').update({ silenciado: b.silenciado }).eq('chat', c.id).eq('discord_id', yo).select('discord_id'));
      }
      if (b.nombre !== undefined || b.descripcion !== undefined) {
        if (c.tipo !== 'grupo') throw appError(400, 'Solo los grupos tienen nombre.');
        exigirAdmin(m);
        const cambios = {};
        if (b.nombre !== undefined) { cambios.nombre = linea(b.nombre, 60); if (!cambios.nombre) throw appError(400, 'El grupo necesita un nombre.'); }
        if (b.descripcion !== undefined) cambios.descripcion = linea(b.descripcion, 300) || null;
        requireResult(await db.from('whatup_chats').update(cambios).eq('id', c.id).select('id'));
        const yoP = persona(await personas([yo]), yo);
        if (cambios.nombre && cambios.nombre !== c.nombre) await sistema(c.id, yo, `${llamar(yoP)} ha cambiado el nombre a «${cambios.nombre}»`);
        else if (b.descripcion !== undefined) await sistema(c.id, yo, `${llamar(yoP)} ha cambiado la descripción`);
      }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/:id/foto', raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '4mb' }), async (req, res, next) => {
    let ruta = null;
    try {
      const yo = req.citizenId;
      const { c, m } = await miChat(req.params.id, yo);
      if (c.tipo !== 'grupo') throw appError(400, 'Solo los grupos tienen foto.');
      exigirAdmin(m);
      const ct = (req.get('content-type') || '').split(';')[0].toLowerCase();
      const ext = tipoImagen(req.body, ct);
      if (!ext) throw appError(400, 'El archivo no es una imagen JPG, PNG o WebP válida.');
      ruta = `${c.id}/grupo-${randomUUID()}.${ext}`;
      const { error } = await db.storage.from(BUCKET).upload(ruta, req.body, { contentType: ct, upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      requireResult(await db.from('whatup_chats').update({ foto: ruta }).eq('id', c.id).select('id'));
      if (c.foto) await db.storage.from(BUCKET).remove([c.foto]).catch(() => {});
      const yoP = persona(await personas([yo]), yo);
      await sistema(c.id, yo, `${llamar(yoP)} ha cambiado la foto del grupo`);
      ruta = null;
      res.status(201).json({ ok: true });
    } catch (e) {
      if (ruta) await db.storage.from(BUCKET).remove([ruta]).catch(() => {});
      next(e);
    }
  });

  router.post('/aire/whatup/:id/miembros', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const { c, m } = await miChat(req.params.id, yo);
      if (c.tipo !== 'grupo') throw appError(400, 'En un chat directo no se puede añadir a nadie.');
      exigirAdmin(m);
      const pedidos = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String))].filter(id => DISCORD_ID.test(id) && id !== yo);
      if (!pedidos.length) throw appError(400, 'Elige a quién añadir.');
      const actuales = requireResult(await db.from('whatup_miembros').select('discord_id,salido_at').eq('chat', c.id)) || [];
      const dentro = new Set(actuales.filter(x => !x.salido_at).map(x => String(x.discord_id)));
      const nuevos = pedidos.filter(id => !dentro.has(id));
      if (dentro.size + nuevos.length > MAX_GRUPO) throw appError(400, `Un grupo puede tener ${MAX_GRUPO} personas como mucho.`);
      const ok = await verificados(nuevos);
      const meBloquean = new Set((requireResult(await db.from('whatup_bloqueos').select('quien').eq('a', yo).in('quien', nuevos.length ? nuevos : ['0'])) || []).map(b => String(b.quien)));
      const entran = nuevos.filter(id => ok.has(id) && !meBloquean.has(id));
      if (!entran.length) throw appError(409, 'Esas personas ya están o no pueden entrar en el grupo.');
      // Quien había salido vuelve a entrar como miembro y desde ahora.
      const { data: ultimo } = await db.from('whatup_mensajes').select('id').eq('chat', c.id).order('id', { ascending: false }).limit(1);
      requireResult(await db.from('whatup_miembros').upsert(entran.map(id => ({
        chat: c.id, discord_id: id, rol: 'miembro', salido_at: null, unido_at: new Date().toISOString(), leido_hasta: ultimo?.[0]?.id || 0,
      })), { onConflict: 'chat,discord_id' }).select('discord_id'));
      const gente = await personas([yo, ...entran]);
      const nombres = entran.map(id => llamar(persona(gente, id)));
      await sistema(c.id, yo, `${llamar(persona(gente, yo))} ha añadido a ${nombres.length > 3 ? `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más` : nombres.join(', ')}`);
      await avisarPush(db, entran, { titulo: c.nombre, cuerpo: `${llamar(persona(gente, yo))} te ha añadido al grupo`, enlace: `/app/whatup/${c.id}`, tag: `whatup-${c.id}`, icono: '/app/whatup.png' }).catch(() => {});
      res.status(201).json({ añadidos: entran.length });
    } catch (e) { next(e); }
  });

  router.delete('/aire/whatup/:id/miembros/:uid', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const uid = String(req.params.uid);
      const { c, m } = await miChat(req.params.id, yo);
      const ahora = new Date().toISOString();
      if (c.tipo === 'directo') {
        // «Eliminar chat» en un directo: desaparece de mi lista hasta el próximo mensaje.
        if (uid !== yo) throw appError(400, 'En un chat directo no se puede echar a nadie.');
        const { data: ult } = await db.from('whatup_mensajes').select('id').eq('chat', c.id).order('id', { ascending: false }).limit(1);
        requireResult(await db.from('whatup_miembros').update({ salido_at: ahora, leido_hasta: ult?.[0]?.id || 0 }).eq('chat', c.id).eq('discord_id', yo).select('discord_id'));
        return res.json({ ok: true });
      }
      if (uid !== yo) exigirAdmin(m);
      const fila = requireResult(await db.from('whatup_miembros').update({ salido_at: ahora, rol: 'miembro', escribiendo_at: null })
        .eq('chat', c.id).eq('discord_id', uid).is('salido_at', null).select('discord_id'))?.[0];
      if (!fila) throw appError(404, 'Esa persona no está en el grupo.');
      const gente = await personas([yo, uid]);
      await sistema(c.id, yo, uid === yo ? `${llamar(persona(gente, yo))} ha salido del grupo` : `${llamar(persona(gente, yo))} ha eliminado a ${llamar(persona(gente, uid))}`);
      // Un grupo nunca se queda sin admin: pasa a quien lleve más tiempo.
      const quedan = requireResult(await db.from('whatup_miembros').select('discord_id,rol,unido_at').eq('chat', c.id).is('salido_at', null).order('unido_at')) || [];
      if (quedan.length && !quedan.some(x => x.rol === 'admin')) {
        requireResult(await db.from('whatup_miembros').update({ rol: 'admin' }).eq('chat', c.id).eq('discord_id', quedan[0].discord_id).select('discord_id'));
      }
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/whatup/:id/admins/:uid', async (req, res, next) => {
    try {
      const yo = req.citizenId;
      const uid = String(req.params.uid);
      const { c, m } = await miChat(req.params.id, yo);
      if (c.tipo !== 'grupo') throw appError(400, 'Solo los grupos tienen administradores.');
      exigirAdmin(m);
      const admin = req.body?.admin !== false;
      if (!admin && uid === yo) {
        const { count } = await db.from('whatup_miembros').select('discord_id', { count: 'exact', head: true }).eq('chat', c.id).eq('rol', 'admin').is('salido_at', null);
        if ((count || 0) <= 1) throw appError(409, 'Nombra antes a otro administrador.');
      }
      const fila = requireResult(await db.from('whatup_miembros').update({ rol: admin ? 'admin' : 'miembro' })
        .eq('chat', c.id).eq('discord_id', uid).is('salido_at', null).select('discord_id'))?.[0];
      if (!fila) throw appError(404, 'Esa persona no está en el grupo.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}
