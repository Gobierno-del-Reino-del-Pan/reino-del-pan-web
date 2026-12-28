import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { WORLD } from "./atlasData";
import type { Region, XY } from "./atlasData";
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

export function Camera({
  region,
  cityId,
  focus,
  reset,
}: {
  region?: Region;
  cityId?: string;
  focus?: XY;
  reset: number;
}) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", "region");
    container.setAttribute(
      "aria-label",
      "Mapa nacional. Flechas para desplazarse; más y menos para ampliar.",
    );
    let frame = 0;
    const resize = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          map.invalidateSize({ pan: false, debounceMoveend: true });
        });
    };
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
      observer?.disconnect();
      motion.removeEventListener("change", applyMotion);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [map]);
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const root = map.getContainer().closest(".panmap");
    const left =
      map.getSize().x > 800 && !root?.classList.contains("panmap-panel-closed")
        ? 340
        : 35;
    map.stop();
    if (focus) {
      map.fitBounds(
        L.latLngBounds([
          [focus[0] - 10, focus[1] - 10],
          [focus[0] + 10, focus[1] + 10],
        ]),
        {
          maxZoom: 4,
          paddingTopLeft: [left, 70],
          paddingBottomRight: [35, 80],
          animate: !reduced,
        },
      );
      return;
    }
    const city = cityPlans.find((c) => c.id === cityId);
    const bounds = city
      ? L.latLngBounds(city.footprint)
      : region
        ? L.latLngBounds(region.polygons.flat())
        : L.latLngBounds(regions.flatMap((r) => r.polygons.flat()));
    map.fitBounds(bounds, {
      paddingTopLeft: [left, 70],
      paddingBottomRight: [35, 80],
      maxZoom: city ? 3 : 1,
      animate: !reduced,
    });
  }, [map, region, cityId, focus, reset]);
  return null;
}
