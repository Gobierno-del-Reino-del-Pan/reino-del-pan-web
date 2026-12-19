// Datos de la fase III de Aiяǝ: banco con IBAN y BuckMe, carnet B, fotos y colores.
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { api, useDatos, type Yo } from "./datos";

export type Persona = { id: string; usuario: string | null; avatar: string | null; nombre?: string | null };
export type Movimiento = {
  id: string; importe: number; concepto: string | null; tipo: "envio" | "solicitud" | "qr" | "iban" | "banco" | "efectivo"; fecha: string;
  /** De dónde sale: BuckMe, CaixaPan, BetPan, ingreso/retirada de efectivo, tienda o el bot de economía. */
  origen?: "buckme" | "caixapan" | "betpan" | "efectivo" | "tienda" | "bot" | "pokemon" | "trabajo" | "robo" | "hacienda" | "hucha" | "partido"; etiqueta?: string; con: Persona | null;
};
export type Banco = {
  saldo: number | null; titular: string | null;
  limites: { envio: number; dia: number; mes: number };
  cuenta: null | {
    iban: string; tarjeta: string; tarjetaCaduca: string; tarjetaActiva: boolean; bloqueadaHasta: string | null; alta: string;
    passkeys: { id: string; nombre: string | null; alta: string; uso: string | null }[];
  };
  usado?: { dia: number; mes: number };
  movimientos?: Movimiento[];
  solicitudes?: {
    recibidas: { id: string; importe: number; concepto: string | null; fecha: string; de: Persona | null }[];
    enviadas: { id: string; importe: number; concepto: string | null; estado: string; fecha: string; a: Persona | null }[];
  };
};
export type Carnet = { numero: string; clase: "B"; expedido: string; caduca: string; puntos?: number; sinPuntos?: boolean };
export type EstadoCarnet = { carnet: Carnet | null; ultimoExamen: { aciertos: number; aprobado: boolean } | null; examen: { preguntas: number; aprobar: number; banco: number } };
export type Fotos = { perfil: string | null; documentos: string | null; firma?: string | null; firmaFecha?: string | null };

export const useBanco = () => useDatos<Banco>("/api/citizen/aire/banco");
export const useCarnet = () => useDatos<EstadoCarnet>("/api/citizen/aire/carnet");
export const useFotos = () => useDatos<Fotos>("/api/citizen/aire/fotos");

/** Foto que se ve en la app: la subida en Aiяǝ o, si no hay, la de Discord. */
export function avatarDe(yo: Yo, fotos: Fotos | null | undefined, destino: "perfil" | "documentos" = "perfil", tam = 256) {
  const propia = destino === "perfil" ? fotos?.perfil : fotos?.documentos;
  if (propia) return propia;
  if (!yo.avatar) return null;
  return yo.avatar.startsWith("http") ? yo.avatar : `https://cdn.discordapp.com/avatars/${yo.id}/${yo.avatar}.png?size=${tam}`;
}

// ── Autorización (PIN o passkey) ──────────────────────────────────────────
export type Firma = { pin: string } | { passkey: { ficha: string; respuesta: unknown } };
export const passkeysDisponibles = () => typeof window !== "undefined" && browserSupportsWebAuthn();

export async function firmarConPasskey(): Promise<Firma> {
  const { opciones, ficha } = await api<{ opciones: Parameters<typeof startAuthentication>[0]["optionsJSON"]; ficha: string }>(
    "/api/citizen/aire/banco/passkey/reto", { method: "POST", body: "{}" });
  const respuesta = await startAuthentication({ optionsJSON: opciones });
  return { passkey: { ficha, respuesta } };
}
export async function darDeAltaPasskey(pin: string, nombre: string) {
  const { opciones, ficha } = await api<{ opciones: Parameters<typeof startRegistration>[0]["optionsJSON"]; ficha: string }>(
    "/api/citizen/aire/banco/passkey/alta", { method: "POST", body: JSON.stringify({ pin }) });
  const respuesta = await startRegistration({ optionsJSON: opciones });
  await api("/api/citizen/aire/banco/passkey", { method: "POST", body: JSON.stringify({ ficha, respuesta, nombre }) });
}
export const nombreDispositivo = () => {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Este dispositivo";
};

// ── Formatos ──────────────────────────────────────────────────────────────
export const formatoIban = (iban: string) => iban.replace(/(.{4})/g, "$1 ").trim();
export const formatoTarjeta = (n: string, ver = false) => ver ? n.replace(/(.{4})/g, "$1 ").trim() : `•••• •••• •••• ${n.slice(-4)}`;
export const caducidadTarjeta = (d: string) => { const f = new Date(d); return `${String(f.getUTCMonth() + 1).padStart(2, "0")}/${String(f.getUTCFullYear()).slice(-2)}`; };
/** Lee una cantidad escrita a mano: "1.500", "1500", "1 500" → 1500. */
export const leerImporte = (t: string) => { const n = Number(String(t).replace(/[.\s]/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.floor(n) : NaN; };

// ── Fotos: recorte cuadrado en el móvil antes de subir ─────────────────────
export async function prepararFoto(archivo: File, lado = 720): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp|heic|heif)$/i.test(archivo.type) && !/\.(jpe?g|png|webp|heic)$/i.test(archivo.name)) throw new Error("Elige una imagen.");
  const bmp = await createImageBitmap(archivo).catch(() => { throw new Error("No se pudo leer la imagen. Prueba con otra (JPG o PNG)."); });
  const corte = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(lado, corte);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, (bmp.width - corte) / 2, (bmp.height - corte) / 2, corte, corte, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error("No se pudo preparar la foto.")), "image/jpeg", .86));
}
export async function subirFoto(foto: Blob, destino: "perfil" | "ambos") {
  const r = await fetch(`/api/citizen/aire/fotos?destino=${destino}`, {
    method: "POST", body: foto, credentials: "same-origin", headers: { "Content-Type": "image/jpeg", "x-app-mode": "standalone" },
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `Error ${r.status}`);
  return j as Fotos;
}

// ── Colores de la app ─────────────────────────────────────────────────────
export type Color = "morado" | "azul" | "verde" | "rosa" | "naranja" | "grafito";
type Paleta = { nombre: string; claro: Record<string, string>; oscuro: Record<string, string> };
const p = (a: string, a2: string, txt: string, b1: string, b2: string, b3: string, oa: string, oa2: string, otxt: string, ob1: string, ob2: string, ob3: string, fondo: string, ofondo: string): Paleta["claro"][] => [
  { "--acento": a, "--acento-2": a2, "--acento-txt": txt, "--blob-1": b1, "--blob-2": b2, "--blob-3": b3, "--fondo": fondo },
  { "--acento": oa, "--acento-2": oa2, "--acento-txt": otxt, "--blob-1": ob1, "--blob-2": ob2, "--blob-3": ob3, "--fondo": ofondo },
];
const paleta = (nombre: string, ...v: Parameters<typeof p>): Paleta => { const [claro, oscuro] = p(...v); return { nombre, claro, oscuro }; };
export const PALETAS: Record<Color, Paleta> = {
  morado: paleta("Morado", "#8e4fb3", "#d06a9f", "#7b3aa3", "#d9b8ee", "#f7c3da", "#bfe2f0", "#b77be0", "#ee8bbd", "#d8a8f5", "#4b2466", "#5b1f43", "#123a4a", "#f2eef6", "#0d0a10"),
  azul: paleta("Azul", "#2f6fdb", "#36b3d9", "#1f5bc0", "#bcd3f7", "#bfe7f3", "#d9cdf5", "#6ea2ff", "#5fd0f0", "#a8c6ff", "#1c3466", "#123f52", "#2a2155", "#edf2f9", "#090c12"),
  verde: paleta("Verde", "#1f9467", "#8cc84b", "#137a53", "#bfe8d3", "#dcefbf", "#c3e4ef", "#4fd19c", "#a8e070", "#8fe7c0", "#164a36", "#2f4a16", "#123a4a", "#eef6f1", "#080f0c"),
  rosa: paleta("Rosa", "#d4407f", "#f08a5d", "#b82a66", "#f7c0d8", "#fbd4c1", "#e0c8f3", "#ff79b0", "#ffa47e", "#ffb0d0", "#5d1a3a", "#5a2a16", "#3c1f55", "#f9eef3", "#110a0d"),
  naranja: paleta("Naranja", "#e0781f", "#e8b324", "#b85d0c", "#fad2ad", "#f8e3a6", "#f6c2c2", "#ffa252", "#ffd166", "#ffc28e", "#5c3010", "#5a4410", "#4f1f22", "#faf3ec", "#110c08"),
  grafito: paleta("Grafito", "#4a5568", "#8792a8", "#3b4455", "#d3d8e0", "#e2e5ea", "#cfd6de", "#a5b0c4", "#c8cfdc", "#c5cddb", "#262b33", "#30343c", "#1f262e", "#f1f2f4", "#0b0c0e"),
};
export type EstiloBanco = "lpb" | "ruralpan" | "caixapan";
export const ESTILOS_BANCO: { v: EstiloBanco; t: string; listo: boolean }[] = [
  { v: "lpb", t: "Laboral Panian Bank", listo: true },
  { v: "ruralpan", t: "RuralPan", listo: true },
  { v: "caixapan", t: "CaixaPan", listo: true },
];
/** Aspecto del banco en la app. Solo cambia la imagen: la cuenta, el IBAN y la tarjeta son los mismos. */
export const PIELES: Record<EstiloBanco, { nombre: string; lema: string; logo: string; fondoLogo: string; saldo: string; debito: string; sombra: string; chip: string }> = {
  lpb: {
    nombre: "Laboral Panian Bank", lema: "Tu banco de siempre", logo: "/app/lpb.png", fondoLogo: "#fff",
    saldo: "linear-gradient(135deg,#7a0d5c 0%,#b3127f 55%,#1f9d6b 140%)",
    debito: "linear-gradient(135deg,#2b0a24 0%,#7a0d5c 50%,#1f9d6b 130%)",
    sombra: "rgba(122,13,92,.35)", chip: "linear-gradient(135deg,#f1d98b,#b8913a)",
  },
  ruralpan: {
    nombre: "RuralPan", lema: "Del campo a tu cuenta", logo: "/app/ruralpan.svg", fondoLogo: "transparent",
    saldo: "radial-gradient(120% 90% at 100% 0%,#c99a2e 0%,transparent 55%),linear-gradient(160deg,#173f25 0%,#2a6b3c 60%,#5d8a2f 120%)",
    debito: "radial-gradient(90% 70% at 0% 100%,rgba(240,199,94,.45) 0%,transparent 60%),linear-gradient(150deg,#0f2a19 0%,#1d4d2c 55%,#3f6e24 130%)",
    sombra: "rgba(23,63,37,.4)", chip: "linear-gradient(135deg,#f6e2a6,#c99a2e)",
  },
  caixapan: {
    nombre: "CaixaPan", lema: "La caja de tus panes", logo: "/app/caixapan.svg", fondoLogo: "transparent",
    saldo: "linear-gradient(120deg,rgba(255,255,255,.12) 0 18%,transparent 18% 100%),linear-gradient(140deg,#8a2a12 0%,#d24a1c 58%,#f08a3c 120%)",
    debito: "linear-gradient(120deg,rgba(255,255,255,.1) 0 22%,transparent 22% 100%),linear-gradient(145deg,#2a1009 0%,#8a2a12 55%,#e2582a 130%)",
    sombra: "rgba(138,42,18,.38)", chip: "linear-gradient(135deg,#fde2c4,#c8834a)",
  },
};
export const pielDe = (v: string | undefined) => PIELES[(v as EstiloBanco)] ?? PIELES.lpb;
export function aplicarColor(color: Color, oscuro: boolean) {
  const vars = (PALETAS[color] ?? PALETAS.morado)[oscuro ? "oscuro" : "claro"];
  const raiz = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) raiz.setProperty(k, v);
  return vars["--fondo"];
}
