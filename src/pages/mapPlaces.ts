import { datos } from "./atlasData";
import type { XY } from "./atlasData";
import type { Icono } from "./mapIcons";

export const categories = [
  {
    id: "monumentos",
    name: "Monumentos",
    icono: "monumento",
    color: "#a8661c",
  },
  {
    id: "aeropuertos",
    name: "Aeropuertos",
    icono: "aeropuerto",
    color: "#2563a8",
  },
  { id: "puertos", name: "Puertos", icono: "puerto", color: "#1d7471" },
  { id: "salud", name: "Hospitales", icono: "hospital", color: "#b8323b" },
  { id: "transporte", name: "Estaciones", icono: "estacion", color: "#6646b8" },
  { id: "deporte", name: "Estadios", icono: "estadio", color: "#b4531d" },
  {
    id: "naturaleza",
    name: "Naturaleza y parques",
    icono: "naturaleza",
    color: "#2f7a4c",
  },
  {
    id: "campo",
    name: "Industria y campo",
    icono: "fabrica",
    color: "#6f8a1f",
  },
  {
    id: "ciudad",
    name: "Plazas e instituciones",
    icono: "plaza",
    color: "#4b5565",
  },
] as const satisfies readonly {
  id: string;
  name: string;
  icono: Icono;
  color: string;
}[];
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
  if (/Parque|Mirador|Reserva|Bosque/.test(kind)) return "naturaleza";
  if (/Industria|Fábrica|Cultivo/.test(kind)) return "campo";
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
