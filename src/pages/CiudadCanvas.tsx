import { memo, useEffect, useRef } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { cities } from "./atlasData";
import { alCambiarObstaculos, leerObstaculos } from "./mapLabels";

/** Núcleos con plano: las capitales (plano real) y los municipios (plano propio). */
const NUCLEOS = cities.map((c) => ({
  cityId: c.id,
  position: c.position,
  capital: c.capital,
}));
import type { MapTone } from "./mapPalette";

/** Calles, agua y parques de una capital, en km relativos a su centro. */
type Zonas = "residencial" | "industrial" | "comercial";
type Plano = {
  centro: [number, number];
  radio: number;
  calles: Record<string, Float32Array[]>;
  /** Vías principales de las afueras, fuera de los barrios (sin mancha urbana). */
  vias: Record<string, Float32Array[]>;
  zonas: Record<Zonas, Float32Array[]>;
  agua: Float32Array[];
  verdes: Float32Array[];
  plazas: Float32Array[];
  distritos: { nombre: string; anillos: Float32Array[] }[];
  nombres: { n: string; x: number; y: number; a: number; k: string }[];
  parcelas: Float32Array[];
  cultivos: number[];
  pueblo: boolean;
  /** Plantas de los edificios singulares (con sus patios). */
  edificios: { t: string; p: Float32Array; h: Float32Array[] }[];
  /** Ríos que siguen por dentro de la ciudad; w en metros. */
  cauces: { w: number; p: Float32Array }[];
};
type Json = {
  centro: [number, number];
  radio?: number;
  calles: Record<string, number[][]>;
  vias?: Record<string, number[][]>;
  zonas?: Partial<Record<Zonas, number[][]>>;
  agua: number[][];
  verdes: number[][];
  plazas: number[][];
  distritos?: { nombre: string; anillos: number[][] }[];
  nombres?: { n: string; x: number; y: number; a: number; k: string }[];
  parcelas?: number[][];
  cultivos?: number[];
  pueblo?: boolean;
  edificios?: { t: string; p: number[]; h: number[][] }[];
  cauces?: { w: number; p: number[] }[];
  /** Parques comerciales y vías de servicio de las afueras (afueras.py). */
  comerciales?: number[][];
  servicio?: number[][];
};
// Coordenadas en metros con codificación delta: x, y, dx, dy, …
function decodificar(delta: number[]) {
  const out = new Float32Array(delta.length);
  let x = 0,
    y = 0;
  for (let i = 0; i < delta.length; i += 2) {
    x += delta[i];
    y += delta[i + 1];
    out[i] = x / 1000;
    out[i + 1] = y / 1000;
  }
  return out;
}
const cache = new Map<string, Promise<Plano>>();
function cargar(cityId: string) {
  let p = cache.get(cityId);
  if (!p) {
    p = fetch(`/mapa/ciudades/${cityId}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`Plano de ${cityId}: ${r.status}`);
        return r.json() as Promise<Json>;
      })
      .then((j) => ({
        centro: j.centro,
        radio: j.radio ?? 9,
        calles: Object.fromEntries(
          Object.entries(j.calles).map(([k, v]) => [k, v.map(decodificar)]),
        ),
        vias: Object.fromEntries(
          Object.entries({
            ...(j.vias ?? {}),
            unclassified: [
              ...(j.vias?.unclassified ?? []),
              ...(j.servicio ?? []),
            ],
          }).map(([k, v]) => [k, v.map(decodificar)]),
        ),
        zonas: {
          residencial: (j.zonas?.residencial ?? []).map(decodificar),
          industrial: (j.zonas?.industrial ?? []).map(decodificar),
          comercial: [
            ...(j.zonas?.comercial ?? []),
            ...(j.comerciales ?? []),
          ].map(decodificar),
        },
        agua: j.agua.map(decodificar),
        verdes: j.verdes.map(decodificar),
        plazas: j.plazas.map(decodificar),
        distritos: (j.distritos ?? []).map((d) => ({
          nombre: d.nombre,
          anillos: d.anillos.map(decodificar),
        })),
        // posiciones en metros → km
        nombres: (j.nombres ?? []).map((n) => ({
          ...n,
          x: n.x / 1000,
          y: n.y / 1000,
        })),
        parcelas: (j.parcelas ?? []).map(decodificar),
        cultivos: j.cultivos ?? [],
        pueblo: Boolean(j.pueblo),
        edificios: (j.edificios ?? []).map((e) => ({
          t: e.t,
          p: decodificar(e.p),
          h: e.h.map(decodificar),
        })),
        cauces: (j.cauces ?? []).map((c) => ({ w: c.w, p: decodificar(c.p) })),
      }));
    p.catch(() => cache.delete(cityId));
    cache.set(cityId, p);
  }
  return p;
}

const ORDEN = [
  "pedestrian",
  "living_street",
  "unclassified",
  "residential",
  "tertiary",
  "secondary",
  "primary",
  "trunk",
  "motorway",
] as const;
// Anchura en metros reales (se convierte a píxeles con el zoom).
const ANCHO: Record<string, number> = {
  motorway: 34,
  trunk: 30,
  primary: 24,
  secondary: 20,
  tertiary: 16,
  unclassified: 11,
  residential: 11,
  living_street: 9,
  pedestrian: 8,
};
const PALETAS = {
  day: {
    urbano: "rgba(232,226,214,0.92)",
    residencial: "rgba(232,226,214,0.75)",
    industrial: "#ddd5e3",
    comercial: "#f3dcd4",
    verde: "#bfdcae",
    agua: "#9fcbe4",
    plaza: "#ece6d8",
    borde: "#cfc6b4",
    calle: "#ffffff",
    tertiary: "#fffaf0",
    secondary: "#fde9b0",
    primary: "#fbd27a",
    trunk: "#f7b264",
    motorway: "#ee9356",
    bordeGrande: "#c9905a",
    distrito: "rgba(107,43,102,0.75)",
    distritoFuerte: "#6b2b66",
    distritoRelleno: "rgba(107,43,102,0.10)",
    nombre: "#4a3f35",
    halo: "rgba(255,255,255,0.92)",
    // trigo, cebada, barbecho, prado, girasol, huerta
    cultivos: [
      "#eadfa6",
      "#dcd89c",
      "#d9c7a2",
      "#bcd69a",
      "#efd26e",
      "#a9cd8c",
    ],
    linde: "rgba(110,120,80,0.35)",
    singular: {
      edificio: "#d4bfa3",
      templo: "#cdb08c",
      hospital: "#e7c9c4",
      grada: "#c9c2b6",
      campo: "#8fc47a",
      anden: "#cfc8bd",
      plaza: "#efe7d6",
      agua: "#9fcbe4",
      castillo: "#b9ad99",
      fabrica: "#c9b8a6",
      silo: "#d9d2c4",
      huerto: "#cfdc9a",
      arbol: "#7fa35a",
    } as Record<string, string>,
    singularBorde: "#8d7356",
  },
  night: {
    urbano: "rgba(26,32,52,0.94)",
    residencial: "rgba(26,32,52,0.8)",
    industrial: "#2c2940",
    comercial: "#3a2a36",
    verde: "#1f4a3a",
    agua: "#24406e",
    plaza: "#2a3150",
    borde: "#121728",
    calle: "#59617f",
    tertiary: "#6b7393",
    secondary: "#8a8a8a",
    primary: "#b3925a",
    trunk: "#c98a4a",
    motorway: "#d9783e",
    bordeGrande: "#0d1120",
    distrito: "rgba(214,170,230,0.55)",
    distritoFuerte: "#e2b8f0",
    distritoRelleno: "rgba(214,170,230,0.12)",
    nombre: "#e6e9f2",
    halo: "rgba(14,18,32,0.9)",
    cultivos: [
      "#3a3a2a",
      "#36382a",
      "#3a3330",
      "#26362a",
      "#40391f",
      "#233428",
    ],
    linde: "rgba(10,14,24,0.5)",
    singular: {
      edificio: "#4a4560",
      templo: "#554a5c",
      hospital: "#5a4555",
      grada: "#3f4256",
      campo: "#2a4a36",
      anden: "#3c4052",
      plaza: "#2e3552",
      agua: "#24406e",
      castillo: "#55506a",
      fabrica: "#4a4458",
      silo: "#5a5670",
      huerto: "#2c4636",
      arbol: "#2f5a3e",
    } as Record<string, string>,
    singularBorde: "#14182a",
  },
} as const;

const SIN_BORDE = new Set(["plaza", "agua", "campo", "huerto", "arbol"]);

class CapaCiudades extends L.Layer {
  private lienzo = document.createElement("canvas");
  private planos = new Map<string, Plano>();
  private pedidos = new Set<string>();
  private distrito: string | undefined;
  constructor(
    private tono: MapTone,
    private alError: (e: Error) => void,
  ) {
    super();
    this.lienzo.className = "panmap-ciudad-lienzo leaflet-zoom-hide";
  }
  setDistrito(d: string | undefined) {
    if (d === this.distrito) return;
    this.distrito = d;
    this.dibujar();
  }
  setTono(t: MapTone) {
    this.tono = t;
    this.dibujar();
  }
  onAdd(map: L.Map) {
    const pane = map.getPane("ciudades") ?? map.createPane("ciudades");
    pane.style.zIndex = "390";
    pane.style.pointerEvents = "none";
    pane.appendChild(this.lienzo);
    map.on("moveend zoomend resize viewreset", this.dibujar, this);
    map.on("zoomstart", this.ocultar, this);
    this.soltar = alCambiarObstaculos(() => this.dibujar());
    this.dibujar();
    return this;
  }
  onRemove(map: L.Map) {
    map.off("moveend zoomend resize viewreset", this.dibujar, this);
    map.off("zoomstart", this.ocultar, this);
    this.soltar?.();
    this.lienzo.remove();
    return this;
  }
  private soltar?: () => void;
  private ocultar() {
    this.lienzo.style.visibility = "hidden";
  }
  dibujar() {
    const map = this._map;
    if (!map) return;
    const zoom = map.getZoom();
    const size = map.getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const c = this.lienzo;
    L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
    c.style.width = `${size.x}px`;
    c.style.height = `${size.y}px`;
    c.style.visibility = "visible";
    if (c.width !== size.x * dpr || c.height !== size.y * dpr) {
      c.width = size.x * dpr;
      c.height = size.y * dpr;
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);
    if (zoom < 3) return;
    const vista = map.getBounds().pad(0.1);
    const escala = 2 ** zoom; // píxeles por km
    const pal = PALETAS[this.tono];
    const alfa = Math.min(1, (zoom - 3) / 1);
    ctx.globalAlpha = alfa;
    // los nombres de calle no pisan iconos ni rótulos de la capa de rótulos
    const ocupado: { x0: number; y0: number; x1: number; y1: number }[] =
      leerObstaculos().map((b) => {
        const a = map.latLngToContainerPoint([b.n, b.o]);
        const z = map.latLngToContainerPoint([b.s, b.e]);
        return { x0: a.x - 2, y0: a.y - 2, x1: z.x + 2, y1: z.y + 2 };
      });
    for (const plan of NUCLEOS) {
      const [y0, x0] = plan.position;
      const cargado = this.planos.get(plan.cityId);
      // las parcelas llegan unos kilómetros más allá del plano
      const R = (cargado?.radio ?? (plan.capital ? 14 : 2)) + 3.5;
      if (!vista.intersects(L.latLngBounds([y0 - R, x0 - R], [y0 + R, x0 + R])))
        continue;
      const plano = cargado;
      if (!plano) {
        if (!this.pedidos.has(plan.cityId)) {
          this.pedidos.add(plan.cityId);
          cargar(plan.cityId)
            .then((p) => {
              this.planos.set(plan.cityId, p);
              this.dibujar();
            })
            .catch((e: unknown) => {
              this.pedidos.delete(plan.cityId);
              this.alError(e instanceof Error ? e : new Error(String(e)));
            });
        }
        continue;
      }
      const o = map.latLngToContainerPoint(plano.centro);
      const trazar = (a: Float32Array) => {
        ctx.moveTo(o.x + a[0] * escala, o.y - a[1] * escala);
        for (let i = 2; i < a.length; i += 2)
          ctx.lineTo(o.x + a[i] * escala, o.y - a[i + 1] * escala);
      };
      const rellenar = (lista: Float32Array[], color: string) => {
        ctx.beginPath();
        for (const a of lista) {
          trazar(a);
          ctx.closePath();
        }
        ctx.fillStyle = color;
        ctx.fill();
      };
      const lineas = (lista: Float32Array[], color: string, ancho: number) => {
        ctx.beginPath();
        for (const a of lista) trazar(a);
        ctx.strokeStyle = color;
        ctx.lineWidth = ancho;
        ctx.stroke();
      };
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const m = escala / 1000; // píxeles por metro
      // 0) parcelas agrícolas: un mosaico tenue que se funde con el campo
      if (plano.parcelas.length) {
        ctx.globalAlpha = alfa * (this.tono === "night" ? 0.35 : 0.42);
        const porTipo = new Map<number, Float32Array[]>();
        plano.parcelas.forEach((p, i) => {
          const t = plano.cultivos[i] ?? 0;
          let lista = porTipo.get(t);
          if (!lista) porTipo.set(t, (lista = []));
          lista.push(p);
        });
        for (const [t, lista] of Array.from(porTipo))
          rellenar(lista, pal.cultivos[t % pal.cultivos.length]);
        if (zoom >= 4.5) {
          ctx.beginPath();
          for (const a of plano.parcelas) {
            trazar(a);
            ctx.closePath();
          }
          ctx.strokeStyle = pal.linde;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        ctx.globalAlpha = alfa;
      }
      // 1) mancha urbana: calles muy anchas forman el suelo edificado
      const todas = ORDEN.flatMap((k) => plano.calles[k] ?? []);
      // transición suave al campo: una sola franja estrecha y tenue
      // (en los pueblos, más fina: sus manzanas ya forman el casco)
      const k = plano.pueblo ? 0.45 : 1;
      ctx.globalAlpha = alfa * 0.3;
      lineas(todas, pal.urbano, Math.max(8 * k, 140 * m * k));
      ctx.globalAlpha = alfa;
      lineas(todas, pal.urbano, Math.max(6 * k, 90 * m * k));
      // zonas de uso del suelo: barrios, polígonos industriales y comerciales
      rellenar(plano.zonas.residencial, pal.residencial);
      rellenar(plano.zonas.industrial, pal.industrial);
      rellenar(plano.zonas.comercial, pal.comercial);
      rellenar(plano.verdes, pal.verde);
      rellenar(plano.plazas, pal.plaza);
      rellenar(plano.agua, pal.agua);
      // ríos que cruzan la ciudad (las calles pasan por encima: son los puentes)
      for (const c of plano.cauces)
        lineas([c.p], pal.agua, Math.max(2.2, Math.min(9, c.w * m)));
      // 2) bordes y calles
      const detalle = zoom >= 5;
      for (const k of ORDEN) {
        const lista = [...(plano.calles[k] ?? []), ...(plano.vias[k] ?? [])];
        if (!lista?.length) continue;
        const menor =
          k === "residential" ||
          k === "living_street" ||
          k === "unclassified" ||
          k === "pedestrian";
        if (menor && zoom < 4) continue;
        const ancho = Math.max(menor ? 0.6 : 1.1, ANCHO[k] * m);
        if (detalle)
          lineas(lista, menor ? pal.borde : pal.bordeGrande, ancho + 1.4);
        const color =
          k === "motorway" ||
          k === "trunk" ||
          k === "primary" ||
          k === "secondary" ||
          k === "tertiary"
            ? pal[k]
            : pal.calle;
        lineas(lista, color, ancho);
      }
      // edificios singulares: su planta, con patios, a partir de cerca
      if (zoom >= 4.75 && plano.edificios.length) {
        for (const e of plano.edificios) {
          ctx.beginPath();
          trazar(e.p);
          ctx.closePath();
          for (const h of e.h) {
            trazar(h);
            ctx.closePath();
          }
          ctx.fillStyle = pal.singular[e.t] ?? pal.singular.edificio;
          ctx.fill("evenodd");
          if (!SIN_BORDE.has(e.t)) {
            ctx.strokeStyle = pal.singularBorde;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      // 3) límites de distrito: el seleccionado, relleno y con trazo firme
      if (zoom >= 4.25)
        for (const d of plano.distritos) {
          const elegido = d.nombre === this.distrito;
          ctx.beginPath();
          for (const a of d.anillos) {
            trazar(a);
            ctx.closePath();
          }
          if (elegido) {
            ctx.fillStyle = pal.distritoRelleno;
            ctx.fill("evenodd");
          }
          ctx.setLineDash(elegido ? [] : [7, 5]);
          ctx.strokeStyle = elegido ? pal.distritoFuerte : pal.distrito;
          ctx.lineWidth = elegido ? 3 : 1.6;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      // 4) nombres de las calles principales, sin pisarse entre sí
      if (zoom >= 5.5) {
        ctx.font = `600 ${zoom >= 6.5 ? 12 : 11}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const n of plano.nombres) {
          if (n.k === "secondary" && zoom < 6) continue;
          const px = o.x + n.x * escala;
          const py = o.y - n.y * escala;
          if (px < -50 || py < -50 || px > size.x + 50 || py > size.y + 50)
            continue;
          const w = ctx.measureText(n.n).width + 6;
          const h = 14;
          const rad = (-n.a * Math.PI) / 180;
          const ex =
            (Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * h) / 2;
          const ey =
            (Math.abs(Math.sin(rad)) * w + Math.abs(Math.cos(rad)) * h) / 2;
          const caja = { x0: px - ex, y0: py - ey, x1: px + ex, y1: py + ey };
          if (
            ocupado.some(
              (b) =>
                b.x0 < caja.x1 &&
                caja.x0 < b.x1 &&
                b.y0 < caja.y1 &&
                caja.y0 < b.y1,
            )
          )
            continue;
          ocupado.push(caja);
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rad);
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = pal.halo;
          ctx.strokeText(n.n, 0, 0);
          ctx.fillStyle = pal.nombre;
          ctx.fillText(n.n, 0, 0);
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Plano urbano real de las capitales: se carga al acercarse a cada una. */
export const CiudadCanvas = memo(function CiudadCanvas({
  tone,
  onError,
  distrito,
}: {
  tone: MapTone;
  onError: (e: Error) => void;
  /** Distrito seleccionado: se resalta su límite. */
  distrito?: string;
}) {
  const map = useMap();
  const capa = useRef<CapaCiudades | null>(null);
  useEffect(() => {
    const c = new CapaCiudades(tone, onError).addTo(map);
    capa.current = c;
    return () => {
      c.remove();
      capa.current = null;
    };
  }, [map, tone, onError]);
  useEffect(() => {
    capa.current?.setDistrito(distrito);
  }, [distrito, tone]);
  return null;
});
