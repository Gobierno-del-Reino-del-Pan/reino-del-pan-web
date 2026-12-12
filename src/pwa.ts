// PWA: registro del service worker, instalación y notificaciones push.
import { useEffect, useState } from "react";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }>; };

let eventoInstalar: EventoInstalar | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach(f => f());

export function registrarPWA() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); eventoInstalar = e as EventoInstalar; avisar(); });
  // Sin conexión, una sección que aún no se había abierto no puede cargarse: mejor la página de aviso que una pantalla en blanco.
  window.addEventListener("vite:preloadError", e => { if (!navigator.onLine) { e.preventDefault(); window.location.replace("/offline.html"); } });
  window.addEventListener("appinstalled", () => { eventoInstalar = null; avisar(); });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(err => console.warn("[PWA]", err));
  });
}

export const esStandalone = () => typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
export const esIOS = () => typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Estado de instalación: "instalada", "disponible" (Android/escritorio), "ios" (manual) o "no". */
export function useInstalacion() {
  const calcular = () => esStandalone() ? "instalada" : eventoInstalar ? "disponible" : esIOS() ? "ios" : "no";
  const [estado, setEstado] = useState<"instalada" | "disponible" | "ios" | "no">(calcular);
  useEffect(() => { const f = () => setEstado(calcular()); oyentes.add(f); f(); return () => { oyentes.delete(f); }; }, []);
  async function instalar() {
    if (!eventoInstalar) return false;
    await eventoInstalar.prompt();
    const { outcome } = await eventoInstalar.userChoice;
    eventoInstalar = null; avisar();
    return outcome === "accepted";
  }
  return { estado, instalar };
}

/** Borra del dispositivo los datos guardados para el modo sin conexión. */
export function borrarDatosSinConexion() {
  navigator.serviceWorker?.controller?.postMessage("borrar-datos");
}

// ── Notificaciones push ──────────────────────────────────────────────────
export type EstadoPush = "activo" | "inactivo" | "bloqueado" | "no-soportado" | "requiere-instalar" | "sin-servidor";

function claveABytes(base64: string) {
  const relleno = "=".repeat((4 - base64.length % 4) % 4);
  const bin = atob((base64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!("serviceWorker" in navigator)) return "no-soportado";
  // En iPhone/iPad las notificaciones solo existen con la web añadida a la pantalla de inicio (iOS 16.4+).
  if (!("PushManager" in window) || !("Notification" in window)) return esIOS() && !esStandalone() ? "requiere-instalar" : "no-soportado";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "activo" : "inactivo";
}

export async function activarPush(): Promise<EstadoPush> {
  const { clave } = await fetch("/api/citizen/push/clave", { credentials: "same-origin" }).then(r => r.json());
  if (!clave) return "sin-servidor";
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "inactivo";
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: claveABytes(clave),
  });
  const r = await fetch("/api/citizen/push/suscripcion", {
    method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()),
  });
  if (!r.ok) { await sub.unsubscribe().catch(() => {}); throw new Error((await r.json().catch(() => ({}))).error || "No se pudo activar."); }
  return "activo";
}

export async function desactivarPush(): Promise<EstadoPush> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await fetch("/api/citizen/push/suscripcion", {
      method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe();
  }
  return "inactivo";
}
