/**
 * Herramientas del mapa: rutas, medición de distancias y superficies, coordenadas,
 * menú del mapa (clic derecho o pulsación larga), favoritos e historial.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import L from "leaflet";
import {
  CircleMarker,
  Marker,
  Pane,
  Polygon,
  Polyline,
  Tooltip,
  useMapEvents,
} from "react-leaflet";
import { cities } from "./atlasData";
import type { XY } from "./atlasData";
import { buscar, resultadoDe } from "./mapSearch";
import type { Resultado } from "./mapSearch";
import { provinciaDe, vistaDe } from "./mapEntidades";
import { svg } from "./mapIcons";
import type { Icono } from "./mapIcons";
import {
  calcularRuta,
  formatoKm,
  formatoTiempo,
  longitudKmDe,
  superficieKm2,
} from "./mapRutas";
import type { Extremo, Ruta } from "./mapRutas";

const Ico = ({ n, t = 16 }: { n: Icono; t?: number }) => (
  <span
    className="panmap-ico"
    dangerouslySetInnerHTML={{ __html: svg(n, t) }}
  />
);

export type Medicion = { tipo: "distancia" | "superficie"; puntos: XY[] };

/** «Y 115,2 · X 770,4 km»: coordenadas del plano, en km desde la esquina suroeste. */
export const formatoCoord = (p: XY) =>
  `Y ${p[0].toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} · X ${p[1].toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;

// ——— Extremos de una ruta ———

/** Un resultado del buscador como origen o destino, si tiene un punto concreto. */
export function extremoDe(clave: string): Extremo | undefined {
  const r = resultadoDe(clave);
  const [tipo, ...resto] = clave.split(":");
  const valor = resto.join(":");
  if (tipo === "ciudad" || tipo === "municipio") {
    const c = cities.find((x) => x.id === valor);
    return c && { nombre: c.name, position: c.position, ciudadId: c.id };
  }
  const v = vistaDe(clave);
  if (v?.tipo === "punto" && r)
    return { nombre: r.nombre, position: v.position };
  return undefined;
}
export const extremoDePunto = (p: XY): Extremo => {
  const prov = provinciaDe(p);
  return {
    nombre: prov ? `Punto en ${prov.name}` : "Punto del mapa",
    position: p,
  };
};

// ——— Guardado local (favoritos e historial) ———

export type Guardado = { clave: string; nombre: string; tipo: string };
export function useGuardado(clave: string) {
  const [lista, setLista] = useState<Guardado[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(clave) ?? "[]");
      return Array.isArray(v)
        ? v.filter((x) => x && typeof x.clave === "string")
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(clave, JSON.stringify(lista));
    } catch {
      /* sin almacenamiento: se queda en memoria */
    }
  }, [clave, lista]);
  return [lista, setLista] as const;
}
export const guardadoDe = (clave: string): Guardado | undefined => {
  const r = resultadoDe(clave);
  return r && { clave, nombre: r.nombre, tipo: r.tipo };
};

// ——— Capa del mapa ———

const pin = (letra: string, clase: string) =>
  L.divIcon({
    className: `panmap-pin ${clase}`,
    html: `<span>${letra}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
const PIN_A = pin("A", "panmap-pin-a");
const PIN_B = pin("B", "panmap-pin-b");

export function CapaHerramientas({
  ruta,
  desde,
  hasta,
  medicion,
  onMedir,
  onMenu,
  onCursor,
}: {
  ruta?: Ruta;
  desde?: Extremo;
  hasta?: Extremo;
  medicion?: Medicion;
  onMedir: (p: XY) => void;
  onMenu: (p: XY, pantalla: { x: number; y: number }) => void;
  onCursor: (p: XY | undefined) => void;
}) {
  const marco = useRef(0);
  useMapEvents({
    click(e) {
      if (medicion) onMedir([e.latlng.lat, e.latlng.lng]);
    },
    contextmenu(e) {
      e.originalEvent.preventDefault();
      onMenu([e.latlng.lat, e.latlng.lng], e.containerPoint);
    },
    mousemove(e) {
      cancelAnimationFrame(marco.current);
      marco.current = requestAnimationFrame(() =>
        onCursor([e.latlng.lat, e.latlng.lng]),
      );
    },
    mouseout() {
      onCursor(undefined);
    },
  });
  const puntos = medicion?.puntos ?? [];
  const total =
    medicion?.tipo === "superficie" && puntos.length >= 3
      ? `${formatoKm2(superficieKm2(puntos))} · perímetro ${formatoKm(longitudKmDe([...puntos, puntos[0]]))}`
      : puntos.length >= 2
        ? formatoKm(longitudKmDe(puntos))
        : "";
  return (
    <>
      <Pane name="herramientas" style={{ zIndex: 590 }}>
        {ruta && (
          <>
            <Polyline
              positions={ruta.puntos}
              pathOptions={{
                color: "#073b4c",
                weight: 11,
                opacity: 0.9,
                lineCap: "round",
                lineJoin: "round",
              }}
              interactive={false}
            />
            <Polyline
              positions={ruta.puntos}
              pathOptions={{
                color: "#22d3ee",
                weight: 6,
                opacity: 1,
                lineCap: "round",
                lineJoin: "round",
              }}
              interactive={false}
            />
          </>
        )}
      </Pane>
      <Pane name="herramientas-pines" style={{ zIndex: 640 }}>
        {desde && (
          <Marker position={desde.position} icon={PIN_A} keyboard={false}>
            <Tooltip direction="top" offset={[0, -14]}>
              Desde: {desde.nombre}
            </Tooltip>
          </Marker>
        )}
        {hasta && (
          <Marker position={hasta.position} icon={PIN_B} keyboard={false}>
            <Tooltip direction="top" offset={[0, -14]}>
              Hasta: {hasta.nombre}
            </Tooltip>
          </Marker>
        )}
      </Pane>
      <Pane name="herramientas-medida" style={{ zIndex: 592 }}>
        {medicion && puntos.length >= 2 && medicion.tipo === "distancia" && (
          <Polyline
            positions={puntos}
            pathOptions={{ color: "#c2185b", weight: 3, dashArray: "8 6" }}
            interactive={false}
          />
        )}
        {medicion && puntos.length >= 2 && medicion.tipo === "superficie" && (
          <Polygon
            positions={puntos}
            pathOptions={{
              color: "#c2185b",
              weight: 3,
              dashArray: "8 6",
              fillOpacity: 0.15,
            }}
            interactive={false}
          />
        )}
        {puntos.map((p, i) => (
          <CircleMarker
            key={i}
            center={p}
            radius={5}
            pathOptions={{
              color: "#c2185b",
              weight: 2,
              fillColor: "#fff",
              fillOpacity: 1,
            }}
            interactive={false}
          >
            {i === puntos.length - 1 && total && (
              <Tooltip
                permanent
                direction="right"
                offset={[8, 0]}
                className="panmap-medida"
              >
                {total}
              </Tooltip>
            )}
          </CircleMarker>
        ))}
      </Pane>
    </>
  );
}

export function formatoKm2(km2: number) {
  if (km2 < 1)
    return `${(km2 * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} ha`;
  return `${km2.toLocaleString("es-ES", { maximumFractionDigits: km2 < 100 ? 1 : 0 })} km²`;
}

// ——— Menú del mapa ———

export function MenuMapa({
  punto,
  pantalla,
  onCerrar,
  onDesde,
  onHasta,
  onMedir,
  onCopiar,
}: {
  punto: XY;
  pantalla: { x: number; y: number };
  onCerrar: () => void;
  onDesde: () => void;
  onHasta: () => void;
  onMedir: () => void;
  onCopiar: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    const fuera = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onCerrar();
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("pointerdown", fuera, true);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("pointerdown", fuera, true);
    };
  }, [onCerrar]);
  const prov = provinciaDe(punto);
  const opcion = (icono: Icono, texto: string, f: () => void) => (
    <button
      role="menuitem"
      onClick={() => {
        f();
        onCerrar();
      }}
    >
      <Ico n={icono} t={15} /> {texto}
    </button>
  );
  return (
    <div
      ref={ref}
      className="panmap-menu"
      role="menu"
      aria-label="Opciones de este punto"
      style={{ left: pantalla.x, top: pantalla.y }}
    >
      <p>
        <strong>{formatoCoord(punto)}</strong>
        {prov && <small>Provincia de {prov.name}</small>}
      </p>
      {opcion("ruta", "Ruta desde aquí", onDesde)}
      {opcion("ubicacion", "Ruta hasta aquí", onHasta)}
      {opcion("regla", "Medir desde aquí", onMedir)}
      {opcion("copiar", "Copiar coordenadas", onCopiar)}
    </div>
  );
}

// ——— Panel: campo de origen o destino ———

function CampoLugar({
  etiqueta,
  valor,
  onElegir,
}: {
  etiqueta: string;
  valor?: Extremo;
  onElegir: (e: Extremo | undefined) => void;
}) {
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState(false);
  const [activo, setActivo] = useState(0);
  const id = useId();
  const opciones = useMemo(
    () =>
      buscar(texto, 40)
        .map((r) => ({ r, e: extremoDe(r.clave) }))
        .filter((x): x is { r: Resultado; e: Extremo } => Boolean(x.e))
        .slice(0, 8),
    [texto],
  );
  const elegir = (e: Extremo) => {
    onElegir(e);
    setTexto("");
    setEditando(false);
    // En el móvil se cierra el teclado para ver la ruta.
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const abierto = editando && texto.trim().length > 0;
  return (
    <div className="panmap-campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        type="search"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={`${id}-l`}
        aria-activedescendant={
          abierto && opciones.length ? `${id}-${activo}` : undefined
        }
        autoComplete="off"
        placeholder="Ciudad, municipio o lugar"
        value={editando ? texto : (valor?.nombre ?? "")}
        onFocus={() => {
          setEditando(true);
          setTexto("");
        }}
        onBlur={() => window.setTimeout(() => setEditando(false), 150)}
        onChange={(e) => {
          setTexto(e.target.value);
          setActivo(0);
          if (!e.target.value) onElegir(undefined);
        }}
        onKeyDown={(e) => {
          if (!opciones.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActivo((a) => Math.min(opciones.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActivo((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            elegir(opciones[activo].e);
          }
        }}
      />
      {abierto && (
        <ul
          id={`${id}-l`}
          role="listbox"
          className="panmap-resultados panmap-sugerencias"
        >
          {opciones.length === 0 && (
            <li className="panmap-nota">Sin resultados</li>
          )}
          {opciones.map(({ r, e }, i) => (
            <li
              key={r.clave}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === activo}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => elegir(e)}
            >
              <i
                style={
                  r.color ? { background: r.color, color: "#fff" } : undefined
                }
              >
                <Ico n={r.icono} t={14} />
              </i>
              <span>
                <strong>{r.nombre}</strong>
                <small>{r.tipo}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const nombreVia = (via: string) => (via === "urbano" ? "Por la ciudad" : via);

// ——— Panel: pestaña Herramientas ———

export function PanelHerramientas({
  desde,
  hasta,
  ruta,
  setDesde,
  setHasta,
  medicion,
  setMedicion,
  onVerRuta,
}: {
  desde?: Extremo;
  hasta?: Extremo;
  ruta?: Ruta | null;
  setDesde: (e: Extremo | undefined) => void;
  setHasta: (e: Extremo | undefined) => void;
  medicion?: Medicion;
  setMedicion: (m: Medicion | undefined) => void;
  onVerRuta: () => void;
}) {
  const puntos = medicion?.puntos ?? [];
  let resultadoMedida: ReactNode = "Toca el mapa para añadir puntos.";
  if (medicion?.tipo === "distancia" && puntos.length >= 2)
    resultadoMedida = <strong>{formatoKm(longitudKmDe(puntos))}</strong>;
  if (medicion?.tipo === "superficie" && puntos.length >= 3)
    resultadoMedida = (
      <>
        <strong>{formatoKm2(superficieKm2(puntos))}</strong> · perímetro{" "}
        {formatoKm(longitudKmDe([...puntos, puntos[0]]))}
      </>
    );
  return (
    <section
      role="tabpanel"
      aria-label="Herramientas"
      className="panmap-herramientas"
    >
      <h2>
        <Ico n="ruta" /> Cómo llegar
      </h2>
      <div className="panmap-ruta-campos">
        <CampoLugar etiqueta="Desde" valor={desde} onElegir={setDesde} />
        <CampoLugar etiqueta="Hasta" valor={hasta} onElegir={setHasta} />
        <button
          className="panmap-icono-boton panmap-intercambiar"
          aria-label="Intercambiar origen y destino"
          title="Intercambiar origen y destino"
          onClick={() => {
            setDesde(hasta);
            setHasta(desde);
          }}
          disabled={!desde && !hasta}
        >
          <Ico n="intercambiar" />
        </button>
      </div>
      {desde && hasta && ruta === null && (
        <p className="panmap-nota" role="status">
          No hay ninguna ruta por carretera ni en ferri entre estos dos puntos.
        </p>
      )}
      {ruta && (
        <div className="panmap-ruta" aria-live="polite">
          <p className="panmap-ruta-resumen">
            <strong>{formatoTiempo(ruta.horas)}</strong>
            <span>{formatoKm(ruta.km)}</span>
            {ruta.ferri && <span className="panmap-etiqueta">Con ferri</span>}
          </p>
          <ol className="panmap-itinerario">
            {ruta.tramos.map((t, i) => (
              <li key={i}>
                <span>{nombreVia(t.via)}</span>
                <small>
                  {formatoKm(t.km)} · {formatoTiempo(t.h)}
                </small>
              </li>
            ))}
          </ol>
          <div className="panmap-botones">
            <button onClick={onVerRuta}>Ver la ruta entera</button>
            <button
              onClick={() => {
                setDesde(undefined);
                setHasta(undefined);
              }}
            >
              Borrar
            </button>
          </div>
          <p className="panmap-nota">
            Tiempos estimados con la velocidad media de cada tipo de vía; los
            ferris incluyen media hora de embarque.
          </p>
        </div>
      )}
      {!desde && !hasta && (
        <p className="panmap-nota">
          También puedes hacer clic derecho (o mantener pulsado) en el mapa y
          elegir «Ruta desde aquí».
        </p>
      )}

      <h2>
        <Ico n="regla" /> Medir
      </h2>
      <div className="panmap-segmento" role="group" aria-label="Qué medir">
        <button
          aria-pressed={medicion?.tipo === "distancia"}
          onClick={() =>
            setMedicion(
              medicion?.tipo === "distancia"
                ? undefined
                : { tipo: "distancia", puntos: [] },
            )
          }
        >
          <Ico n="regla" t={15} /> Distancia
        </button>
        <button
          aria-pressed={medicion?.tipo === "superficie"}
          onClick={() =>
            setMedicion(
              medicion?.tipo === "superficie"
                ? undefined
                : { tipo: "superficie", puntos: [] },
            )
          }
        >
          <Ico n="superficie" t={15} /> Superficie
        </button>
      </div>
      {medicion && (
        <div className="panmap-medicion" aria-live="polite">
          <p>{resultadoMedida}</p>
          <div className="panmap-botones">
            <button
              disabled={!puntos.length}
              onClick={() =>
                setMedicion({ ...medicion, puntos: puntos.slice(0, -1) })
              }
            >
              Deshacer punto
            </button>
            <button onClick={() => setMedicion(undefined)}>Terminar</button>
          </div>
        </div>
      )}
    </section>
  );
}

export { calcularRuta };
