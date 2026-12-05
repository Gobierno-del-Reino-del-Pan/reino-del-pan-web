import { lazy, Suspense, useMemo } from "react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { MapBoundary } from "./MapBoundary";
import "./TerritorialDivisions.css";

// Loaded only when this route mounts. A retry remounts Loader and its lazy resource.
function Loader() {
  const Atlas = useMemo(() => lazy(() => import("./PanienseAtlas")), []);
  return (
    <Suspense
      fallback={
        <main className="panmap panmap-loading" role="status">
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
    <>
      <Header />
      <MapBoundary>
        <Loader />
      </MapBoundary>
      <Footer />
    </>
  );
}
