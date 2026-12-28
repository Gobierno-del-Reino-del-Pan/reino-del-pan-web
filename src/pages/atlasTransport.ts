import { datos } from "./atlasData";
import type { XY } from "./atlasData";

export type Terminal = {
  id: string;
  name: string;
  kind: "Puerto" | "Aeropuerto";
  position: XY;
  regionId: string;
};
const pos = (p: number[]): XY => [p[0], p[1]];
export const terminals: Terminal[] = datos.lugares
  .filter((l) => l.kind === "Puerto" || l.kind === "Aeropuerto")
  .map((l) => ({ ...l, kind: l.kind as Terminal["kind"], position: pos(l.position) }));
export const seaRoutes = datos.rutas.map((r) => ({
  name: r.name,
  points: r.pts.map(pos),
}));
