import { Fragment, memo, useEffect, useState } from "react";
import { Pane, Polygon, Polyline, useMap } from "react-leaflet";
import { infraestructuras } from "./atlasData";
import type { MapTone } from "./mapPalette";

/** Colores de cada pieza (día y noche). */
const COLOR: Record<string, [string, string]> = {
  recinto: ["#e4e2d8", "#232a38"],
  pista: ["#5d6169", "#8a8f99"],
  rodaje: ["#8d929a", "#5f6571"],
  plataforma: ["#c3c5c9", "#3b4252"],
  edificio: ["#8f86a6", "#6d6585"],
  aparcamiento: ["#d2cfc6", "#30374a"],
  torre: ["#4b4560", "#b9b0d6"],
  explanada: ["#d6d0c4", "#2b3242"],
  muelle: ["#bdb6a8", "#566070"],
  espigon: ["#86827a", "#8e939c"],
  contenedor0: ["#c0504d", "#a8504d"],
  contenedor1: ["#3d6fb6", "#4f7fc4"],
  contenedor2: ["#d9a03a", "#c8963c"],
};
const ORDEN = [
  "recinto",
  "explanada",
  "aparcamiento",
  "plataforma",
  "rodaje",
  "pista",
  "espigon",
  "muelle",
  "edificio",
  "torre",
  "contenedor0",
  "contenedor1",
  "contenedor2",
];

/** Pistas, terminales, muelles y espigones de aeropuertos y puertos. */
export const Infraestructuras = memo(function Infraestructuras({
  tone,
}: {
  tone: MapTone;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useEffect(() => {
    const f = () => setZoom(map.getZoom());
    map.on("zoomend", f);
    return () => {
      map.off("zoomend", f);
    };
  }, [map]);
  const n = tone === "night" ? 1 : 0;
  return (
    <Pane name="infraestructuras" style={{ zIndex: 395 }}>
      {infraestructuras.map((inf) => {
        const desde =
          inf.tipo === "aeropuerto"
            ? inf.categoria === "aerodromo"
              ? 3
              : 2
            : inf.categoria === "grande"
              ? 2.5
              : 3.25;
        if (zoom < desde) return null;
        const piezas = [...inf.piezas].sort(
          (a, b) => ORDEN.indexOf(a.c) - ORDEN.indexOf(b.c),
        );
        return (
          <Fragment key={inf.id}>
            {inf.acceso.length > 1 && zoom >= 3 && (
              <Polyline
                positions={inf.acceso}
                interactive={false}
                pathOptions={{
                  color: n ? "#59617f" : "#ffffff",
                  weight: zoom >= 4 ? 4 : 2.5,
                  opacity: 0.95,
                }}
              />
            )}
            {piezas.map((p, i) => {
              // los contenedores solo cuando se distinguen
              if (p.c.startsWith("contenedor") && zoom < 4.5) return null;
              if (p.c === "torre" && zoom < 4) return null;
              const [dia, noche] = COLOR[p.c] ?? ["#ccc", "#444"];
              const recinto = p.c === "recinto";
              // pistas y rodajes con un grosor mínimo en pantalla para que se lean de lejos
              const linea =
                p.c === "pista" || p.c === "rodaje" || p.c === "espigon";
              return (
                <Polygon
                  key={i}
                  positions={p.p}
                  interactive={false}
                  pathOptions={{
                    stroke: recinto || linea,
                    color: recinto
                      ? n
                        ? "#3a4256"
                        : "#bdb7a8"
                      : n
                        ? noche
                        : dia,
                    weight: recinto ? 1 : p.c === "pista" ? 2.5 : 1.2,
                    lineJoin: "miter",
                    dashArray: recinto ? "3 3" : undefined,
                    fillColor: n ? noche : dia,
                    fillOpacity: recinto ? 0.85 : 1,
                  }}
                />
              );
            })}
            {inf.tipo === "aeropuerto" &&
              zoom >= 4.5 &&
              inf.piezas
                .filter((p) => p.c === "pista")
                .map((p, i) => {
                  // eje de la pista: del centro de un lado corto al del otro
                  const [a, b, c, d] = p.p;
                  const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]);
                  const l2 = Math.hypot(b[0] - c[0], b[1] - c[1]);
                  const [e1, e2] =
                    l1 < l2
                      ? [
                          [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
                          [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2],
                        ]
                      : [
                          [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2],
                          [(d[0] + a[0]) / 2, (d[1] + a[1]) / 2],
                        ];
                  return (
                    <Polyline
                      key={`eje-${i}`}
                      positions={[
                        e1 as [number, number],
                        e2 as [number, number],
                      ]}
                      interactive={false}
                      pathOptions={{
                        color: "#ffffff",
                        weight: 1,
                        dashArray: "6 6",
                        opacity: 0.9,
                      }}
                    />
                  );
                })}
          </Fragment>
        );
      })}
    </Pane>
  );
});
