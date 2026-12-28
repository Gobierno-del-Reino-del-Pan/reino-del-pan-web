import { Fragment, memo } from "react";
import { CircleMarker, Polyline, Tooltip } from "react-leaflet";
import { junctions, type XY } from "./atlasData";

/** Puntos de un ramal en coordenadas locales (u a lo largo de la vía, v transversal, km). */
function ramales(tipo: "trebol" | "diamante"): [number, number][][] {
  if (tipo === "diamante") {
    // cuatro ramales que salen de la vía y bajan a la carretera transversal
    const r: [number, number][][] = [];
    for (const su of [-1, 1])
      for (const sv of [-1, 1])
        r.push([
          [su * 0.55, sv * 0.05],
          [su * 0.3, sv * 0.1],
          [su * 0.12, sv * 0.22],
          [su * 0.04, sv * 0.3],
        ]);
    return r;
  }
  // trébol: cuatro lazos en los cuadrantes y sus ramales exteriores
  const r: [number, number][][] = [];
  for (const su of [-1, 1])
    for (const sv of [-1, 1]) {
      const cx = su * 0.17;
      const cy = sv * 0.17;
      const lazo: [number, number][] = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 1.5 + Math.atan2(-sv, -su) + Math.PI / 4;
        lazo.push([cx + Math.cos(a) * 0.14, cy + Math.sin(a) * 0.14]);
      }
      r.push(lazo);
      r.push([
        [su * 0.6, sv * 0.05],
        [su * 0.35, sv * 0.12],
        [su * 0.12, sv * 0.45],
        [su * 0.05, sv * 0.6],
      ]);
    }
  return r;
}
const FORMAS = { trebol: ramales("trebol"), diamante: ramales("diamante") };

/** Enlaces de las autovías: un punto de lejos y sus ramales de cerca. */
export const Enlaces = memo(function Enlaces({
  zoom,
  night,
  visible,
}: {
  zoom: number;
  night: boolean;
  visible: (pts: XY[]) => boolean;
}) {
  if (zoom < 2.5) return null;
  const borde = night ? "#05070d" : "#3b2f27";
  const ramal = night ? "#9aa6c8" : "#f2f0ea";
  return (
    <>
      {junctions
        .filter((e) => visible([e.p]))
        .map((e, i) => {
          if (zoom < 4)
            return (
              <CircleMarker
                key={i}
                center={e.p}
                radius={zoom >= 3.25 ? 4 : 3}
                pathOptions={{
                  color: "#0d2f86",
                  weight: 1.5,
                  fillColor: "#ffffff",
                  fillOpacity: 1,
                }}
              >
                <Tooltip className="panmap-label">
                  Enlace {e.refs.join(" · ")}
                </Tooltip>
              </CircleMarker>
            );
          const a = (e.ang * Math.PI) / 180;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const [y0, x0] = e.p;
          const mundo = (r: [number, number][]) =>
            r.map(
              ([u, v]) => [y0 + u * sa + v * ca, x0 + u * ca - v * sa] as XY,
            );
          const w = Math.max(1.6, 1.2 + (zoom - 4) * 1.1);
          return (
            <Fragment key={i}>
              {FORMAS[e.tipo].map((r, k) => (
                <Polyline
                  key={`b${k}`}
                  positions={mundo(r)}
                  interactive={false}
                  pathOptions={{
                    color: borde,
                    weight: w + 1.6,
                    opacity: 0.6,
                    lineCap: "round",
                  }}
                />
              ))}
              {FORMAS[e.tipo].map((r, k) => (
                <Polyline
                  key={`r${k}`}
                  positions={mundo(r)}
                  pathOptions={{ color: ramal, weight: w, lineCap: "round" }}
                >
                  <Tooltip sticky className="panmap-label">
                    Enlace {e.refs.join(" · ")}
                  </Tooltip>
                </Polyline>
              ))}
            </Fragment>
          );
        })}
    </>
  );
});
