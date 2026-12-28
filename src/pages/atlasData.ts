// Coordenadas [y, x] en kilómetros desde la esquina suroeste del plano (1152 × 768 km).
import territorio from "./mapa/territorio.json";

export type XY = [number, number];
/** Un polígono: anillo exterior y, si los hay, huecos (lagos). */
export type Ring = XY[];
export type Region = {
  id: string;
  name: string;
  capital: string;
  capitalId: string;
  color: string;
  description: string;
  polygons: Ring[][];
  center: XY;
};
type Datos = {
  regiones: Record<string, number[][][][]>;
  ciudades: {
    id: string;
    name: string;
    region: string;
    capital: boolean;
    size: number;
    coastal: boolean;
    position: number[];
  }[];
  carreteras: { clase: string; ref: string; pts: number[][] }[];
  lugares: {
    id: string;
    name: string;
    kind: string;
    position: number[];
    regionId: string;
  }[];
  picos: { name: string; m: number; position: number[] }[];
  rutas: { name: string; pts: number[][] }[];
  mares: { name: string; position: number[] }[];
  rios: { w: number; pts: number[][]; name?: string }[];
  lagos: number[][][];
  fronteras: number[][][];
  provincias: {
    id: string;
    name: string;
    code: string;
    region: string;
    capital: string;
    label: number[];
    polygons: number[][][][];
  }[];
  limites_provinciales: number[][][];
  ferrocarril: {
    clase: "AV" | "FC";
    nombre: string;
    tramos: { tipo: "superficie" | "tunel" | "viaducto"; pts: number[][] }[];
    estaciones: [number, number, string][];
  }[];
  enlaces: {
    p: number[];
    ang: number;
    tipo: "trebol" | "diamante";
    refs: string[];
  }[];
  puentes: {
    p: number[];
    ang: number;
    clase: string;
    ref: string;
    w: number;
  }[];
  infraestructuras: {
    id: string;
    tipo: "aeropuerto" | "puerto";
    categoria: string;
    piezas: { c: string; p: number[][] }[];
    acceso: number[][];
  }[];
};
export const datos = territorio as unknown as Datos;
const xy = (p: number[]): XY => [p[0], p[1]];

export const WORLD: [XY, XY] = [
  [0, 0],
  [768, 1152],
];
const meta: Record<
  string,
  Pick<Region, "name" | "color" | "description" | "capitalId">
> = {
  baguette: {
    name: "Baguette",
    color: "#c96f5f",
    capitalId: "pantopia",
    description:
      "El corazón del Estado: una meseta alta entre dos sierras, atravesada por el Río Trigo. Pantopía, la capital nacional, crece al pie de la Sierra de la Espiga.",
  },
  pimbo: {
    name: "Pimbo",
    color: "#e0b04f",
    capitalId: "pimbolandia",
    description:
      "Costa oriental de calas y una cordillera litoral cubierta de bosque. Pimbolandia mira al mar con su ensanche de manzanas y su gran puerto.",
  },
  croissant: {
    name: "Croissant",
    color: "#6fa86a",
    capitalId: "vila-croissant",
    description:
      "Tierra atlántica de rías, prados y montaña en el suroeste. Vila-Croissant se asienta junto a la ría, entre muelles de piedra y viñedos.",
  },
  pretzel: {
    name: "Pretzel",
    color: "#8c7bc4",
    capitalId: "pretzelopolis",
    description:
      "El norte industrial y portuario. Pretzelópolis es la gran metrópolis de rascacielos, ríos y avenidas numeradas, con un casco antiguo de piedra dorada.",
  },
  "sin-gluten": {
    name: "Sin Gluten",
    color: "#5aa3b8",
    capitalId: "chinpan",
    description:
      "Archipiélago del nordeste: una isla grande de bosque y nieve y un rosario de islas volcánicas coronadas por el Volcán Arrocero, la cumbre del Estado.",
  },
  "pan-plano-arepa": {
    name: "Pan Plano / Arepa",
    color: "#d08a3f",
    capitalId: "arepa",
    description:
      "Isla del sureste con una cordillera alta al oeste y grandes llanuras al este. Arepa se abre al estuario; al sur, fiordos y el Puerto Fueguino.",
  },
};
export const cities = datos.ciudades.map((c) => ({
  ...c,
  position: xy(c.position),
}));
export const regions: Region[] = Object.keys(meta).map((id) => {
  const capital = cities.find((c) => c.id === meta[id].capitalId)!;
  return {
    id,
    ...meta[id],
    capital: capital.name,
    center: capital.position,
    polygons: datos.regiones[id].map((poly) =>
      poly.map((ring) => ring.map(xy)),
    ),
  };
});
export const rivers = datos.rios.map((r) => ({
  width: r.w,
  name: r.name,
  points: r.pts.map(xy),
}));
export const lakes = datos.lagos.map((l) => l.map(xy));
export const borders = datos.fronteras.map((l) => l.map(xy));
export const provinces = datos.provincias.map((p) => ({
  ...p,
  label: xy(p.label),
  capitalName:
    datos.ciudades.find((c) => c.id === p.capital)?.name ?? p.capital,
}));
export const provinceBorders = datos.limites_provinciales.map((l) => l.map(xy));
export const railways = datos.ferrocarril.map((f) => ({
  clase: f.clase,
  nombre: f.nombre,
  tramos: f.tramos.map((t) => ({ tipo: t.tipo, pts: t.pts.map(xy) })),
  estaciones: f.estaciones.map(([y, x, ciudad]) => ({
    position: [y, x] as XY,
    ciudad,
  })),
}));
export const junctions = datos.enlaces.map((e) => ({ ...e, p: xy(e.p) }));
export const bridges = datos.puentes.map((b) => ({ ...b, p: xy(b.p) }));
export const infraestructuras = datos.infraestructuras.map((i) => ({
  ...i,
  piezas: i.piezas.map((p) => ({ c: p.c, p: p.p.map(xy) })),
  acceso: i.acceso.map(xy),
}));
export const peaks = datos.picos.map((p) => ({
  ...p,
  position: xy(p.position),
}));
export const seas = datos.mares.map((m) => ({
  ...m,
  position: xy(m.position),
}));
