// Índice del buscador: todo lo que el mapa sabe nombrar, con su sitio.
import {
  cities,
  datos,
  peaks,
  provinces,
  regions,
  rivers,
  seas,
} from "./atlasData";
import type { XY } from "./atlasData";
import { identities } from "./atlasCities";
import { network, roadStyles } from "./atlasRoads";
import type { RoadClass } from "./atlasRoads";
import { categories, categoryFor, destinations } from "./mapPlaces";
import type { Icono } from "./mapIcons";

/** Qué hacer al elegir un resultado. */
export type Destino =
  | { tipo: "region"; id: string }
  | { tipo: "ciudad"; id: string } // id de la región de esa capital
  | { tipo: "lugar"; id: string }
  | { tipo: "punto"; position: XY; zoom: number };

export type Resultado = {
  clave: string;
  nombre: string;
  tipo: string;
  detalle?: string;
  icono: Icono;
  color?: string;
  destino: Destino;
  /** Cuanto menor, antes aparece a igualdad de coincidencia. */
  peso: number;
};

export const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ]+/gi, " ")
    .trim()
    .toLowerCase();

const regionNombre = (id: string) =>
  regions.find((r) => r.id === id)?.name ?? "";

// Distritos: cada uno se ancla en su lugar más representativo.
const ANCLA_DISTRITO: Record<string, string> = {
  "Centro Real": "Palacio del Estado",
  "Paseo Nacional": "Plaza de las Regiones",
  "Parque del Buen Horno": "Parque del Buen Horno",
  "Distrito Martini": "Estadio Martini City",
  "Barrio de la Gavilla": "Torre de la Gavilla",
  Ensanche: "Plaza de Pimbo",
  "La Diagonal": "Parque del Mosaico",
  "Barrio Viejo": "Templo de la Masa Madre",
  Puerto: "Puerto de Pimbolandia",
  Anfiteatro: "Anfiteatro Antiguo",
  "Los Muelles": "Puerto de Vila-Croissant",
  "Espejo de Agua": "Plaza del Espejo de Agua",
  "Santa Hojaldra": "Catedral de Santa Hojaldra",
  "Casco Viejo": "Catedral Vieja",
  "Centro Alto": "Torre del Estado",
  "Gran Parque Central": "Gran Parque Central",
  "Distrito Financiero": "Plaza de las Luces",
  "Plaza Mayor Dorada": "Plaza Mayor Dorada",
  "Parque Avenida": "Parque Avenida",
  "Torre del Reloj": "Torre del Reloj",
  "Distrito de los Jardines": "Palacio de los Jardines",
  "Estación Central del Sur": "Estación Central del Sur",
  "Avenida de la República": "Obelisco de Arepa",
  "Casa Dorada": "Casa Dorada",
  "Barrio del Puerto": "Estadio del Puerto",
  "Muelle del Fin del Mundo": "Muelle del Fin del Mundo",
};

export type Distrito = {
  nombre: string;
  regionId: string;
  capital: string;
  position: XY;
};
export const districts: Distrito[] = regions.flatMap((r) =>
  (identities[r.id]?.districts ?? []).flatMap((nombre) => {
    const ancla = datos.lugares.find((l) => l.name === ANCLA_DISTRITO[nombre]);
    if (!ancla) return [];
    return [
      {
        nombre,
        regionId: r.id,
        capital: r.capital,
        position: [ancla.position[0], ancla.position[1]] as XY,
      },
    ];
  }),
);

function medio(points: XY[]): XY {
  return points[Math.floor(points.length / 2)];
}

function construir(): Resultado[] {
  const out: Resultado[] = [];
  for (const r of regions)
    out.push({
      clave: `region:${r.id}`,
      nombre: r.name,
      tipo: "Región",
      detalle: `Capital: ${r.capital}`,
      icono: "region",
      color: r.color,
      destino: { tipo: "region", id: r.id },
      peso: 0,
    });
  for (const p of provinces)
    out.push({
      clave: `provincia:${p.id}`,
      nombre: p.name,
      tipo: "Provincia",
      detalle: `${regionNombre(p.region)} · capital ${p.capitalName} · ${p.code}`,
      icono: "region",
      destino: { tipo: "punto", position: p.label, zoom: 1.75 },
      peso: 1,
    });
  for (const c of cities) {
    const region = regions.find((r) => r.capitalId === c.id);
    if (region)
      out.push({
        clave: `ciudad:${c.id}`,
        nombre: c.name,
        tipo: c.id === "pantopia" ? "Capital del Estado" : "Capital regional",
        detalle: region.name,
        icono: "ciudad",
        destino: { tipo: "ciudad", id: region.id },
        peso: 0,
      });
    else
      out.push({
        clave: `municipio:${c.id}`,
        nombre: c.name,
        tipo: "Municipio",
        detalle: regionNombre(c.region),
        icono: "pueblo",
        destino: { tipo: "punto", position: c.position, zoom: 4 },
        peso: 1,
      });
  }
  for (const d of districts)
    out.push({
      clave: `distrito:${d.regionId}:${d.nombre}`,
      nombre: d.nombre,
      tipo: "Distrito",
      detalle: d.capital,
      icono: "distrito",
      destino: { tipo: "punto", position: d.position, zoom: 5.5 },
      peso: 2,
    });
  for (const p of destinations) {
    const cat = categories.find((c) => c.id === categoryFor(p.kind))!;
    out.push({
      clave: `lugar:${p.id}`,
      nombre: p.name,
      tipo: p.kind,
      detalle: regionNombre(p.regionId),
      icono: cat.icono,
      color: cat.color,
      destino: { tipo: "lugar", id: p.id },
      peso: 2,
    });
  }
  const refs = new Map<string, { kind: RoadClass; points: XY[] }>();
  for (const r of network) {
    const previo = refs.get(r.ref);
    if (!previo || r.points.length > previo.points.length) refs.set(r.ref, r);
  }
  for (const [ref, r] of Array.from(refs.entries()))
    out.push({
      clave: `via:${ref}`,
      nombre: ref,
      tipo: roadStyles[r.kind].name,
      detalle: "Carretera",
      icono: "carretera",
      color: roadStyles[r.kind].shield,
      destino: { tipo: "punto", position: medio(r.points), zoom: 2.5 },
      peso: 3,
    });
  for (const p of peaks)
    out.push({
      clave: `pico:${p.name}`,
      nombre: p.name,
      tipo: "Pico",
      detalle: `${p.m.toLocaleString("es-ES")} m`,
      icono: "pico",
      destino: { tipo: "punto", position: p.position, zoom: 3 },
      peso: 3,
    });
  const vistos = new Set<string>();
  for (const r of rivers) {
    if (!r.name || vistos.has(r.name)) continue;
    vistos.add(r.name);
    out.push({
      clave: `rio:${r.name}`,
      nombre: r.name,
      tipo: "Río",
      icono: "rio",
      destino: { tipo: "punto", position: medio(r.points), zoom: 2 },
      peso: 3,
    });
  }
  for (const m of seas)
    out.push({
      clave: `mar:${m.name}`,
      nombre: m.name,
      tipo: "Mar",
      icono: "mar",
      destino: { tipo: "punto", position: m.position, zoom: 0.5 },
      peso: 4,
    });
  return out;
}

const indice = construir().map((r) => ({
  r,
  nombre: normalizar(r.nombre),
  extra: normalizar(`${r.tipo} ${r.detalle ?? ""}`),
}));

/** Busca por palabras (sin tildes ni mayúsculas); el nombre pesa más que el tipo. */
export function buscar(consulta: string, limite = 40): Resultado[] {
  const q = normalizar(consulta);
  if (!q) return [];
  const palabras = q.split(" ");
  const puntuados: { r: Resultado; p: number }[] = [];
  for (const e of indice) {
    // Cada palabra buscada tiene que ser el comienzo de alguna palabra del nombre o del tipo.
    const suyas = `${e.nombre} ${e.extra}`.split(" ");
    if (!palabras.every((w) => suyas.some((s) => s.startsWith(w)))) continue;
    let p: number;
    if (e.nombre === q) p = 0;
    else if (e.nombre.startsWith(q)) p = 1;
    else if (e.nombre.split(" ").some((w) => w.startsWith(palabras[0]))) p = 2;
    else if (e.nombre.includes(q)) p = 3;
    else p = 5;
    puntuados.push({ r: e.r, p: p * 10 + e.r.peso });
  }
  return puntuados
    .sort((a, b) => a.p - b.p || a.r.nombre.localeCompare(b.r.nombre, "es"))
    .slice(0, limite)
    .map((x) => x.r);
}
