import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import L from "leaflet";
import { Marker, Polygon, Polyline, Tooltip, useMap } from "react-leaflet";
import {
  WORLD,
  borders,
  cities,
  lakes,
  peaks,
  provinceBorders,
  provinces,
  regions,
  rivers,
  seas,
} from "./atlasData";
import type { XY } from "./atlasData";
import { network, roadOrder, roadStyles } from "./atlasRoads";
import type { Road, RoadClass } from "./atlasRoads";
import { seaRoutes } from "./atlasTransport";
import { categories, categoryFor, destinations } from "./mapPlaces";
import type { Place } from "./mapPlaces";
import { useMapViewport } from "./mapRuntime";
import { Enlaces } from "./Enlaces";
import { Ferrocarril, Puentes } from "./Ferrocarril";
import { Infraestructuras } from "./Infraestructuras";
import { CiudadCanvas } from "./CiudadCanvas";
import { districts } from "./mapSearch";
import { fijarObstaculos, Colocador, anchoTexto } from "./mapLabels";
import type { Candidato, Lado } from "./mapLabels";
import { svg } from "./mapIcons";
import type { MapTone } from "./mapPalette";

export type Layers =
  | "Relieve"
  | "Carreteras"
  | "Ciudades"
  | "Fronteras"
  | "Agua"
  | "Lugares"
  | "Transportes";

// Leaflet 1.9 deja el aviso de «foco» de un trazado aunque se le quite el
// tooltip; al enfocarlo después escribe en un tooltip nulo y lanza
// «Cannot set properties of null (setting '_source')». Se protege aquí.
type ConTooltip = L.Layer & { _tooltip?: { _source: unknown } | null };
(
  L.Layer.prototype as unknown as {
    _addFocusListenersOnLayer: (this: ConTooltip, layer: L.Layer) => void;
  }
)._addFocusListenersOnLayer = function (layer) {
  const el = (layer as L.Path).getElement?.();
  if (!el) return;
  L.DomEvent.on(el as HTMLElement, "focus", () => {
    if (!this._tooltip) return;
    this._tooltip._source = layer;
    this.openTooltip();
  });
  L.DomEvent.on(el as HTMLElement, "blur", () => {
    if (this._tooltip) this.closeTooltip();
  });
};

/** Mosaicos de relieve: 62,5 m por píxel en el nivel 4. El plano mide 3 × 256 km de alto. */
class Relieve extends L.TileLayer {
  getTileUrl(c: L.Coords) {
    return `/mapa/relieve/${c.z}/${c.x}/${c.y + 3 * 2 ** c.z}.webp`;
  }
}
function CapaRelieve() {
  const map = useMap();
  useEffect(() => {
    const capa = new Relieve("", {
      tileSize: 256,
      minNativeZoom: 0,
      maxNativeZoom: 4,
      minZoom: -3,
      maxZoom: 9,
      bounds: L.latLngBounds(WORLD),
      noWrap: true,
      keepBuffer: 3,
      className: "panmap-relieve",
    });
    capa.addTo(map);
    return () => {
      capa.remove();
    };
  }, [map]);
  return null;
}

const escapar = (t: string) =>
  t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const iconos = new Map<string, L.DivIcon>();
/** Rótulo (o símbolo) como icono de Leaflet, cacheado por contenido. */
function texto(clase: string, html: string) {
  const clave = `${clase}|${html}`;
  let i = iconos.get(clave);
  if (!i) {
    i = L.divIcon({
      className: `panmap-texto ${clase}`,
      html: `<span>${html}</span>`,
      iconSize: [0, 0],
    });
    iconos.set(clave, i);
  }
  return i;
}
function iconoLugar(p: Place, encontrado: boolean, activo: boolean) {
  const c = categories.find((k) => k.id === categoryFor(p.kind))!;
  return L.divIcon({
    className: `panmap-lugar${encontrado ? " panmap-lugar-ok" : ""}${activo ? " panmap-lugar-activo" : ""}`,
    html: `<i style="--c:${c.color}">${svg(c.icono, 15)}</i><span class="panmap-sr">${escapar(p.name)}. ${escapar(p.kind)}.</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

/** Longitud de una polilínea en km. */
function largo(points: XY[]) {
  let s = 0;
  for (let i = 1; i < points.length; i++)
    s += Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1],
    );
  return s;
}
/** Punto a una fracción de la longitud. */
function puntoEn(points: XY[], f: number): XY {
  const total = largo(points) * f;
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1],
    );
    if (s + d >= total) {
      const t = d ? (total - s) / d : 0;
      return [
        points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t,
        points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t,
      ];
    }
    s += d;
  }
  return points[points.length - 1];
}

// Placas: a partir de qué zoom aparece cada tipo de vía.
const PLACA_DESDE: Record<RoadClass, number> = {
  SV: 0,
  AP: 0,
  N4: 0.5,
  N: 1,
  CL: 1.5,
  SA: 2.5,
  C: 3,
  M: 3,
};
// Rótulos de región, colocados a mano en el interior de cada una.
const ROTULO_REGION: Record<string, XY> = {
  baguette: [372, 400],
  pretzel: [590, 395],
  pimbo: [425, 590],
  "sin-gluten": [565, 810],
  "pan-plano-arepa": [120, 790],
  croissant: [380, 205],
};
const idPlaca = (r: Road, f: number) =>
  `placa:${r.ref}:${Math.round(f * 10)}:${r.points[0].join(",")}`;

export const MapScene = memo(function MapScene({
  tone,
  placeVisible,
  found,
  layers,
  roadFilters,
  mode,
  selected,
  selectedPlace,
  selectedDistrict,
  onRegion,
  onCity,
  onPlace,
  relleno,
}: {
  tone: MapTone;
  placeVisible: (id: string, kind: string) => boolean;
  found: Record<string, boolean>;
  layers: Record<Layers, boolean>;
  roadFilters: Record<RoadClass, boolean>;
  mode: "terreno" | "politico";
  selected?: string;
  selectedPlace?: string;
  selectedDistrict?: string;
  onRegion: (id: string) => void;
  onCity: (id: string) => void;
  onPlace: (id: string) => void;
  /** Vistas temáticas: color de cada región (estadística, electoral…). */
  relleno?: Record<string, string>;
}) {
  const { zoom, visible } = useMapViewport();
  const map = useMap();
  // Solo para las pruebas de navegador: compilar con VITE_DEPURAR_MAPA=1.
  if (import.meta.env.VITE_DEPURAR_MAPA)
    (window as unknown as { __map: L.Map }).__map = map;
  // Los rótulos se recolocan al terminar cada movimiento (dependen del encuadre).
  const [encuadre, setEncuadre] = useState(0);
  useEffect(() => {
    const f = () => setEncuadre((n) => n + 1);
    map.on("moveend zoomend resize", f);
    return () => {
      map.off("moveend zoomend resize", f);
    };
  }, [map]);
  const [error, setError] = useState<Error>();
  const onError = useCallback((e: Error) => setError(e), []);
  const carreteras = useMemo(
    () =>
      roadOrder
        .slice()
        .reverse()
        .flatMap((kind) => network.filter((r) => r.kind === kind)),
    [],
  );
  const night = tone === "night";
  const politico = mode === "politico";
  const urbano = zoom >= 3.5;
  const escalaTexto = map.getSize().x < 600 ? 0.88 : 1;

  // ——— Rótulos y lugares, sin choques ———
  const rotulos = useMemo(() => {
    const t = (px: number) => px * escalaTexto;
    const z = map.getZoom();
    const pb = map.getPixelBounds();
    // El panel lateral tapa la parte izquierda del mapa en escritorio.
    const raiz = map.getContainer().closest(".panmap") as HTMLElement | null;
    const izquierda = Number(raiz?.dataset.panelAncho ?? 0);
    const abajo = Number(raiz?.dataset.panelAlto ?? 0);
    const col = new Colocador(map, z, {
      x0: pb.min!.x + izquierda + 6,
      y0: pb.min!.y + 6,
      x1: pb.max!.x - 6,
      y1: pb.max!.y - abajo - 6,
    });
    // Botones flotantes (arriba a la derecha) y escala y leyenda (abajo a la izquierda).
    col.reservarCaja({
      x0: pb.max!.x - 66,
      y0: pb.min!.y,
      x1: pb.max!.x,
      y1: pb.min!.y + 252,
    });
    col.reservarCaja({
      x0: pb.min!.x + izquierda,
      y0: pb.max!.y - abajo - 62,
      x1: pb.min!.x + izquierda + 240,
      y1: pb.max!.y - abajo,
    });
    const visibles = layers.Ciudades
      ? cities.filter((c) => c.capital || z >= (c.size >= 2 ? -0.5 : 0.5))
      : [];
    // Los puntos de las ciudades no se pisan.
    for (const c of visibles)
      if (!(z >= 3.5 && c.capital)) col.reservar(c.position, 10, 10);
    const cand: Candidato[] = [];
    for (const c of visibles) {
      const tam = c.capital
        ? c.id === "pantopia"
          ? 17
          : 15
        : c.size >= 2
          ? 13
          : 12;
      if (z >= 3.5 && c.capital)
        cand.push({
          id: `ciudad:${c.id}`,
          position: c.position,
          prioridad: 0,
          ancho: anchoTexto(c.name, t(19)),
          alto: t(24),
          lados: ["centro", "arriba"],
          margen: 0,
        });
      else
        cand.push({
          id: `ciudad:${c.id}`,
          position: c.position,
          prioridad: c.capital
            ? c.id === "pantopia"
              ? 0
              : 1
            : c.size >= 2
              ? 4
              : 5,
          ancho: anchoTexto(c.name, t(tam)),
          alto: t(tam + 5),
          lados: ["derecha", "izquierda", "arriba", "abajo"],
        });
    }
    if (z < (politico ? 1.6 : 1.2))
      for (const r of regions)
        cand.push({
          id: `region:${r.id}`,
          position: ROTULO_REGION[r.id],
          prioridad: 2,
          ancho: anchoTexto(r.name, t(17), t(4)),
          alto: t(22),
          lados: ["centro", "abajo", "arriba"],
          margen: 10,
        });
    const fase1 = col.colocar(cand);
    // Lugares: se apartan de lo ya colocado y entre sí.
    const lugares = layers.Lugares
      ? destinations.filter((p) => {
          const cat = categoryFor(p.kind);
          const enCiudad = !["aeropuertos", "puertos", "naturaleza"].includes(
            cat,
          );
          // los lugares de un pueblo (bosques, campos, fábricas) no se ven de lejos
          const minimo =
            p.kind.startsWith("Bosque") || cat === "campo"
              ? 3
              : enCiudad
                ? 3.5
                : cat === "puertos"
                  ? 3
                  : cat === "naturaleza"
                    ? 0.5
                    : 0;
          if (
            !layers.Transportes &&
            (cat === "aeropuertos" || cat === "puertos")
          )
            return false;
          return (
            (z >= minimo || p.id === selectedPlace) &&
            placeVisible(p.id, p.kind)
          );
        })
      : [];
    const iconosLugar = col.separar(lugares, 32);
    // Segunda tanda: distritos, mares, picos, ríos y placas.
    const cand2: Candidato[] = [];
    if (z >= 4.5 && layers.Ciudades)
      for (const d of districts)
        cand2.push({
          id: `distrito:${d.regionId}:${d.nombre}`,
          position: d.position,
          prioridad: 3,
          ancho: anchoTexto(d.nombre, t(13), t(2.5)),
          alto: t(18),
          lados: ["abajo", "arriba", "centro"],
          // el barrio suele tener su lugar señalado justo en su punto: el rótulo
          // va debajo del icono con aire, sin rozarlo
          margen: 25,
        });
    if (layers.Fronteras && z >= (politico ? 0.5 : 1) && z < 3)
      for (const p of provinces)
        cand2.push({
          id: `provincia:${p.id}`,
          position: p.label,
          prioridad: 5,
          ancho: anchoTexto(p.name, t(12), t(2)),
          alto: t(16),
          lados: ["centro", "abajo", "arriba"],
          margen: 8,
        });
    if (z < 2 && z >= -1)
      for (const m of seas)
        cand2.push({
          id: `mar:${m.name}`,
          position: m.position,
          prioridad: 6,
          ancho: anchoTexto(m.name, t(13), t(2.5)),
          alto: t(18),
          lados: ["centro"],
        });
    if (layers.Relieve && z >= 0 && z < 4.5)
      for (const p of peaks)
        cand2.push({
          id: `pico:${p.name}`,
          position: p.position,
          prioridad: 7,
          ancho: anchoTexto(p.name, t(12)) + 12,
          alto: t(30),
          lados: ["derecha", "izquierda"],
          margen: -6,
        });
    if (layers.Agua && z >= 0.5 && z < 5)
      for (const r of rivers)
        if (r.name)
          for (const f of z >= 2 ? [0.3, 0.7] : [0.5])
            cand2.push({
              id: `rio:${r.name}:${f}`,
              position: puntoEn(r.points, f),
              prioridad: 8,
              ancho: anchoTexto(r.name, t(12)),
              alto: t(16),
              lados: ["centro"],
            });
    if (layers.Carreteras)
      for (const r of network) {
        if (!roadFilters[r.kind] || z < PLACA_DESDE[r.kind]) continue;
        if (r.kind === "M" && (z < 3 || z >= 4)) continue;
        const px = largo(r.points) * 2 ** z;
        if (px < 90) continue;
        const fr = px > 900 ? [0.2, 0.5, 0.8] : px > 400 ? [0.3, 0.7] : [0.5];
        for (const f of fr)
          cand2.push({
            id: idPlaca(r, f),
            position: puntoEn(r.points, f),
            prioridad: 9 + roadOrder.indexOf(r.kind) * 0.1,
            ancho: anchoTexto(r.ref, 11) + 8,
            alto: 17,
            lados: ["centro"],
          });
      }
    const fase2 = col.colocar(cand2);
    fijarObstaculos(col.cajasMapa());
    return {
      lados: new Map<string, Lado>(
        Array.from(fase1.entries()).concat(Array.from(fase2.entries())),
      ),
      iconosLugar,
    };
    // `encuadre` fuerza el recálculo al mover el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    map,
    encuadre,
    layers,
    roadFilters,
    placeVisible,
    selectedPlace,
    politico,
    escalaTexto,
  ]);

  if (error) throw error;
  const lado = (id: string) => rotulos.lados.get(id);
  const ancho = (base: number) =>
    base * Math.min(1.9, Math.max(0.45, 0.6 + zoom * 0.22));
  const placas = network.flatMap((r) =>
    [0.2, 0.3, 0.5, 0.7, 0.8]
      .filter((f) => rotulos.lados.has(idPlaca(r, f)))
      .map((f) => ({ key: idPlaca(r, f), pos: puntoEn(r.points, f), r })),
  );

  return (
    <>
      {layers.Relieve ? <CapaRelieve /> : null}
      {regions.map((r) => (
        <Polygon
          key={r.id}
          positions={r.polygons}
          eventHandlers={{ click: () => onRegion(r.id) }}
          pathOptions={
            relleno
              ? {
                  color: night ? "#0f1b2a" : "#ffffff",
                  weight: 1.5,
                  fillColor: relleno[r.id] ?? "#9aa0a6",
                  fillOpacity: urbano
                    ? 0.08
                    : selected && selected !== r.id
                      ? 0.35
                      : 0.68,
                }
              : {
                  color: r.color,
                  weight: 0,
                  fillColor: r.color,
                  fillOpacity: politico
                    ? urbano
                      ? 0.04
                      : selected && selected !== r.id
                        ? 0.14
                        : 0.42
                    : layers.Relieve
                      ? selected === r.id && !urbano
                        ? 0.08
                        : 0.001
                      : 0.5,
                }
          }
        >
          <Tooltip sticky direction="top" className="panmap-label">
            {r.name} · capital {r.capital}
          </Tooltip>
        </Polygon>
      ))}
      {layers.Agua &&
        lakes.map((l, i) => (
          <Polygon
            key={`lago-${i}`}
            positions={l}
            interactive={false}
            pathOptions={{
              color: night ? "#2b4a7a" : "#5f9bc9",
              weight: 0.8,
              fillColor: night ? "#1c3458" : "#9cc7e6",
              fillOpacity: 1,
            }}
          />
        ))}
      {layers.Agua &&
        rivers
          .filter(
            (r) =>
              (zoom >= 2.5 ||
                r.width >= (zoom >= 1.5 ? 1.4 : zoom >= 0.5 ? 2 : 2.6)) &&
              visible(r.points),
          )
          .map((r, i) => {
            // Jerarquía: los afluentes, finos; los ríos principales, más anchos.
            const tope = r.width >= 2.5 ? 5 : r.width >= 1.4 ? 3 : 1.6;
            return (
              <Polyline
                key={`rio-${i}`}
                positions={r.points}
                interactive={false}
                pathOptions={{
                  color: night ? "#3d6aa6" : "#6ea8d8",
                  weight: Math.min(
                    tope,
                    Math.max(0.6, r.width * 0.45 * (0.7 + zoom * 0.3)),
                  ),
                  opacity: 0.95,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />
            );
          })}
      {layers.Fronteras &&
        zoom >= (politico ? 0.25 : 0.75) &&
        provinceBorders
          .filter((b) => visible(b))
          .map((b, i) => (
            <Polyline
              key={`provincial-${i}`}
              positions={b}
              interactive={false}
              pathOptions={{
                color: night ? "#b9a3c4" : "#6d4a69",
                weight: politico ? 1.4 : 1.1,
                dashArray: "2 4",
                lineCap: "round",
                opacity: 0.85,
              }}
            />
          ))}
      {layers.Fronteras &&
        borders.map((b, i) => (
          <Fragment key={`frontera-${i}`}>
            <Polyline
              positions={b}
              interactive={false}
              pathOptions={{
                color: night ? "#120a1a" : "#ffffff",
                weight: politico ? (zoom >= 1 ? 6 : 4.5) : 4,
                opacity: politico ? 0.85 : 0.5,
              }}
            />
            <Polyline
              positions={b}
              interactive={false}
              pathOptions={{
                color: night ? "#c9a3d8" : "#5b2357",
                weight: politico ? (zoom >= 1 ? 2.4 : 1.8) : 1.4,
                dashArray: politico ? undefined : "10 4 2 4",
                opacity: 0.95,
              }}
            />
          </Fragment>
        ))}
      {layers.Transportes &&
        seaRoutes.map((r) => (
          <Polyline
            key={r.name}
            positions={r.points}
            pathOptions={{
              color: night ? "#9fd2ff" : "#1f5f99",
              weight: 1.8,
              dashArray: "1 7",
              lineCap: "round",
              opacity: 0.9,
            }}
          >
            <Tooltip sticky className="panmap-label">
              {r.name}
            </Tooltip>
          </Polyline>
        ))}
      {layers.Transportes && (
        <Ferrocarril zoom={zoom} night={night} visible={visible} />
      )}
      {layers.Carreteras &&
        carreteras
          .filter(
            (r) =>
              roadFilters[r.kind] &&
              zoom >= roadStyles[r.kind].minZoom &&
              !(r.kind === "M" && (zoom < 3 || zoom >= 4)) &&
              visible(r.points),
          )
          .map((r, i) => {
            const s = roadStyles[r.kind];
            const w = ancho(s.width);
            const doble = (r.kind === "SV" || r.kind === "AP") && zoom >= 2.5;
            return (
              <Fragment key={`via-${i}`}>
                <Polyline
                  positions={r.points}
                  interactive={false}
                  pathOptions={{
                    color: night ? "#05070d" : "#3b2f27",
                    weight: w + (zoom >= 1 ? 2 : 1.2),
                    opacity: 0.6,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
                <Polyline
                  positions={r.points}
                  pathOptions={{
                    color: s.line,
                    weight: w,
                    opacity: 1,
                    lineCap: "round",
                    lineJoin: "round",
                    className: "panmap-via",
                  }}
                >
                  <Tooltip sticky className="panmap-label">
                    {r.ref} · {s.name}
                  </Tooltip>
                </Polyline>
                {doble && (
                  // Doble calzada: una mediana fina en el centro.
                  <Polyline
                    positions={r.points}
                    interactive={false}
                    pathOptions={{
                      color: night ? "#1a2233" : "#f7f3ea",
                      weight: Math.max(0.8, w * 0.18),
                      opacity: 0.9,
                    }}
                  />
                )}
              </Fragment>
            );
          })}
      {layers.Carreteras && (
        <Enlaces zoom={zoom} night={night} visible={visible} />
      )}
      <Puentes
        zoom={zoom}
        night={night}
        visible={visible}
        mostrar={(clase) =>
          clase === "AV" || clase === "FC"
            ? layers.Transportes
            : layers.Carreteras &&
              Boolean(roadFilters[clase as RoadClass]) &&
              zoom >= roadStyles[clase as RoadClass].minZoom &&
              !(clase === "M" && (zoom < 3 || zoom >= 4))
        }
      />
      {layers.Ciudades && (
        <CiudadCanvas
          tone={tone}
          onError={onError}
          distrito={selectedDistrict}
        />
      )}
      {layers.Transportes && <Infraestructuras tone={tone} />}
      {seas.map((m) =>
        lado(`mar:${m.name}`) ? (
          <Marker
            key={m.name}
            position={m.position}
            interactive={false}
            keyboard={false}
            icon={texto("panmap-texto-mar", escapar(m.name))}
          />
        ) : null,
      )}
      {regions.map((r) => {
        const l = lado(`region:${r.id}`);
        return l ? (
          <Marker
            key={`rotulo-${r.id}`}
            position={ROTULO_REGION[r.id]}
            interactive={false}
            keyboard={false}
            icon={texto(
              `panmap-texto-region panmap-lado-${l}`,
              escapar(r.name.toUpperCase()),
            )}
          />
        ) : null;
      })}
      {provinces.map((p) => {
        const l = lado(`provincia:${p.id}`);
        return l ? (
          <Marker
            key={`provincia-${p.id}`}
            position={p.label}
            interactive={false}
            keyboard={false}
            icon={texto(
              `panmap-texto-provincia panmap-lado-${l}`,
              escapar(p.name),
            )}
          />
        ) : null;
      })}
      {districts.map((d) => {
        const l = lado(`distrito:${d.regionId}:${d.nombre}`);
        return l ? (
          <Marker
            key={`distrito-${d.regionId}-${d.nombre}`}
            position={d.position}
            interactive={false}
            keyboard={false}
            icon={texto(
              `panmap-texto-distrito panmap-lado-${l}`,
              escapar(d.nombre.toUpperCase()),
            )}
          />
        ) : null;
      })}
      {peaks.map((p) => {
        const l = lado(`pico:${p.name}`);
        return l ? (
          <Marker
            key={p.name}
            position={p.position}
            interactive={false}
            keyboard={false}
            icon={texto(
              `panmap-texto-pico panmap-lado-${l}`,
              `<em>▲</em><b>${escapar(p.name)}<small>${p.m.toLocaleString("es-ES")} m</small></b>`,
            )}
          />
        ) : null;
      })}
      {rivers.flatMap((r) =>
        r.name
          ? [0.3, 0.5, 0.7]
              .filter((f) => lado(`rio:${r.name}:${f}`))
              .map((f) => (
                <Marker
                  key={`${r.name}-${f}`}
                  position={puntoEn(r.points, f)}
                  interactive={false}
                  keyboard={false}
                  icon={texto("panmap-texto-rio", escapar(r.name!))}
                />
              ))
          : [],
      )}
      {placas.map(({ key, pos, r }) => {
        const s = roadStyles[r.kind];
        return (
          <Marker
            key={key}
            position={pos}
            interactive={false}
            keyboard={false}
            icon={texto(
              "panmap-placa",
              `<b style="background:${s.shield};color:${s.text}">${escapar(r.ref)}</b>`,
            )}
          />
        );
      })}
      {layers.Ciudades &&
        cities
          .filter((c) => c.capital || zoom >= (c.size >= 2 ? -0.5 : 0.5))
          .map((c) => {
            const l = lado(`ciudad:${c.id}`);
            const dentro = urbano && c.capital;
            const tipo = c.capital
              ? c.id === "pantopia"
                ? "nacional"
                : "capital"
              : c.size >= 2
                ? "media"
                : "pueblo";
            const clase = `panmap-ciudad panmap-ciudad-${tipo}${dentro ? " panmap-ciudad-dentro" : ""} panmap-lado-${l ?? "nada"}`;
            const region = regions.find((x) => x.capitalId === c.id);
            return (
              <Marker
                key={c.id}
                position={c.position}
                title={c.name}
                alt={c.name}
                keyboard={Boolean(region)}
                interactive={Boolean(region)}
                icon={texto(
                  clase,
                  `${dentro ? "" : "<i></i>"}${l ? `<b>${escapar(c.name)}</b>` : ""}`,
                )}
                eventHandlers={
                  region ? { click: () => onCity(region.id) } : undefined
                }
              />
            );
          })}
      {rotulos.iconosLugar.map(({ item: p, posicion }) => (
        <Marker
          key={p.id}
          position={posicion}
          title={`${p.name} · ${p.kind}`}
          icon={iconoLugar(p, Boolean(found[p.id]), p.id === selectedPlace)}
          eventHandlers={{ click: () => onPlace(p.id) }}
          zIndexOffset={p.id === selectedPlace ? 1000 : 0}
        />
      ))}
    </>
  );
});
