/**
 * Notificaciones push de la Carpeta Ciudadana (PWA).
 *
 * Necesita en el servidor VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY (se generan con
 * `npx web-push generate-vapid-keys`). Sin ellas, la Bandeja sigue funcionando
 * y simplemente no se envían avisos al móvil.
 */
import webpush from 'web-push';

const PUBLICA = process.env.VAPID_PUBLIC_KEY || '';
const PRIVADA = process.env.VAPID_PRIVATE_KEY || '';
const CONTACTO = process.env.VAPID_SUBJECT || process.env.PUBLIC_URL || 'https://estadopaniense.com';

let listo = false;
if (PUBLICA && PRIVADA) {
  try {
    webpush.setVapidDetails(CONTACTO.startsWith('http') || CONTACTO.startsWith('mailto:') ? CONTACTO : `https://${CONTACTO}`, PUBLICA, PRIVADA);
    listo = true;
  } catch (e) { console.error('[push] Claves VAPID no válidas:', e?.message); }
}

export const pushDisponible = () => listo;
export const clavePublicaPush = () => (listo ? PUBLICA : null);

/**
 * Crea una notificación en la Bandeja y la envía por push.
 * discordId null = aviso para todos los ciudadanos.
 */
export async function notificar(db, { discordId = null, tipo = 'aviso', titulo, cuerpo = '', enlace = '/carpeta?tab=bandeja' }) {
  const { data, error } = await db.from('carpeta_notificaciones')
    .insert({ discord_id: discordId, tipo, titulo: String(titulo).slice(0, 120), cuerpo: String(cuerpo).slice(0, 600), enlace })
    .select('id').single();
  if (error) throw error;
  // Se espera al envío: en Vercel la función se congela al responder.
  await enviarPush(db, discordId, { titulo, cuerpo, enlace, id: data.id }).catch(e => console.error('[push]', e?.message || e));
  return data.id;
}

async function enviarPush(db, discordId, { titulo, cuerpo, enlace, id }) {
  if (!listo) return;
  let q = db.from('push_suscripciones').select('endpoint,p256dh,auth').limit(5000);
  if (discordId) q = q.eq('discord_id', discordId);
  const { data: subs, error } = await q;
  if (error) throw error;
  await mandar(db, subs, JSON.stringify({ title: titulo, body: cuerpo, url: enlace, tag: `aviso-${id}` }));
}

/**
 * Solo push, sin apunte en la Bandeja (mensajes de WhatUP). `tag` agrupa los
 * avisos del mismo chat para que el móvil enseñe solo el último.
 */
export async function avisarPush(db, ids, { titulo, cuerpo = '', enlace, tag, icono }) {
  const lista = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!listo || !lista.length) return;
  const { data: subs, error } = await db.from('push_suscripciones').select('endpoint,p256dh,auth').in('discord_id', lista).limit(2000);
  if (error) throw error;
  await mandar(db, subs, JSON.stringify({ title: String(titulo).slice(0, 120), body: String(cuerpo).slice(0, 300), url: enlace, tag, renotify: true, icon: icono }));
}

async function mandar(db, subs, carga) {
  const caducadas = [];
  // En lotes pequeños para no abrir cientos de conexiones a la vez.
  for (let i = 0; i < (subs || []).length; i += 20) {
    await Promise.all(subs.slice(i, i + 20).map(s => webpush.sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 60 * 60 * 24 },
    ).catch(e => { if (e?.statusCode === 404 || e?.statusCode === 410) caducadas.push(s.endpoint); })));
  }
  if (caducadas.length) await db.from('push_suscripciones').delete().in('endpoint', caducadas);
}
