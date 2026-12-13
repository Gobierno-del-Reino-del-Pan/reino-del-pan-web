// Curvas de nivel del bot AEPT, compartidas por la web.
//
// - 'mee6' (Temporada 1): xp(n) = 5n² + 50n + 100
// - 't2'   (Temporada 2): xp(n) = 100 + 40n + 12n² + ⌊3n³/5⌋
//   (idéntica a public.aept_xp_siguiente y a xp_needed_for_next del bot)
//
// La curva vigente se lee de aept_temporadas (temporada abierta) y se cachea
// un minuto; si la tabla no existe o falla, se asume la de la Temporada 1.

export function xpSiguiente(curva, n) {
  n = Math.max(0, Math.floor(Number(n) || 0));
  if (curva === "t2") return 100 + 40 * n + 12 * n * n + Math.floor((3 * n ** 3) / 5);
  return 5 * n * n + 50 * n + 100;
}

const acumulados = { mee6: [0], t2: [0] };
export function xpTotalNivel(curva, n) {
  const key = curva === "t2" ? "t2" : "mee6";
  const arr = acumulados[key];
  n = Math.max(0, Math.floor(Number(n) || 0));
  while (arr.length <= n) arr.push(arr[arr.length - 1] + xpSiguiente(key, arr.length - 1));
  return arr[n];
}

export function nivelDeXp(curva, total) {
  total = Math.max(0, Math.floor(Number(total) || 0));
  let n = 0;
  while (xpTotalNivel(curva, n + 1) <= total) n++;
  return n;
}

/** Progreso dentro del nivel calculado desde el total acumulado. */
export function progresoNivel(curva, total) {
  total = Math.max(0, Math.floor(Number(total) || 0));
  const level = nivelDeXp(curva, total);
  const target = xpSiguiente(curva, level);
  const xp = Math.max(0, total - xpTotalNivel(curva, level));
  return {
    level, xp, target, remaining: Math.max(0, target - xp), total_xp: total,
    percent: Math.max(0, Math.min(100, Math.round((xp * 100) / target))),
  };
}

let cache = { at: 0, valor: null };
/** { numero, nombre, curva } de la temporada abierta. */
export async function temporadaActual(supabase) {
  if (cache.valor && Date.now() - cache.at < 60_000) return cache.valor;
  let valor = { numero: 1, nombre: "Temporada 1", curva: "mee6" };
  try {
    const { data, error } = await supabase.from("aept_temporadas")
      .select("numero,nombre,curva").is("fin", null)
      .order("numero", { ascending: false }).limit(1);
    if (!error && data?.[0]) valor = { numero: Number(data[0].numero), nombre: data[0].nombre, curva: data[0].curva === "t2" ? "t2" : "mee6" };
  } catch { /* se mantiene el valor por defecto */ }
  cache = { at: Date.now(), valor };
  return valor;
}
