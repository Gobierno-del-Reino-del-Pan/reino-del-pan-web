import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, useMapEvents, ZoomControl } from "react-leaflet";
import { WORLD, regions } from "./atlasData";

import { cityPlans, cityServices, identities, stadium } from "./atlasCities";
import { roadStyles } from "./atlasRoads";
import { terminals } from "./atlasTransport";
import type { RoadClass } from "./atlasRoads";
import martiniLogo from "./martini-city.png";
import { Camera } from "./mapRuntime";
import { MapScene } from "./MapScene";
import type { Layers } from "./MapScene";
import { MapBoundary } from "./MapBoundary";
import "leaflet/dist/leaflet.css";
import "./TerritorialDivisions.css";

import {
  destinations,
  categories,
  categoryFor,
  allCategories,
  readFound,
  TRACKING_KEY,
} from "./mapPlaces";
import type { MapTone } from "./mapPalette";
function DetailLevel({ onZoom }: { onZoom: (zoom: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  useEffect(() => {
    onZoom(map.getZoom());
  }, [map, onZoom]);
  return null;
}
export default function PanienseAtlas() {
  const [tone, setTone] = useState<MapTone>("night");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [categoryFilters, setCategoryFilters] = useState(() =>
    allCategories(true),
  );
  const [found, setFound] = useState(readFound);
  const [hideFound, setHideFound] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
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
  const layoutRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"auto" | "light" | "dark">("auto");
  const [panel, setPanel] = useState<"explorar" | "capas">("explorar");
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
      if (event.key === "Tab") {
        const nodes = Array.from(
          layoutRef.current?.querySelectorAll<HTMLElement>(
            'button,input,select,summary,a[href],[tabindex="0"]',
          ) ?? [],
        ).filter(
          (el) => el.getClientRects().length && !el.hasAttribute("disabled"),
        );
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    if (!layoutRef.current?.contains(document.activeElement))
      layoutRef.current?.querySelector<HTMLElement>("button")?.focus();
    window.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", escape);
      previousFocus?.focus();
    };
  }, [expanded]);
  const [mode, setMode] = useState<"terreno" | "politico">("politico");
  const [focus, setFocus] = useState<[number, number]>();
  const [cityId, setCityId] = useState<string>();
  const [roadFilters, setRoadFilters] = useState<Record<RoadClass, boolean>>({
    AP: true,
    N: true,
    C: true,
  });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const [reset, setReset] = useState(0);
  const [zoom, setZoom] = useState(-1);
  const [layers, setLayers] = useState<Record<Layers, boolean>>({
    Relieve: true,
    Vegetación: true,
    Carreteras: true,
    Ciudades: true,
    Fronteras: true,
    Agua: true,
    Lugares: true,
    Transportes: true,
  });
  const normalizedQuery = query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const filteredRegions = regions.filter((r) =>
    `${r.name} ${r.capital ?? ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .includes(normalizedQuery),
  );
  const matches = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .includes(normalizedQuery);
  const visibleDestinations = destinations.filter(
    (p) =>
      (!selected || Boolean(normalizedQuery) || p.regionId === selected) &&
      matches(`${p.name} ${p.kind}`) &&
      placeVisible(p.id, p.kind),
  );
  const visit = useCallback((id: string) => {
    const place = destinations.find((p) => p.id === id);
    if (!place) return;
    setCategoryFilters((old) => ({ ...old, [categoryFor(place.kind)]: true }));
    setHideFound(false);
    setSelected(place.regionId);
    setCityId(undefined);
    setFocus(place.position);
    setReset((n) => n + 1);
    setLayers((old) => ({ ...old, Lugares: true, Transportes: true }));
  }, []);
  const selectRegion = useCallback((id: string) => {
    setSelected(id);
    setCityId(undefined);
    setFocus(undefined);
  }, []);
  const selectCity = useCallback((id: string) => {
    setSelected(id);
    setCityId(id);
    setFocus(undefined);
    setReset((n) => n + 1);
  }, []);
  const region = regions.find((r) => r.id === selected);
  return (
    <main
      data-tone={tone}
      data-theme={theme}
      className={`panmap panmap-visor ${sidebarOpen ? "" : "panmap-panel-closed"} ${expanded ? "panmap-expanded" : ""}`}
    >
      <header className="panmap-heading">
        <div>
          <p className="panmap-eyebrow">
            ESTADO PANIENSE · CARTOGRAFÍA NACIONAL
          </p>
          <h1>Mapa Nacional del Estado Paniense</h1>
          <p>Un territorio propio. Islas, ciudades y caminos por explorar.</p>
        </div>
        <button
          onClick={() => {
            setSelected(undefined);
            setCityId(undefined);
            setFocus(undefined);
            setReset((n) => n + 1);
          }}
        >
          Vista nacional ↗
        </button>
        <label className="panmap-theme">
          Apariencia
          <select
            value={theme}
            onChange={(event) =>
              setTheme(event.target.value as "auto" | "light" | "dark")
            }
          >
            <option value="auto">Sistema</option>
            <option value="light">Claro</option>
            <option value="dark">Oscuro</option>
          </select>
        </label>
      </header>
      <section className="panmap-city-index" aria-label="Explorar ciudades">
        {cityPlans.map((city) => (
          <button
            key={city.id}
            aria-pressed={cityId === city.id && !focus}
            onClick={() => {
              setSelected(city.id);
              setCityId(city.id);
              setFocus(undefined);
              setReset((n) => n + 1);
            }}
          >
            <strong>{city.name}</strong>
            <span>{city.districts.length} distritos · Explorar ↗</span>
          </button>
        ))}
      </section>
      <div
        ref={layoutRef}
        className="panmap-layout"
        role={expanded ? "dialog" : undefined}
        aria-modal={expanded ? true : undefined}
        aria-label="Explorador del mapa nacional"
      >
        <aside
          id="panmap-explorer"
          aria-label="Filtros y lugares"
          className="panmap-sidebar"
          data-panel={panel}
        >
          <div className="panmap-tabs" role="group" aria-label="Panel del mapa">
            <button
              aria-pressed={panel === "explorar"}
              onClick={() => setPanel("explorar")}
            >
              Explorar
            </button>
            <button
              aria-pressed={panel === "capas"}
              onClick={() => setPanel("capas")}
            >
              Capas
            </button>
          </div>
          <h2>Mapa interactivo</h2>
          <div className="panmap-progress" aria-live="polite">
            {destinations.filter((p) => found[p.id]).length} /{" "}
            {destinations.length} lugares encontrados
          </div>
          <details className="panmap-categories" open>
            <summary>Categorías de lugares</summary>
            <div className="panmap-filter-actions">
              <button
                onClick={() => {
                  setCategoryFilters(allCategories(true));
                  setLayers((old) => ({
                    ...old,
                    Lugares: true,
                    Transportes: true,
                  }));
                }}
              >
                Mostrar todos
              </button>
              <button onClick={() => setCategoryFilters(allCategories(false))}>
                Ocultar todos
              </button>
            </div>
            {categories.map((category) => (
              <label key={category.id}>
                <input
                  type="checkbox"
                  checked={categoryFilters[category.id]}
                  onChange={() =>
                    setCategoryFilters((old) => ({
                      ...old,
                      [category.id]: !old[category.id],
                    }))
                  }
                />
                <i style={{ color: category.color }} aria-hidden="true">
                  {category.icon}
                </i>
                <span>{category.name}</span>
                <small>
                  {
                    destinations.filter(
                      (p) => categoryFor(p.kind) === category.id,
                    ).length
                  }
                </small>
              </label>
            ))}
            <label className="panmap-hide-found">
              <input
                type="checkbox"
                checked={hideFound}
                onChange={(e) => setHideFound(e.target.checked)}
              />
              Ocultar encontrados
            </label>
            {!storageAvailable && (
              <small role="status">
                Progreso disponible solo durante esta sesión.
              </small>
            )}
          </details>
          <details className="panmap-quick-cities">
            <summary>Ir a una ciudad</summary>
            {cityPlans.map((city) => (
              <button key={city.id} onClick={() => selectCity(city.id)}>
                {city.name} ↗
              </button>
            ))}
          </details>
          <p className="panmap-muted">Selecciona una región para explorarla.</p>
          <label className="panmap-search">
            <span>Buscar en el Estado</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ciudad, aeropuerto, estadio…"
            />
          </label>
          <nav aria-label="Regiones panienses">
            {filteredRegions.map((r) => (
              <button
                key={r.id}
                aria-pressed={selected === r.id}
                onClick={() => {
                  setSelected(r.id);
                  setCityId(undefined);
                  setFocus(undefined);
                }}
              >
                <i style={{ background: r.color }} />
                <span>
                  <strong>{r.name}</strong>
                  <small>{r.capital ?? "Territorio de ultramar"}</small>
                </span>
                <span aria-hidden="true">↗</span>
              </button>
            ))}
          </nav>
          {filteredRegions.length === 0 && visibleDestinations.length === 0 && (
            <p className="panmap-muted" role="status">
              No hay destinos con ese nombre.
            </p>
          )}
          <details
            className="panmap-destinations"
            open={Boolean(selected) || Boolean(normalizedQuery) || undefined}
          >
            <summary>
              Lugares {selected ? "del territorio" : "del Estado"} (
              {visibleDestinations.length})
            </summary>
            {visibleDestinations.map((place) => (
              <div className="panmap-result" key={place.id}>
                <button onClick={() => visit(place.id)}>
                  <strong>{place.name}</strong>
                  <small>{place.kind} ↗</small>
                </button>
                <button
                  className="panmap-found-button"
                  aria-label={`${found[place.id] ? "Desmarcar" : "Marcar encontrado"}: ${place.name}`}
                  aria-pressed={Boolean(found[place.id])}
                  onClick={() => toggleFound(place.id)}
                >
                  {found[place.id] ? "✓" : "○"}
                </button>
              </div>
            ))}
            {visibleDestinations.length === 0 && (
              <p>No hay lugares con este filtro.</p>
            )}
          </details>
          {region?.capital && (
            <div className="panmap-selection">
              <small>SELECCIONADO</small>
              <h3>{region.capital}</h3>
              <p>{identities[region.id]?.character}</p>
              <button
                onClick={() => {
                  setCityId(region.id);
                  setFocus(undefined);
                  setReset((n) => n + 1);
                }}
              >
                Explorar ciudad ↗
              </button>
              <button
                onClick={() => {
                  const airport = terminals.find(
                    (t) => t.regionId === region.id && t.kind === "Aeropuerto",
                  );
                  if (airport) visit(airport.id);
                }}
              >
                Ver aeropuerto ✈
              </button>
            </div>
          )}
          <fieldset>
            <legend>Capas del mapa</legend>
            {(Object.keys(layers) as Layers[]).map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() =>
                    setLayers((old) => ({ ...old, [key]: !old[key] }))
                  }
                />
                {key}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Red viaria</legend>
            {(["AP", "N", "C"] as RoadClass[]).map((kind) => (
              <label key={kind}>
                <input
                  type="checkbox"
                  checked={roadFilters[kind]}
                  onChange={() =>
                    setRoadFilters((old) => ({ ...old, [kind]: !old[kind] }))
                  }
                />
                <b className={`panmap-shield panmap-shield-${kind}`}>{kind}</b>
                {roadStyles[kind].name}
              </label>
            ))}
          </fieldset>
          <div className="panmap-negotiation">
            <strong>Sáhara Occidental</strong>
            <p>
              En negociación. Sin delimitación ni integración en la geografía
              ficticia.
            </p>
          </div>
        </aside>
        <section className="panmap-view" aria-label="Mapa ficticio interactivo">
          <div className="panmap-view-actions">
            <button
              aria-expanded={sidebarOpen}
              aria-controls="panmap-explorer"
              onClick={() => setSidebarOpen((old) => !old)}
            >
              {sidebarOpen ? "Cerrar filtros ☰" : "Filtros y lugares ☰"}
            </button>
            <button
              onClick={() => setExpanded((old) => !old)}
              aria-pressed={expanded}
            >
              {expanded ? "Salir de vista amplia ×" : "Ampliar mapa ⛶"}
            </button>
            <button
              onClick={() => {
                setSelected(undefined);
                setCityId(undefined);
                setFocus(undefined);
                setReset((n) => n + 1);
              }}
            >
              Todo el Estado ↗
            </button>
          </div>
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
              maxZoom={5}
              zoomSnap={0.5}
              zoomDelta={0.5}
              inertiaDeceleration={2400}
              inertiaMaxSpeed={1600}
              wheelDebounceTime={40}
              touchZoom
              keyboard
              maxBounds={[
                [-300, -400],
                [1300, 1900],
              ]}
              maxBoundsViscosity={0.8}
              zoomControl={false}
              attributionControl={false}
            >
              <Camera
                region={region}
                reset={reset}
                cityId={cityId}
                focus={focus}
              />
              <DetailLevel onZoom={setZoom} />
              <ZoomControl position="topright" />
              <MapScene
                tone={tone}
                placeVisible={placeVisible}
                found={found}
                toggleFound={toggleFound}
                layers={layers}
                roadFilters={roadFilters}
                mode={mode}
                selected={selected}
                onRegion={selectRegion}
                onCity={selectCity}
                visit={visit}
              />
            </MapContainer>
          </MapBoundary>
          <div
            className="panmap-modes panmap-style-modes"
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
            className="panmap-daynight"
            role="group"
            aria-label="Iluminación del mapa"
          >
            <button
              aria-pressed={tone === "day"}
              onClick={() => setTone("day")}
            >
              Día
            </button>
            <button
              aria-pressed={tone === "night"}
              onClick={() => setTone("night")}
            >
              Noche
            </button>
          </div>
          <div className="panmap-compass" aria-hidden="true">
            N<br />↑
          </div>
          <div className="panmap-mapnote">
            {focus
              ? "LUGAR SELECCIONADO"
              : cityId
                ? "VISTA URBANA"
                : zoom >= 0.5
                  ? "DETALLE LOCAL"
                  : region
                    ? "VISTA REGIONAL"
                    : "VISTA NACIONAL"}{" "}
            · GEOGRAFÍA FICTICIA
          </div>
        </section>
      </div>
      <div className="panmap-legend" aria-label="Leyenda">
        <span>
          <i className="panmap-key-forest" />
          Bosque
        </span>
        <span>
          <i className="panmap-key-relief" />
          Relieve
        </span>
        <span>
          <i className="panmap-key-water" />
          Agua
        </span>
        <span>
          <i className="panmap-key-road" />
          Carretera
        </span>
        <small>
          Arrastra para explorar · Rueda o +/− para ampliar · Selecciona un
          lugar para acercarte.
        </small>
      </div>
      <section className="panmap-detail" aria-live="polite">
        <p className="panmap-eyebrow">
          {region ? "REGIÓN SELECCIONADA" : "EXPLORAR EL ESTADO"}
        </p>
        <h2>{region?.name ?? "Siete territorios, un mundo propio"}</h2>
        <p>
          {region?.description ??
            "La gran isla reúne Baguette, Pimbo, Croissant y Pretzel. Al este se encuentran Sin Glúten y Pan Plano / Arepa; Atlántida ocupa el suroeste del plano."}
        </p>
        {region?.capital && (
          <p>
            Capital: <strong>{region.capital}</strong>
          </p>
        )}
        {region?.capital && (
          <div className="panmap-city-card">
            <h3>{region.capital}</h3>
            <p>{identities[region.id]?.character}</p>
            <button
              onClick={() => {
                setCityId(region.id);
                setFocus(undefined);
                setReset((n) => n + 1);
              }}
            >
              Entrar en {region.capital} ↗
            </button>
            <p className="panmap-muted">
              Distritos propuestos:{" "}
              {identities[region.id]?.districts.join(" · ")}
            </p>
          </div>
        )}
        {region?.id === "baguette" && (
          <div className="panmap-club-card">
            <img
              onError={(e) => {
                e.currentTarget.hidden = true;
              }}
              src={martiniLogo}
              alt="Escudo del Martini City FC"
            />
            <div>
              <h3>{stadium.name}</h3>
              <p>Martini City FC · Distrito Martini, Pantopía</p>
              <p>Recinto de cubierta envolvente y campo central.</p>
            </div>
          </div>
        )}
        <small>
          Base de diseño provisional · Posiciones y trazados editables · Sin
          escala terrestre
        </small>
      </section>
    </main>
  );
}
