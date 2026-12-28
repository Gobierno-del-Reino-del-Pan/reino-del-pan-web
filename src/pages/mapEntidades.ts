// Entidades del mapa con identificador permanente: sirven para la URL, la cámara y las fichas.
import { cities, peaks, provinces, regions, rivers, seas } from "./atlasData";
import type { XY } from "./atlasData";
import { network } from "./atlasRoads";
import { destinations } from "./mapPlaces";
import { districts, normalizar } from "./mapSearch";
import type { Vista } from "./mapRuntime";

export const slug = (t: string) => normalizar(t).replace(/ /g, "-");

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Punto dentro de un anillo [y, x] (par-impar). */
function dentro(p: XY, anillo: number[][]) {
  let c = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [yi, xi] = anillo[i];
    const [yj, xj] = anillo[j];
    if (
      yi > p[0] !== yj > p[0] &&
      p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi
    )
      c = !c;
  }
  return c;
}

export function provinciaDe(p: XY) {
  const exacta = provinces.find((q) =>
    q.polygons.some((poly) => dentro(p, poly[0])),
  );
  if (exacta) return exacta;
  // en la costa el contorno suavizado puede quedarse corto: la más cercana
  return provinces.reduce((a, b) =>
    dist(a.label, p) <= dist(b.label, p) ? a : b,
  );
}

export const esCapital = (cityId: string) =>
  regions.some((r) => r.capitalId === cityId);
export const regionDeCapital = (cityId: string) =>
  regions.find((r) => r.capitalId === cityId);

/** Lugares de interés de una ciudad: los más cercanos a ella que a ninguna otra. */
export function lugaresDe(cityId: string) {
  const c = cities.find((x) => x.id === cityId);
  if (!c) return [];
  const radio = esCapital(cityId) ? 14 : 6;
  return destinations.filter((d) => {
    if (dist(d.position, c.position) > radio) return false;
    const masCerca = cities.reduce((a, b) =>
      dist(a.position, d.position) <= dist(b.position, d.position) ? a : b,
    );
    return masCerca.id === cityId;
  });
}

export const lugaresCerca = (p: XY, km: number) =>
  destinations
    .filter((d) => dist(d.position, p) <= km)
    .sort((a, b) => dist(a.position, p) - dist(b.position, p));

export function longitudKm(puntos: XY[][]) {
  let km = 0;
  for (const l of puntos)
    for (let i = 1; i < l.length; i++) km += dist(l[i - 1], l[i]);
  return Math.round(km);
}

export const tramosDeVia = (ref: string) =>
  network.filter((r) => r.ref === ref).map((r) => r.points);
export const tramosDeRio = (nombre: string) =>
  rivers.filter((r) => r.name === nombre).map((r) => r.points);

/** Clave del buscador → parámetro de la URL. */
export function paramDeClave(clave: string): [string, string] | undefined {
  const [tipo, ...resto] = clave.split(":");
  const valor = resto.join(":");
  switch (tipo) {
    case "region":
    case "lugar":
      return [tipo, valor];
    case "ciudad":
    case "municipio":
      return ["municipio", valor];
    case "provincia":
      return [
        "provincia",
        provinces.find((p) => p.id === valor)?.code ?? valor,
      ];
    case "distrito":
      return ["distrito", slug(resto.slice(1).join(":"))];
    case "via":
      return ["via", valor];
    case "rio":
    case "pico":
    case "mar":
      return [tipo, slug(valor)];
  }
  return undefined;
}

/** Parámetros de la URL → clave del buscador (acepta los enlaces antiguos). */
export function claveDeUrl(q: URLSearchParams): string | undefined {
  const v = (k: string) => q.get(k) ?? undefined;
  const lugar = v("lugar");
  if (lugar && destinations.some((d) => d.id === lugar))
    return `lugar:${lugar}`;
  const mun = v("municipio") ?? v("ciudad");
  if (mun) {
    if (cities.some((c) => c.id === mun))
      return `${esCapital(mun) ? "ciudad" : "municipio"}:${mun}`;
    const r = regions.find((x) => x.id === mun); // enlaces antiguos: ?ciudad=baguette
    if (r) return `ciudad:${r.capitalId}`;
  }
  const prov = v("provincia");
  if (prov) {
    const p = provinces.find(
      (x) => x.code === prov.toUpperCase() || x.id === prov,
    );
    if (p) return `provincia:${p.id}`;
  }
  const dis = v("distrito");
  if (dis) {
    const d = districts.find((x) => slug(x.nombre) === slug(dis));
    if (d) return `distrito:${d.regionId}:${d.nombre}`;
  }
  const via = v("via");
  if (via) {
    const ref = network.find((r) => r.ref.toUpperCase() === via.toUpperCase());
    if (ref) return `via:${ref.ref}`;
  }
  const rio = v("rio");
  if (rio) {
    const r = rivers.find((x) => x.name && slug(x.name) === slug(rio));
    if (r) return `rio:${r.name}`;
  }
  const pico = v("pico");
  if (pico) {
    const p = peaks.find((x) => slug(x.name) === slug(pico));
    if (p) return `pico:${p.name}`;
  }
  const mar = v("mar");
  if (mar) {
    const m = seas.find((x) => slug(x.name) === slug(mar));
    if (m) return `mar:${m.name}`;
  }
  const region = v("region");
  if (region && regions.some((r) => r.id === region)) return `region:${region}`;
  return undefined;
}

/** Encuadre de cada entidad. */
export function vistaDe(clave: string): Vista | undefined {
  const [tipo, ...resto] = clave.split(":");
  const valor = resto.join(":");
  switch (tipo) {
    case "region":
      return { tipo: "region", id: valor };
    case "lugar": {
      const d = destinations.find((x) => x.id === valor);
      return d && { tipo: "punto", position: d.position, zoom: 5.5 };
    }
    case "ciudad": {
      const r = regionDeCapital(valor);
      return r && { tipo: "ciudad", id: r.id };
    }
    case "municipio": {
      const c = cities.find((x) => x.id === valor);
      return c && { tipo: "punto", position: c.position, zoom: 4 };
    }
    case "provincia": {
      const p = provinces.find((x) => x.id === valor);
      return (
        p && {
          tipo: "area",
          puntos: p.polygons.flatMap((poly) => poly[0] as XY[]),
          maxZoom: 2.5,
        }
      );
    }
    case "distrito": {
      const d = districts.find(
        (x) => x.regionId === resto[0] && x.nombre === resto.slice(1).join(":"),
      );
      return d && { tipo: "punto", position: d.position, zoom: 5.5 };
    }
    case "via":
      return { tipo: "area", puntos: tramosDeVia(valor).flat(), maxZoom: 3 };
    case "rio":
      return { tipo: "area", puntos: tramosDeRio(valor).flat(), maxZoom: 3 };
    case "pico": {
      const p = peaks.find((x) => x.name === valor);
      return p && { tipo: "punto", position: p.position, zoom: 3 };
    }
    case "mar": {
      const m = seas.find((x) => x.name === valor);
      return m && { tipo: "punto", position: m.position, zoom: 0.5 };
    }
  }
  return undefined;
}
