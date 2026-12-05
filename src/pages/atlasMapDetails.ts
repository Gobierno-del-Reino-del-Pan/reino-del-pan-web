import { cityPlans } from "./atlasCities";
import { terminals } from "./atlasTransport";
import type { XY } from "./atlasData";

function oval([y, x]: XY, ry: number, rx: number): XY[] {
  return Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return [y + Math.sin(a) * ry, x + Math.cos(a) * rx];
  });
}
export const civicCenters = cityPlans.map((city) => ({
  id: city.id,
  position: city.position,
  plaza: oval(city.position, 3.5 * city.scale, 3.5 * city.scale),
  garden: oval(city.position, 1.8 * city.scale, 1.8 * city.scale),
}));
const waterfronts: Record<string, { anchor: XY; direction: XY }> = {
  "puerto-vila": { anchor: [700, 855], direction: [0, 1] },
  "puerto-chinpan": { anchor: [720, 985], direction: [0, -1] },
  "puerto-arepa": { anchor: [500, 1015], direction: [0, -1] },
  "puerto-atlantida": { anchor: [110, 265], direction: [0, 1] },
  "puerto-pretzel": { anchor: [315, 797], direction: [-0.7, 0.7] },
};
export const harbours = terminals
  .filter((t) => t.kind === "Puerto")
  .map((terminal) => {
    const {
      anchor: [y, x],
      direction: [dy, dx],
    } = waterfronts[terminal.id];
    const at = (along: number, side: number): XY => [
      y + dy * along - dx * side,
      x + dx * along + dy * side,
    ];
    return {
      ...terminal,
      quay: [at(-6, -12), at(4, -12), at(4, 12), at(-6, 12)],
      piers: Array.from({ length: 5 }, (_, i) => [
        at(0, (i - 2) * 5),
        at(23, (i - 2) * 5),
      ]),
      warehouses: Array.from({ length: 4 }, (_, i) => {
        const offset = (i - 1.5) * 5;
        return [
          at(-12, offset - 1.6),
          at(-7, offset - 1.6),
          at(-7, offset + 1.6),
          at(-12, offset + 1.6),
        ];
      }),
    };
  });
