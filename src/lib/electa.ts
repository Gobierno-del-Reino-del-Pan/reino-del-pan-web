/** Cálculos de Electa compartidos por la web (/electa) y la app (Aiяǝ). */

// Debe coincidir con ESCANOS_POR_REGION del bot Electoral (50 escaños).
export const ESCAÑOS_POR_REGION: Record<string, number> = { BAGUETTE: 9, PIMBO: 8, PRETZEL: 8, CROISSANT: 9, SINGLUTEN: 8, PANPLANO: 8 };
export const TOTAL_ESCAÑOS = Object.values(ESCAÑOS_POR_REGION).reduce((a, b) => a + b, 0);
export const mayoria = (total: number) => Math.floor(total / 2) + 1;

// Colores de reserva para partidos sin color_hex registrado.
export const COLORES_RESERVA = ["#630B57", "#C2410C", "#0F766E", "#1D4ED8", "#B45309", "#6D28D9", "#BE123C", "#15803D"];
export function colorHex(hex: string | null | undefined, idx: number) {
  const h = hex?.trim();
  return h && /^#?[0-9a-f]{6}$/i.test(h) ? (h.startsWith("#") ? h : `#${h}`) : COLORES_RESERVA[idx % COLORES_RESERVA.length];
}

/** Posiciones de los escaños en un hemiciclo, ordenadas de izquierda a derecha. */
export function posicionesHemiciclo(total: number) {
  const filas = total <= 12 ? 2 : total <= 30 ? 3 : total <= 60 ? 4 : 6;
  const interior = 0.42;
  const radios = Array.from({ length: filas }, (_, i) => interior + ((1 - interior) * i) / Math.max(filas - 1, 1));
  const sumaRadios = radios.reduce((a, b) => a + b, 0);
  const porFila = radios.map(r => Math.max(1, Math.round((total * r) / sumaRadios)));
  porFila[filas - 1] += total - porFila.reduce((a, b) => a + b, 0);
  const puntos: { x: number; y: number; angulo: number; r: number }[] = [];
  radios.forEach((r, i) => {
    const n = porFila[i];
    for (let j = 0; j < n; j++) {
      const angulo = n === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (n - 1);
      puntos.push({ x: Math.cos(angulo) * r, y: -Math.sin(angulo) * r, angulo, r });
    }
  });
  puntos.sort((a, b) => b.angulo - a.angulo || a.r - b.r);
  return { puntos, radioEscaño: ((1 - interior) / filas) * 0.36 };
}

export type CandidaturaEscrutinio = {
  id: string; siglas: string | null; region_id?: string | null; votos_totales: number;
  partido?: { nombre?: string | null; color_hex?: string | null; logo_url?: string | null } | null;
};
export type ResultadoProceso = { escanos?: Record<string, number>; escanos_por_candidatura?: Record<string, number> } | null | undefined;
export type FilaPartido<C> = { siglas: string; c: C; color: string; votos: number; escaños: number };

/** Agrupa las candidaturas por partido y reparte los escaños que guardó el bot al cerrar la urna. */
export function escrutinio<C extends CandidaturaEscrutinio>(tipo: string, regionId: string | null | undefined, candidaturas: C[], r: ResultadoProceso) {
  const totalEscaños = tipo === "regionales" ? ESCAÑOS_POR_REGION[regionId ?? ""] ?? 0 : TOTAL_ESCAÑOS;
  const porCandidatura = r?.escanos_por_candidatura ?? {};
  const usarPorCandidatura = Object.keys(porCandidatura).length > 0;
  const partidos = new Map<string, FilaPartido<C>>();
  for (const c of candidaturas) {
    const s = c.siglas || "?";
    const esc = usarPorCandidatura ? porCandidatura[c.id] ?? 0 : 0;
    const a = partidos.get(s);
    if (a) { a.votos += c.votos_totales || 0; a.escaños += esc; }
    else partidos.set(s, { siglas: s, c, color: colorHex(c.partido?.color_hex, partidos.size), votos: c.votos_totales || 0, escaños: esc });
  }
  if (!usarPorCandidatura && r?.escanos) partidos.forEach(p => (p.escaños = r.escanos?.[p.siglas] ?? 0));
  const totalVotos = Array.from(partidos.values()).reduce((a, p) => a + p.votos, 0);
  const ranking = Array.from(partidos.values()).sort((a, b) => b.escaños - a.escaños || b.votos - a.votos);
  const regiones = Object.keys(ESCAÑOS_POR_REGION).filter(rk => candidaturas.some(c => c.region_id === rk));
  /** Escaños y votos de un partido en una región (generales). */
  const celda = (siglas: string, region: string) => {
    const c = candidaturas.find(x => x.siglas === siglas && x.region_id === region);
    return c ? { votos: c.votos_totales ?? 0, escaños: porCandidatura[c.id] ?? 0 } : null;
  };
  return { totalEscaños, totalVotos, ranking, regiones, celda };
}
