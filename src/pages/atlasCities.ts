import { cities, datos, regions } from "./atlasData";
import type { XY } from "./atlasData";

export const identities: Record<
  string,
  { inspiration: string; character: string; districts: string[] }
> = {
  baguette: {
    inspiration: "Madrid y Sevilla",
    character:
      "Capital de avenidas radiales, rondas y grandes paseos, con un barrio monumental a orillas del río.",
    districts: ["Centro Real", "Paseo Nacional", "Parque del Buen Horno", "Distrito Martini", "Barrio de la Gavilla"],
  },
  pimbo: {
    inspiration: "Barcelona y Tarragona",
    character:
      "Ensanche de manzanas achaflanadas, una gran diagonal, montaña urbana y un barrio de origen antiguo.",
    districts: ["Ensanche", "La Diagonal", "Barrio Viejo", "Puerto", "Anfiteatro"],
  },
  croissant: {
    inspiration: "Burdeos y Bayona",
    character:
      "Ciudad de piedra clara junto a la ría, con muelles, plazas abiertas al agua y un casco viejo de calles estrechas.",
    districts: ["Los Muelles", "Espejo de Agua", "Santa Hojaldra", "Casco Viejo"],
  },
  pretzel: {
    inspiration: "Liberty City y Salamanca",
    character:
      "Metrópolis de avenidas numeradas, rascacielos y ríos anchos, con un casco antiguo dorado al sur.",
    districts: ["Centro Alto", "Gran Parque Central", "Distrito Financiero", "Plaza Mayor Dorada"],
  },
  "sin-gluten": {
    inspiration: "Sapporo y Tokio",
    character:
      "Retícula ordenada de manzanas, parques lineales y estaciones, con un distrito de jardines y torres al sur.",
    districts: ["Parque Avenida", "Torre del Reloj", "Distrito de los Jardines", "Estación Central del Sur"],
  },
  "pan-plano-arepa": {
    inspiration: "Buenos Aires y Tierra del Fuego",
    character:
      "Damero amplio de avenidas monumentales y diagonales, junto al estuario, con un barrio portuario austral.",
    districts: ["Avenida de la República", "Casa Dorada", "Barrio del Puerto", "Muelle del Fin del Mundo"],
  },
};
/** Capitales con plano urbano detallado (calles reales cargadas bajo demanda). */
export const cityPlans = regions.map((region) => {
  const city = cities.find((c) => c.id === region.capitalId)!;
  const [y, x] = city.position;
  const r = 7;
  return {
    id: region.id,
    cityId: city.id,
    name: city.name,
    position: city.position,
    districts: identities[region.id].districts,
    footprint: [
      [y - r, x - r],
      [y + r, x + r],
    ] as XY[],
  };
});
const martini = datos.lugares.find((l) => l.name === "Estadio Martini City")!;
export const stadium = {
  name: "Estadio Martini City",
  club: "Martini City FC",
  position: [martini.position[0], martini.position[1]] as XY,
};
