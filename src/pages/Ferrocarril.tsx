import L from "leaflet";
import { Fragment, memo } from "react";
import { CircleMarker, Marker, Polyline, Tooltip } from "react-leaflet";
import { bridges, cities, railways, type XY } from "./atlasData";
import { roadStyles, type RoadClass } from "./atlasRoads";

/** Ancho de una vía en pantalla, igual que en MapScene. */
const escala = (zoom: number) =>
  Math.min(1.9, Math.max(0.45, 0.6 + zoom * 0.22));
const nombreCiudad = new Map(cities.map((c) => [c.id, c.name]));

export const RAIL_DESDE = { AV: -0.5, FC: 0.5 } as const;

/** Líneas de tren: alta velocidad y convencional, con túneles y viaductos. */
export const Ferrocarril = memo(function Ferrocarril({
  zoom,
  night,
  visible,
}: {
  zoom: number;
  night: boolean;
  visible: (pts: XY[]) => boolean;
}) {
  const k = escala(zoom);
  return (
    <>
      {railways
        .filter((f) => zoom >= RAIL_DESDE[f.clase])
        .map((f) => {
          const av = f.clase === "AV";
          const w = Math.max(av ? 1.8 : 1.4, (av ? 3 : 2.2) * k);
          const base = night
            ? av
              ? "#c9b8f0"
              : "#9aa3b5"
            : av
              ? "#3a2d55"
              : "#45404c";
          return (
            <Fragment key={f.nombre}>
              {f.tramos
                .filter((t) => visible(t.pts))
                .map((t, i) => {
                  if (t.tipo === "tunel")
                    return (
                      <Polyline
                        key={i}
                        positions={t.pts}
                        interactive={false}
                        pathOptions={{
                          color: base,
                          weight: Math.max(1, w * 0.6),
                          opacity: 0.55,
                          dashArray: "3 5",
                        }}
                      />
                    );
                  return (
                    <Fragment key={i}>
                      {t.tipo === "viaducto" && zoom >= 2 && (
                        // Viaducto: pretil oscuro y tablero claro bajo la vía.
                        <>
                          <Polyline
                            positions={t.pts}
                            interactive={false}
                            pathOptions={{
                              color: night ? "#05070d" : "#2c2620",
                              weight: w + 6,
                              lineCap: "butt",
                            }}
                          />
                          <Polyline
                            positions={t.pts}
                            interactive={false}
                            pathOptions={{
                              color: night ? "#3a4256" : "#f4efe4",
                              weight: w + 3.5,
                              lineCap: "butt",
                            }}
                          />
                        </>
                      )}
                      <Polyline
                        positions={t.pts}
                        pathOptions={{
                          color: base,
                          weight: w,
                          lineCap: "butt",
                        }}
                      >
                        <Tooltip sticky className="panmap-label">
                          {f.nombre}
                          {t.tipo === "viaducto" ? " · viaducto" : ""}
                        </Tooltip>
                      </Polyline>
                      {zoom >= 2.5 && (
                        // Traviesas: el trazo blanco discontinuo clásico del tren.
                        <Polyline
                          positions={t.pts}
                          interactive={false}
                          pathOptions={{
                            color: night ? "#121826" : "#ffffff",
                            weight: Math.max(0.8, w * 0.42),
                            dashArray: av ? "9 7" : "5 5",
                            lineCap: "butt",
                          }}
                        />
                      )}
                    </Fragment>
                  );
                })}
              {zoom >= 2 &&
                f.estaciones
                  .filter((e) => visible([e.position]))
                  .map((e) => (
                    <CircleMarker
                      key={e.ciudad}
                      center={e.position}
                      radius={Math.max(2.5, w * 0.9)}
                      pathOptions={{
                        color: base,
                        weight: 1.5,
                        fillColor: night ? "#121826" : "#ffffff",
                        fillOpacity: 1,
                      }}
                    >
                      <Tooltip className="panmap-label">
                        Estación de {nombreCiudad.get(e.ciudad) ?? e.ciudad} ·{" "}
                        {f.nombre}
                      </Tooltip>
                    </CircleMarker>
                  ))}
            </Fragment>
          );
        })}
    </>
  );
});

/** Puentes: pretiles a ambos lados de la vía donde cruza un río. */
export const Puentes = memo(function Puentes({
  zoom,
  night,
  visible,
  mostrar,
}: {
  zoom: number;
  night: boolean;
  visible: (pts: XY[]) => boolean;
  /** Si la vía o la clase de carretera de ese puente se está dibujando. */
  mostrar: (clase: string) => boolean;
}) {
  if (zoom < 3) return null;
  const k = escala(zoom);
  const color = night ? "#d7dbe6" : "#2c2620";
  return (
    <>
      {bridges
        .filter((b) => mostrar(b.clase) && visible([b.p]))
        .map((b, i) => {
          const via =
            b.clase === "AV"
              ? 3 * k
              : b.clase === "FC"
                ? 2.2 * k
                : (roadStyles[b.clase as RoadClass]?.width ?? 2) * k;
          const rio = Math.min(
            5,
            Math.max(1.6, b.w * 0.45 * (0.7 + zoom * 0.3)),
          );
          const largo = rio + 10;
          const hueco = via + 3;
          const W = largo + 8;
          const H = hueco + 8;
          const y1 = (H - hueco) / 2;
          const y2 = (H + hueco) / 2;
          const x0 = 4;
          const x1 = W - 4;
          // Pretiles con las puntas abiertas hacia fuera, como en los mapas de carreteras.
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="transform:rotate(${-b.ang}deg)"><path d="M${x0 - 3} ${y1 - 3}L${x0} ${y1}H${x1}L${x1 + 3} ${y1 - 3}M${x0 - 3} ${y2 + 3}L${x0} ${y2}H${x1}L${x1 + 3} ${y2 + 3}" fill="none" stroke="${color}" stroke-width="1.4"/></svg>`;
          return (
            <Marker
              key={i}
              position={b.p}
              interactive={false}
              keyboard={false}
              icon={L.divIcon({
                className: "panmap-puente",
                html: svg,
                iconSize: [W, H],
                iconAnchor: [W / 2, H / 2],
              })}
            />
          );
        })}
    </>
  );
});
