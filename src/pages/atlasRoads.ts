import { datos } from "./atlasData";
import type { XY } from "./atlasData";

export type RoadClass = "AP" | "SV" | "N" | "N4" | "CL" | "SA" | "C" | "M";
export type Road = { kind: RoadClass; ref: string; points: XY[] };
/** Colores de las placas según la señalización del Estado Paniense. */
export const roadStyles: Record<
  RoadClass,
  {
    name: string;
    /** Texto de la placa en la leyenda (cada vía lleva su propio código). */
    etiqueta: string;
    shield: string;
    text: string;
    line: string;
    width: number;
    minZoom: number;
  }
> = {
  SV: { name: "SuperVías", etiqueta: "SV", shield: "#4b2ef0", text: "#fff", line: "#6a4df5", width: 4.2, minZoom: -9 },
  AP: { name: "Autovías", etiqueta: "AP", shield: "#0d2f86", text: "#fff", line: "#2b56c9", width: 4, minZoom: -9 },
  N4: { name: "Nacionales 2+2", etiqueta: "N4", shield: "#f0284a", text: "#fff", line: "#f0284a", width: 3.2, minZoom: -0.5 },
  N: { name: "Nacionales", etiqueta: "N", shield: "#b01c1c", text: "#fff", line: "#d23a2a", width: 2.8, minZoom: -0.5 },
  CL: { name: "Regionales", etiqueta: "R", shield: "#f4512c", text: "#fff", line: "#f27a3a", width: 2.4, minZoom: 0 },
  SA: { name: "Provinciales", etiqueta: "P", shield: "#0b6b4f", text: "#fff", line: "#e9c96a", width: 2, minZoom: 0.5 },
  C: { name: "Comarcales", etiqueta: "C", shield: "#ffd900", text: "#1c1c1c", line: "#f4e3a0", width: 1.8, minZoom: 1 },
  M: { name: "Corredores de ciudad", etiqueta: "30", shield: "#12d65b", text: "#10251a", line: "#3fcf7a", width: 2.6, minZoom: 1.5 },
};
export const roadOrder: RoadClass[] = ["SV", "AP", "N4", "N", "CL", "SA", "C", "M"];
export const network: Road[] = datos.carreteras.map((r) => ({
  kind: r.clase as RoadClass,
  ref: r.ref,
  points: r.pts.map((p) => [p[0], p[1]] as XY),
}));
