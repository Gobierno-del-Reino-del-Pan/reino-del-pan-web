import { memo, useEffect, useState } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { urbanIndex } from "./urbanFeatures";
import type { Feature } from "./urbanFeatures";
import { mapPalettes } from "./mapPalette";
import type { MapTone } from "./mapPalette";
import { lodFor } from "./mapSpatial";

/** Leaflet owns gesture transforms. React never reconciles individual buildings.
 * A single Canvas and a keyed layer cache live only for this map instance. */
export const UrbanCanvas = memo(function UrbanCanvas({
  cities,
  roads,
  tone,
}: {
  cities: boolean;
  roads: boolean;
  tone: MapTone;
}) {
  const map = useMap();
  const palette = mapPalettes[tone];
  const styles: Record<Feature["type"], L.PathOptions> = {
    street: {
      color: palette.street,
      weight: 3,
      lineCap: "round",
      lineJoin: "round",
    },
    block: {
      color: palette.block,
      weight: 0,
      fillColor: palette.block,
      fillOpacity: 1,
    },
    building: {
      color: palette.buildingEdge,
      weight: 0.4,
      fillColor: palette.building,
      fillOpacity: 1,
    },
    park: {
      color: palette.park,
      weight: 0,
      fillColor: palette.park,
      fillOpacity: 1,
    },
  };
  const [error, setError] = useState<Error>();
  useEffect(() => {
    const pane = map.getPane("urban-canvas") ?? map.createPane("urban-canvas");
    pane.style.zIndex = "231";
    pane.style.pointerEvents = "none";
    const renderer = L.canvas({ pane: "urban-canvas", padding: 0.3 });
    const group = L.layerGroup().addTo(map);
    const mounted = new Map<string, L.Path>();
    let frame = 0;
    let coverage: L.LatLngBounds | undefined;
    let previousLod = -1;
    let zooming = false;
    const update = () => {
      frame = 0;
      if (zooming) return;
      const viewport = map.getBounds(),
        lod = lodFor(map.getZoom());
      if (coverage?.contains(viewport) && previousLod === lod) return;
      const bounds = viewport.pad(0.3);
      coverage = bounds;
      previousLod = lod;
      const visible = urbanIndex
        .query({
          south: bounds.getSouth(),
          north: bounds.getNorth(),
          west: bounds.getWest(),
          east: bounds.getEast(),
        })
        .filter(
          (f) => f.minLod <= lod && (f.type === "street" ? roads : cities),
        );
      const ids = new Set(visible.map((f) => f.id));
      const changed =
        ids.size !== mounted.size ||
        Array.from(ids).some((id) => !mounted.has(id));
      if (!changed) return;
      for (const [id, path] of Array.from(mounted))
        if (!ids.has(id)) {
          group.removeLayer(path);
          mounted.delete(id);
        }
      // Deterministic stack order even when newly entering a viewport.
      for (const kind of ["block", "building", "park", "street"] as const)
        for (const feature of visible) {
          if (feature.type !== kind) continue;
          let path = mounted.get(feature.id);
          if (!path) {
            const options = {
              ...styles[kind],
              renderer,
              interactive: false,
              smoothFactor: 1,
            };
            path =
              kind === "street"
                ? L.polyline(feature.points, options)
                : L.polygon(feature.points, options);
            group.addLayer(path);
            mounted.set(feature.id, path);
          }
          path.bringToFront();
        }
    };
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          try {
            update();
          } catch (reason) {
            setError(
              reason instanceof Error ? reason : new Error("Fallo de Canvas"),
            );
          }
        });
    };
    const startZoom = () => {
      zooming = true;
    };
    const endZoom = () => {
      zooming = false;
      schedule();
    };
    map.on("zoomstart", startZoom);
    map.on("zoomend", endZoom);
    map.on("move moveend resize", schedule);
    update();
    return () => {
      map.off("move moveend resize", schedule);
      map.off("zoomstart", startZoom);
      map.off("zoomend", endZoom);
      if (frame) cancelAnimationFrame(frame);
      group.clearLayers();
      group.remove();
      renderer.remove();
      mounted.clear();
    };
  }, [map, cities, roads, tone]);
  if (error) throw error;
  return null;
});
