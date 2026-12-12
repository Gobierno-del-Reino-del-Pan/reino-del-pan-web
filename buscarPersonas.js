// Buscador de personas para los formularios internos (registro de oficio,
// notificaciones, avisos, firmas): por ID de Discord, nombre, DPI o usuario.

const DISCORD_ID = /^\d{15,22}$/;
const MAX = 8;

const ok = ({ data, error }) => { if (error) throw error; return data; };
// Fuera lo que rompe un filtro de PostgREST o actúa de comodín.
const limpiar = s => String(s || '').normalize('NFC').replace(/[,()*%\\:"'`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

/**
 * Devuelve hasta 8 personas: { id, usuario, nombre, dpi, region, verificado }.
 * Con `soloVerificados` solo salen quienes tienen DPI verificado.
 */
export async function buscarPersonas(db, bruto, { soloVerificados = false } = {}) {
  const q = limpiar(bruto);
  if (q.length < 2) return [];
  const ids = new Set();
  const dpis = new Set();

  if (DISCORD_ID.test(q)) ids.add(q);
  else {
    // DPI: «DPI - 000204W», «000204W», «204w»…
    const dpi = q.replace(/^dpi\s*-?\s*/i, '').replace(/\s+/g, '');
    const pareceDpi = /^\d{1,7}[a-z]?$/i.test(dpi);
    const palabras = q.split(' ').filter(p => p.length >= 2).slice(0, 4);
    const consultas = [];
    if (pareceDpi) consultas.push(db.from('dpis').select('dpi_number').ilike('dpi_number', `%${dpi}%`).limit(MAX));
    if (palabras.length && !/^\d+$/.test(q)) {
      // Nombre y apellidos: cada palabra tiene que aparecer en uno de los dos.
      let n = db.from('dpis').select('dpi_number');
      for (const p of palabras) n = n.or(`nombre.ilike.%${p}%,apellidos.ilike.%${p}%`);
      consultas.push(n.limit(MAX * 2));
    }
    const usuario = q.replace(/^@/, '');
    if (!/\s/.test(usuario)) {
      consultas.push(db.from('verificados').select('discord_id').ilike('discord_username', `%${usuario}%`).limit(MAX));
      consultas.push(db.from('usuarios').select('discord_id').ilike('username', `%${usuario}%`).limit(MAX * 2));
    }
    for (const filas of await Promise.all(consultas.map(c => c.then(ok)))) {
      for (const f of filas || []) { if (f.dpi_number) dpis.add(f.dpi_number); if (f.discord_id) ids.add(String(f.discord_id)); }
    }
  }
  if (!ids.size && !dpis.size) return [];

  // Unir verificados ↔ DPI ↔ usuario.
  const ver = [
    ...(ids.size ? ok(await db.from('verificados').select('discord_id,dpi,discord_username').in('discord_id', [...ids])) || [] : []),
    ...(dpis.size ? ok(await db.from('verificados').select('discord_id,dpi,discord_username').in('dpi', [...dpis])) || [] : []),
  ];
  const porId = new Map(ver.map(v => [String(v.discord_id), v]));
  const todos = [...new Set([...porId.keys(), ...(soloVerificados ? [] : ids)])].slice(0, 40);
  if (!todos.length) return [];
  const numeros = [...new Set(ver.map(v => v.dpi).filter(Boolean))];
  const [fichas, usuarios] = await Promise.all([
    numeros.length ? db.from('dpis').select('dpi_number,nombre,apellidos,region').in('dpi_number', numeros).then(ok) : [],
    db.from('usuarios').select('discord_id,username').in('discord_id', todos).then(ok),
  ]);
  const ficha = new Map((fichas || []).map(d => [d.dpi_number, d]));
  const nombre = new Map((usuarios || []).map(u => [String(u.discord_id), u.username]));

  const lista = todos.map(id => {
    const v = porId.get(id); const d = v?.dpi ? ficha.get(v.dpi) : null;
    return {
      id, usuario: nombre.get(id) || v?.discord_username || null,
      nombre: d ? `${d.nombre} ${d.apellidos}`.trim() : null, dpi: d?.dpi_number || null, region: d?.region || null,
      verificado: !!d,
    };
  }).filter(p => (soloVerificados ? p.verificado : p.verificado || p.usuario || DISCORD_ID.test(q)));

  // Primero coincidencias exactas, luego verificados, luego por nombre.
  const ql = q.toLowerCase().replace(/^@/, '');
  const peso = p => (p.id === q ? 0 : (p.usuario || '').toLowerCase() === ql ? 1 : (p.dpi || '').toLowerCase().endsWith(ql.replace(/\s+/g, '')) ? 2 : p.verificado ? 3 : 4);
  return lista.sort((a, b) => peso(a) - peso(b) || (a.nombre || a.usuario || '').localeCompare(b.nombre || b.usuario || '', 'es')).slice(0, MAX);
}

/** Manejador Express: GET …/personas?q=texto[&verificados=1] */
export const rutaBuscarPersonas = (db, opciones = {}) => async (req, res, next) => {
  try {
    const soloVerificados = opciones.soloVerificados ?? String(req.query.verificados || '') === '1';
    res.set('Cache-Control', 'private, no-store');
    res.json({ personas: await buscarPersonas(db, req.query.q, { soloVerificados }) });
  } catch (e) { next(e); }
};
