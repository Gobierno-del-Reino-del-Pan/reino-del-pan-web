// La foto que cada ciudadano elige en Aiяǝ (aire_fotos.perfil_url) manda
// sobre su avatar de Discord en todas las respuestas que muestran personas.

const DISCORD_ID = /^\d{15,22}$/;

/** Map discord_id → URL de su foto de Aiяǝ (solo quien tiene una). */
export async function fotosDe(db, ids) {
  const lista = [...new Set((ids || []).map(String).filter(id => DISCORD_ID.test(id)))];
  if (!lista.length) return new Map();
  const r = await db.from('aire_fotos').select('discord_id,perfil_url').in('discord_id', lista);
  if (r.error) return new Map();   // sin fotos propias, se usa la de Discord
  return new Map((r.data || []).filter(f => f.perfil_url).map(f => [String(f.discord_id), f.perfil_url]));
}
