// Aiяǝ · fase V: datos de los documentos nuevos (Entrenador, sanitaria, certificado).
import { useDatos } from "./datos";

export type Entrenador = { numero: string; expedido: string };
export type EstadoEntrenador = { tarjeta: Entrenador | null; ultimoExamen: { aciertos: number; aprobado: boolean } | null; examen: { preguntas: number; aprobar: number; banco: number } };
export type Sanitaria = {
  nss: string; nssFormato: string; cip: string; sistema: "salut" | "sabag" | "sps" | "insalud"; sistemaNombre: string; sistemaLargo: string; logo: string;
  region: string | null; expedida: string; caduca: string; titular: string; dpi: string; nacimiento: string | null;
};
export type Certificado = { id: string; serie: string; huella: string; dispositivo: string | null; emitido: string; caduca: string; revocado: string | null; vigente: boolean };
export type FirmaDoc = { csv: string; nombre: string; bytes: number | null; sha256: string; certificado: string; fecha: string };

export const useEntrenador = () => useDatos<EstadoEntrenador>("/api/citizen/aire/entrenador");
export const useSanitaria = () => useDatos<{ tarjeta: Sanitaria }>("/api/citizen/aire/sanitaria");
export const useCertificados = () => useDatos<{ certificados: Certificado[]; firmas: FirmaDoc[] }>("/api/citizen/aire/certificado");

/** Color de cada sistema de salud (para la tarjeta). */
export const COLOR_SALUD: Record<Sanitaria["sistema"], { tinta: string; fondo: string }> = {
  salut: { tinta: "#2f6fa3", fondo: "linear-gradient(135deg,#ffffff 0%,#eaf3fb 60%,#cfe3f3 100%)" },
  sabag: { tinta: "#04472a", fondo: "linear-gradient(135deg,#ffffff 0%,#eaf6ee 60%,#cde9d6 100%)" },
  sps: { tinta: "#73300f", fondo: "linear-gradient(135deg,#ffffff 0%,#fbf1e4 60%,#f3dcbc 100%)" },
  insalud: { tinta: "#0f7fb8", fondo: "linear-gradient(135deg,#ffffff 0%,#e8f6fd 60%,#c9ebfa 100%)" },
};

// ── Claves del certificado digital: se crean y se quedan en este dispositivo ──
const BD = "aire-certificados", ALMACEN = "claves";
function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
async function op<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, mal) => { const r = f(db.transaction(ALMACEN, modo).objectStore(ALMACEN)); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
}
export const claveGuardada = (id: string) => op<CryptoKey | undefined>("readonly", s => s.get(id) as IDBRequest<CryptoKey | undefined>);
export const guardarClave = (id: string, k: CryptoKey) => op("readwrite", s => s.put(k, id));
export const borrarClave = (id: string) => op("readwrite", s => s.delete(id));

/** Par de claves ECDSA P-256; la privada NO se puede exportar: nunca sale del móvil. */
export async function nuevasClaves() {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", par.publicKey);
  return { privada: par.privateKey, publica: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
const deHex = (h: string) => new Uint8Array(h.match(/../g)!.map(x => parseInt(x, 16)));
export const huellaArchivo = async (f: File) => hex(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
export async function firmarHuella(k: CryptoKey, sha256: string) {
  const s = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, deHex(sha256));
  return btoa(Array.from(new Uint8Array(s), b => String.fromCharCode(b)).join(""));
}
