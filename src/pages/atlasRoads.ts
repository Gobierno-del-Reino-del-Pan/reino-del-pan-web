import type { XY } from "./atlasData";
export type RoadClass = "AP" | "N" | "C";
export type Road = {
  id: string;
  name: string;
  kind: RoadClass;
  points: XY[];
  labelAt: XY;
  description: string;
};
export const roadStyles = {
  AP: { name: "Autovía Paniense", color: "#f8d48c", width: 4, minZoom: -3 },
  N: { name: "Carretera nacional", color: "#f5f0df", width: 2.5, minZoom: -1 },
  C: { name: "Carretera comarcal", color: "#c8d3ce", width: 1.4, minZoom: 0 },
};
export const network: Road[] = [
  {
    id: "AP-1",
    name: "Autovía del Eje Nacional",
    kind: "AP",
    points: [
      [400, 370],
      [470, 400],
      [550, 390],
      [630, 370],
      [700, 370],
    ],
    labelAt: [550, 390],
    description: "Pantopía · Pimbolandia",
  },
  {
    id: "AP-2",
    name: "Autovía del Arco Oriental",
    kind: "AP",
    points: [
      [700, 370],
      [720, 440],
      [800, 480],
      [820, 580],
      [790, 670],
      [710, 710],
    ],
    labelAt: [810, 550],
    description: "Pimbolandia · Vila-Croissant, rodeando el macizo central",
  },
  {
    id: "AP-3",
    name: "Autovía del Sur",
    kind: "AP",
    points: [
      [400, 370],
      [340, 410],
      [300, 510],
      [310, 600],
      [350, 660],
      [390, 710],
    ],
    labelAt: [300, 510],
    description: "Pantopía · Pretzelópolis",
  },
  {
    id: "AP-4",
    name: "Autovía de Levante",
    kind: "AP",
    points: [
      [710, 710],
      [650, 760],
      [560, 780],
      [470, 760],
      [390, 710],
    ],
    labelAt: [560, 780],
    description: "Vila-Croissant · Pretzelópolis",
  },
  {
    id: "AP-10",
    name: "Circunvalación de Pantopía",
    kind: "AP",
    points: [
      [460, 370],
      [442, 415],
      [400, 430],
      [355, 410],
      [340, 370],
      [355, 325],
      [400, 310],
      [442, 325],
      [460, 370],
    ],
    labelAt: [355, 325],
    description: "Anillo metropolitano de Pantopía",
  },
  {
    id: "AP-5",
    name: "Autovía de Arepa",
    kind: "AP",
    points: [
      [490, 1090],
      [420, 1100],
      [365, 1110],
      [330, 1120],
      [260, 1140],
      [180, 1180],
    ],
    labelAt: [260, 1140],
    description: "Corredor principal de Pan Plano / Arepa",
  },
  {
    id: "N-101",
    name: "Nacional de la Costa Occidental",
    kind: "N",
    points: [
      [400, 370],
      [420, 280],
      [520, 240],
      [620, 250],
      [700, 280],
      [700, 370],
    ],
    labelAt: [520, 240],
    description: "Acceso a los municipios del litoral occidental",
  },
  {
    id: "N-201",
    name: "Nacional del Puerto",
    kind: "N",
    points: [
      [710, 710],
      [710, 780],
      [700, 820],
      [700, 855],
    ],
    labelAt: [710, 780],
    description: "Vila-Croissant · Puerto Viejo",
  },
  {
    id: "N-301",
    name: "Nacional de la Dársena",
    kind: "N",
    points: [
      [390, 710],
      [350, 750],
      [325, 782],
    ],
    labelAt: [350, 750],
    description: "Pretzelópolis · puerto meridional",
  },
  {
    id: "N-401",
    name: "Nacional Insular",
    kind: "N",
    points: [
      [730, 1120],
      [730, 1080],
      [740, 1030],
      [770, 1040],
      [790, 1090],
      [760, 1110],
      [730, 1120],
    ],
    labelAt: [740, 1030],
    description: "Circuito de la isla de ChinPan",
  },
  {
    id: "C-11",
    name: "Comarcal de los Bosques",
    kind: "C",
    points: [
      [700, 370],
      [740, 350],
      [750, 300],
    ],
    labelAt: [740, 350],
    description: "Pimbolandia · Bosque de Pimbo",
  },
  {
    id: "C-21",
    name: "Comarcal del Lago",
    kind: "C",
    points: [
      [710, 710],
      [660, 700],
      [625, 690],
      [605, 690],
    ],
    labelAt: [660, 700],
    description: "Vila-Croissant · Lago del Alto",
  },
  {
    id: "C-41",
    name: "Comarcal de la Caldera",
    kind: "C",
    points: [
      [740, 1030],
      [750, 1050],
      [770, 1060],
    ],
    labelAt: [750, 1050],
    description: "Acceso al mirador volcánico",
  },
  {
    id: "C-51",
    name: "Comarcal de los Humedales",
    kind: "C",
    points: [
      [420, 1100],
      [440, 1080],
      [470, 1070],
    ],
    labelAt: [450, 1080],
    description: "Acceso a la reserva de Arepa",
  },
];
