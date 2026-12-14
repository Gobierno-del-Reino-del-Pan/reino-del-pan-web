// Dirección propia de la app Aiяǝ (p. ej. https://aire-reino-del-pan.vercel.app).
// Con su propio dominio, Android no la confunde con la app «Estado Paniense» de la web.
// Si VITE_AIRE_URL no está definida, la app sigue en /app/ de la web.
export const AIRE_URL = String(import.meta.env.VITE_AIRE_URL || "").replace(/\/+$/, "");
const origenAire = (() => { try { return AIRE_URL ? new URL(AIRE_URL).origin : null; } catch { return null; } })();
export const enDominioAire = () => !!origenAire && typeof location !== "undefined" && location.origin === origenAire;
/** Enlace a la app: al dominio propio si existe, o a /app/ de esta web. */
export const urlAire = (ruta = "/app/") => (origenAire ? origenAire + ruta : ruta);
/** Si hay dominio propio y estamos en otro, lleva allí la misma ruta. */
export const irAlDominioAire = () => {
  if (!origenAire || enDominioAire()) return false;
  location.replace(origenAire + location.pathname + location.search + location.hash);
  return true;
};
