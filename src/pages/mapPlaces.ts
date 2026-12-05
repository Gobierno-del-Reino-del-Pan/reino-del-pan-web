import { cityServices, stadium } from "./atlasCities";
import { pointsOfInterest } from "./atlasTerrain";
import { terminals } from "./atlasTransport";

export const categories = [
  { id: "aeropuertos", name: "Aeropuertos", icon: "✈", color: "#62bee7" },
  { id: "puertos", name: "Puertos", icon: "⚓", color: "#7ddac8" },
  { id: "salud", name: "Hospitales", icon: "+", color: "#ef8398" },
  { id: "transporte", name: "Estaciones", icon: "▣", color: "#bb9aee" },
  { id: "deporte", name: "Estadios", icon: "◈", color: "#f3bd69" },
  { id: "naturaleza", name: "Naturaleza", icon: "♧", color: "#93cc89" },
  { id: "ciudad", name: "Plazas e instituciones", icon: "◇", color: "#dce7cb" },
] as const;
export type Category = (typeof categories)[number]["id"];
export type CategoryFilter = Record<Category, boolean>;
export const allCategories = (enabled: boolean): CategoryFilter =>
  Object.fromEntries(categories.map((c) => [c.id, enabled])) as CategoryFilter;
export function categoryFor(kind: string): Category {
  if (kind.includes("Aeropuerto")) return "aeropuertos";
  if (kind.includes("Puerto")) return "puertos";
  if (kind.includes("Hospital")) return "salud";
  if (kind.includes("Estación")) return "transporte";
  if (kind.includes("Estadio")) return "deporte";
  if (/Parque|Mirador|Reserva/.test(kind)) return "naturaleza";
  return "ciudad";
}
export const destinations = [
  ...cityServices,
  ...pointsOfInterest.filter((p) => p.id !== "puerto-pretzel"),
  ...terminals,
  {
    id: "estadio-martini",
    name: stadium.name,
    kind: "Estadio · Martini City FC",
    position: stadium.position,
    regionId: "baguette",
  },
];
export const TRACKING_KEY = "paniense.map.found.v1";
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
