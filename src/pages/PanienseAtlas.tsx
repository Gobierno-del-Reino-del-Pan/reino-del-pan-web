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
import { WORLD, cities, provinces, regions } from "./atlasData";
import { identities, stadium } from "./atlasCities";
import { network, roadOrder, roadStyles } from "./atlasRoads";
import type { RoadClass } from "./atlasRoads";
import { terminals } from "./atlasTransport";
import martiniLogo from "./martini-city.png";
import { Camera } from "./mapRuntime";
import type { Vista } from "./mapRuntime";
import { MapScene } from "./MapScene";
import type { Layers } from "./MapScene";
import { MapBoundary } from "./MapBoundary";
import {
  CapaHerramientas,
  MenuMapa,
  PanelHerramientas,
  calcularRuta,
  extremoDe,
  extremoDePunto,
  formatoCoord,
  guardadoDe,
  useGuardado,
} from "./Herramientas";
import type { Guardado, Medicion } from "./Herramientas";
import type { Extremo } from "./mapRutas";
import {
  CapaTransporte,
  EnlaceEnciclopan,
  PanelTematico,
  rellenoElectoral,
  rellenoEstadistica,
  useDatosMapa,
  useMiRegion,
} from "./mapTematica";
import type { Medida, Tematica } from "./mapTematica";
import type { XY } from "./atlasData";
import { buscar, districts } from "./mapSearch";
import type { Resultado } from "./mapSearch";
import {
  claveDeUrl,
  esCapital,
  longitudKm,
  lugaresCerca,
  lugaresDe,
  paramDeClave,
  provinciaDe,
  regionDeCapital,
  tramosDeRio,
  tramosDeVia,
  vistaDe,
} from "./mapEntidades";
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
  /** Ciudad, municipio, provincia, distrito, vía, río, pico o mar (clave del buscador). */
  | { tipo: "entidad"; clave: string };

const claveDe = (s: Seleccion) =>
  s.tipo === "entidad" ? s.clave : `${s.tipo}:${s.id}`;
const seleccionDe = (clave: string): Seleccion => {
  const [tipo, ...resto] = clave.split(":");
  return tipo === "region" || tipo === "lugar"
    ? { tipo, id: resto.join(":") }
    : { tipo: "entidad", clave };
};
const nada = () => {};
const MOVIL =
  "(max-width: 900px), (max-width: 1100px) and (orientation: portrait)";

function leerUrl() {
  const q = new URLSearchParams(window.location.search);
  const num = (k: string) => {
    const v = q.get(k);
    return v !== null && v !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : undefined;
  };
  return { clave: claveDeUrl(q), z: num("z"), x: num("x"), y: num("y") };
}

const zoomLugar = (kind: string) => {
  const c = categoryFor(kind);
  if (c === "campo" || kind.startsWith("Bosque")) return 5;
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
  const [pestana, setPestana] = useState<
    "explorar" | "capas" | "rutas" | "exploracion"
  >("explorar");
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
    inicio.clave ? seleccionDe(inicio.clave) : undefined,
  );
  const [vista, setVista] = useState<Vista>(() => {
    // Un enlace con z, x e y abre exactamente ese encuadre.
    if (
      inicio.z !== undefined &&
      inicio.x !== undefined &&
      inicio.y !== undefined
    )
      return { tipo: "centro", position: [inicio.y, inicio.x], zoom: inicio.z };
    return (inicio.clave && vistaDe(inicio.clave)) || { tipo: "nacional" };
  });
  const [plegado, setPlegado] = useState(false);
  const [reset, setReset] = useState(0);
  const ir = useCallback((v: Vista) => {
    setVista(v);
    setReset((n) => n + 1);
  }, []);

  // ——— Herramientas: ruta, medición, menú del mapa, favoritos e historial ———
  const [desde, setDesde] = useState<Extremo | undefined>();
  const [hasta, setHasta] = useState<Extremo | undefined>();
  const [medicion, setMedicion] = useState<Medicion | undefined>();
  const [menu, setMenu] = useState<
    { punto: XY; pantalla: { x: number; y: number } } | undefined
  >();
  const [cursor, setCursor] = useState<XY | undefined>();
  // ——— Vistas temáticas y DPI ———
  const [tematica, setTematica] = useState<Tematica>("ninguna");
  const [medida, setMedida] = useState<Medida>("dpis");
  const datosMapa = useDatosMapa(
    tematica === "estadistica" || tematica === "electoral",
  );
  const miDpi = useMiRegion();
  // En la vista de transporte público no se dibujan las carreteras.
  const capasVisibles = useMemo(
    () =>
      tematica === "transporte" ? { ...layers, Carreteras: false } : layers,
    [tematica, layers],
  );
  const relleno = useMemo(
    () =>
      tematica === "estadistica"
        ? rellenoEstadistica(medida, datosMapa.datos)
        : tematica === "electoral"
          ? rellenoElectoral(datosMapa.datos)
          : undefined,
    [tematica, medida, datosMapa.datos],
  );
  const [favoritos, setFavoritos] = useGuardado("panmap-favoritos");
  const [historial, setHistorial] = useGuardado("panmap-historial");
  const ruta = useMemo(
    () => (desde && hasta ? (calcularRuta(desde, hasta) ?? null) : undefined),
    [desde, hasta],
  );
  const verRuta = useCallback(() => {
    if (ruta) ir({ tipo: "area", puntos: ruta.puntos, maxZoom: 6 });
  }, [ruta, ir]);
  useEffect(verRuta, [verRuta]);
  const medirPunto = useCallback(
    (p: XY) => setMedicion((m) => (m ? { ...m, puntos: [...m.puntos, p] } : m)),
    [],
  );
  const abrirMenu = useCallback(
    (punto: XY, pantalla: { x: number; y: number }) =>
      setMenu({ punto, pantalla }),
    [],
  );
  const cerrarMenu = useCallback(() => setMenu(undefined), []);
  useEffect(() => {
    if (!seleccion) return;
    const g = guardadoDe(claveDe(seleccion));
    if (g)
      setHistorial((h) =>
        [g, ...h.filter((x) => x.clave !== g.clave)].slice(0, 10),
      );
  }, [seleccion, setHistorial]);
  const abrirGuardado = (g: Guardado) => {
    const [tipo, ...resto] = g.clave.split(":");
    if (tipo === "region") elegirRegion(resto.join(":"));
    else if (tipo === "lugar") elegirLugar(resto.join(":"), true);
    else elegirEntidad(g.clave);
  };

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
  const [movil, setMovil] = useState(() => window.matchMedia(MOVIL).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOVIL);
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
  const panelAncho = movil || plegado ? 0 : 352;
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
    const par = seleccion && paramDeClave(claveDe(seleccion));
    if (par) q.set(par[0], par[1]);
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
  }, [seleccion]);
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

  const copiarTexto = useCallback(async (texto: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(ok);
    } catch {
      setAviso(texto);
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
  const elegirEntidad = useCallback(
    (clave: string, mover = true) => {
      setSeleccion(seleccionDe(clave));
      setPestana("explorar");
      const v = mover && vistaDe(clave);
      if (v) ir(v);
      setHoja("medio");
    },
    [ir],
  );
  /** Desde el mapa: el id es el de la región de esa capital. */
  const elegirCiudad = useCallback(
    (regionId: string) => {
      const r = regions.find((x) => x.id === regionId);
      if (r) elegirEntidad(`ciudad:${r.capitalId}`);
    },
    [elegirEntidad],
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
    else if (d.tipo === "lugar") elegirLugar(d.id, true);
    else elegirEntidad(r.clave);
  };

  // Escape: primero borra la búsqueda y después la selección.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (medicion) setMedicion(undefined);
      else if (query) setQuery("");
      else if (seleccion) setSeleccion(undefined);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [query, seleccion, medicion]);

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
  const claveSel = seleccion?.tipo === "entidad" ? seleccion.clave : "";
  const [tipoSel, ...restoSel] = claveSel.split(":");
  const valorSel = restoSel.join(":");
  const ciudadSel =
    tipoSel === "ciudad" || tipoSel === "municipio"
      ? cities.find((c) => c.id === valorSel)
      : undefined;
  const distritoSel =
    tipoSel === "distrito"
      ? districts.find(
          (d) =>
            d.regionId === restoSel[0] &&
            d.nombre === restoSel.slice(1).join(":"),
        )
      : undefined;
  const provinciaSel =
    tipoSel === "provincia"
      ? provinces.find((p) => p.id === valorSel)
      : undefined;
  const region =
    seleccion?.tipo === "region"
      ? regions.find((r) => r.id === seleccion.id)
      : lugar
        ? regions.find((r) => r.id === lugar.regionId)
        : ciudadSel
          ? regions.find((r) => r.id === ciudadSel.region)
          : distritoSel
            ? regions.find((r) => r.id === distritoSel.regionId)
            : provinciaSel
              ? regions.find((r) => r.id === provinciaSel.region)
              : undefined;
  const claveActual = seleccion ? claveDe(seleccion) : "";
  const esFavorito = favoritos.some((f) => f.clave === claveActual);
  const destinoActual = claveActual ? extremoDe(claveActual) : undefined;
  const cerrar = (
    <span className="panmap-acciones">
      {destinoActual && (
        <button
          className="panmap-icono-boton"
          onClick={() => {
            setHasta(destinoActual);
            setPestana("rutas");
            setHoja("max");
          }}
          aria-label={`Cómo llegar a ${destinoActual.nombre}`}
          title="Cómo llegar"
        >
          <Ico n="ruta" />
        </button>
      )}
      {claveActual && (
        <button
          className="panmap-icono-boton"
          aria-pressed={esFavorito}
          onClick={() => {
            const g = guardadoDe(claveActual);
            if (!g) return;
            setFavoritos((f) =>
              esFavorito ? f.filter((x) => x.clave !== claveActual) : [g, ...f],
            );
          }}
          aria-label={esFavorito ? "Quitar de favoritos" : "Añadir a favoritos"}
          title={esFavorito ? "Quitar de favoritos" : "Añadir a favoritos"}
        >
          <Ico n="estrella" />
        </button>
      )}
      <button
        className="panmap-icono-boton"
        onClick={() => setSeleccion(undefined)}
        aria-label="Cerrar"
      >
        <Ico n="cerrar" />
      </button>
    </span>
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
          <dd>
            <button
              className="panmap-enlace"
              onClick={() => elegirEntidad(`ciudad:${region.capitalId}`)}
            >
              {region.capital}
            </button>
          </dd>
          <dt>Provincias</dt>
          <dd className="panmap-lista-enlaces">
            {provinces
              .filter((p) => p.region === region.id)
              .map((p) => (
                <button
                  key={p.id}
                  className="panmap-enlace"
                  onClick={() => elegirEntidad(`provincia:${p.id}`)}
                >
                  {p.name} ({p.code})
                </button>
              ))}
          </dd>
          <dt>Municipios</dt>
          <dd className="panmap-lista-enlaces">
            {cities
              .filter((c) => c.region === region.id && !esCapital(c.id))
              .map((c) => (
                <button
                  key={c.id}
                  className="panmap-enlace"
                  onClick={() => elegirEntidad(`municipio:${c.id}`)}
                >
                  {c.name}
                </button>
              ))}
          </dd>
        </dl>
        <div className="panmap-acciones">
          <button
            className="panmap-principal"
            onClick={() => elegirEntidad(`ciudad:${region.capitalId}`)}
          >
            <Ico n="ciudad" /> {region.capital}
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
            <Ico n="explorar" /> Acercar al lugar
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
  } else if (ciudadSel) {
    const capitalDe = regionDeCapital(ciudadSel.id);
    const prov = provinciaDe(ciudadSel.position);
    const suyos = lugaresDe(ciudadSel.id);
    const distritos = capitalDe
      ? districts.filter((d) => d.regionId === capitalDe.id)
      : [];
    tarjeta = (
      <article className="panmap-tarjeta" aria-live="polite">
        <header>
          <i className="panmap-muestra panmap-muestra-icono">
            <Ico n={capitalDe ? "ciudad" : "pueblo"} />
          </i>
          <div>
            <small>
              {ciudadSel.id === "pantopia"
                ? "Capital del Estado"
                : capitalDe
                  ? "Capital regional"
                  : "Municipio"}
            </small>
            <h2>{ciudadSel.name}</h2>
          </div>
          {cerrar}
        </header>
        {capitalDe && <p>{identities[capitalDe.id]?.character}</p>}
        <dl>
          <dt>Región</dt>
          <dd>
            {region && (
              <button
                className="panmap-enlace"
                onClick={() => elegirRegion(region.id)}
              >
                {region.name}
              </button>
            )}
          </dd>
          <dt>Provincia</dt>
          <dd>
            <button
              className="panmap-enlace"
              onClick={() => elegirEntidad(`provincia:${prov.id}`)}
            >
              {prov.name} ({prov.code})
            </button>
          </dd>
          {distritos.length > 0 && (
            <>
              <dt>Distritos</dt>
              <dd className="panmap-lista-enlaces">
                {distritos.map((d) => (
                  <button
                    key={d.nombre}
                    className="panmap-enlace"
                    onClick={() =>
                      elegirEntidad(`distrito:${d.regionId}:${d.nombre}`)
                    }
                  >
                    {d.nombre}
                  </button>
                ))}
              </dd>
            </>
          )}
          {suyos.length > 0 && (
            <>
              <dt>Lugares</dt>
              <dd className="panmap-lista-enlaces">
                {suyos.map((d) => (
                  <button
                    key={d.id}
                    className="panmap-enlace"
                    onClick={() => elegirLugar(d.id, true)}
                  >
                    {d.name}
                  </button>
                ))}
              </dd>
            </>
          )}
        </dl>
        <div className="panmap-acciones">
          <button
            className="panmap-principal"
            onClick={() => {
              const v = vistaDe(claveSel);
              if (v) ir(v);
            }}
          >
            <Ico n="explorar" /> Ver {ciudadSel.name}
          </button>
          <button onClick={copiarEnlace}>
            <Ico n="enlace" /> Copiar enlace
          </button>
        </div>
        {ciudadSel.id === "pantopia" && (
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
  } else if (seleccion?.tipo === "entidad") {
    const volverA = distritoSel
      ? {
          texto: distritoSel.capital,
          ir: () =>
            elegirEntidad(
              `ciudad:${regions.find((x) => x.id === distritoSel.regionId)!.capitalId}`,
            ),
        }
      : region
        ? { texto: region.name, ir: () => elegirRegion(region.id) }
        : undefined;
    let titulo = valorSel;
    let tipoNombre = "";
    let icono: Icono = "region";
    let cuerpo: ReactNode = null;
    if (provinciaSel) {
      titulo = provinciaSel.name;
      tipoNombre = `Provincia · ${provinciaSel.code}`;
      const capital = cities.find((c) => c.id === provinciaSel.capital);
      const muns = cities.filter(
        (c) => provinciaDe(c.position).id === provinciaSel.id,
      );
      cuerpo = (
        <dl>
          <dt>Capital</dt>
          <dd>
            {capital && (
              <button
                className="panmap-enlace"
                onClick={() =>
                  elegirEntidad(
                    `${esCapital(capital.id) ? "ciudad" : "municipio"}:${capital.id}`,
                  )
                }
              >
                {capital.name}
              </button>
            )}
          </dd>
          <dt>Municipios</dt>
          <dd className="panmap-lista-enlaces">
            {muns.map((c) => (
              <button
                key={c.id}
                className="panmap-enlace"
                onClick={() =>
                  elegirEntidad(
                    `${esCapital(c.id) ? "ciudad" : "municipio"}:${c.id}`,
                  )
                }
              >
                {c.name}
              </button>
            ))}
          </dd>
          <dt>Vías provinciales</dt>
          <dd>
            {Array.from(
              new Set(
                network
                  .filter((v) => v.ref.startsWith(`${provinciaSel.code}-`))
                  .map((v) => v.ref),
              ),
            ).join(" · ") || "—"}
          </dd>
        </dl>
      );
    } else if (distritoSel) {
      titulo = distritoSel.nombre;
      tipoNombre = `Distrito de ${distritoSel.capital}`;
      icono = "distrito";
      const cerca = lugaresCerca(distritoSel.position, 1.5);
      cuerpo = (
        <dl>
          <dt>Ciudad</dt>
          <dd>{distritoSel.capital}</dd>
          {cerca.length > 0 && (
            <>
              <dt>Lugares</dt>
              <dd className="panmap-lista-enlaces">
                {cerca.map((d) => (
                  <button
                    key={d.id}
                    className="panmap-enlace"
                    onClick={() => elegirLugar(d.id, true)}
                  >
                    {d.name}
                  </button>
                ))}
              </dd>
            </>
          )}
        </dl>
      );
    } else if (tipoSel === "via") {
      const tramos = tramosDeVia(valorSel);
      const tipoVia = network.find((v) => v.ref === valorSel)?.kind;
      tipoNombre = tipoVia ? roadStyles[tipoVia].name : "Carretera";
      icono = "carretera";
      cuerpo = (
        <dl>
          <dt>Longitud</dt>
          <dd>unos {longitudKm(tramos)} km</dd>
        </dl>
      );
    } else if (tipoSel === "rio") {
      tipoNombre = "Río";
      icono = "rio";
      cuerpo = (
        <dl>
          <dt>Longitud</dt>
          <dd>unos {longitudKm(tramosDeRio(valorSel))} km</dd>
        </dl>
      );
    } else if (tipoSel === "pico") {
      tipoNombre = "Pico";
      icono = "pico";
    } else if (tipoSel === "mar") {
      tipoNombre = "Mar";
      icono = "mar";
    }
    tarjeta = (
      <article className="panmap-tarjeta" aria-live="polite">
        <header>
          <i className="panmap-muestra panmap-muestra-icono">
            <Ico n={icono} />
          </i>
          <div>
            <small>{tipoNombre}</small>
            <h2>{titulo}</h2>
          </div>
          {cerrar}
        </header>
        {cuerpo}
        <div className="panmap-acciones">
          {volverA && (
            <button onClick={volverA.ir}>
              <Ico n="volver" /> {volverA.texto}
            </button>
          )}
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
      <li key="lav">
        <i className="panmap-ley-tren panmap-ley-tren--av" />
        Alta velocidad
      </li>,
    );
  if (layers.Transportes && zoom >= 0.5)
    leyendaItems.push(
      <li key="tren">
        <i className="panmap-ley-tren" />
        Ferrocarril
      </li>,
    );
  if (zoom >= 3)
    leyendaItems.push(
      <li key="puente">
        <i className="panmap-ley-puente" />
        Puente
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

  const listaGuardados = (lista: Guardado[], quitar?: (c: string) => void) => (
    <ul className="panmap-guardados">
      {lista.map((g) => {
        const r = guardadoDe(g.clave);
        return (
          <li key={g.clave}>
            <button onClick={() => abrirGuardado(g)}>
              <strong>{r?.nombre ?? g.nombre}</strong>
              <small>{r?.tipo ?? g.tipo}</small>
            </button>
            {quitar && (
              <button
                className="panmap-icono-boton"
                aria-label={`Quitar ${g.nombre} de favoritos`}
                onClick={() => quitar(g.clave)}
              >
                <Ico n="cerrar" t={14} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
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
      data-plegado={plegado && !movil ? "si" : undefined}
      data-midiendo={medicion ? "si" : undefined}
      data-tematica={tematica !== "ninguna" ? tematica : undefined}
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
          <button
            className="panmap-icono-boton panmap-plegar"
            onClick={() => setPlegado(true)}
            aria-label="Ocultar el panel"
            title="Ocultar el panel"
          >
            <Ico n="volver" />
          </button>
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
              {tarjeta && claveActual && guardadoDe(claveActual) && (
                <EnlaceEnciclopan titulo={guardadoDe(claveActual)!.nombre} />
              )}
              <div
                className="panmap-pestanas"
                role="tablist"
                aria-label="Secciones del panel"
              >
                {(
                  [
                    ["explorar", "Explorar", "explorar"],
                    ["capas", "Capas", "capas"],
                    ["rutas", "Rutas", "ruta"],
                    ["exploracion", "Mis sitios", "estrella"],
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
                  {miDpi?.sesion && (
                    <p className="panmap-dpi">
                      {miDpi.region ? (
                        <>
                          <span>
                            Tu DPI está expedido en{" "}
                            <strong>
                              {regions.find((r) => r.id === miDpi.region)?.name}
                            </strong>
                            .
                          </span>
                          <a href="/cartera">Ver mi DPI</a>
                        </>
                      ) : (
                        <>
                          <span>Todavía no tienes DPI.</span>
                          <a href="/dpi/create">Solicitarlo</a>
                        </>
                      )}
                    </p>
                  )}
                  <ul className="panmap-regiones">
                    {regions.map((r) => (
                      <li
                        key={r.id}
                        data-mia={miDpi?.region === r.id ? "si" : undefined}
                      >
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
                  <PanelTematico
                    tematica={tematica}
                    setTematica={setTematica}
                    medida={medida}
                    setMedida={setMedida}
                    datos={datosMapa.datos}
                    error={datosMapa.error}
                    miRegion={miDpi?.region}
                    onRegion={(id) => elegirRegion(id)}
                    onLinea={(puntos) =>
                      ir({ tipo: "area", puntos, maxZoom: 4 })
                    }
                  />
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
              {pestana === "rutas" && (
                <PanelHerramientas
                  desde={desde}
                  hasta={hasta}
                  ruta={ruta}
                  setDesde={setDesde}
                  setHasta={setHasta}
                  medicion={medicion}
                  setMedicion={setMedicion}
                  onVerRuta={verRuta}
                />
              )}
              {pestana === "exploracion" && (
                <section
                  role="tabpanel"
                  aria-label="Mis sitios"
                  className="panmap-exploracion"
                >
                  <h2>
                    <Ico n="estrella" /> Favoritos
                  </h2>
                  {favoritos.length ? (
                    listaGuardados(favoritos, (c) =>
                      setFavoritos((f) => f.filter((x) => x.clave !== c)),
                    )
                  ) : (
                    <p className="panmap-nota">
                      Pulsa la estrella de cualquier ficha para guardarla aquí.
                    </p>
                  )}
                  {historial.length > 0 && (
                    <>
                      <h2>
                        <Ico n="historial" /> Vistos hace poco
                        <button
                          className="panmap-enlace-texto"
                          onClick={() => setHistorial([])}
                        >
                          Borrar
                        </button>
                      </h2>
                      {listaGuardados(historial)}
                    </>
                  )}
                  <h2>
                    <Ico n="monumento" /> Mi exploración
                  </h2>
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
            tapHold
            maxBounds={[
              [-560, -900],
              [1328, 2052],
            ]}
            maxBoundsViscosity={0.8}
            zoomControl={false}
            attributionControl={false}
          >
            <div className="panmap-fondo" aria-hidden="true" />
            <Camera
              vista={vista}
              reset={reset}
              panel={`${panelAncho}x${panelAlto}`}
            />
            <VistaEnUrl escribir={alMover} />
            <Zoom onZoom={setZoom} />
            <ZoomControl
              position="topright"
              zoomInTitle="Acercar el mapa"
              zoomOutTitle="Alejar el mapa"
            />
            <MapScene
              tone={tone}
              placeVisible={placeVisible}
              found={found}
              layers={capasVisibles}
              roadFilters={roadFilters}
              relleno={relleno}
              mode={mode}
              selected={region?.id}
              selectedPlace={lugar?.id}
              selectedDistrict={distritoSel?.nombre}
              onRegion={medicion ? nada : onRegion}
              onCity={medicion ? nada : elegirCiudad}
              onPlace={medicion ? nada : onPlace}
            />
            {tematica === "transporte" && <CapaTransporte zoom={zoom} />}
            <CapaHerramientas
              ruta={ruta ?? undefined}
              desde={desde}
              hasta={hasta}
              medicion={medicion}
              onMedir={medirPunto}
              onMenu={abrirMenu}
              onCursor={setCursor}
            />
          </MapContainer>
        </MapBoundary>
        {menu && (
          <MenuMapa
            punto={menu.punto}
            pantalla={menu.pantalla}
            onCerrar={cerrarMenu}
            onDesde={() => {
              setDesde(extremoDePunto(menu.punto));
              setPestana("rutas");
              setPlegado(false);
              setHoja("medio");
            }}
            onHasta={() => {
              setHasta(extremoDePunto(menu.punto));
              setPestana("rutas");
              setPlegado(false);
              setHoja("medio");
            }}
            onMedir={() =>
              setMedicion({ tipo: "distancia", puntos: [menu.punto] })
            }
            onCopiar={() =>
              copiarTexto(formatoCoord(menu.punto), "Coordenadas copiadas")
            }
          />
        )}
        {medicion && (
          <div className="panmap-midiendo" role="status">
            {medicion.tipo === "distancia"
              ? "Midiendo distancia: toca el mapa para añadir puntos"
              : "Midiendo superficie: toca el mapa para marcar el contorno"}
            <button onClick={() => setMedicion(undefined)}>Terminar</button>
          </div>
        )}
        {plegado && !movil && (
          <button
            className="panmap-desplegar"
            onClick={() => setPlegado(false)}
            aria-label="Mostrar el panel y el buscador"
          >
            <Ico n="buscar" /> Buscar y explorar
          </button>
        )}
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
            onClick={() =>
              setMedicion((m) =>
                m ? undefined : { tipo: "distancia", puntos: [] },
              )
            }
            aria-pressed={Boolean(medicion)}
            title="Medir distancias"
            aria-label="Medir distancias"
          >
            <Ico n="regla" t={18} />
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
          {cursor && !movil && (
            <span className="panmap-coord" aria-hidden="true">
              {formatoCoord(cursor)}
            </span>
          )}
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
