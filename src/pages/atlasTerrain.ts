import type { XY } from "./atlasData";

// Formas originales y deterministas: las coordenadas no cambian al renderizar.
export function organicShape(
  [y, x]: XY,
  ry: number,
  rx: number,
  phase = 0,
): XY[] {
  return Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const ripple =
      1 + 0.09 * Math.sin(a * 3 + phase) + 0.05 * Math.cos(a * 7 + phase);
    return [y + Math.sin(a) * ry * ripple, x + Math.cos(a) * rx * ripple];
  });
}
export const relief = [
  { center: [645, 565] as XY, ry: 130, rx: 65, name: "Cordillera Central" },
  { center: [750, 590] as XY, ry: 48, rx: 37, name: "Cumbres del Norte" },
  { center: [770, 1060] as XY, ry: 35, rx: 28, name: "Caldera de ChinPan" },
  { center: [863, 1240] as XY, ry: 22, rx: 23, name: "Cumbre del Arrecife" },
];
export const rivers: { name: string; points: XY[] }[] = [
  {
    name: "Río de la Vega",
    points: [
      [615, 535],
      [580, 510],
      [550, 465],
      [510, 450],
      [475, 410],
      [430, 400],
      [395, 350],
      [365, 300],
      [360, 220],
    ],
  },
  {
    name: "Río del Este",
    points: [
      [690, 610],
      [655, 650],
      [610, 690],
      [580, 730],
      [555, 790],
      [560, 880],
    ],
  },
  {
    name: "Canal de Arepa",
    points: [
      [420, 1120],
      [390, 1130],
      [365, 1120],
      [340, 1145],
      [310, 1160],
      [270, 1185],
    ],
  },
];
export const lakes = [
  { name: "Lago del Alto", points: organicShape([605, 660], 22, 31, 1) },
];
export const wetlands = [
  organicShape([440, 1080], 48, 22),
  organicShape([395, 1080], 30, 25, 2),
];
export const woodland: XY[][] = [
  organicShape([750, 300], 35, 42),
  organicShape([690, 285], 36, 28, 2),
  organicShape([650, 350], 25, 35, 1),
  organicShape([780, 420], 22, 48),
  organicShape([650, 720], 30, 37),
  organicShape([470, 320], 26, 24),
  organicShape([450, 750], 28, 35, 2),
  organicShape([750, 1090], 24, 25),
  organicShape([640, 1200], 22, 24),
];
export const pointsOfInterest: {
  id: string;
  name: string;
  kind: string;
  position: XY;
  regionId: string;
}[] = [
  {
    id: "gobierno",
    name: "Distrito del Gobierno",
    kind: "Instituciones",
    position: [405, 378],
    regionId: "baguette",
  },
  {
    id: "puerto-pretzel",
    name: "Puerto de Pretzel",
    kind: "Puerto",
    position: [325, 782],
    regionId: "pretzel",
  },
  {
    id: "parque-pimbo",
    name: "Bosque de Pimbo",
    kind: "Parque natural",
    position: [750, 300],
    regionId: "pimbo",
  },
  {
    id: "caldera",
    name: "Caldera de ChinPan",
    kind: "Mirador",
    position: [770, 1060],
    regionId: "sin-gluten",
  },
  {
    id: "humedales",
    name: "Humedales de Arepa",
    kind: "Reserva natural",
    position: [440, 1080],
    regionId: "pan-plano-arepa",
  },
];
