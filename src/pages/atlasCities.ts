import { cities, regions } from "./atlasData";
import type { XY } from "./atlasData";
import { network } from "./atlasRoads";
import { organicShape } from "./atlasTerrain";

export const identities: Record<
  string,
  {
    inspiration: string;
    character: string;
    districts: string[];
    layout:
      "radial" | "diagonal" | "harbour" | "vertical" | "historic" | "avenues";
    scale: number;
  }
> = {
  baguette: {
    inspiration: "Madrid",
    character:
      "Capital radial: anillos, grandes paseos, plazas institucionales y un eje deportivo al norte.",
    districts: [
      "Centro Real",
      "Paseo Nacional",
      "Parque del Este",
      "Distrito Martini",
    ],
    layout: "radial",
    scale: 1.8,
  },
  pimbo: {
    inspiration: "Barcelona",
    character:
      "Ensanche de manzanas achaflanadas, una gran diagonal y barrios mediterráneos.",
    districts: [
      "Ensanche",
      "La Diagonal",
      "Barrio Viejo",
      "Jardines del Norte",
    ],
    layout: "diagonal",
    scale: 1.6,
  },
  croissant: {
    inspiration: "Marsella",
    character:
      "Barrios portuarios, calles que se adaptan a las laderas y un paseo que conduce hacia la costa.",
    districts: [
      "Puerto Viejo",
      "Las Terrazas",
      "Barrio de la Colina",
      "Paseo del Mar",
    ],
    layout: "harbour",
    scale: 1.4,
  },
  pretzel: {
    inspiration: "Nueva York",
    character:
      "Metrópolis compacta de avenidas longitudinales, calles numeradas y un gran parque central.",
    districts: [
      "Centro Alto",
      "Parque Central",
      "Distrito Financiero",
      "Dársena Sur",
    ],
    layout: "vertical",
    scale: 1.5,
  },
  "sin-gluten": {
    inspiration: "Salamanca",
    character:
      "Casco histórico compacto, Plaza Mayor, patios universitarios y paseos de piedra dorada.",
    districts: [
      "Plaza Mayor",
      "Universidad",
      "Barrio de los Patios",
      "Paseo del Claustro",
    ],
    layout: "historic",
    scale: 0.9,
  },
  "pan-plano-arepa": {
    inspiration: "Buenos Aires",
    character:
      "Retícula amplia, avenidas monumentales, diagonales y barrios alrededor de plazas arboladas.",
    districts: [
      "Avenida de la República",
      "Plaza del Encuentro",
      "Barrio del Sur",
      "Paseo de los Canales",
    ],
    layout: "avenues",
    scale: 1,
  },
};
function inside([y, x]: XY, ring: XY[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i],
      [yj, xj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      hit = !hit;
  }
  return hit;
}
function distance(p: XY, a: XY, b: XY) {
  const dy = b[0] - a[0],
    dx = b[1] - a[1],
    d = dy * dy + dx * dx;
  const t = d
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dy + (p[1] - a[1]) * dx) / d))
    : 0;
  return Math.hypot(p[0] - a[0] - t * dy, p[1] - a[1] - t * dx);
}
export const cityPlans = cities.map((city) => {
  const identity = identities[city.id],
    scale = identity.scale;
  const [cy, cx] = city.position;
  const at = (y: number, x: number): XY => {
    // Tramas propias: costa escalonada, ejes largos, casco irregular y avenidas.
    if (identity.layout === "harbour")
      return [
        cy + (y + Math.sin(x / 8) * 2.5) * scale,
        cx + (x + y * 0.2) * scale,
      ];
    if (identity.layout === "historic")
      return [
        cy + (y + Math.sin(x / 5) * 1.1) * scale,
        cx + (x + Math.sin(y / 6) * 1.8) * scale,
      ];
    if (identity.layout === "vertical")
      return [cy + y * scale * 1.12, cx + x * scale * 0.82];
    return [cy + y * scale, cx + x * scale];
  };
  const region = regions.find((r) => r.id === city.id)!;
  const inLand = (p: XY) => region.polygons.some((poly) => inside(p, poly));
  const streets: XY[][] = [],
    blocks: XY[][] = [],
    parks: XY[][] = [];
  const rectangle = (y: number, x: number, h: number, w: number): XY[] => [
    at(y, x),
    at(y + h, x),
    at(y + h, x + w),
    at(y, x + w),
  ];
  const radial = identity.layout === "radial";
  if (radial) {
    // Capital en barrios: retícula irregular y ejes largos; no una rueda repetida.
    const districtPoint = (y: number, x: number): XY =>
      at(y + 1.4 * Math.sin(x / 9), x + 1.2 * Math.sin(y / 12));
    for (let row = -7; row <= 7; row++)
      streets.push(
        Array.from({ length: 13 }, (_, i) =>
          districtPoint(row * 5, (i - 6) * 6),
        ),
      );
    for (let col = -6; col <= 6; col++)
      streets.push(
        Array.from({ length: 15 }, (_, i) =>
          districtPoint((i - 7) * 5, col * 6),
        ),
      );
    for (let row = -7; row < 7; row++)
      for (let col = -6; col < 6; col++) {
        const y = row * 5 + 0.65,
          x = col * 6 + 0.65;
        if (Math.abs(y + 2) < 5 && Math.abs(x + 2) < 5) continue;
        blocks.push([
          districtPoint(y, x),
          districtPoint(y + 3.7, x),
          districtPoint(y + 3.7, x + 4.7),
          districtPoint(y, x + 4.7),
        ]);
      }
    const historicRing = Array.from({ length: 49 }, (_, i) => {
      const angle = (i / 48) * Math.PI * 2;
      return at(Math.sin(angle) * 5, Math.cos(angle) * 6);
    });
    streets.push(historicRing, [at(-35, -30), at(0, 0), at(35, 30)]);
    parks.push(rectangle(-13, 19, 15, 10), rectangle(21, -23, 8, 9));
  } else {
    const historic = identity.layout === "historic",
      vertical = identity.layout === "vertical";
    const dy = historic ? 4 : vertical ? 4 : 5,
      dx = historic ? 4.5 : vertical ? 7 : 6;
    const rows = historic ? 7 : 8,
      cols = historic ? 6 : 5;
    for (let row = -rows; row <= rows; row++)
      streets.push(
        Array.from({ length: cols * 2 + 1 }, (_, i) =>
          at(row * dy, (i - cols) * dx),
        ),
      );
    for (let col = -cols; col <= cols; col++)
      streets.push(
        Array.from({ length: rows * 2 + 1 }, (_, i) =>
          at((i - rows) * dy, col * dx),
        ),
      );
    for (let row = -rows; row < rows; row++)
      for (let col = -cols; col < cols; col++) {
        const y = row * dy + 0.65,
          x = col * dx + 0.65;
        if (historic && Math.abs(row) < 2 && Math.abs(col) < 2) continue;
        if (vertical && row >= -2 && row < 3 && col >= -1 && col < 1) continue;
        const h = dy - 1.3,
          w = dx - 1.3,
          c = identity.layout === "diagonal" ? 0.65 : 0.12;
        blocks.push([
          at(y, x + c),
          at(y + c, x),
          at(y + h - c, x),
          at(y + h, x + c),
          at(y + h, x + w - c),
          at(y + h - c, x + w),
          at(y + c, x + w),
          at(y, x + w - c),
        ]);
      }
    parks.push(
      vertical ? rectangle(-8, -6.5, 20, 13) : rectangle(23, 16, 10, 10),
    );
    if (historic) parks.push(rectangle(-5, -5, 10, 10));
    if (identity.layout === "diagonal" || identity.layout === "avenues")
      streets.push([at(-rows * dy, -cols * dx), at(rows * dy, cols * dx)]);
    if (identity.layout === "avenues")
      streets.push([at(-rows * dy, cols * dx), at(rows * dy, -cols * dx)]);
    if (identity.layout === "harbour")
      streets.push([at(0, 30), [710, 780], [700, 820], [700, 855]]);
  }
  const avenues = [
    {
      name: identity.districts[1],
      points: radial ? [at(-41, 5), at(41, 5)] : [at(-28, 0), at(28, 0)],
    },
    { name: identity.districts[0], points: [at(0, -27), at(0, 27)] },
  ];
  const corridors = [
    ...network.map((r) => r.points),
    ...avenues.map((a) => a.points),
    ...streets.filter((line) => line.length === 2 && !radial),
  ];
  const validParks = parks.filter((poly) => poly.every(inLand));
  const reserved = validParks.map((poly) => ({
    minY: Math.min(...poly.map((p) => p[0])),
    maxY: Math.max(...poly.map((p) => p[0])),
    minX: Math.min(...poly.map((p) => p[1])),
    maxX: Math.max(...poly.map((p) => p[1])),
  }));
  if (city.id === "baguette")
    reserved.push({ minY: 433, maxY: 457, minX: 371, maxX: 389 });
  const validBlocks = blocks.filter((block) => {
    if (!block.every(inLand)) return false;
    const y = block.reduce((v, p) => v + p[0], 0) / block.length,
      x = block.reduce((v, p) => v + p[1], 0) / block.length;
    const radius = Math.max(
      ...block.map((p) => Math.hypot(p[0] - y, p[1] - x)),
    );
    if (
      reserved.some(
        (box) =>
          Math.min(...block.map((p) => p[0])) < box.maxY &&
          Math.max(...block.map((p) => p[0])) > box.minY &&
          Math.min(...block.map((p) => p[1])) < box.maxX &&
          Math.max(...block.map((p) => p[1])) > box.minX,
      )
    )
      return false;
    return !corridors.some((line) =>
      line
        .slice(1)
        .some((b, i) => distance([y, x], line[i], b) < radius * 0.8 + 0.75),
    );
  });
  const buildings = validBlocks.flatMap((block, index) => {
    const center: XY = [
      block.reduce((v, p) => v + p[0], 0) / block.length,
      block.reduce((v, p) => v + p[1], 0) / block.length,
    ];
    // Parcelas separadas por patios y con tamaños variados.
    return [0, 1, 2, 3].map((part) => {
      const anchor = block[Math.floor((part * block.length) / 4)];
      const local: XY = [
        center[0] * 0.55 + anchor[0] * 0.45,
        center[1] * 0.55 + anchor[1] * 0.45,
      ];
      const shrinkY = 0.2 + ((index + part) % 4) * 0.04;
      const shrinkX = 0.18 + ((index + part * 3) % 5) * 0.035;
      return {
        id: `${city.id}-${index}-${part}`,
        points: block.map(([y, x]): XY => [
          local[0] + (y - center[0]) * shrinkY,
          local[1] + (x - center[1]) * shrinkX,
        ]),
      };
    });
  });
  const validStreets = streets.filter((line) => line.every(inLand));
  const footprint = organicShape(
    city.position,
    radial ? 44 * scale : 47 * scale,
    radial ? 44 * scale : 37 * scale,
  ).filter(inLand);
  return {
    ...city,
    ...identity,
    streets: validStreets,
    blocks: validBlocks,
    buildings,
    parks: validParks,
    avenues: avenues.filter((a) => a.points.every(inLand)),
    footprint,
    districts: identity.districts.map((name, i) => ({
      name,
      position:
        city.id === "baguette"
          ? at([4, 9, -8, 25][i], [-13, 15, 24, 6][i])
          : at(i < 2 ? 16 : -16, i % 2 ? 19 : -19),
    })),
  };
});
export const cityServices = cityPlans.flatMap((city) => [
  {
    id: `${city.id}-plaza`,
    name: `Plaza Mayor de ${city.name}`,
    kind: "Plaza",
    regionId: city.id,
    position: city.position,
  },
  {
    id: `${city.id}-hospital`,
    name: `Hospital de ${city.name}`,
    kind: "Hospital",
    regionId: city.id,
    position: [
      city.position[0] + 12 * city.scale,
      city.position[1] - 12 * city.scale,
    ] as XY,
  },
  {
    id: `${city.id}-estacion`,
    name: `Estación Central de ${city.name}`,
    kind: "Estación · reserva de transporte",
    regionId: city.id,
    position: [
      city.position[0] - 18 * city.scale,
      city.position[1] + 10 * city.scale,
    ] as XY,
  },
]);
export const stadium = {
  name: "Estadio Martini City",
  club: "Martini City FC",
  position: [445, 380] as XY,
  description:
    "Gran recinto de cubierta envolvente y explanada urbana, inspirado en la presencia monumental del Bernabéu. Diseño ficticio propio.",
  outline: organicShape([445, 380], 10, 7),
  roof: organicShape([445, 380], 8.5, 5.8),
  pitch: [
    [439, 377],
    [451, 377],
    [451, 383],
    [439, 383],
  ] as XY[],
  access: [
    [440, 370],
    [445, 370],
    [445, 373],
  ] as XY[],
};
