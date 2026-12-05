// Coordenadas propias [y, x], unidades de diseño sin equivalencia métrica.
export type XY = [number, number];
export type Region = {
  id: string;
  name: string;
  capital: string | null;
  color: string;
  description: string;
  polygons: XY[][];
  center: XY;
};
export const WORLD: [XY, XY] = [
  [0, 0],
  [1000, 1500],
];
// Las cuatro regiones comparten exactamente los vértices de sus fronteras.
const hub: XY = [560, 570];
const north: XY = [880, 550];
const east: XY = [560, 880];
const south: XY = [190, 550];
const west: XY = [560, 180];
export const regions: Region[] = [
  {
    id: "pimbo",
    name: "Pimbo",
    capital: "Pimbolandia",
    color: "#9b91c9",
    center: [700, 370],
    description: "Bosques atlánticos, valles y costa escarpada del noroeste.",
    polygons: [
      [hub, west, [650, 200], [710, 170], [800, 280], [830, 390], north],
    ],
  },
  {
    id: "croissant",
    name: "Croissant",
    capital: "Vila-Croissant",
    color: "#d8b36a",
    center: [710, 710],
    description: "Mesetas orientales y macizos que descienden hacia el mar.",
    polygons: [
      [
        hub,
        north,
        [850, 650],
        [800, 680],
        [790, 790],
        [700, 860],
        [640, 830],
        east,
      ],
    ],
  },
  {
    id: "baguette",
    name: "Baguette",
    capital: "Pantopía",
    color: "#83b6ce",
    center: [400, 370],
    description: "Llanura occidental y sede del Gobierno del Estado Paniense.",
    polygons: [
      [
        hub,
        south,
        [220, 430],
        [270, 380],
        [280, 270],
        [360, 220],
        [440, 240],
        west,
      ],
    ],
  },
  {
    id: "pretzel",
    name: "Pretzel",
    capital: "Pretzelópolis",
    color: "#d99478",
    center: [390, 710],
    description: "Costa meridional, campos interiores y grandes puertos.",
    polygons: [
      [
        hub,
        east,
        [460, 840],
        [400, 880],
        [310, 790],
        [270, 680],
        [210, 650],
        south,
      ],
    ],
  },
  {
    id: "sin-gluten",
    name: "Sin Glúten",
    capital: "ChinPan",
    color: "#78c9aa",
    center: [730, 1080],
    description:
      "Archipiélago tropical de origen volcánico, selvas y arrecifes.",
    polygons: [
      [
        [660, 1010],
        [720, 980],
        [800, 1020],
        [830, 1100],
        [770, 1150],
        [690, 1130],
      ],
      [
        [810, 1200],
        [850, 1180],
        [900, 1240],
        [870, 1300],
        [820, 1280],
      ],
      [
        [600, 1170],
        [650, 1150],
        [690, 1220],
        [640, 1280],
        [590, 1230],
      ],
    ],
  },
  {
    id: "pan-plano-arepa",
    name: "Pan Plano / Arepa",
    capital: "Arepa",
    color: "#db9fab",
    center: [330, 1120],
    description:
      "Isla subtropical con metrópolis litoral, canales y humedales.",
    polygons: [
      [
        [530, 1000],
        [560, 1090],
        [500, 1190],
        [420, 1170],
        [350, 1210],
        [260, 1180],
        [150, 1240],
        [110, 1200],
        [210, 1110],
        [300, 1090],
        [360, 1010],
        [440, 1030],
      ],
      [
        [130, 1280],
        [160, 1260],
        [180, 1300],
        [150, 1330],
      ],
    ],
  },
  {
    id: "atlantida",
    name: "Atlántida",
    capital: null,
    color: "#93d5e5",
    center: [150, 180],
    description:
      "Territorio de ultramar. Capital y organización interior pendientes de definición.",
    polygons: [
      [
        [80, 90],
        [150, 70],
        [220, 130],
        [240, 220],
        [180, 290],
        [110, 270],
        [70, 190],
      ],
    ],
  },
];
// Añadimos entrantes costeros sin alterar las fronteras interiores compartidas.
for (const [regionIndex, region] of Array.from(regions.entries())) {
  region.polygons = region.polygons.map((polygon) =>
    polygon.flatMap((point, index): XY[] => {
      const next = polygon[(index + 1) % polygon.length];
      if (regionIndex < 4 && (index === 0 || index === polygon.length - 1))
        return [point];
      const dy = next[0] - point[0],
        dx = next[1] - point[1];
      const length = Math.hypot(dy, dx);
      const offset = Math.min(6, length * 0.08) * (index % 2 ? 1 : -1);
      return [
        point,
        [
          point[0] + dy / 3 - (dx / length) * offset,
          point[1] + dx / 3 + (dy / length) * offset,
        ],
        [
          point[0] + (dy * 2) / 3 + (dx / length) * offset,
          point[1] + (dx * 2) / 3 - (dy / length) * offset,
        ],
      ];
    }),
  );
}
// Suavizado costero sin alterar las fronteras interiores compartidas.
function smoothCoast(points: XY[], closed: boolean): XY[] {
  let result = points;
  for (let pass = 0; pass < 2; pass++) {
    const next: XY[] = closed ? [] : [result[0]];
    const count = closed ? result.length : result.length - 1;
    for (let i = 0; i < count; i++) {
      const a = result[i],
        b = result[(i + 1) % result.length];
      next.push(
        [a[0] * 0.85 + b[0] * 0.15, a[1] * 0.85 + b[1] * 0.15],
        [a[0] * 0.15 + b[0] * 0.85, a[1] * 0.15 + b[1] * 0.85],
      );
    }
    if (!closed) next.push(result[result.length - 1]);
    result = next;
  }
  return result;
}
for (const [index, region] of Array.from(regions.entries()))
  region.polygons = region.polygons.map((polygon) =>
    index < 4
      ? [polygon[0], ...smoothCoast(polygon.slice(1), false)]
      : smoothCoast(polygon, true),
  );
export const coastlines = regions.flatMap((region, index) =>
  region.polygons.map((polygon) =>
    index < 4 ? polygon.slice(1) : [...polygon, polygon[0]],
  ),
);
export const cities = regions
  .filter((r) => r.capital)
  .map((r) => ({ id: r.id, name: r.capital!, position: r.center }));
