import { network } from "./atlasRoads";
import type { XY } from "./atlasData";
export type Terminal = {
  id: string;
  name: string;
  kind: "Puerto" | "Aeropuerto";
  regionId: string;
  position: XY;
  description: string;
};
export const terminals: Terminal[] = [
  {
    id: "puerto-vila",
    name: "Puerto Viejo de Vila-Croissant",
    kind: "Puerto",
    regionId: "croissant",
    position: [700, 855],
    description: "Terminal oriental de pasajeros y enlace con el archipiélago.",
  },
  {
    id: "puerto-chinpan",
    name: "Puerto de ChinPan",
    kind: "Puerto",
    regionId: "sin-gluten",
    position: [720, 985],
    description: "Puerta marítima del archipiélago de Sin Glúten.",
  },
  {
    id: "puerto-arepa",
    name: "Terminal Norte de Arepa",
    kind: "Puerto",
    regionId: "pan-plano-arepa",
    position: [500, 1030],
    description: "Acceso marítimo a Pan Plano y conexión con la AP-5.",
  },
  {
    id: "puerto-atlantida",
    name: "Muelle de Ultramar",
    kind: "Puerto",
    regionId: "atlantida",
    position: [110, 240],
    description:
      "Embarcadero propuesto para Atlántida; organización territorial pendiente.",
  },
  {
    id: "puerto-pretzel",
    name: "Puerto de Pretzel",
    kind: "Puerto",
    regionId: "pretzel",
    position: [325, 782],
    description: "Dársena meridional conectada con la N-301.",
  },
  {
    id: "aeropuerto-pantopia",
    name: "Aeropuerto Nacional de Pantopía",
    kind: "Aeropuerto",
    regionId: "baguette",
    position: [470, 330],
    description: "Reserva aeroportuaria al noroeste de la capital.",
  },
  {
    id: "aeropuerto-chinpan",
    name: "Aeropuerto de Sin Glúten",
    kind: "Aeropuerto",
    regionId: "sin-gluten",
    position: [695, 1050],
    description: "Aeródromo insular propuesto junto al corredor de la N-401.",
  },
  {
    id: "aeropuerto-arepa",
    name: "Aeropuerto de Arepa",
    kind: "Aeropuerto",
    regionId: "pan-plano-arepa",
    position: [470, 1110],
    description: "Reserva aeroportuaria próxima al corredor AP-5.",
  },
];
terminals.push(
  {
    id: "aeropuerto-pimbo",
    name: "Aeropuerto de Pimbolandia",
    kind: "Aeropuerto",
    regionId: "pimbo",
    position: [760, 370],
    description: "Terminal metropolitana al norte del ensanche.",
  },
  {
    id: "aeropuerto-vila",
    name: "Aeropuerto de Vila-Croissant",
    kind: "Aeropuerto",
    regionId: "croissant",
    position: [760, 750],
    description: "Acceso aéreo oriental con enlace a la AP-4.",
  },
  {
    id: "aeropuerto-pretzel",
    name: "Aeropuerto de Pretzelópolis",
    kind: "Aeropuerto",
    regionId: "pretzel",
    position: [450, 700],
    description: "Terminal al norte de la metrópolis.",
  },
  {
    id: "aeropuerto-atlantida",
    name: "Aeródromo de Atlántida",
    kind: "Aeropuerto",
    regionId: "atlantida",
    position: [160, 180],
    description: "Aeródromo de ultramar propuesto, sin capital asignada.",
  },
);
export const seaRoutes: {
  id: string;
  from: string;
  to: string;
  points: XY[];
}[] = [
  {
    id: "M-1",
    from: "puerto-vila",
    to: "puerto-chinpan",
    points: [
      [700, 855],
      [700, 920],
      [720, 985],
    ],
  },
  {
    id: "M-2",
    from: "puerto-chinpan",
    to: "puerto-arepa",
    points: [
      [720, 985],
      [650, 940],
      [560, 950],
      [500, 1030],
    ],
  },
  {
    id: "M-3",
    from: "puerto-pretzel",
    to: "puerto-atlantida",
    points: [
      [325, 782],
      [170, 800],
      [30, 600],
      [30, 300],
      [110, 240],
    ],
  },
];
export const airportGeometry = terminals
  .filter((t) => t.kind === "Aeropuerto")
  .map((t) => {
    const [y, x] = t.position;
    const vertices = network.flatMap((r) => r.points);
    const nearest = vertices.reduce(
      (best, p) =>
        Math.hypot(p[0] - y, p[1] - x) < Math.hypot(best[0] - y, best[1] - x)
          ? p
          : best,
      vertices[0],
    );
    return {
      ...t,
      runway: [
        [y - 9, x - 3],
        [y + 9, x + 3],
      ] as XY[],
      apron: [
        [y - 4, x + 4],
        [y + 4, x + 4],
        [y + 4, x + 9],
        [y - 4, x + 9],
      ] as XY[],
      terminal: [
        [y - 3, x + 9],
        [y + 3, x + 9],
        [y + 3, x + 11],
        [y - 3, x + 11],
      ] as XY[],
      access: [
        t.position,
        t.regionId === "atlantida" ? [110, 240] : nearest,
      ] as XY[],
    };
  });
