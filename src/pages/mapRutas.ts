/**
 * Planificador de rutas por la red viaria y los ferris.
 *
 * El grafo se construye en el cliente la primera vez que hace falta: cada vértice de
 * cada vía es un nodo; las vías se unen donde se tocan o se cruzan (las autovías y
 * supervías solo en sus enlaces o donde otra vía empalma con ellas), las vías que
 * terminan a la entrada de una ciudad se unen a su centro por la trama urbana y
 * los ferris enlazan los puertos. Coordenadas [y, x] en km, como el resto del mapa.
 */
import { datos, cities } from "./atlasData";
import type { XY } from "./atlasData";

/** Velocidad media (km/h) de cada clase de vía. */
const VELOCIDAD: Record<string, number> = {
  SV: 130,
  AP: 120,
  N4: 100,
  N: 90,
  CL: 80,
  SA: 70,
  C: 60,
  M: 50,
};
const URBANA = 35;
const FERRI = 35;
/** Embarque y espera del ferri, en horas. */
const EMBARQUE = 0.5;
const GRANDES = new Set(["AP", "SV"]);

type Arista = { a: number; b: number; km: number; h: number; via: string };
type Grafo = { nodos: XY[]; ady: Arista[][] };

const dist = (p: XY, q: XY) => Math.hypot(p[0] - q[0], p[1] - q[1]);

let grafo: Grafo | undefined;

function construir(): Grafo {
  const nodos: XY[] = [];
  const ady: Arista[][] = [];
  const nodo = (p: XY) => {
    nodos.push(p);
    ady.push([]);
    return nodos.length - 1;
  };
  const unir = (
    a: number,
    b: number,
    via: string,
    kmh: number,
    extra = 0,
    factor = 1,
  ) => {
    const km = dist(nodos[a], nodos[b]) * factor;
    const h = km / kmh + extra;
    ady[a].push({ a, b, km, h, via });
    ady[b].push({ a: b, b: a, km, h, via });
  };

  // 1) Vías: un nodo por vértice.
  type Via = {
    ref: string;
    clase: string;
    ids: number[];
    caja: [number, number, number, number];
  };
  const vias: Via[] = datos.carreteras.map((r) => {
    const ids = r.pts.map((p) => nodo([p[0], p[1]]));
    for (let i = 1; i < ids.length; i++)
      unir(ids[i - 1], ids[i], r.ref, VELOCIDAD[r.clase] ?? 60);
    const ys = r.pts.map((p) => p[0]);
    const xs = r.pts.map((p) => p[1]);
    return {
      ref: r.ref,
      clase: r.clase,
      ids,
      caja: [
        Math.min(...ys) - 0.2,
        Math.min(...xs) - 0.2,
        Math.max(...ys) + 0.2,
        Math.max(...xs) + 0.2,
      ],
    };
  });
  const enlaces = datos.enlaces.map((e) => ({
    p: [e.p[0], e.p[1]] as XY,
    refs: new Set(e.refs),
  }));
  const hayEnlace = (p: XY, a: Via, b: Via) =>
    enlaces.some(
      (e) => dist(e.p, p) < 1.5 && (e.refs.has(a.ref) || e.refs.has(b.ref)),
    );

  // Un punto nuevo sobre el tramo (i, i+1) de una vía, unido a los dos extremos del tramo.
  const sobreTramo = (v: Via, i: number, p: XY) => {
    const n = nodo(p);
    const kmh = VELOCIDAD[v.clase] ?? 60;
    unir(n, v.ids[i], v.ref, kmh);
    unir(n, v.ids[i + 1], v.ref, kmh);
    return n;
  };
  const proyectar = (p: XY, a: XY, b: XY): [XY, number] => {
    const dy = b[0] - a[0];
    const dx = b[1] - a[1];
    const l2 = dy * dy + dx * dx || 1e-9;
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * dy + (p[1] - a[1]) * dx) / l2),
    );
    const q: XY = [a[0] + t * dy, a[1] + t * dx];
    return [q, dist(p, q)];
  };
  const cruce = (p1: XY, p2: XY, q1: XY, q2: XY): XY | undefined => {
    const r: XY = [p2[0] - p1[0], p2[1] - p1[1]];
    const s: XY = [q2[0] - q1[0], q2[1] - q1[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return undefined;
    const t = ((q1[0] - p1[0]) * s[1] - (q1[1] - p1[1]) * s[0]) / den;
    const u = ((q1[0] - p1[0]) * r[1] - (q1[1] - p1[1]) * r[0]) / den;
    if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return undefined;
    return [p1[0] + t * r[0], p1[1] + t * r[1]];
  };
  const solapan = (a: Via, b: Via) =>
    a.caja[0] <= b.caja[2] &&
    b.caja[0] <= a.caja[2] &&
    a.caja[1] <= b.caja[3] &&
    b.caja[1] <= a.caja[3];

  // 2) Empalmes: el extremo de una vía que toca otra se une a ella.
  const extremos: number[] = [];
  for (const v of vias)
    for (const e of [v.ids[0], v.ids[v.ids.length - 1]]) {
      extremos.push(e);
      const p = nodos[e];
      let mejor: { w: Via; i: number; q: XY; d: number } | undefined;
      for (const w of vias) {
        if (w === v || !solapan(v, w)) continue;
        for (let i = 0; i + 1 < w.ids.length; i++) {
          const [q, d] = proyectar(p, nodos[w.ids[i]], nodos[w.ids[i + 1]]);
          if (d < 0.6 && (!mejor || d < mejor.d)) mejor = { w, i, q, d };
        }
      }
      if (mejor)
        unir(e, sobreTramo(mejor.w, mejor.i, mejor.q), mejor.w.ref, URBANA);
    }

  // 3) Cruces: las vías normales se cruzan a nivel; con una autovía o supervía
  //    solo hay conexión si allí hay un enlace.
  for (let ia = 0; ia < vias.length; ia++)
    for (let ib = ia + 1; ib < vias.length; ib++) {
      const a = vias[ia];
      const b = vias[ib];
      if (!solapan(a, b)) continue;
      for (let i = 0; i + 1 < a.ids.length; i++)
        for (let j = 0; j + 1 < b.ids.length; j++) {
          const p = cruce(
            nodos[a.ids[i]],
            nodos[a.ids[i + 1]],
            nodos[b.ids[j]],
            nodos[b.ids[j + 1]],
          );
          if (!p) continue;
          if (
            (GRANDES.has(a.clase) || GRANDES.has(b.clase)) &&
            !hayEnlace(p, a, b)
          )
            continue;
          const na = sobreTramo(a, i, p);
          const nb = sobreTramo(b, j, p);
          unir(na, nb, a.ref, URBANA);
        }
    }

  // 4) Ciudades: un nodo en el centro; las vías que terminan a su entrada llegan a él
  //    por la trama urbana (un 30 % más largo que en línea recta). Cuentan todos los
  //    extremos, también los que tocan otra vía: en Pretzelópolis la AP-1 y la SV-1
  //    acaban juntas a la entrada y, si no, la ciudad quedaba aislada.
  for (const c of cities) {
    const centro = nodo(c.position);
    centros.set(c.id, centro);
    const radio = c.capital ? 12 : 2.5;
    for (const e of extremos)
      if (dist(nodos[e], c.position) < radio)
        unir(e, centro, "urbano", URBANA, 0, 1.3);
  }

  // 5) Ferris: de puerto a puerto, con su tiempo de embarque.
  for (const r of datos.rutas) {
    const ids = r.pts.map((p) => nodo([p[0], p[1]]));
    for (let i = 1; i < ids.length; i++)
      unir(ids[i - 1], ids[i], r.name, FERRI, i === 1 ? EMBARQUE : 0);
    for (const e of [ids[0], ids[ids.length - 1]]) {
      const c = masCercano(
        nodos[e],
        (n) => !ids.includes(n) && ady[n].some((x) => x.via !== r.name),
        nodos,
        ady,
      );
      if (c !== undefined) unir(e, c, "urbano", URBANA, 0, 1.3);
    }
  }
  return { nodos, ady };
}
const centros = new Map<string, number>();

function masCercano(
  p: XY,
  vale: (n: number) => boolean,
  nodos: XY[],
  ady: Arista[][],
): number | undefined {
  let mejor: number | undefined;
  let md = Infinity;
  for (let n = 0; n < nodos.length; n++) {
    if (!ady[n].length || !vale(n)) continue;
    const d = dist(p, nodos[n]);
    if (d < md) {
      md = d;
      mejor = n;
    }
  }
  return mejor;
}

/** Montículo binario mínimo para Dijkstra. */
class Monticulo {
  private h: [number, number][] = [];
  get vacio() {
    return this.h.length === 0;
  }
  meter(k: number, v: number) {
    const h = this.h;
    h.push([k, v]);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  sacar(): [number, number] {
    const h = this.h;
    const top = h[0];
    const fin = h.pop()!;
    if (h.length) {
      h[0] = fin;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }
}

export type Extremo = { nombre: string; position: XY; ciudadId?: string };
export type Tramo = { via: string; km: number; h: number };
export type Ruta = {
  puntos: XY[];
  km: number;
  horas: number;
  tramos: Tramo[];
  ferri: boolean;
};

/** Nodo de entrada a la red desde un punto cualquiera, y el tramo de acercamiento. */
function entrada(g: Grafo, e: Extremo): { n: number; km: number } {
  if (e.ciudadId && centros.has(e.ciudadId)) {
    const n = centros.get(e.ciudadId)!;
    if (g.ady[n].length) return { n, km: 0 };
  }
  const n = masCercano(e.position, () => true, g.nodos, g.ady)!;
  return { n, km: dist(e.position, g.nodos[n]) * 1.3 };
}

export function calcularRuta(desde: Extremo, hasta: Extremo): Ruta | undefined {
  grafo ??= construir();
  const g = grafo;
  const a = entrada(g, desde);
  const b = entrada(g, hasta);
  const t = new Float64Array(g.nodos.length).fill(Infinity);
  const prev = new Array<Arista | undefined>(g.nodos.length);
  const q = new Monticulo();
  t[a.n] = 0;
  q.meter(0, a.n);
  while (!q.vacio) {
    const [tu, u] = q.sacar();
    if (tu > t[u]) continue;
    if (u === b.n) break;
    for (const e of g.ady[u]) {
      const tv = tu + e.h;
      if (tv < t[e.b]) {
        t[e.b] = tv;
        prev[e.b] = e;
        q.meter(tv, e.b);
      }
    }
  }
  if (!Number.isFinite(t[b.n])) return undefined;
  const aristas: Arista[] = [];
  for (let n = b.n; n !== a.n;) {
    const e = prev[n]!;
    aristas.push(e);
    n = e.a;
  }
  aristas.reverse();
  const puntos: XY[] = [desde.position, g.nodos[a.n]];
  for (const e of aristas) puntos.push(g.nodos[e.b]);
  puntos.push(hasta.position);
  // Tramos seguidos por la misma vía se juntan; los trozos urbanos cortos se cuentan
  // con la vía siguiente para que el itinerario sea legible.
  const tramos: Tramo[] = [];
  const acercamiento = (a.km + b.km) / URBANA;
  for (const e of aristas) {
    const ult = tramos[tramos.length - 1];
    if (ult && ult.via === e.via) {
      ult.km += e.km;
      ult.h += e.h;
    } else tramos.push({ via: e.via, km: e.km, h: e.h });
  }
  const limpios: Tramo[] = [];
  for (const tr of tramos) {
    if (tr.km < 0.05) continue;
    const ult = limpios[limpios.length - 1];
    if (tr.km < 0.8 && ult) {
      ult.km += tr.km;
      ult.h += tr.h;
    } else if (ult && ult.via === tr.via) {
      ult.km += tr.km;
      ult.h += tr.h;
    } else limpios.push({ ...tr });
  }
  const km = aristas.reduce((s, e) => s + e.km, 0) + a.km + b.km;
  return {
    puntos,
    km,
    horas: t[b.n] + acercamiento,
    tramos: limpios,
    ferri: aristas.some((e) => datos.rutas.some((r) => r.name === e.via)),
  };
}

/** «2 h 35 min», «45 min». */
export function formatoTiempo(h: number) {
  const min = Math.max(1, Math.round(h * 60));
  if (min < 60) return `${min} min`;
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return mm ? `${hh} h ${mm} min` : `${hh} h`;
}

/** «12,4 km», «850 m». */
export function formatoKm(km: number) {
  if (km < 1) return `${Math.round(km * 1000).toLocaleString("es-ES")} m`;
  return `${km.toLocaleString("es-ES", { maximumFractionDigits: km < 100 ? 1 : 0 })} km`;
}

/** Superficie de un polígono en km² (fórmula del área de Gauss). */
export function superficieKm2(p: XY[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [y1, x1] = p[i];
    const [y2, x2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

export function longitudKmDe(p: XY[]) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]);
  return s;
}
