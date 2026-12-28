/**
 * Vistas temáticas del mapa (transporte público, estadística, electoral) e
 * integración con el DPI de quien consulta.
 *
 * Las cifras de población (DPI expedidos), precio del m² y elecciones llegan de
 * /api/mapa/datos (solo agregados por región). La región del DPI propio llega de
 * /api/mapa/mi-region. Superficie, municipios, kilómetros de vías y equipamientos se
 * calculan aquí con la cartografía.
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CircleMarker, Pane, Polyline, Tooltip } from "react-leaflet";
import { cities, datos, railways, regions } from "./atlasData";
import type { Ring, XY } from "./atlasData";
import { seaRoutes, terminals } from "./atlasTransport";
import { formatoKm, longitudKmDe, superficieKm2 } from "./mapRutas";

export type Tematica = "ninguna" | "transporte" | "estadistica" | "electoral";

// ——— Datos del servidor ———

export type DatosMapa = {
  regiones: Record<string, { dpis?: number; precioM2?: number | null }>;
  electoral: {
    titulo: string;
    fecha: string | null;
    regiones: Record<
      string,
      { escanos: number; reparto: { siglas: string; escanos: number }[] }
    >;
    totales: { siglas: string; escanos: number }[];
    partidos: Record<string, { color: string; nombre: string }>;
  } | null;
};

export function useDatosMapa(activo: boolean) {
  const [estado, setEstado] = useState<{
    datos?: DatosMapa;
    error?: boolean;
  }>({});
  useEffect(() => {
    if (!activo || estado.datos) return;
    let vivo = true;
    fetch("/api/mapa/datos")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: DatosMapa) => vivo && setEstado({ datos: d }))
      .catch(() => vivo && setEstado({ error: true }));
    return () => {
      vivo = false;
    };
  }, [activo, estado.datos]);
  return estado;
}

/** Región del DPI de quien consulta: undefined mientras carga. */
export function useMiRegion() {
  const [r, setR] = useState<
    { sesion: boolean; region: string | null } | undefined
  >();
  useEffect(() => {
    let vivo = true;
    fetch("/api/mapa/mi-region", { credentials: "same-origin" })
      .then((x) => (x.ok ? x.json() : { sesion: false, region: null }))
      .then((d) => vivo && setR(d))
      .catch(() => vivo && setR({ sesion: false, region: null }));
    return () => {
      vivo = false;
    };
  }, []);
  return r;
}

// ——— Cifras calculadas con la cartografía ———

function dentro(p: XY, anillo: Ring) {
  let c = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [yi, xi] = anillo[i];
    const [yj, xj] = anillo[j];
    if (
      yi > p[0] !== yj > p[0] &&
      p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi
    )
      c = !c;
  }
  return c;
}
const regionDe = (p: XY) =>
  regions.find((r) =>
    r.polygons.some(
      (poly) => dentro(p, poly[0]) && !poly.slice(1).some((h) => dentro(p, h)),
    ),
  )?.id;

export type Cifras = {
  superficie: number;
  municipios: number;
  kmVias: number;
  kmTren: number;
  estaciones: number;
  aeropuertos: number;
  puertos: number;
};
let cifras: Record<string, Cifras> | undefined;
export function cifrasRegionales() {
  if (cifras) return cifras;
  const c: Record<string, Cifras> = {};
  for (const r of regions)
    c[r.id] = {
      superficie: r.polygons.reduce(
        (s, poly) =>
          s +
          superficieKm2(poly[0]) -
          poly.slice(1).reduce((h, a) => h + superficieKm2(a), 0),
        0,
      ),
      municipios: cities.filter((x) => x.region === r.id).length,
      kmVias: 0,
      kmTren: 0,
      estaciones: 0,
      aeropuertos: terminals.filter(
        (t) => t.regionId === r.id && t.kind === "Aeropuerto",
      ).length,
      puertos: terminals.filter(
        (t) => t.regionId === r.id && t.kind === "Puerto",
      ).length,
    };
  // Cada tramo cuenta en la región de su punto medio.
  const sumar = (pts: XY[], campo: "kmVias" | "kmTren") => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const id = regionDe([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      if (id) c[id][campo] += Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  };
  for (const v of datos.carreteras)
    sumar(
      v.pts.map((p) => [p[0], p[1]] as XY),
      "kmVias",
    );
  const vistas = new Set<string>();
  for (const f of railways) {
    for (const t of f.tramos) sumar(t.pts, "kmTren");
    for (const e of f.estaciones) {
      if (vistas.has(e.ciudad)) continue;
      vistas.add(e.ciudad);
      const id = cities.find((x) => x.id === e.ciudad)?.region;
      if (id && c[id]) c[id].estaciones++;
    }
  }
  cifras = c;
  return c;
}

// ——— Colores ———

/** Escala secuencial de un solo tono (de claro a oscuro), en cinco pasos. */
const ESCALA = ["#e6eef7", "#b7cde6", "#7fa7d1", "#4878b4", "#1f4e8c"];
export function colorEscala(v: number, min: number, max: number) {
  if (!(max > min)) return ESCALA[2];
  const t = Math.min(0.9999, Math.max(0, (v - min) / (max - min)));
  return ESCALA[Math.floor(t * ESCALA.length)];
}

export type Medida = "dpis" | "densidad" | "precio" | "superficie";
export const MEDIDAS: Record<
  Medida,
  { nombre: string; formato: (v: number) => string }
> = {
  dpis: {
    nombre: "Ciudadanos con DPI",
    formato: (v) => v.toLocaleString("es-ES"),
  },
  densidad: {
    nombre: "DPI por 1.000 km²",
    formato: (v) => v.toLocaleString("es-ES", { maximumFractionDigits: 1 }),
  },
  precio: {
    nombre: "Precio del m² en la capital",
    formato: (v) => `${v.toLocaleString("es-ES")} Ᵽ`,
  },
  superficie: {
    nombre: "Superficie",
    formato: (v) =>
      `${v.toLocaleString("es-ES", { maximumFractionDigits: 0 })} km²`,
  },
};
export function valorMedida(
  m: Medida,
  id: string,
  d: DatosMapa | undefined,
): number | undefined {
  const c = cifrasRegionales()[id];
  const r = d?.regiones[id];
  if (m === "superficie") return c.superficie;
  if (m === "dpis") return r?.dpis ?? (d ? 0 : undefined);
  if (m === "densidad")
    return r?.dpis !== undefined ? (r.dpis / c.superficie) * 1000 : undefined;
  return r?.precioM2 ?? undefined;
}
export function rellenoEstadistica(m: Medida, d: DatosMapa | undefined) {
  const valores = regions.map((r) => valorMedida(m, r.id, d));
  const nums = valores.filter((v): v is number => v !== undefined);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return Object.fromEntries(
    regions.map((r, i) => [
      r.id,
      valores[i] === undefined ? "#c9c9c9" : colorEscala(valores[i]!, min, max),
    ]),
  );
}
export function rellenoElectoral(d: DatosMapa | undefined) {
  const e = d?.electoral;
  return Object.fromEntries(
    regions.map((r) => {
      const g = e?.regiones[r.id]?.reparto[0];
      return [r.id, (g && e?.partidos[g.siglas]?.color) || "#c9c9c9"];
    }),
  );
}

// ——— Capa: transporte público ———

/** Un color por línea, como en un plano de metro. */
const COLOR_LINEA = [
  "#d62828",
  "#7b2cbf",
  "#0077b6",
  "#2a9d8f",
  "#e76f51",
  "#f4a100",
  "#6a994e",
  "#bc4749",
  "#3d5a80",
  "#9c6644",
];
export const colorDeLinea = (i: number) => COLOR_LINEA[i % COLOR_LINEA.length];
const nombreCiudad = new Map(cities.map((c) => [c.id, c.name]));

export function CapaTransporte({ zoom }: { zoom: number }) {
  const k = Math.min(1.6, Math.max(0.7, 0.8 + zoom * 0.15));
  const estaciones = useMemo(() => {
    const m = new Map<string, { position: XY; lineas: number }>();
    for (const f of railways)
      for (const e of f.estaciones) {
        const v = m.get(e.ciudad);
        m.set(e.ciudad, { position: e.position, lineas: (v?.lineas ?? 0) + 1 });
      }
    return Array.from(m.entries());
  }, []);
  return (
    <Pane name="tematica-transporte" style={{ zIndex: 420 }}>
      {seaRoutes.map((r) => (
        <Polyline
          key={r.name}
          positions={r.points}
          interactive={false}
          pathOptions={{
            color: "#0a6c8f",
            weight: 3 * k,
            dashArray: "2 8",
            lineCap: "round",
          }}
        />
      ))}
      {railways.map((f, i) => (
        <Fragment key={f.nombre}>
          {f.tramos.map((t, j) => (
            <Polyline
              key={j}
              positions={t.pts}
              pathOptions={{
                color: colorDeLinea(i),
                weight: (f.clase === "AV" ? 7 : 5) * k,
                opacity: t.tipo === "tunel" ? 0.6 : 1,
                lineCap: "round",
                lineJoin: "round",
              }}
            >
              <Tooltip sticky>{f.nombre}</Tooltip>
            </Polyline>
          ))}
        </Fragment>
      ))}
      {estaciones.map(([id, e]) => (
        <CircleMarker
          key={id}
          center={e.position}
          radius={(e.lineas > 1 ? 7 : 5) * k}
          pathOptions={{
            color: "#1d1a22",
            weight: 2.5,
            fillColor: "#fff",
            fillOpacity: 1,
          }}
        >
          <Tooltip
            direction="top"
            offset={[0, -6]}
            permanent={zoom >= 1}
            className="panmap-estacion"
          >
            {nombreCiudad.get(id) ?? id}
          </Tooltip>
        </CircleMarker>
      ))}
    </Pane>
  );
}

// ——— Panel ———

const nombreRegion = (id: string) =>
  regions.find((r) => r.id === id)?.name ?? id;

export function PanelTematico({
  tematica,
  setTematica,
  medida,
  setMedida,
  datos: d,
  error,
  miRegion,
  onRegion,
  onLinea,
}: {
  tematica: Tematica;
  setTematica: (t: Tematica) => void;
  medida: Medida;
  setMedida: (m: Medida) => void;
  datos?: DatosMapa;
  error?: boolean;
  miRegion?: string | null;
  onRegion: (id: string) => void;
  onLinea: (pts: XY[]) => void;
}) {
  const c = cifrasRegionales();
  let cuerpo: ReactNode = null;
  const cargando =
    (tematica === "estadistica" || tematica === "electoral") && !d && !error;
  if (error && tematica !== "transporte" && tematica !== "ninguna")
    cuerpo = (
      <p className="panmap-nota" role="status">
        No se han podido cargar los datos. Se muestran las cifras de la
        cartografía.
      </p>
    );
  if (cargando)
    cuerpo = (
      <p className="panmap-nota" role="status">
        Cargando datos…
      </p>
    );

  if (tematica === "transporte")
    cuerpo = (
      <>
        <ul className="panmap-lineas">
          {railways.map((f, i) => (
            <li key={f.nombre}>
              <button onClick={() => onLinea(f.tramos.flatMap((t) => t.pts))}>
                <i style={{ background: colorDeLinea(i) }} />
                <span>
                  <strong>{f.nombre}</strong>
                  <small>
                    {f.clase === "AV" ? "Alta velocidad" : "Convencional"} ·{" "}
                    {formatoKm(
                      f.tramos.reduce((s, t) => s + longitudKmDe(t.pts), 0),
                    )}{" "}
                    ·{" "}
                    {f.estaciones
                      .map((e) => nombreCiudad.get(e.ciudad) ?? e.ciudad)
                      .join(" – ")}
                  </small>
                </span>
              </button>
            </li>
          ))}
          {seaRoutes.map((r) => (
            <li key={r.name}>
              <button onClick={() => onLinea(r.points)}>
                <i className="panmap-linea-ferri" />
                <span>
                  <strong>{r.name}</strong>
                  <small>Ferri · {formatoKm(longitudKmDe(r.points))}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );

  if (tematica === "estadistica" && !cargando) {
    const valores = regions.map((r) => valorMedida(medida, r.id, d));
    const nums = valores.filter((v): v is number => v !== undefined);
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const totalDpis = regions.reduce(
      (s, r) => s + (d?.regiones[r.id]?.dpis ?? 0),
      0,
    );
    cuerpo = (
      <>
        <label className="panmap-selector">
          <span>Colorear por</span>
          <select
            value={medida}
            onChange={(e) => setMedida(e.target.value as Medida)}
          >
            {(Object.keys(MEDIDAS) as Medida[]).map((m) => (
              <option key={m} value={m}>
                {MEDIDAS[m].nombre}
              </option>
            ))}
          </select>
        </label>
        {nums.length > 0 && (
          <div className="panmap-escala-color" aria-hidden="true">
            {ESCALA.map((col) => (
              <i key={col} style={{ background: col }} />
            ))}
            <small>{MEDIDAS[medida].formato(min)}</small>
            <small>{MEDIDAS[medida].formato(max)}</small>
          </div>
        )}
        <div className="panmap-tabla-envoltorio">
          <table className="panmap-tabla">
            <caption className="panmap-sr">
              Estadística territorial por región
            </caption>
            <thead>
              <tr>
                <th scope="col">Región</th>
                <th scope="col">DPI</th>
                <th scope="col">km²</th>
                <th scope="col">
                  <abbr title="Municipios">Mun.</abbr>
                </th>
                <th scope="col">
                  <abbr title="Precio del metro cuadrado en la capital, en panedas">
                    Ᵽ/m²
                  </abbr>
                </th>
              </tr>
            </thead>
            <tbody>
              {regions.map((r) => (
                <tr key={r.id} data-mia={miRegion === r.id ? "si" : undefined}>
                  <th scope="row">
                    <button onClick={() => onRegion(r.id)}>
                      <i style={{ background: r.color }} />
                      {r.name}
                    </button>
                  </th>
                  <td>
                    {d?.regiones[r.id]?.dpis?.toLocaleString("es-ES") ?? "—"}
                  </td>
                  <td>
                    {Math.round(c[r.id].superficie).toLocaleString("es-ES")}
                  </td>
                  <td>{c[r.id].municipios}</td>
                  <td>
                    {d?.regiones[r.id]?.precioM2?.toLocaleString("es-ES") ??
                      "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            {d && (
              <tfoot>
                <tr>
                  <th scope="row">Estado Paniense</th>
                  <td>{totalDpis.toLocaleString("es-ES")}</td>
                  <td>
                    {Math.round(
                      regions.reduce((s, r) => s + c[r.id].superficie, 0),
                    ).toLocaleString("es-ES")}
                  </td>
                  <td>{cities.length}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="panmap-nota">
          DPI expedidos según el registro del Estado; superficie y municipios,
          de la cartografía. {miRegion ? "Tu región va marcada." : ""}
        </p>
      </>
    );
  }

  if (tematica === "electoral" && !cargando) {
    const e = d?.electoral;
    if (!e)
      cuerpo = cuerpo ?? (
        <p className="panmap-nota">
          Todavía no hay elecciones generales finalizadas en Electa.
        </p>
      );
    else {
      const total = e.totales.reduce((s, x) => s + x.escanos, 0);
      const color = (s: string) => e.partidos[s]?.color || "#9aa0a6";
      cuerpo = (
        <>
          <p className="panmap-electoral-titulo">
            <strong>{e.titulo}</strong>
            {e.fecha && (
              <small>
                {new Date(e.fecha).toLocaleDateString("es-ES", {
                  dateStyle: "long",
                })}
              </small>
            )}
          </p>
          {total > 0 && (
            <div
              className="panmap-barra"
              role="img"
              aria-label={e.totales
                .map((x) => `${x.siglas}: ${x.escanos} escaños`)
                .join(", ")}
            >
              {e.totales.map((x) => (
                <i
                  key={x.siglas}
                  style={{ flex: x.escanos, background: color(x.siglas) }}
                  title={`${x.siglas}: ${x.escanos}`}
                />
              ))}
            </div>
          )}
          <ul className="panmap-partidos">
            {e.totales.map((x) => (
              <li key={x.siglas}>
                <i style={{ background: color(x.siglas) }} />
                <strong>{x.siglas}</strong>
                <span>{e.partidos[x.siglas]?.nombre ?? ""}</span>
                <b>{x.escanos}</b>
              </li>
            ))}
          </ul>
          <h3>Por circunscripción</h3>
          <ul className="panmap-circunscripciones">
            {regions.map((r) => {
              const x = e.regiones[r.id];
              return (
                <li key={r.id} data-mia={miRegion === r.id ? "si" : undefined}>
                  <button onClick={() => onRegion(r.id)}>
                    <strong>{r.name}</strong>
                    <small>
                      {x
                        ? x.reparto.length
                          ? x.reparto
                              .map((p) => `${p.siglas} ${p.escanos}`)
                              .join(" · ") + ` de ${x.escanos}`
                          : `${x.escanos} escaños sin asignar`
                        : "Sin datos"}
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="panmap-nota">
            Resultado publicado por Electa. Cada región se colorea con el
            partido que más escaños obtuvo en ella; en gris, las que no tienen
            escaños asignados.
          </p>
        </>
      );
    }
  }

  return (
    <div className="panmap-tematica">
      <p className="panmap-etiqueta-grupo" id="tematica-titulo">
        Vista temática
      </p>
      <div
        className="panmap-segmento panmap-segmento-4"
        role="group"
        aria-labelledby="tematica-titulo"
      >
        {(
          [
            ["ninguna", "Ninguna"],
            ["transporte", "Transporte"],
            ["estadistica", "Estadística"],
            ["electoral", "Electoral"],
          ] as const
        ).map(([id, nombre]) => (
          <button
            key={id}
            aria-pressed={tematica === id}
            onClick={() => setTematica(id)}
          >
            {nombre}
          </button>
        ))}
      </div>
      {cuerpo}
    </div>
  );
}

export { nombreRegion };

// ——— Enciclopan ———

/** Enlace al artículo de Enciclopan con el nombre de la ficha, o a crearlo. */
export function EnlaceEnciclopan({ titulo }: { titulo: string }) {
  const [r, setR] = useState<
    { articulo: { url: string } | null; crear: string } | undefined
  >();
  useEffect(() => {
    setR(undefined);
    let vivo = true;
    fetch(`/api/mapa/enciclopan?titulo=${encodeURIComponent(titulo)}`)
      .then((x) => (x.ok ? x.json() : undefined))
      .then((d) => vivo && setR(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [titulo]);
  if (!r) return null;
  return (
    <p className="panmap-enciclopan">
      {r.articulo ? (
        <a href={r.articulo.url} target="_blank" rel="noreferrer">
          Leer «{titulo}» en Enciclopan
        </a>
      ) : (
        <>
          Enciclopan aún no tiene un artículo sobre {titulo}.{" "}
          <a href={r.crear} target="_blank" rel="noreferrer">
            Escribirlo
          </a>
        </>
      )}
    </p>
  );
}
