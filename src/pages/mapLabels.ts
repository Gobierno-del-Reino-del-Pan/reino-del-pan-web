// Colocación de rótulos sin choques: cada rótulo tiene una prioridad y varias
// posiciones posibles alrededor de su punto; se colocan por orden de prioridad y
// se descartan los que pisarían a otro o se saldrían de la pantalla.
import L from "leaflet";
import type { XY } from "./atlasData";

export type Lado = "centro" | "derecha" | "izquierda" | "arriba" | "abajo";

export type Candidato = {
  id: string;
  position: XY;
  /** Menor = más importante. */
  prioridad: number;
  ancho: number;
  alto: number;
  lados: Lado[];
  /** Separación entre el punto y el texto (px). */
  margen?: number;
};

export type Caja = { x0: number; y0: number; x1: number; y1: number };

const choca = (a: Caja, b: Caja) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function caja(p: L.Point, c: Candidato, lado: Lado): Caja {
  const m = c.margen ?? 6;
  const { ancho: w, alto: h } = c;
  switch (lado) {
    case "derecha":
      return { x0: p.x + m, y0: p.y - h / 2, x1: p.x + m + w, y1: p.y + h / 2 };
    case "izquierda":
      return { x0: p.x - m - w, y0: p.y - h / 2, x1: p.x - m, y1: p.y + h / 2 };
    case "arriba":
      return { x0: p.x - w / 2, y0: p.y - m - h, x1: p.x + w / 2, y1: p.y - m };
    case "abajo":
      return { x0: p.x - w / 2, y0: p.y + m, x1: p.x + w / 2, y1: p.y + m + h };
    default:
      return {
        x0: p.x - w / 2,
        y0: p.y - h / 2,
        x1: p.x + w / 2,
        y1: p.y + h / 2,
      };
  }
}

/** Ancho aproximado de un texto en px (Inter / sistema). */
export function anchoTexto(texto: string, px: number, espaciado = 0) {
  return texto.length * (px * 0.56 + espaciado) + 4;
}

// Lo que ya ocupan los rótulos e iconos de la capa de rótulos, en coordenadas del mapa:
// el plano de las ciudades (un lienzo aparte) lo consulta para que los nombres de
// las calles no se pongan encima.
export type CajaMapa = { s: number; o: number; n: number; e: number };
let obstaculos: CajaMapa[] = [];
const oyentes = new Set<() => void>();
export function fijarObstaculos(o: CajaMapa[]) {
  obstaculos = o;
  oyentes.forEach((f) => f());
}
export const leerObstaculos = () => obstaculos;
export function alCambiarObstaculos(f: () => void) {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}

export class Colocador {
  private ocupadas: Caja[] = [];
  constructor(
    private map: L.Map,
    private zoom: number,
    private vista: Caja,
  ) {}
  /** Reserva un hueco que nadie puede pisar (puntos, iconos…). */
  reservar(position: XY, ancho: number, alto: number) {
    const p = this.map.project(position as L.LatLngExpression, this.zoom);
    this.ocupadas.push({
      x0: p.x - ancho / 2,
      y0: p.y - alto / 2,
      x1: p.x + ancho / 2,
      y1: p.y + alto / 2,
    });
  }
  reservarCaja(c: Caja) {
    this.ocupadas.push(c);
  }
  libre(c: Caja) {
    return !this.ocupadas.some((o) => choca(o, c));
  }
  dentro(c: Caja) {
    const v = this.vista;
    return c.x0 >= v.x0 && c.x1 <= v.x1 && c.y0 >= v.y0 && c.y1 <= v.y1;
  }
  /** Todo lo ocupado, en coordenadas del mapa. */
  cajasMapa(): CajaMapa[] {
    return this.ocupadas.map((c) => {
      const a = this.map.unproject(L.point(c.x0, c.y1), this.zoom);
      const b = this.map.unproject(L.point(c.x1, c.y0), this.zoom);
      return { s: a.lat, o: a.lng, n: b.lat, e: b.lng };
    });
  }
  /** Coloca los candidatos por prioridad. Devuelve id → lado elegido. */
  colocar(candidatos: Candidato[]) {
    const out = new Map<string, Lado>();
    for (const c of [...candidatos].sort((a, b) => a.prioridad - b.prioridad)) {
      const p = this.map.project(c.position as L.LatLngExpression, this.zoom);
      // Si el punto ni se ve, no hace falta rotularlo.
      if (
        p.x < this.vista.x0 - 40 ||
        p.x > this.vista.x1 + 40 ||
        p.y < this.vista.y0 - 40 ||
        p.y > this.vista.y1 + 40
      )
        continue;
      for (const lado of c.lados) {
        const k = caja(p, c, lado);
        if (this.dentro(k) && this.libre(k)) {
          this.ocupadas.push(k);
          out.set(c.id, lado);
          break;
        }
      }
    }
    return out;
  }
  /**
   * Aparta iconos que se tocarían entre sí o con lo ya colocado, en espiral,
   * sin alejarlos mucho de su sitio. Devuelve su posición final.
   */
  separar<T extends { position: XY }>(lista: T[], tam = 28) {
    return lista.map((item) => {
      const base = this.map.project(
        item.position as L.LatLngExpression,
        this.zoom,
      );
      let p = base;
      const k = () => ({
        x0: p.x - tam / 2,
        y0: p.y - tam / 2,
        x1: p.x + tam / 2,
        y1: p.y + tam / 2,
      });
      for (let i = 1; i < 50 && !this.libre(k()); i++) {
        const a = i * 2.39996;
        const r = tam * 0.6 * Math.sqrt(i);
        p = base.add(L.point(Math.cos(a) * r, Math.sin(a) * r));
      }
      this.ocupadas.push(k());
      const ll = this.map.unproject(p, this.zoom);
      return {
        item,
        posicion: [ll.lat, ll.lng] as XY,
        movido: p.distanceTo(base) > 1,
      };
    });
  }
}
