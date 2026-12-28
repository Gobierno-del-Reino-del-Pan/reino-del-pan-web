import { useEffect, useRef, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { XY } from "./atlasData";
import { regions } from "./atlasData";
import { cityPlans } from "./atlasCities";
import { boundsOf, intersects } from "./mapSpatial";

export function useMapViewport() {
  const map = useMap();
  const snapshot = () => {
    const b = map.getBounds().pad(0.2);
    return {
      zoom: map.getZoom(),
      box: {
        south: b.getSouth(),
        north: b.getNorth(),
        west: b.getWest(),
        east: b.getEast(),
      },
    };
  };
  const [view, setView] = useState(snapshot);
  useEffect(() => {
    let frame = 0;
    let coverage = map.getBounds().pad(0.2),
      zoom = map.getZoom(),
      zooming = false;
    const startZoom = () => {
      zooming = true;
    };
    const update = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (zooming) return;
          if (zoom === map.getZoom() && coverage.contains(map.getBounds()))
            return;
          coverage = map.getBounds().pad(0.2);
          zoom = map.getZoom();
          setView(snapshot());
        });
    };
    const endZoom = () => {
      zooming = false;
      update();
    };
    map.on("zoomstart", startZoom);
    map.on("zoomend", endZoom);
    map.on("move moveend resize", update);
    setView(snapshot());
    return () => {
      map.off("zoomstart", startZoom);
      map.off("zoomend", endZoom);
      map.off("move moveend resize", update);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [map]);
  return {
    ...view,
    visible: (points: XY[]) => intersects(boundsOf(points), view.box),
  };
}

/** Qué encuadra la cámara. */
export type Vista =
  | { tipo: "nacional" }
  | { tipo: "region"; id: string }
  | { tipo: "ciudad"; id: string }
  | { tipo: "punto"; position: XY; zoom: number }
  | { tipo: "area"; puntos: XY[]; maxZoom: number }
  /** Encuadre exacto (enlaces con z, x e y): el centro del mapa entero. */
  | { tipo: "centro"; position: XY; zoom: number };

/** Hueco que tapan el panel (izquierda en escritorio) o la hoja (abajo en móvil). */
export function margenes(map: L.Map) {
  const raiz = map.getContainer().closest(".panmap") as HTMLElement | null;
  const izq = Number(raiz?.dataset.panelAncho ?? 0);
  const abajo = Number(raiz?.dataset.panelAlto ?? 0);
  return {
    paddingTopLeft: L.point(izq + 24, 24),
    paddingBottomRight: L.point(24 + (izq ? 56 : 0), abajo + 24),
  };
}

/** Encuadra la vista en la parte del mapa que no tapan el panel ni los controles. */
function encuadrar(map: L.Map, vista: Vista, animate: boolean) {
  map.stop();
  const m = margenes(map);
  if (vista.tipo === "centro") {
    map.setView(vista.position as L.LatLngExpression, vista.zoom, {
      animate: false,
    });
    return;
  }
  if (vista.tipo === "punto") {
    const z = vista.zoom;
    const centro = map
      .project(vista.position as L.LatLngExpression, z)
      .subtract(m.paddingTopLeft.subtract(m.paddingBottomRight).divideBy(2));
    map.setView(map.unproject(centro, z), z, { animate });
    return;
  }
  const city =
    vista.tipo === "ciudad"
      ? cityPlans.find((c) => c.id === vista.id)
      : undefined;
  const region =
    vista.tipo === "region"
      ? regions.find((r) => r.id === vista.id)
      : undefined;
  const bounds =
    vista.tipo === "area"
      ? L.latLngBounds(vista.puntos)
      : city
        ? L.latLngBounds(city.footprint)
        : region
          ? L.latLngBounds(region.polygons.flat(2))
          : L.latLngBounds(regions.flatMap((r) => r.polygons.flat(2)));
  const maxZoom = vista.tipo === "area" ? vista.maxZoom : city ? 5 : 2;
  map.fitBounds(bounds, { ...m, maxZoom, animate });
}

export function Camera({
  vista,
  reset,
  panel,
}: {
  vista: Vista;
  reset: number;
  /** Medidas del panel: si cambian, se vuelve a encuadrar. */
  panel: string;
}) {
  const map = useMap();
  // Mientras la persona no mueva el mapa, el encuadre se rehace al cambiar el
  // tamaño de la ventana, la orientación o el panel.
  const tocado = useRef(false);
  const actual = useRef(vista);
  actual.current = vista;
  useEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", "application");
    container.setAttribute(
      "aria-label",
      "Mapa nacional. Flechas para desplazarse; más y menos para acercar o alejar; Tab para recorrer ciudades y lugares.",
    );
    let frame = 0;
    const resize = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          map.invalidateSize({ pan: false, debounceMoveend: true });
          if (!tocado.current) encuadrar(map, actual.current, false);
        });
    };
    const toca = () => {
      tocado.current = true;
    };
    for (const e of ["wheel", "pointerdown", "keydown", "touchstart"])
      container.addEventListener(e, toca, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(resize)
        : undefined;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyMotion = () => {
      map.options.inertia = !motion.matches;
    };
    motion.addEventListener("change", applyMotion);
    applyMotion();
    observer?.observe(container);
    return () => {
      for (const e of ["wheel", "pointerdown", "keydown", "touchstart"])
        container.removeEventListener(e, toca);
      observer?.disconnect();
      motion.removeEventListener("change", applyMotion);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [map]);
  useEffect(() => {
    tocado.current = false;
    const animate =
      reset > 0 &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Espera a que el mapa tenga su tamaño real antes del primer encuadre.
    const f = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      encuadrar(map, actual.current, animate);
    });
    return () => cancelAnimationFrame(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, reset]);
  useEffect(() => {
    if (!tocado.current) encuadrar(map, actual.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);
  return null;
}
