import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import L from "leaflet";
import { MapContainer, useMap, ZoomControl } from "react-leaflet";
import { WORLD, provinces, regions } from "./atlasData";
import { identities, stadium } from "./atlasCities";
import { roadOrder, roadStyles } from "./atlasRoads";
import type { RoadClass } from "./atlasRoads";
import { terminals } from "./atlasTransport";
import martiniLogo from "./martini-city.png";
import { Camera } from "./mapRuntime";
import type { Vista } from "./mapRuntime";
import { MapScene } from "./MapScene";
import type { Layers } from "./MapScene";
import { MapBoundary } from "./MapBoundary";
import { buscar } from "./mapSearch";
import type { Resultado } from "./mapSearch";
import { svg } from "./mapIcons";
import type { Icono } from "./mapIcons";
import {
  destinations,
  categories,
  categoryFor,
  allCategories,
  readFound,
  TRACKING_KEY,
} from "./mapPlaces";
import type { Category } from "./mapPlaces";
import type { MapTone } from "./mapPalette";
import "leaflet/dist/leaflet.css";

const Ico = ({ n, t = 16 }: { n: Icono; t?: number }) => (
  <span
    className="panmap-ico"
    dangerouslySetInnerHTML={{ __html: svg(n, t) }}
  />
);

const NOMBRE_CAPA: Record<Layers, string> = {
  Relieve: "Relieve y bosques",
  Carreteras: "Carreteras",
  Ciudades: "Ciudades y calles",
  Fronteras: "Límites regionales y provinciales",
  Agua: "Ríos y lagos",
  Lugares: "Lugares de interés",
  Transportes: "Puertos, aeropuertos y ferris",
};

/**
 * Escucha un evento del mapa con una función que no se desengancha entre renders
 * (useMapEvents lo hace, y los movimientos de cámara caen justo en ese hueco).
 */
function useEventoMapa(evento: string, f: (map: L.Map) => void) {
  const map = useMap();
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const h = () => ref.current(map);
    map.on(evento, h);
    return () => {
      map.off(evento, h);
    };
  }, [map, evento]);
  return map;
}

/** Seguimiento del zoom para la leyenda y la escala. */
function Zoom({ onZoom }: { onZoom: (zoom: number) => void }) {
  const map = useEventoMapa("zoomend", (m) => onZoom(m.getZoom()));
  useEffect(() => {
    onZoom(map.getZoom());
  }, [map, onZoom]);
  return null;
}

/** Escala gráfica: en este plano una unidad es un kilómetro. */
function Escala({ zoom }: { zoom: number }) {
  const pxKm = 2 ** zoom;
  const pasos = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
  const km = pasos.filter((p) => p * pxKm <= 110).pop() ?? 0.1;
  return (
    <div className="panmap-escala" aria-hidden="true">
      <i style={{ width: km * pxKm }} />
      <span>
        {km < 1
          ? `${Math.round(km * 1000)} m`
          : `${km.toLocaleString("es-ES")} km`}
      </span>
    </div>
  );
}

/** Al abrir un enlace con ?z&x&y, el mapa empieza exactamente ahí. */
function VistaInicial({ z, x, y }: { z?: number; x?: number; y?: number }) {
  const map = useMap();
  useEffect(() => {
    if (z !== undefined && x !== undefined && y !== undefined)
      map.setView([y, x], z, { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
/** Avisa de cada encuadre nuevo, para guardarlo en la URL. */
function VistaEnUrl({
  escribir,
}: {
  escribir: (z: number, x: number, y: number) => void;
}) {
  useEventoMapa("moveend", (m) => {
    const c = m.getCenter();
    escribir(m.getZoom(), c.lng, c.lat);
  });
  return null;
}

type Seleccion =
  | { tipo: "region"; id: string }
  | { tipo: "lugar"; id: string }
  | {
      tipo: "otro";
      nombre: string;
      tipoNombre: string;
      detalle?: string;
      icono: Icono;
    };

function leerUrl() {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => {
    const v = q.get(k);
    return v !== null && v !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : undefined;
  };
  const region = q.get("region") ?? undefined;
  const ciudad = q.get("ciudad") ?? undefined;
  const lugar = q.get("lugar") ?? undefined;
  return {
    region: regions.some((r) => r.id === region) ? region : undefined,
    ciudad: regions.some((r) => r.id === ciudad) ? ciudad : undefined,
    lugar: destinations.some((p) => p.id === lugar) ? lugar : undefined,
    z: num("z"),
    x: num("x"),
    y: num("y"),
  };
}

const zoomLugar = (kind: string) => {
  const c = categoryFor(kind);
  return c === "aeropuertos" || c === "puertos"
    ? 4.5
    : c === "naturaleza"
      ? 3.5
      : 5.5;
};

export default function PanienseAtlas() {
  const inicio = useMemo(leerUrl, []);
  const [tone, setTone] = useState<MapTone>("day");
  const [mode, setMode] = useState<"terreno" | "politico">("terreno");
  const [pestana, setPestana] = useState<"explorar" | "capas" | "exploracion">(
    "explorar",
  );
  const [hoja, setHoja] = useState<"min" | "medio" | "max">("min");
  const [categoryFilters, setCategoryFilters] = useState(() =>
    allCategories(true),
  );
  const [found, setFound] = useState(readFound);
  const [hideFound, setHideFound] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [zoom, setZoom] = useState(-1);
  const [leyenda, setLeyenda] = useState(false);
  const [aviso, setAviso] = useState("");
  const [query, setQuery] = useState("");
  const [activo, setActivo] = useState(0);
  const [roadFilters, setRoadFilters] = useState<Record<RoadClass, boolean>>(
    () =>
      Object.fromEntries(roadOrder.map((k) => [k, true])) as Record<
        RoadClass,
        boolean
      >,
  );
  const [layers, setLayers] = useState<Record<Layers, boolean>>({
    Relieve: true,
    Carreteras: true,
    Ciudades: true,
    Fronteras: true,
    Agua: true,
    Lugares: true,
    Transportes: true,
  });
  const [seleccion, setSeleccion] = useState<Seleccion | undefined>(() =>
    inicio.lugar
      ? { tipo: "lugar", id: inicio.lugar }
      : inicio.ciudad || inicio.region
        ? { tipo: "region", id: (inicio.ciudad ?? inicio.region)! }
        : undefined,
  );
  const [vista, setVista] = useState<Vista>(() => {
    const lugar = destinations.find((p) => p.id === inicio.lugar);
    if (lugar)
      return {
        tipo: "punto",
        position: lugar.position,
        zoom: zoomLugar(lugar.kind),
      };
    if (inicio.ciudad) return { tipo: "ciudad", id: inicio.ciudad };
    if (inicio.region) return { tipo: "region", id: inicio.region };
    return { tipo: "nacional" };
  });
  const [reset, setReset] = useState(0);
  const ir = useCallback((v: Vista) => {
    setVista(v);
    setReset((n) => n + 1);
  }, []);

  // ——— Pantalla completa: la página no se desplaza ———
  useEffect(() => {
    const html = document.documentElement;
    const previo = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = previo;
    };
  }, []);

  // ——— Progreso guardado ———
  useEffect(() => {
    try {
      localStorage.setItem(TRACKING_KEY, JSON.stringify(found));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [found]);
  const toggleFound = useCallback(
    (id: string) => setFound((old) => ({ ...old, [id]: !old[id] })),
    [],
  );
  const placeVisible = useCallback(
    (id: string, kind: string) =>
      categoryFilters[categoryFor(kind)] && (!hideFound || !found[id]),
    [categoryFilters, hideFound, found],
  );

  // ——— Lo que tapa el panel: el mapa encuadra en la parte libre ———
  const raiz = useRef<HTMLElement>(null);
  const [movil, setMovil] = useState(
    () => window.matchMedia("(max-width: 760px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const f = () => setMovil(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  // Se calcula del estado (no se mide) para que la cámara ya lo sepa al moverse,
  // aunque la hoja aún esté subiendo.
  const [alto, setAlto] = useState(() => window.innerHeight);
  useEffect(() => {
    const f = () => setAlto(window.innerHeight);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const panelAncho = movil ? 0 : 372;
  const panelAlto = !movil
    ? 0
    : hoja === "min"
      ? 118
      : hoja === "medio"
        ? Math.round(alto * 0.52)
        : alto - 64;

  // ——— URL compartible ———
  const vistaUrl = useRef<{ z: number; x: number; y: number } | undefined>(
    undefined,
  );
  const escribirUrl = useCallback(() => {
    const q = new URLSearchParams();
    if (seleccion?.tipo === "region")
      q.set(vista.tipo === "ciudad" ? "ciudad" : "region", seleccion.id);
    if (seleccion?.tipo === "lugar") q.set("lugar", seleccion.id);
    const v = vistaUrl.current;
    if (v) {
      q.set("z", String(v.z));
      q.set("x", v.x.toFixed(1));
      q.set("y", v.y.toFixed(1));
    }
    const texto = q.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${texto ? `?${texto}` : ""}`,
    );
  }, [seleccion, vista.tipo]);
  useEffect(escribirUrl, [escribirUrl]);
  const alMover = useCallback(
    (z: number, x: number, y: number) => {
      vistaUrl.current = { z, x, y };
      escribirUrl();
    },
    [escribirUrl],
  );
  const copiarEnlace = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setAviso("Enlace copiado");
    } catch {
      setAviso("No se pudo copiar: usa la barra de direcciones");
    }
    window.setTimeout(() => setAviso(""), 2500);
  }, []);

  // ——— Acciones ———
  const nacional = useCallback(() => {
    setSeleccion(undefined);
    setQuery("");
    ir({ tipo: "nacional" });
    setHoja("min");
  }, [ir]);
  const elegirRegion = useCallback(
    (id: string, mover = true) => {
      setSeleccion({ tipo: "region", id });
      setPestana("explorar");
      if (mover) ir({ tipo: "region", id });
      setHoja("medio");
    },
    [ir],
  );
  const elegirCiudad = useCallback(
    (id: string) => {
      setSeleccion({ tipo: "region", id });
      setPestana("explorar");
      ir({ tipo: "ciudad", id });
      setHoja("medio");
    },
    [ir],
  );
  const elegirLugar = useCallback(
    (id: string, mover: boolean) => {
      const p = destinations.find((d) => d.id === id);
      if (!p) return;
      setCategoryFilters((old) => ({ ...old, [categoryFor(p.kind)]: true }));
      setLayers((old) => ({ ...old, Lugares: true, Transportes: true }));
      setSeleccion({ tipo: "lugar", id });
      setPestana("explorar");
      if (mover)
        ir({ tipo: "punto", position: p.position, zoom: zoomLugar(p.kind) });
      setHoja("medio");
    },
    [ir],
  );
  const onRegion = useCallback(
    (id: string) => elegirRegion(id, false),
    [elegirRegion],
  );
  const onPlace = useCallback(
    (id: string) => elegirLugar(id, false),
    [elegirLugar],
  );
  const elegirResultado = (r: Resultado) => {
    const d = r.destino;
    setQuery("");
    if (d.tipo === "region") elegirRegion(d.id);
    else if (d.tipo === "ciudad") elegirCiudad(d.id);
    else if (d.tipo === "lugar") elegirLugar(d.id, true);
    else {
      setSeleccion({
        tipo: "otro",
        nombre: r.nombre,
        tipoNombre: r.tipo,
        detalle: r.detalle,
        icono: r.icono,
      });
      ir({ tipo: "punto", position: d.position, zoom: d.zoom });
      setHoja("medio");
    }
  };

  // Escape: primero borra la búsqueda y después la selección.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (query) setQuery("");
      else if (seleccion) setSeleccion(undefined);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [query, seleccion]);

  // ——— Buscador ———
  const resultados = useMemo(() => buscar(query, 30), [query]);
  useEffect(() => setActivo(0), [query]);
  const idLista = useId();
  const teclaBuscar = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!resultados.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActivo((a) => Math.min(resultados.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      elegirResultado(resultados[activo]);
    }
  };

  const descubiertos = destinations.filter((p) => found[p.id]).length;
  const lugar =
    seleccion?.tipo === "lugar"
      ? destinations.find((p) => p.id === seleccion.id)
      : undefined;
  const region =
    seleccion?.tipo === "region"
      ? regions.find((r) => r.id === seleccion.id)
      : lugar
        ? regions.find((r) => r.id === lugar.regionId)
        : undefined;
  const cerrar = (
    <button
      className="panmap-icono-boton"
      onClick={() => setSeleccion(undefined)}
      aria-label="Cerrar"
    >
      <Ico n="cerrar" />
    </button>
  );

  // ——— Tarjeta de la selección ———
  let tarjeta: ReactNode = null;
  if (seleccion?.tipo === "region" && region) {
    const aeropuerto = terminals.find(
      (t) => t.regionId === region.id && t.kind === "Aeropuerto",
    );
    tarjeta = (
      <article className="panmap-tarjeta" aria-live="polite">
        <header>
          <i className="panmap-muestra" style={{ background: region.color }} />
          <div>
            <small>Región</small>
            <h2>{region.name}</h2>
          </div>
          {cerrar}
        </header>
        <p>{region.description}</p>
        <dl>
          <dt>Capital</dt>
          <dd>{region.capital}</dd>
          <dt>Provincias</dt>
          <dd>
            {provinces
              .filter((p) => p.region === region.id)
              .map((p) => `${p.name} (${p.code})`)
              .join(" · ")}
          </dd>
          <dt>Distritos</dt>
          <dd>{identities[region.id]?.districts.join(" · ")}</dd>
        </dl>
        <div className="panmap-acciones">
          <button
            className="panmap-principal"
            onClick={() => elegirCiudad(region.id)}
          >
            <Ico n="ciudad" /> Explorar {region.capital}
          </button>
          <button onClick={() => ir({ tipo: "region", id: region.id })}>
            <Ico n="region" /> Ver región
          </button>
          {aeropuerto && (
            <button onClick={() => elegirLugar(aeropuerto.id, true)}>
              <Ico n="aeropuerto" /> Aeropuerto
            </button>
          )}
          <button onClick={copiarEnlace}>
            <Ico n="enlace" /> Copiar enlace
          </button>
        </div>
        {region.id === "baguette" && (
          <div className="panmap-club">
            <img
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
              src={martiniLogo}
              alt="Escudo del Martini City FC"
            />
            <div>
              <strong>{stadium.name}</strong>
              <small>Martini City FC · Distrito Martini, Pantopía</small>
            </div>
          </div>
        )}
      </article>
    );
  } else if (lugar) {
    const cat = categories.find((c) => c.id === categoryFor(lugar.kind))!;
    tarjeta = (
      <article className="panmap-tarjeta" aria-live="polite">
        <header>
          <i
            className="panmap-muestra panmap-muestra-icono"
            style={{ background: cat.color }}
          >
            <Ico n={cat.icono} />
          </i>
          <div>
            <small>{lugar.kind}</small>
            <h2>{lugar.name}</h2>
          </div>
          {cerrar}
        </header>
        <p>
          {region ? `${region.name} · ` : ""}
          {found[lugar.id]
            ? "Ya lo has descubierto."
            : "Aún no lo has descubierto."}
        </p>
        <div className="panmap-acciones">
          <button
            className="panmap-principal"
            onClick={() => toggleFound(lugar.id)}
            aria-pressed={Boolean(found[lugar.id])}
          >
            {found[lugar.id] ? "Descubierto ✓" : "Marcar como descubierto"}
          </button>
          <button
            onClick={() =>
              ir({
                tipo: "punto",
                position: lugar.position,
                zoom: zoomLugar(lugar.kind),
              })
            }
          >
            <Ico n="explorar" /> Acercar
          </button>
          {region && (
            <button onClick={() => elegirRegion(region.id)}>
              <Ico n="region" /> {region.name}
            </button>
          )}
          <button onClick={copiarEnlace}>
            <Ico n="enlace" /> Copiar enlace
          </button>
        </div>
      </article>
    );
  } else if (seleccion?.tipo === "otro") {
    tarjeta = (
      <article className="panmap-tarjeta" aria-live="polite">
        <header>
          <i className="panmap-muestra panmap-muestra-icono">
            <Ico n={seleccion.icono} />
          </i>
          <div>
            <small>{seleccion.tipoNombre}</small>
            <h2>{seleccion.nombre}</h2>
          </div>
          {cerrar}
        </header>
        {seleccion.detalle && <p>{seleccion.detalle}</p>}
        <div className="panmap-acciones">
          <button onClick={copiarEnlace}>
            <Ico n="enlace" /> Copiar enlace
          </button>
        </div>
      </article>
    );
  }

  // ——— Leyenda dinámica: solo lo que se ve ahora ———
  const urbano = zoom >= 3.5;
  const leyendaItems: ReactNode[] = [];
  if (layers.Ciudades) {
    leyendaItems.push(
      <li key="cap">
        <i className="panmap-ley-capital" />
        Capital
      </li>,
    );
    if (zoom >= 0.5)
      leyendaItems.push(
        <li key="mun">
          <i className="panmap-ley-pueblo" />
          Municipio
        </li>,
      );
    if (zoom >= 2.5)
      leyendaItems.push(
        <li key="urb">
          <i className="panmap-ley-urbano" />
          Zona urbana
        </li>,
      );
  }
  if (layers.Carreteras)
    for (const k of roadOrder)
      if (
        roadFilters[k] &&
        zoom >= roadStyles[k].minZoom &&
        !(k === "M" && (zoom < 3 || zoom >= 4))
      )
        leyendaItems.push(
          <li key={k}>
            <i
              className="panmap-ley-via"
              style={{ background: roadStyles[k].line }}
            />
            <b
              className="panmap-shield"
              style={{
                background: roadStyles[k].shield,
                color: roadStyles[k].text,
              }}
            >
              {roadStyles[k].etiqueta}
            </b>
            {roadStyles[k].name}
          </li>,
        );
  if (layers.Fronteras)
    leyendaItems.push(
      <li key="front">
        <i className="panmap-ley-frontera" />
        Límite regional
      </li>,
      <li key="provincia">
        <i className="panmap-ley-provincia" />
        Límite provincial
      </li>,
    );
  if (layers.Agua)
    leyendaItems.push(
      <li key="rio">
        <i className="panmap-ley-rio" />
        Río
      </li>,
    );
  if (layers.Transportes)
    leyendaItems.push(
      <li key="ferri">
        <i className="panmap-ley-ferri" />
        Línea de ferri
      </li>,
    );
  if (layers.Relieve) {
    if (zoom < 4.5)
      leyendaItems.push(
        <li key="pico">
          <i className="panmap-ley-pico">▲</i>
          Pico
        </li>,
      );
    leyendaItems.push(
      <li key="bosque">
        <i className="panmap-ley-bosque" />
        Bosque
      </li>,
    );
  }
  if (layers.Lugares)
    for (const c of categories) {
      const desde = ["aeropuertos", "puertos"].includes(c.id)
        ? c.id === "puertos"
          ? 1
          : 0
        : c.id === "naturaleza"
          ? 0.5
          : 3.5;
      if (!categoryFilters[c.id] || zoom < desde) continue;
      if (!layers.Transportes && (c.id === "aeropuertos" || c.id === "puertos"))
        continue;
      leyendaItems.push(
        <li key={c.id}>
          <i className="panmap-ley-lugar" style={{ background: c.color }}>
            <Ico n={c.icono} t={11} />
          </i>
          {c.name}
        </li>,
      );
    }

  const porCategoria = (c: Category) =>
    destinations.filter((p) => categoryFor(p.kind) === c);

  return (
    <main
      ref={raiz}
      data-tone={tone}
      data-mode={mode}
      data-hoja={hoja}
      data-panel-ancho={panelAncho}
      data-panel-alto={panelAlto}
      className={`panmap${urbano ? " panmap-urbano" : ""}`}
    >
      <aside className="panmap-panel" aria-label="Explorador del mapa">
        <button
          className="panmap-asa"
          aria-label={hoja === "max" ? "Reducir panel" : "Ampliar panel"}
          onClick={() =>
            setHoja((h) =>
              h === "min" ? "medio" : h === "medio" ? "max" : "min",
            )
          }
        >
          <i />
        </button>
        <div className="panmap-cabecera">
          <a className="panmap-volver" href="/">
            <Ico n="volver" t={14} /> Estado Paniense
          </a>
          <h1>Mapa Nacional</h1>
        </div>
        <div className="panmap-buscador">
          <label htmlFor={`${idLista}-q`} className="panmap-sr">
            Buscar en el mapa
          </label>
          <Ico n="buscar" />
          <input
            id={`${idLista}-q`}
            type="search"
            role="combobox"
            aria-expanded={Boolean(query)}
            aria-controls={`${idLista}-lista`}
            aria-activedescendant={
              query && resultados.length ? `${idLista}-${activo}` : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={teclaBuscar}
            onFocus={() => setHoja("max")}
            placeholder="Ciudad, distrito, lugar, vía…"
          />
          {query && (
            <button
              className="panmap-icono-boton"
              onClick={() => setQuery("")}
              aria-label="Borrar búsqueda"
            >
              <Ico n="cerrar" />
            </button>
          )}
        </div>
        <div className="panmap-cuerpo">
          {query ? (
            <section aria-label="Resultados de la búsqueda">
              <p className="panmap-contador" role="status">
                {resultados.length
                  ? `${resultados.length}${resultados.length === 30 ? "+" : ""} resultado${resultados.length === 1 ? "" : "s"}`
                  : `Sin resultados para «${query.trim()}». Prueba con otro nombre.`}
              </p>
              <ul
                id={`${idLista}-lista`}
                role="listbox"
                className="panmap-resultados"
              >
                {resultados.map((r, i) => (
                  <li
                    key={r.clave}
                    id={`${idLista}-${i}`}
                    role="option"
                    aria-selected={i === activo}
                    onMouseEnter={() => setActivo(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegirResultado(r)}
                  >
                    <i
                      style={
                        r.color
                          ? { background: r.color, color: "#fff" }
                          : undefined
                      }
                    >
                      <Ico n={r.icono} t={14} />
                    </i>
                    <span>
                      <strong>{r.nombre}</strong>
                      <small>
                        {r.tipo}
                        {r.detalle ? ` · ${r.detalle}` : ""}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <>
              {tarjeta}
              <div
                className="panmap-pestanas"
                role="tablist"
                aria-label="Secciones del panel"
              >
                {(
                  [
                    ["explorar", "Explorar", "explorar"],
                    ["capas", "Capas", "capas"],
                    ["exploracion", "Mi exploración", "monumento"],
                  ] as const
                ).map(([id, nombre, icono]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={pestana === id}
                    onClick={() => {
                      setPestana(id);
                      if (hoja === "min") setHoja("medio");
                    }}
                  >
                    <Ico n={icono} t={15} /> {nombre}
                  </button>
                ))}
              </div>
              {pestana === "explorar" && (
                <section role="tabpanel" aria-label="Explorar">
                  {!seleccion && (
                    <p className="panmap-intro">
                      Seis regiones repartidas en dos islas y un archipiélago.
                      Elige una o busca cualquier sitio.
                    </p>
                  )}
                  <ul className="panmap-regiones">
                    {regions.map((r) => (
                      <li key={r.id}>
                        <button
                          aria-pressed={
                            region?.id === r.id && seleccion?.tipo === "region"
                          }
                          onClick={() => elegirRegion(r.id)}
                        >
                          <i style={{ background: r.color }} />
                          <span>
                            <strong>{r.name}</strong>
                            <small>Capital: {r.capital}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="panmap-nota">
                    Arrastra para moverte y pellizca o usa + y − para acercarte.
                    Toca una ciudad o un icono para ver su ficha.
                  </p>
                </section>
              )}
              {pestana === "capas" && (
                <section
                  role="tabpanel"
                  aria-label="Capas"
                  className="panmap-capas"
                >
                  <h3>Estilo</h3>
                  <div
                    className="panmap-segmento"
                    role="group"
                    aria-label="Estilo del mapa"
                  >
                    <button
                      aria-pressed={mode === "terreno"}
                      onClick={() => setMode("terreno")}
                    >
                      Terreno
                    </button>
                    <button
                      aria-pressed={mode === "politico"}
                      onClick={() => setMode("politico")}
                    >
                      Político
                    </button>
                  </div>
                  <div
                    className="panmap-segmento"
                    role="group"
                    aria-label="Iluminación"
                  >
                    <button
                      aria-pressed={tone === "day"}
                      onClick={() => setTone("day")}
                    >
                      <Ico n="sol" t={14} /> Día
                    </button>
                    <button
                      aria-pressed={tone === "night"}
                      onClick={() => setTone("night")}
                    >
                      <Ico n="luna" t={14} /> Noche
                    </button>
                  </div>
                  <h3>Capas</h3>
                  {(Object.keys(layers) as Layers[]).map((key) => (
                    <label key={key} className="panmap-interruptor">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={layers[key]}
                        onChange={() =>
                          setLayers((old) => ({ ...old, [key]: !old[key] }))
                        }
                      />
                      <span>{NOMBRE_CAPA[key]}</span>
                    </label>
                  ))}
                  <h3>Lugares de interés</h3>
                  <div className="panmap-chips">
                    {categories.map((c) => (
                      <label key={c.id}>
                        <input
                          type="checkbox"
                          checked={categoryFilters[c.id]}
                          onChange={() =>
                            setCategoryFilters((old) => ({
                              ...old,
                              [c.id]: !old[c.id],
                            }))
                          }
                        />
                        <span>
                          <i style={{ background: c.color }}>
                            <Ico n={c.icono} t={12} />
                          </i>
                          {c.name}
                          <small>{porCategoria(c.id).length}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="panmap-fila">
                    <button
                      onClick={() => setCategoryFilters(allCategories(true))}
                    >
                      Mostrar todos
                    </button>
                    <button
                      onClick={() => setCategoryFilters(allCategories(false))}
                    >
                      Ocultar todos
                    </button>
                  </div>
                  <h3>Red viaria</h3>
                  {roadOrder.map((kind) => (
                    <label key={kind} className="panmap-interruptor">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={roadFilters[kind]}
                        onChange={() =>
                          setRoadFilters((old) => ({
                            ...old,
                            [kind]: !old[kind],
                          }))
                        }
                      />
                      <span>
                        <b
                          className="panmap-shield"
                          style={{
                            background: roadStyles[kind].shield,
                            color: roadStyles[kind].text,
                          }}
                        >
                          {roadStyles[kind].etiqueta}
                        </b>
                        {roadStyles[kind].name}
                      </span>
                    </label>
                  ))}
                </section>
              )}
              {pestana === "exploracion" && (
                <section
                  role="tabpanel"
                  aria-label="Mi exploración"
                  className="panmap-exploracion"
                >
                  <p className="panmap-progreso-texto" aria-live="polite">
                    <strong>Mi exploración:</strong> {descubiertos} de{" "}
                    {destinations.length} lugares descubiertos
                  </p>
                  <div
                    className="panmap-progreso"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={destinations.length}
                    aria-valuenow={descubiertos}
                    aria-label="Lugares descubiertos"
                  >
                    <i
                      style={{
                        width: `${(100 * descubiertos) / destinations.length}%`,
                      }}
                    />
                  </div>
                  <label className="panmap-interruptor">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={hideFound}
                      onChange={(e) => setHideFound(e.target.checked)}
                    />
                    <span>Ocultar en el mapa los ya descubiertos</span>
                  </label>
                  {!storageAvailable && (
                    <p className="panmap-nota" role="status">
                      Tu progreso solo se guarda durante esta visita.
                    </p>
                  )}
                  {categories.map((c) => {
                    const lista = porCategoria(c.id);
                    const hechos = lista.filter((p) => found[p.id]).length;
                    return (
                      <details key={c.id}>
                        <summary>
                          <i style={{ background: c.color }}>
                            <Ico n={c.icono} t={12} />
                          </i>
                          {c.name}
                          <small>
                            {hechos}/{lista.length}
                          </small>
                        </summary>
                        <ul>
                          {lista.map((p) => (
                            <li key={p.id}>
                              <button onClick={() => elegirLugar(p.id, true)}>
                                <strong>{p.name}</strong>
                                <small>
                                  {
                                    regions.find((r) => r.id === p.regionId)
                                      ?.name
                                  }
                                </small>
                              </button>
                              <button
                                className="panmap-check"
                                aria-pressed={Boolean(found[p.id])}
                                aria-label={`${found[p.id] ? "Desmarcar" : "Marcar como descubierto"}: ${p.name}`}
                                onClick={() => toggleFound(p.id)}
                              >
                                {found[p.id] ? "✓" : ""}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </details>
                    );
                  })}
                </section>
              )}
              <p className="panmap-creditos">
                Calles de las capitales basadas en datos de{" "}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                >
                  © colaboradores de OpenStreetMap
                </a>
                .
              </p>
            </>
          )}
        </div>
      </aside>

      <section className="panmap-vista" aria-label="Mapa">
        <MapBoundary>
          <MapContainer
            crs={L.CRS.Simple}
            zoomAnimation={
              !window.matchMedia("(prefers-reduced-motion: reduce)").matches
            }
            fadeAnimation={
              !window.matchMedia("(prefers-reduced-motion: reduce)").matches
            }
            bounds={WORLD}
            minZoom={-2.5}
            maxZoom={7.5}
            zoomSnap={0.25}
            zoomDelta={0.5}
            wheelPxPerZoomLevel={90}
            inertiaDeceleration={2400}
            inertiaMaxSpeed={1600}
            touchZoom
            keyboard
            maxBounds={[
              [-160, -260],
              [928, 1412],
            ]}
            maxBoundsViscosity={0.8}
            zoomControl={false}
            attributionControl={false}
          >
            <div className="panmap-fondo" aria-hidden="true" />
            <Camera vista={vista} reset={reset} />
            <VistaInicial z={inicio.z} x={inicio.x} y={inicio.y} />
            <VistaEnUrl escribir={alMover} />
            <Zoom onZoom={setZoom} />
            <ZoomControl
              position="topright"
              zoomInTitle="Acercar"
              zoomOutTitle="Alejar"
            />
            <MapScene
              tone={tone}
              placeVisible={placeVisible}
              found={found}
              layers={layers}
              roadFilters={roadFilters}
              mode={mode}
              selected={region?.id}
              selectedPlace={lugar?.id}
              onRegion={onRegion}
              onCity={elegirCiudad}
              onPlace={onPlace}
            />
          </MapContainer>
        </MapBoundary>
        <div className="panmap-controles">
          <button
            onClick={nacional}
            title="Vista nacional"
            aria-label="Vista nacional"
          >
            <Ico n="casa" t={18} />
          </button>
          <button
            onClick={copiarEnlace}
            title="Copiar enlace a esta vista"
            aria-label="Copiar enlace a esta vista"
          >
            <Ico n="enlace" t={18} />
          </button>
          <button
            onClick={() => setTone((t) => (t === "day" ? "night" : "day"))}
            title={tone === "day" ? "Modo noche" : "Modo día"}
            aria-label={
              tone === "day" ? "Cambiar a modo noche" : "Cambiar a modo día"
            }
          >
            <Ico n={tone === "day" ? "luna" : "sol"} t={18} />
          </button>
        </div>
        <div className="panmap-pie">
          <Escala zoom={zoom} />
          <div className="panmap-leyenda">
            <button
              aria-expanded={leyenda}
              onClick={() => setLeyenda((l) => !l)}
            >
              <Ico n="leyenda" t={15} /> Leyenda
            </button>
            {leyenda && (
              <ul aria-label="Leyenda de lo que se ve ahora">{leyendaItems}</ul>
            )}
          </div>
        </div>
        {aviso && (
          <p className="panmap-aviso" role="status">
            {aviso}
          </p>
        )}
      </section>
    </main>
  );
}
