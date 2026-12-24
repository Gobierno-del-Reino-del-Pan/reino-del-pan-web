// Textos de cada página de error. Viven en compartido/errores.json para que el servidor
// (erroresHtml.js) y las páginas estáticas digan exactamente lo mismo que la web.
import json from "../../../compartido/errores.json";

export type Codigo = 400 | 401 | 403 | 404 | 408 | 429 | 500 | 502 | 503 | 504;

export interface DatosError {
  etiqueta: string;
  titulo: string;
  destacado: string;
  texto: string;
  consejo: string;
  /** "servidor": fallo nuestro (se ofrece reintentar y avisar en Discord). */
  tipo: "cliente" | "sesion" | "servidor";
}

export const ERRORES = json.errores as unknown as Record<Codigo, DatosError>;
export const CODIGOS = Object.keys(ERRORES).map(Number) as Codigo[];
export const esCodigo = (n: number): n is Codigo => n in ERRORES;

// Motivos del inicio de sesión con Discord (server.js → /error/401?motivo=…).
export const MOTIVOS_LOGIN = json.motivosLogin as Record<string, string>;
