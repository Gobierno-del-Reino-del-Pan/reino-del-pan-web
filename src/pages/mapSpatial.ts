import type { XY } from "./atlasData";

export type Box = { south: number; west: number; north: number; east: number };
function validateBox(box: Box) {
  if (
    !Object.values(box).every(Number.isFinite) ||
    box.south > box.north ||
    box.west > box.east
  )
    throw new Error("Límites espaciales inválidos");
}
export function boundsOf(points: XY[]): Box {
  if (
    !points.length ||
    points.some((p) => p.length !== 2 || !p.every(Number.isFinite))
  )
    throw new Error("Geometría vacía o no finita");
  let south = Infinity,
    west = Infinity,
    north = -Infinity,
    east = -Infinity;
  for (const [y, x] of points) {
    south = Math.min(south, y);
    north = Math.max(north, y);
    west = Math.min(west, x);
    east = Math.max(east, x);
  }
  return { south, west, north, east };
}
export function intersects(a: Box, b: Box) {
  return (
    a.south <= b.north &&
    a.north >= b.south &&
    a.west <= b.east &&
    a.east >= b.west
  );
}

/** Static uniform grid. Queries inspect nearby buckets, not every building. */
export class SpatialIndex<T extends { id: string; bounds: Box }> {
  private cells = new Map<string, T[]>();
  readonly items: readonly T[];
  constructor(
    items: readonly T[],
    private size = 48,
  ) {
    if (!Number.isFinite(size) || size <= 0)
      throw new Error("Tamaño de celda inválido");
    if (new Set(items.map((item) => item.id)).size !== items.length)
      throw new Error("Identificadores espaciales duplicados");
    this.items = items;
    for (const item of items) {
      validateBox(item.bounds);
      for (const key of this.keys(item.bounds)) {
        const bucket = this.cells.get(key) ?? [];
        bucket.push(item);
        this.cells.set(key, bucket);
      }
    }
  }
  private keys(box: Box): string[] {
    const result: string[] = [];
    for (
      let y = Math.floor(box.south / this.size);
      y <= Math.floor(box.north / this.size);
      y++
    )
      for (
        let x = Math.floor(box.west / this.size);
        x <= Math.floor(box.east / this.size);
        x++
      )
        result.push(`${y}:${x}`);
    return result;
  }
  query(box: Box): T[] {
    validateBox(box);
    // Wide/national views use a bounded scan rather than traversing empty cells.
    if (
      (1 +
        Math.floor(box.north / this.size) -
        Math.floor(box.south / this.size)) *
        (1 +
          Math.floor(box.east / this.size) -
          Math.floor(box.west / this.size)) >
      Math.max(16, this.cells.size * 2)
    )
      return this.items.filter((item) => intersects(item.bounds, box));
    const result = new Map<string, T>();
    for (const key of this.keys(box))
      for (const item of this.cells.get(key) ?? [])
        if (intersects(item.bounds, box)) result.set(item.id, item);
    return Array.from(result.values());
  }
}
export function lodFor(zoom: number) {
  return zoom < 0 ? 0 : zoom < 0.5 ? 1 : zoom < 2 ? 2 : 3;
}
