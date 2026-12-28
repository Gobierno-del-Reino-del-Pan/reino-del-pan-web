import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import L from "leaflet";
import {
  Marker,
  Polygon,
  Polyline,
  Popup,
  Tooltip,
  useMap,
} from "react-leaflet";
import {
  WORLD,
  borders,
  cities,
  lakes,
  peaks,
  regions,
  rivers,
  seas,
} from "./atlasData";
import type { XY } from "./atlasData";
import { network, roadOrder, roadStyles } from "./atlasRoads";
import type { RoadClass } from "./atlasRoads";
import { seaRoutes } from "./atlasTransport";
import { categories, categoryFor, destinations } from "./mapPlaces";
import { useMapViewport } from "./mapRuntime";
import { CiudadCanvas } from "./CiudadCanvas";
import type { MapTone } from "./mapPalette";

export type Layers =
  | "Relieve"
  | "Carreteras"
  | "Ciudades"
  | "Fronteras"
  | "Agua"
  | "Lugares"
  | "Transportes";

/** Mosaicos de relieve: 0,25 km por píxel en el nivel 2. El plano mide 3 × 256 km de alto. */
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
      maxNativeZoom: 2,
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
function placa(kind: RoadClass, ref: string) {
  const s = roadStyles[kind];
  return texto(
    "panmap-placa",
    `<b style="background:${s.shield};color:${s.text}">${escapar(ref)}</b>`,
  );
}
const iconoLugar = (cat: string, encontrado: boolean) => {
  const c = categories.find((k) => k.id === cat)!;
  return texto(
    `panmap-lugar${encontrado ? " panmap-lugar-ok" : ""}`,
    `<i style="--c:${c.color}">${c.icon}</i>`,
  );
};
// Separa los iconos que se tocarían en pantalla: cada uno se aparta en espiral
// del anterior hasta quedar libre (unos 28 px), sin alejarse de su sitio real.
function separar<T extends { position: XY }>(
  map: L.Map,
  zoom: number,
  lista: T[],
  obstaculos: { position: XY; nombre: string; izq: boolean }[] = [],
) {
  const HUECO = 28;
  const colocados: L.Point[] = [];
  // Los nombres de las ciudades también ocupan sitio: un punto cada 12 px.
  for (const o of obstaculos) {
    const p = map.project(o.position as L.LatLngExpression, zoom);
    const largo = 10 + o.nombre.length * 7;
    for (let dx = 0; dx <= largo; dx += 12)
      colocados.push(p.add(L.point(o.izq ? -dx : dx, 0)));
  }
  const fijos = colocados.length;
  return lista.map((lugar) => {
    const base = map.project(lugar.position as L.LatLngExpression, zoom);
    let p = base;
    const choca = (q: L.Point, i: number) =>
      q.distanceTo(p) < (i < fijos ? HUECO * 0.7 : HUECO);
    for (let k = 1; k < 60 && colocados.some(choca); k++) {
      const a = k * 2.39996;
      const r = HUECO * 0.62 * Math.sqrt(k);
      p = base.add(L.point(Math.cos(a) * r, Math.sin(a) * r));
    }
    colocados.push(p);
    const ll = map.unproject(p, zoom);
    return { lugar, posicion: [ll.lat, ll.lng] as XY };
  });
}

// Punto medio de una polilínea, para placas y nombres.
function medio(points: XY[]): XY {
  return points[Math.floor(points.length / 2)];
}
const placasPorRef = (() => {
  const vistos = new Set<string>();
  return network.filter((r) => {
    if (vistos.has(r.ref) || r.points.length < 4) return false;
    vistos.add(r.ref);
    return true;
  });
})();
// Ciudades cuyo nombre va a la izquierda del punto para no pisar a sus vecinas.
const IZQUIERDA = new Set([
  "vila-croissant",
  "saint-brioche",
  "rye-harbor",
  "villa-chipa",
  "tapioca",
]);
const rotulosRegion = regions.map((r) => {
  const c = r.polygons.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];
  let y = 0,
    x = 0;
  for (const [py, px] of c) {
    y += py;
    x += px;
  }
  const fijo: Record<string, XY> = {
    baguette: [372, 400],
    pretzel: [590, 395],
    pimbo: [425, 590],
    "sin-gluten": [565, 810],
    "pan-plano-arepa": [120, 790],
    croissant: [380, 205],
  };
  const pos: XY = fijo[r.id] ?? [y / c.length, x / c.length];
  return { id: r.id, name: r.name, pos };
});

export const MapScene = memo(function MapScene({
  tone,
  placeVisible,
  found,
  toggleFound,
  layers,
  roadFilters,
  mode,
  selected,
  onRegion,
  onCity,
  visit,
}: {
  tone: MapTone;
  placeVisible: (id: string, kind: string) => boolean;
  found: Record<string, boolean>;
  toggleFound: (id: string) => void;
  layers: Record<Layers, boolean>;
  roadFilters: Record<RoadClass, boolean>;
  mode: "terreno" | "politico";
  selected?: string;
  onRegion: (id: string) => void;
  onCity: (id: string) => void;
  visit: (id: string) => void;
}) {
  const { zoom, visible } = useMapViewport();
  const map = useMap();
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
  if (error) throw error;
  const night = tone === "night";
  const urbano = zoom >= 3.5;
  const ancho = (base: number) =>
    base * Math.min(2, Math.max(0.55, 0.75 + zoom * 0.25));
  return (
    <>
      {layers.Relieve ? <CapaRelieve /> : null}
      {regions.map((r) => (
        <Polygon
          key={r.id}
          positions={r.polygons}
          eventHandlers={{ click: () => onRegion(r.id) }}
          pathOptions={{
            color: selected === r.id ? "#fff7d6" : r.color,
            weight:
              zoom >= 3
                ? 0
                : selected === r.id
                  ? 2.5
                  : mode === "politico"
                    ? 1
                    : 0,
            opacity: mode === "politico" || selected === r.id ? 0.9 : 0,
            fillColor: r.color,
            fillOpacity:
              mode === "politico"
                ? urbano
                  ? 0.06
                  : selected && selected !== r.id
                    ? 0.12
                    : 0.32
                : layers.Relieve
                  ? 0.001
                  : 0.5,
          }}
        >
          {zoom < 1.5 && (
            <Tooltip sticky direction="top" className="panmap-label">
              {r.name} · capital {r.capital}
            </Tooltip>
          )}
        </Polygon>
      ))}
      {layers.Agua &&
        lakes.map((l, i) => (
          <Polygon
            key={`lago-${i}`}
            positions={l}
            interactive={false}
            pathOptions={{
              color: night ? "#2b4a7a" : "#6fa6cf",
              weight: 0.8,
              fillColor: night ? "#203a66" : "#9fcbe4",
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
          .map((r, i) => (
            <Polyline
              key={`rio-${i}`}
              positions={r.points}
              interactive={false}
              pathOptions={{
                color: night ? "#3e6aa8" : "#5d9fd4",
                weight: Math.max(
                  0.6,
                  r.width * 0.55 * Math.min(3, Math.max(0.7, 1 + zoom * 0.35)),
                ),
                opacity: 0.95,
                lineCap: "round",
                lineJoin: "round",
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
                color: night ? "#1b0f22" : "#fdf4ff",
                weight: zoom >= 1 ? 5 : 3.5,
                opacity: 0.55,
              }}
            />
            <Polyline
              positions={b}
              interactive={false}
              pathOptions={{
                color: night ? "#d49ad0" : "#7b2a74",
                weight: zoom >= 1 ? 2 : 1.4,
                dashArray: "7 5",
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
              color: night ? "#9fd2ff" : "#2d6fa8",
              weight: 1.6,
              dashArray: "2 6",
              opacity: 0.85,
            }}
          >
            <Tooltip sticky className="panmap-label">
              {r.name}
            </Tooltip>
          </Polyline>
        ))}
      {layers.Carreteras &&
        carreteras
          .filter(
            (r) =>
              roadFilters[r.kind] &&
              zoom >= roadStyles[r.kind].minZoom &&
              !(r.kind === "M" && zoom >= 4) &&
              visible(r.points),
          )
          .map((r, i) => {
            const s = roadStyles[r.kind];
            return (
              <Fragment key={`via-${i}`}>
                <Polyline
                  positions={r.points}
                  interactive={false}
                  pathOptions={{
                    color: night ? "#0b0f1c" : "#5b4a3a",
                    weight: ancho(s.width) + 1.6,
                    opacity: 0.7,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
                <Polyline
                  positions={r.points}
                  pathOptions={{
                    color: s.line,
                    weight: ancho(s.width),
                    opacity: 1,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                >
                  <Tooltip sticky className="panmap-label">
                    {r.ref} · {s.name}
                  </Tooltip>
                </Polyline>
              </Fragment>
            );
          })}
      {layers.Ciudades && <CiudadCanvas tone={tone} onError={onError} />}
      {zoom < 2 &&
        zoom >= -0.6 &&
        seas.map((m) => (
          <Marker
            key={m.name}
            position={m.position}
            interactive={false}
            icon={texto("panmap-texto-mar", escapar(m.name))}
          />
        ))}
      {zoom < 1.2 &&
        rotulosRegion.map((r) => (
          <Marker
            key={`rotulo-${r.id}`}
            position={r.pos}
            interactive={false}
            icon={texto("panmap-texto-region", escapar(r.name.toUpperCase()))}
          />
        ))}
      {layers.Relieve &&
        zoom >= 0 &&
        zoom < 4 &&
        peaks.map((p) => (
          <Marker
            key={p.name}
            position={p.position}
            interactive={false}
            icon={texto(
              "panmap-texto-pico",
              `▲ ${escapar(p.name)}<small>${p.m.toLocaleString("es-ES")} m</small>`,
            )}
          />
        ))}
      {layers.Agua &&
        zoom >= 0.5 &&
        zoom < 4 &&
        rivers
          .filter((r) => r.name)
          .map((r) => (
            <Marker
              key={r.name}
              position={medio(r.points)}
              interactive={false}
              icon={texto("panmap-texto-rio", escapar(r.name!))}
            />
          ))}
      {layers.Carreteras &&
        zoom >= 1 &&
        zoom < 4 &&
        placasPorRef
          .filter(
            (r) =>
              roadFilters[r.kind] &&
              zoom >= roadStyles[r.kind].minZoom + 1 &&
              !(r.kind === "M" && zoom < 2),
          )
          .map((r) => (
            <Marker
              key={`placa-${r.ref}`}
              position={medio(r.points)}
              interactive={false}
              icon={placa(r.kind, r.ref)}
            />
          ))}
      {layers.Ciudades &&
        cities
          .filter((c) => c.capital || zoom >= (c.size >= 2 ? -0.5 : 0.5))
          .map((c) => (
            <Marker
              key={c.id}
              position={
                urbano && c.capital
                  ? [c.position[0] + 6.2, c.position[1] - 2]
                  : c.position
              }
              title={c.name}
              icon={texto(
                `panmap-ciudad panmap-ciudad-${c.capital ? "capital" : c.size >= 2 ? "media" : "pueblo"}${urbano && c.capital ? " panmap-ciudad-dentro" : ""}${IZQUIERDA.has(c.id) && !urbano ? " panmap-ciudad-izq" : ""}`,
                `<i></i>${escapar(c.name)}`,
              )}
              eventHandlers={{
                click: () => {
                  const r = regions.find((x) => x.capitalId === c.id);
                  if (r) onCity(r.id);
                },
              }}
            />
          ))}
      {layers.Lugares &&
        separar(
          map,
          zoom,
          destinations.filter((p) => {
            const cat = categoryFor(p.kind);
            const enCiudad = !["aeropuertos", "puertos", "naturaleza"].includes(
              cat,
            );
            const minimo = enCiudad
              ? 3.5
              : cat === "puertos"
                ? 1
                : cat === "naturaleza"
                  ? 0.5
                  : 0;
            if (
              !layers.Transportes &&
              (cat === "aeropuertos" || cat === "puertos")
            )
              return false;
            return (
              zoom >= minimo &&
              placeVisible(p.id, p.kind) &&
              visible([p.position])
            );
          }),
          layers.Ciudades
            ? cities
                .filter(
                  (c) =>
                    !(urbano && c.capital) &&
                    (c.capital || zoom >= (c.size >= 2 ? -0.5 : 0.5)),
                )
                .map((c) => ({
                  position: c.position,
                  nombre: c.name,
                  izq: IZQUIERDA.has(c.id),
                }))
            : [],
        ).map(({ lugar: p, posicion }) => (
          <Marker
            key={p.id}
            position={posicion}
            title={p.name}
            icon={iconoLugar(categoryFor(p.kind), Boolean(found[p.id]))}
          >
            <Tooltip direction="top" offset={[0, -10]} className="panmap-label">
              {p.name}
            </Tooltip>
            <Popup className="panmap-popup">
              <strong>{p.name}</strong>
              <small>{p.kind}</small>
              <span>
                <button onClick={() => visit(p.id)}>Acercar ↗</button>
                <button onClick={() => toggleFound(p.id)}>
                  {found[p.id] ? "Encontrado ✓" : "Marcar encontrado ○"}
                </button>
              </span>
            </Popup>
          </Marker>
        ))}
    </>
  );
});
