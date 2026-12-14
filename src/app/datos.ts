// Datos de la app «Carpeta Paniense».
// Cada llamada guarda su última respuesta buena en este dispositivo (localStorage) para
// abrir la app sin conexión. Todo se borra al cerrar sesión o si la sesión ya no es válida.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export type Rol = { id: string; nombre: string; emoji?: string; imagen?: string | null; categoria?: string; discord_role_id: string };
export type DPI = {
  dpi_number: string; nombre: string; apellidos: string; genero?: string | null;
  fecha_nac?: string | null; region?: string | null; issued_at?: string | null; valid_until?: string | null;
};
export type Yo = {
  id: string; username: string; avatar: string; verificado: boolean; inGuild?: boolean;
  dpi: DPI | null; roles: Rol[]; level?: number; total_xp?: number;
};
export type Resumen = {
  votaciones: { id: string; titulo: string; tipo: string; region: string | null; fecha_fin: string | null; votado: boolean }[];
  dpi: { valido_hasta: string | null; dias: number | null } | null;
  sanciones: { total: number; ultimoAno: number };
  noLeidas: number; tramitesAbiertos: number; push: boolean;
};
export type Progreso = { level: number; xp: number; target: number; remaining: number; total_xp: number; percent: number };
export type Economia = { economy: { cash: number; bank: number } | null; puntos_elo: number | string | null };
export type Tarjeta = {
  numero_tarjeta: string; nombre: string; apellidos: string; region?: string | null;
  emitida_at?: string | null; caduca_at?: string | null; activa: boolean;
};
export type Notificacion = { id: number; tipo: string; titulo: string; cuerpo: string; enlace: string | null; general: boolean; fecha: string; leida: boolean };

const PREFIJO = "cp-app:";

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...options, credentials: "same-origin", cache: "no-store",
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), "x-app-mode": "standalone", ...options?.headers },
  });
  const json = await r.json().catch(() => null);
  if (r.status === 401) { borrarDatosLocales(); avisarSesion(false); }
  if (!r.ok) throw Object.assign(new Error(typeof json?.error === "string" ? json.error : `Error ${r.status}`), { status: r.status });
  return json as T;
}

export function borrarDatosLocales() {
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIJO)).forEach(k => localStorage.removeItem(k)); } catch { /* nada */ }
}

// ── Sesión ─────────────────────────────────────────────────────────────────
let sesion: boolean | null = null;
const oyentesSesion = new Set<() => void>();
function avisarSesion(v: boolean) { sesion = v; oyentesSesion.forEach(f => f()); }
export function useSesion() {
  return useSyncExternalStore(f => { oyentesSesion.add(f); return () => oyentesSesion.delete(f); }, () => sesion);
}

type Guardado<T> = { datos: T; fecha: number };
const leer = <T,>(url: string): Guardado<T> | null => {
  try { return JSON.parse(localStorage.getItem(PREFIJO + url) || "null"); } catch { return null; }
};

/** Pide una URL de la API y recuerda la última respuesta buena para usarla sin conexión. */
export function useDatos<T>(url: string | null, { transformar }: { transformar?: (j: unknown) => T } = {}) {
  const [estado, setEstado] = useState<{ datos: T | null; fecha: number | null; cargando: boolean; error: string | null; sinRed: boolean }>(() => {
    const g = url ? leer<T>(url) : null;
    return { datos: g?.datos ?? null, fecha: g?.fecha ?? null, cargando: !!url, error: null, sinRed: false };
  });
  const [vuelta, setVuelta] = useState(0);
  const recargar = useCallback(() => setVuelta(v => v + 1), []);

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    if (!navigator.onLine) {
      setEstado(e => ({ ...e, cargando: false, sinRed: true }));
      return;
    }
    setEstado(e => ({ ...e, cargando: true }));
    api<unknown>(url).then(j => {
      const datos = transformar ? transformar(j) : j as T;
      const fecha = Date.now();
      try { localStorage.setItem(PREFIJO + url, JSON.stringify({ datos, fecha })); } catch { /* sin espacio */ }
      if (url === "/api/me") avisarSesion(true);
      if (vivo) setEstado({ datos, fecha, cargando: false, error: null, sinRed: false });
    }).catch((e: Error & { status?: number }) => {
      if (!vivo) return;
      if (e.status === 401) { setEstado({ datos: null, fecha: null, cargando: false, error: null, sinRed: false }); return; }
      const g = leer<T>(url);
      setEstado({ datos: g?.datos ?? null, fecha: g?.fecha ?? null, cargando: false, error: e.message, sinRed: !e.status });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, vuelta]);

  useEffect(() => {
    const alVolver = () => recargar();
    const alRefrescar = (e: Event) => { if ((e as CustomEvent<string>).detail === url) recargar(); };
    window.addEventListener("online", alVolver);
    window.addEventListener("aire-refrescar", alRefrescar);
    return () => { window.removeEventListener("online", alVolver); window.removeEventListener("aire-refrescar", alRefrescar); };
  }, [recargar, url]);

  return { ...estado, recargar };
}

/** Vuelve a pedir una URL en todas las pantallas que la estén usando. */
export const refrescar = (url: string) => window.dispatchEvent(new CustomEvent("aire-refrescar", { detail: url }));

export const useYo = () => useDatos<Yo>("/api/me", { transformar: j => (j as { user: Yo }).user });
export const useResumen = () => useDatos<Resumen>("/api/citizen/resumen");
export const useProgreso = () => useDatos<Progreso>("/api/citizen/progress", { transformar: j => (j as { progress: Progreso }).progress });
export const useEconomia = () => useDatos<Economia>("/api/citizen/economy");
export const useTarjeta = () => useDatos<Tarjeta | null>("/api/transporte/tarjeta", { transformar: j => (j as { tarjeta: Tarjeta | null }).tarjeta ?? null });
export const usePerfil = () => useDatos<{ pokemon_favorito: string | null } | null>("/api/citizen/profile", { transformar: j => (j as { profile: { pokemon_favorito: string | null } | null }).profile });
export const useBandeja = () => useDatos<Notificacion[]>("/api/citizen/bandeja", { transformar: j => (j as { notificaciones: Notificacion[] }).notificaciones || [] });

// ── Ajustes del dispositivo ────────────────────────────────────────────────
export type Ajustes = {
  tema: "sistema" | "claro" | "oscuro"; ocultarSaldos: boolean; menosMovimiento: boolean;
  color: "morado" | "azul" | "verde" | "rosa" | "naranja" | "grafito"; estiloBanco: "lpb" | "ruralpan" | "caixapan";
};
const AJ = "cp-ajustes";
const porDefecto: Ajustes = { tema: "sistema", ocultarSaldos: false, menosMovimiento: false, color: "morado", estiloBanco: "lpb" };
let ajustes: Ajustes = (() => { try { return { ...porDefecto, ...JSON.parse(localStorage.getItem(AJ) || "{}") }; } catch { return porDefecto; } })();
const oyentesAj = new Set<() => void>();
export function useAjustes(): [Ajustes, (cambio: Partial<Ajustes>) => void] {
  const a = useSyncExternalStore(f => { oyentesAj.add(f); return () => oyentesAj.delete(f); }, () => ajustes);
  return [a, cambio => {
    ajustes = { ...ajustes, ...cambio };
    try { localStorage.setItem(AJ, JSON.stringify(ajustes)); } catch { /* nada */ }
    oyentesAj.forEach(f => f());
  }];
}

// ── Formatos ───────────────────────────────────────────────────────────────
/** Fechas del DPI: "dd/mm/aaaa" (emisión y validez) o ISO. */
export function aFecha(d?: string | null): Date | null {
  if (!d) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(d).trim());
  const f = m ? new Date(+m[3], +m[2] - 1, +m[1]) : new Date(d);
  return Number.isNaN(f.getTime()) ? null : f;
}
export const fecha = (d?: string | null) => aFecha(d)?.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) ?? "—";
export const fechaCorta = (d?: string | null) => aFecha(d)?.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) ?? "—";
export const vigente = (hasta?: string | null) => { const f = aFecha(hasta); return !f || f > new Date(); };
export const num = (n?: number | null) => Number(n || 0).toLocaleString("es-ES");
export const pd = (n?: number | null) => `${num(n)} Ᵽ`;
export const pb = (v?: number | string | null) => Number(String(v ?? "0").split(",")[0]) || 0;
export const sinPrefijo = (dpi: string) => dpi.replace(/^DPI - /, "");
export const ocultarDpi = (v: string) => { const s = sinPrefijo(v); return s.length < 5 ? "••••" : `${"•".repeat(Math.min(8, s.length - 4))}${s.slice(-4)}`; };
export const hace = (ms: number | null) => {
  if (!ms) return "";
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return "ahora mismo";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
};
export const saludo = () => { const h = new Date().getHours(); return h < 6 ? "Buenas noches" : h < 14 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches"; };
