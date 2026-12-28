import { Fragment, memo } from "react";
import L from "leaflet";
import {
  CircleMarker,
  Marker,
  Pane,
  Polygon,
  Polyline,
  Popup,
  Tooltip,
} from "react-leaflet";
import { cities, coastlines, regions } from "./atlasData";
import {
  lakes,
  organicShape,
  pointsOfInterest,
  relief,
  rivers,
  wetlands,
  woodland,
} from "./atlasTerrain";
import { cityPlans, cityServices, identities, stadium } from "./atlasCities";
import { network, roadStyles } from "./atlasRoads";
import type { RoadClass } from "./atlasRoads";
import { terminals, seaRoutes, airportGeometry } from "./atlasTransport";
import { useMapViewport } from "./mapRuntime";
import { UrbanCanvas } from "./UrbanCanvas";
import martiniLogo from "./martini-city.png";
import { harbours, civicCenters } from "./atlasMapDetails";
import { mapPalettes } from "./mapPalette";
import type { MapTone } from "./mapPalette";
export type Layers =
  | "Relieve"
  | "Vegetación"
  | "Carreteras"
  | "Ciudades"
  | "Fronteras"
  | "Agua"
  | "Lugares"
  | "Transportes";
const contours = relief.flatMap((massif, i) =>
  [1, 0.78, 0.56, 0.34].map((scale, level) => ({
    id: `relief-${i}-${level}`,
    level,
    points: organicShape(
      massif.center,
      massif.ry * scale,
      massif.rx * scale,
      i,
    ),
  })),
);
const crest = document.createElement("img");
crest.src = martiniLogo;
crest.alt = "";
crest.onerror = () => {
  crest.onerror = null;
  crest.replaceWith(document.createTextNode("MC"));
};
const stadiumIcon = L.divIcon({
  className: "panmap-stadium-marker",
  html: crest,
  iconSize: [28, 34],
  iconAnchor: [14, 17],
});
const terminalIcons = {
  Puerto: L.divIcon({
    className: "panmap-terminal",
    html: "⚓",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  }),
  Aeropuerto: L.divIcon({
    className: "panmap-terminal",
    html: "✈",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  }),
};
export const MapScene = memo(function MapScene({
  tone,
  placeVisible,
  found,
  toggleFound,
  layers,
  roadFilters,
  mode,
  selected,
  onRegion,
  onCity,
  visit,
}: {
  tone: MapTone;
  placeVisible: (id: string, kind: string) => boolean;
  found: Record<string, boolean>;
  toggleFound: (id: string) => void;
  layers: Record<Layers, boolean>;
  roadFilters: Record<RoadClass, boolean>;
  mode: "terreno" | "politico";
  selected?: string;
  onRegion: (id: string) => void;
  onCity: (id: string) => void;
  visit: (id: string) => void;
}) {
  const { zoom, visible } = useMapViewport();
  const palette = mapPalettes[tone];
  return (
    <>
      <UrbanCanvas
        cities={layers.Ciudades}
        roads={layers.Carreteras}
        tone={tone}
      />
      <Pane name="shelf" style={{ zIndex: 205, pointerEvents: "none" }}>
        {coastlines.filter(visible).map((line, i) => (
          <Polyline
            key={i}
            positions={line}
            interactive={false}
            pathOptions={{ color: palette.shelf, weight: 22, opacity: 0.45 }}
          />
        ))}
      </Pane>
      <Pane name="land" style={{ zIndex: 210 }}>
        {regions
          .filter((r) => visible(r.polygons.flat()))
          .map((r) => (
            <Polygon
              key={r.id}
              positions={r.polygons}
              pathOptions={{
                color: palette.land,
                weight: 0,
                fillColor: palette.land,
                fillOpacity: 1,
              }}
              eventHandlers={{ click: () => onRegion(r.id) }}
            >
              <Tooltip sticky>{r.name}</Tooltip>
            </Polygon>
          ))}
      </Pane>
      <Pane name="coast" style={{ zIndex: 215, pointerEvents: "none" }}>
        {coastlines.filter(visible).map((line, i) => (
          <Polyline
            key={i}
            positions={line}
            interactive={false}
            pathOptions={{
              color: palette.coast,
              weight: zoom >= 1 ? 3 : 1.8,
              opacity: 0.9,
            }}
          />
        ))}
      </Pane>
      <Pane name="terrain" style={{ zIndex: 220, pointerEvents: "none" }}>
        {layers.Vegetación &&
          woodland.filter(visible).map((shape, i) => (
            <Polygon
              key={`forest-${i}`}
              interactive={false}
              positions={shape}
              pathOptions={{
                color: palette.forest,
                weight: 1,
                fillColor: palette.forest,
                fillOpacity: 0.8,
              }}
            />
          ))}
        {layers.Vegetación &&
          wetlands.filter(visible).map((shape, i) => (
            <Polygon
              key={`wetland-${i}`}
              interactive={false}
              positions={shape}
              pathOptions={{
                color: "#5b9390",
                weight: 1,
                dashArray: "3 4",
                fillColor: palette.forest,
                fillOpacity: 0.8,
              }}
            />
          ))}
        {layers.Relieve &&
          contours
            .filter((contour) => visible(contour.points))
            .map(({ id, points, level }) => (
              <Polygon
                key={id}
                interactive={false}
                positions={points}
                pathOptions={{
                  color: palette.relief[Math.max(0, level - 1)],
                  weight: 1,
                  fillColor: palette.relief[level],
                  fillOpacity: 1,
                }}
              />
            ))}
        {layers.Agua &&
          lakes
            .filter((lake) => visible(lake.points))
            .map((lake) => (
              <Polygon
                key={lake.name}
                interactive={false}
                positions={lake.points}
                pathOptions={{
                  color: "#c9dece",
                  weight: 2,
                  fillColor: palette.river,
                  fillOpacity: 1,
                }}
              />
            ))}
        {layers.Agua &&
          rivers
            .filter((river) => visible(river.points))
            .map((river) => (
              <Polyline
                key={river.name}
                interactive={false}
                positions={river.points}
                pathOptions={{
                  color: palette.river,
                  weight: zoom >= 0.5 ? 4 : 2.5,
                  lineCap: "round",
                }}
              />
            ))}
        {layers.Ciudades &&
          cityPlans
            .filter((city) => visible(city.footprint))
            .map((city) => (
              <Polygon
                key={`urban-${city.id}`}
                interactive={false}
                positions={city.footprint}
                pathOptions={{
                  stroke: false,
                  fillColor: palette.urban,
                  fillOpacity: 1,
                }}
              />
            ))}
      </Pane>
      <Pane name="roads" style={{ zIndex: 238, pointerEvents: "none" }}>
        {layers.Carreteras &&
          network
            .filter(
              (road) =>
                roadFilters[road.kind] &&
                zoom >= roadStyles[road.kind].minZoom &&
                visible(road.points),
            )
            .flatMap((road) => [
              <Polyline
                key={`${road.id}-casing`}
                positions={road.points}
                interactive={false}
                pathOptions={{
                  color: palette.roadEdge,
                  weight: roadStyles[road.kind].width + 2,
                }}
              />,
              <Polyline
                key={road.id}
                positions={road.points}
                interactive={false}
                pathOptions={{
                  color: palette.road,
                  weight: roadStyles[road.kind].width,
                }}
              />,
            ])}
      </Pane>

      <Pane
        name="urban-facilities"
        style={{ zIndex: 239, pointerEvents: "none" }}
      >
        {layers.Ciudades &&
          zoom >= 1 &&
          civicCenters
            .filter((center) => visible(center.plaza))
            .map((center) => (
              <Fragment key={center.id}>
                <Polygon
                  positions={center.plaza}
                  interactive={false}
                  pathOptions={{
                    color: palette.street,
                    weight: 2,
                    fillColor: palette.street,
                    fillOpacity: 1,
                  }}
                />
                <Polygon
                  positions={center.garden}
                  interactive={false}
                  pathOptions={{
                    color: palette.park,
                    weight: 0,
                    fillColor: palette.park,
                    fillOpacity: 1,
                  }}
                />
              </Fragment>
            ))}
        {layers.Transportes &&
          zoom >= 0.5 &&
          harbours
            .filter((h) => visible(h.quay))
            .map((h) => (
              <Fragment key={h.id}>
                <Polygon
                  positions={h.quay}
                  interactive={false}
                  pathOptions={{
                    color: palette.buildingEdge,
                    weight: 1,
                    fillColor: palette.building,
                    fillOpacity: 1,
                  }}
                />
                {h.piers.map((line, i) => (
                  <Polyline
                    key={i}
                    positions={line}
                    interactive={false}
                    pathOptions={{
                      color: palette.building,
                      weight: zoom >= 3 ? 5 : 3,
                      lineCap: "butt",
                    }}
                  />
                ))}
                {zoom >= 2 &&
                  h.warehouses.map((shape, i) => (
                    <Polygon
                      key={i}
                      positions={shape}
                      interactive={false}
                      pathOptions={{
                        color: palette.buildingEdge,
                        weight: 0.7,
                        fillColor: palette.building,
                        fillOpacity: 1,
                      }}
                    />
                  ))}
              </Fragment>
            ))}
      </Pane>
      <Pane name="avenues" style={{ zIndex: 239 }}>
        {layers.Carreteras &&
          zoom >= 1 &&
          cityPlans
            .filter((city) => visible(city.footprint))
            .flatMap((city) =>
              city.avenues.map((avenue) => (
                <Polyline
                  key={`${city.id}-${avenue.name}`}
                  positions={avenue.points}
                  pathOptions={{
                    color: palette.road,
                    weight: zoom >= 3 ? 4 : 2,
                  }}
                >
                  <Tooltip sticky>
                    {avenue.name} · {city.name}
                  </Tooltip>
                </Polyline>
              )),
            )}
      </Pane>
      <Pane name="borders" style={{ zIndex: 240, pointerEvents: "none" }}>
        {regions
          .filter((r) => visible(r.polygons.flat()))
          .map((r) => (
            <Polygon
              key={r.id}
              positions={r.polygons}
              interactive={false}
              pathOptions={{
                color:
                  selected === r.id
                    ? "#fff0b7"
                    : mode === "politico"
                      ? "#d6d6bc"
                      : "#435f50",
                weight: selected === r.id ? 2 : 0.8,
                opacity:
                  selected === r.id
                    ? 0.85
                    : layers.Fronteras
                      ? zoom >= 1.5
                        ? 0.18
                        : 0.45
                      : 0,
                dashArray: selected === r.id ? undefined : "4 5",
                fill: false,
              }}
            />
          ))}
      </Pane>
      {layers.Ciudades &&
        cities
          .filter((city) => visible([city.position]))
          .map((city) => (
            <CircleMarker
              key={city.id}
              center={city.position}
              radius={city.id === "baguette" ? 7 : 5}
              pathOptions={{
                color: "#fff7dd",
                weight: 2,
                fillColor: "#152f3a",
                fillOpacity: 1,
              }}
            >
              <Tooltip
                permanent={zoom < 3.5}
                direction="bottom"
                offset={[0, 4]}
                className="panmap-label"
              >
                {city.name}
              </Tooltip>
              <Popup>
                <strong>{city.name}</strong>
                <p>{regions.find((r) => r.id === city.id)?.name}</p>
                <p>{identities[city.id].character}</p>
                <button onClick={() => onCity(city.id)}>Explorar ciudad</button>
              </Popup>
            </CircleMarker>
          ))}
      {layers.Ciudades &&
        zoom < 2 &&
        regions
          .filter((r) => !r.capital && visible([r.center]))
          .map((r) => (
            <CircleMarker
              key={`rotulo-${r.id}`}
              center={r.center}
              radius={1}
              interactive={false}
              pathOptions={{ opacity: 0, fillOpacity: 0 }}
            >
              <Tooltip
                permanent
                direction="bottom"
                offset={[0, 16]}
                className="panmap-label panmap-label-region"
              >
                {r.name}
              </Tooltip>
            </CircleMarker>
          ))}
      {layers.Lugares &&
        zoom >= 2 &&
        cityServices
          .filter(
            (place) =>
              visible([place.position]) && placeVisible(place.id, place.kind),
          )
          .map((place) => (
            <CircleMarker
              key={place.id}
              center={place.position}
              radius={place.kind === "Hospital" ? 5 : 3}
              pathOptions={{
                color: "#f4f7ec",
                weight: 1.5,
                fillColor: place.kind === "Hospital" ? "#c65766" : "#467d9a",
                fillOpacity: 1,
              }}
            >
              <Tooltip>{place.name}</Tooltip>
              <Popup>
                <strong>{place.name}</strong>
                <button
                  aria-pressed={Boolean(found[place.id])}
                  onClick={() => toggleFound(place.id)}
                >
                  {found[place.id] ? "✓ Encontrado" : "Marcar encontrado"}
                </button>
                <p>{place.kind}</p>
                <button onClick={() => visit(place.id)}>Acercar</button>
              </Popup>
            </CircleMarker>
          ))}
      {layers.Lugares &&
        zoom >= 0 &&
        pointsOfInterest
          .filter(
            (poi) =>
              poi.id !== "puerto-pretzel" &&
              visible([poi.position]) &&
              placeVisible(poi.id, poi.kind),
          )
          .map((poi) => (
            <CircleMarker
              key={poi.id}
              center={poi.position}
              radius={4}
              pathOptions={{
                color: "#fff4cf",
                weight: 1.5,
                fillColor: "#856644",
                fillOpacity: 1,
              }}
            >
              <Tooltip direction="right">{poi.name}</Tooltip>
              <Popup>
                <strong>{poi.name}</strong>
                <button
                  aria-pressed={Boolean(found[poi.id])}
                  onClick={() => toggleFound(poi.id)}
                >
                  {found[poi.id] ? "✓ Encontrado" : "Marcar encontrado"}
                </button>
                <p>{poi.kind}</p>
                <button onClick={() => onRegion(poi.regionId)}>
                  Ver región
                </button>
              </Popup>
            </CircleMarker>
          ))}
      {layers.Carreteras &&
        zoom >= 0 &&
        network
          .filter(
            (road) =>
              roadFilters[road.kind] &&
              zoom >= roadStyles[road.kind].minZoom &&
              visible(road.points),
          )
          .map((road) => (
            <CircleMarker
              key={`label-${road.id}`}
              center={road.labelAt}
              radius={3}
              pathOptions={{ opacity: 0, fillOpacity: 0 }}
            >
              <Tooltip
                permanent
                direction="center"
                className={`panmap-road-label panmap-road-label-${road.kind}`}
              >
                {road.id}
              </Tooltip>
              <Popup>
                <strong>
                  {road.id} · {road.name}
                </strong>
                <p>{road.description}</p>
              </Popup>
            </CircleMarker>
          ))}
      {layers.Ciudades &&
        zoom >= 2.5 &&
        zoom <= 4 &&
        cityPlans
          .filter((city) => visible(city.footprint))
          .flatMap((city) =>
            city.districts.map((district) => (
              <CircleMarker
                key={`${city.id}-${district.name}`}
                center={district.position}
                interactive={false}
                radius={0}
                pathOptions={{ opacity: 0 }}
              >
                <Tooltip
                  permanent
                  direction="center"
                  className={`panmap-district-label panmap-district-${zoom >= 3 ? "local" : "overview"}`}
                >
                  {district.name}
                </Tooltip>
              </CircleMarker>
            )),
          )}
      {layers.Lugares &&
        placeVisible("estadio-martini", "Estadio") &&
        visible(stadium.outline) && (
          <Polygon
            positions={stadium.outline}
            pathOptions={{
              color: "#e8eef0",
              weight: 2,
              fillColor: "#8e9ca5",
              fillOpacity: 1,
            }}
          >
            <Tooltip>Estadio Martini City · Martini City FC</Tooltip>
            <Popup>
              <div className="panmap-club">
                <img
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                  src={martiniLogo}
                  alt="Escudo del Martini City FC"
                />
                <strong>{stadium.name}</strong>
                <button
                  aria-pressed={Boolean(found["estadio-martini"])}
                  onClick={() => toggleFound("estadio-martini")}
                >
                  {found["estadio-martini"]
                    ? "✓ Encontrado"
                    : "Marcar encontrado"}
                </button>
                <span>{stadium.club}</span>
              </div>
              <p>{stadium.description}</p>
              <button onClick={() => onCity("baguette")}>
                Ver en Pantopía
              </button>
            </Popup>
          </Polygon>
        )}
      {layers.Lugares &&
        placeVisible("estadio-martini", "Estadio") &&
        visible(stadium.outline) &&
        zoom >= 1 && (
          <>
            <Polygon
              positions={stadium.roof}
              interactive={false}
              pathOptions={{
                color: "#dfe4e5",
                weight: 2,
                fillColor: "#314750",
                fillOpacity: 1,
              }}
            />
            <Polygon
              positions={stadium.pitch}
              interactive={false}
              pathOptions={{
                color: "#f7f9e8",
                weight: 1,
                fillColor: "#457452",
                fillOpacity: 1,
              }}
            />
            <Polyline
              positions={stadium.access}
              interactive={false}
              pathOptions={{ color: "#eee6d3", weight: 3 }}
            />
          </>
        )}
      {layers.Lugares &&
        placeVisible("estadio-martini", "Estadio") &&
        visible(stadium.outline) && (
          <Marker
            position={stadium.position}
            icon={stadiumIcon}
            title="Estadio Martini City FC"
            alt="Estadio Martini City FC"
          >
            <Tooltip>Martini City FC · Estadio</Tooltip>
            <Popup>
              <strong>{stadium.name}</strong>
              <button
                aria-pressed={Boolean(found["estadio-martini"])}
                onClick={() => toggleFound("estadio-martini")}
              >
                {found["estadio-martini"]
                  ? "✓ Encontrado"
                  : "Marcar encontrado"}
              </button>
              <p>Distrito Martini · Pantopía</p>
              <button onClick={() => onCity("baguette")}>
                Explorar Pantopía
              </button>
            </Popup>
          </Marker>
        )}
      {layers.Lugares &&
        placeVisible("estadio-martini", "Estadio") &&
        visible(stadium.outline) &&
        zoom >= 3 && (
          <Polyline
            positions={[
              [445, 377],
              [445, 383],
            ]}
            interactive={false}
            pathOptions={{ color: "#eff2db", weight: 1 }}
          />
        )}
      <Pane name="transport-lines" style={{ zIndex: 245 }}>
        {layers.Transportes &&
          seaRoutes
            .filter((route) => visible(route.points))
            .map((route) => (
              <Polyline
                key={route.id}
                positions={route.points}
                pathOptions={{ color: "#9dd8de", weight: 2, dashArray: "5 8" }}
              >
                <Tooltip sticky>{route.id} · Ruta marítima</Tooltip>
                <Popup>
                  <strong>{route.id} · Conexión marítima</strong>
                  <p>
                    {terminals.find((t) => t.id === route.from)?.name} ↔{" "}
                    {terminals.find((t) => t.id === route.to)?.name}
                  </p>
                </Popup>
              </Polyline>
            ))}
        {layers.Transportes &&
          airportGeometry
            .filter((airport) =>
              visible([
                ...airport.access,
                ...airport.runway,
                ...airport.terminal,
              ]),
            )
            .map((airport) => (
              <Fragment key={airport.id}>
                <Polyline
                  positions={airport.access}
                  interactive={false}
                  pathOptions={{ color: "#b9c5bd", weight: 2 }}
                />
                <Polyline
                  positions={airport.runway}
                  interactive={false}
                  pathOptions={{ color: "#233c43", weight: 8 }}
                />
                <Polyline
                  positions={airport.runway}
                  interactive={false}
                  pathOptions={{
                    color: "#ecedde",
                    weight: 1,
                    dashArray: "4 3",
                  }}
                />
                {zoom >= 1 && (
                  <>
                    <Polygon
                      positions={airport.apron}
                      interactive={false}
                      pathOptions={{
                        color: "#83948d",
                        weight: 1,
                        fillColor: "#aab3a3",
                        fillOpacity: 1,
                      }}
                    />
                    <Polygon
                      positions={airport.terminal}
                      interactive={false}
                      pathOptions={{
                        color: "#496877",
                        weight: 1,
                        fillColor: "#d5dfd9",
                        fillOpacity: 1,
                      }}
                    />
                  </>
                )}
              </Fragment>
            ))}
      </Pane>
      {layers.Transportes &&
        terminals
          .filter(
            (terminal) =>
              visible([terminal.position]) &&
              placeVisible(terminal.id, terminal.kind) &&
              (zoom >= 0 || (terminal.kind === "Aeropuerto" && zoom >= -1.5)),
          )
          .map((terminal) => (
            <Marker
              key={terminal.id}
              position={terminal.position}
              icon={terminalIcons[terminal.kind]}
              title={terminal.name}
              alt={terminal.name}
            >
              <Tooltip>{terminal.name}</Tooltip>
              <Popup>
                <strong>{terminal.name}</strong>
                <button
                  aria-pressed={Boolean(found[terminal.id])}
                  onClick={() => toggleFound(terminal.id)}
                >
                  {found[terminal.id] ? "✓ Encontrado" : "Marcar encontrado"}
                </button>
                <p>{terminal.description}</p>
                <p>
                  <button onClick={() => visit(terminal.id)}>Acercar</button>
                </p>
              </Popup>
            </Marker>
          ))}
    </>
  );
});
