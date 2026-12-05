import { cityPlans } from "./atlasCities";
import { boundsOf, SpatialIndex } from "./mapSpatial";
import type { XY } from "./atlasData";
export type Feature = {
  id: string;
  points: XY[];
  bounds: ReturnType<typeof boundsOf>;
  type: "street" | "block" | "building" | "park";
  minLod: number;
};
export const features: Feature[] = cityPlans.flatMap((city) =>
  [
    ...city.streets.map((points, i) => ({
      id: `${city.id}:s:${i}`,
      points,
      type: "street" as const,
      minLod: 1,
    })),
    ...city.blocks.map((points, i) => ({
      id: `${city.id}:b:${i}`,
      points,
      type: "block" as const,
      minLod: 2,
    })),
    ...city.buildings.map((b) => ({
      id: b.id,
      points: b.points,
      type: "building" as const,
      minLod: 3,
    })),
    ...city.parks.map((points, i) => ({
      id: `${city.id}:p:${i}`,
      points,
      type: "park" as const,
      minLod: 1,
    })),
  ].map((f) => ({ ...f, bounds: boundsOf(f.points) })),
);
export const urbanIndex = new SpatialIndex(features);
