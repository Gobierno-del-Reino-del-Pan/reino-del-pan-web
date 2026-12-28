import { datos } from "./atlasData";
import type { XY } from "./atlasData";

export const categories = [
  { id: "monumentos", name: "Monumentos", icon: "♜", color: "#f0b35b" },
  { id: "aeropuertos", name: "Aeropuertos", icon: "✈", color: "#62bee7" },
  { id: "puertos", name: "Puertos", icon: "⚓", color: "#7ddac8" },
  { id: "salud", name: "Hospitales", icon: "+", color: "#ef8398" },
  { id: "transporte", name: "Estaciones", icon: "▣", color: "#bb9aee" },
  { id: "deporte", name: "Estadios", icon: "◈", color: "#f3bd69" },
  { id: "naturaleza", name: "Naturaleza y parques", icon: "♧", color: "#93cc89" },
  { id: "ciudad", name: "Plazas e instituciones", icon: "◇", color: "#dce7cb" },
] as const;
export type Category = (typeof categories)[number]["id"];
export type CategoryFilter = Record<Category, boolean>;
export const allCategories = (enabled: boolean): CategoryFilter =>
  Object.fromEntries(categories.map((c) => [c.id, enabled])) as CategoryFilter;
export function categoryFor(kind: string): Category {
  if (kind.includes("Aeropuerto") || kind.includes("Aeródromo"))
    return "aeropuertos";
  if (kind.includes("Puerto")) return "puertos";
  if (kind.includes("Hospital")) return "salud";
  if (kind.includes("Estación")) return "transporte";
  if (kind.includes("Estadio")) return "deporte";
  if (kind.includes("Monumento")) return "monumentos";
  if (/Parque|Mirador|Reserva/.test(kind)) return "naturaleza";
  return "ciudad";
}
export type Place = {
  id: string;
  name: string;
  kind: string;
  position: XY;
  regionId: string;
};
export const destinations: Place[] = datos.lugares.map((l) => ({
  ...l,
  position: [l.position[0], l.position[1]] as XY,
}));
export const TRACKING_KEY = "paniense.map.found.v2";
export function readFound(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(TRACKING_KEY) ?? "{}",
    );
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(
      destinations
        .filter((p) => (saved as Record<string, unknown>)[p.id] === true)
        .map((p) => [p.id, true]),
    );
  } catch {
    return {};
  }
}
