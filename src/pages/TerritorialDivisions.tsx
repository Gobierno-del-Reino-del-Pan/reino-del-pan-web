import { lazy, Suspense, useMemo } from "react";
import { MapBoundary } from "./MapBoundary";
import "./TerritorialDivisions.css";

// El mapa ocupa toda la pantalla: sin cabecera ni pie de la web. El panel lleva
// un enlace para volver al inicio.
function Loader() {
  const Atlas = useMemo(() => lazy(() => import("./PanienseAtlas")), []);
  return (
    <Suspense
      fallback={
        <main className="panmap panmap-cargando" role="status">
          Preparando el mapa nacional…
        </main>
      }
    >
      <Atlas />
    </Suspense>
  );
}
export default function TerritorialDivisions() {
  return (
    <MapBoundary>
      <Loader />
    </MapBoundary>
  );
}
