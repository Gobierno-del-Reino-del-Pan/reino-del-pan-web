/** Tema de toda la web.
 * El tema se elige en el Header o en la Carpeta y se guarda en la cuenta (si hay DPI verificado)
 * o solo en este navegador. Se aplica como variables CSS en <html>, así que lo heredan Tailwind
 * (--primary, --background…) y los componentes con estilos propios (--tm-*).
 * Algunas secciones tienen identidad propia y nunca cambian: ver RUTAS_CON_IDENTIDAD_PROPIA.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import {
  ESTADO_INICIAL, TEMA_ORIGINAL, buscarTema, contraste, guardarCache, leerCache,
  type EstadoTemas, type TemaCarpeta,
} from "../pages/carpeta/temas";

/** BetPAN, TVP, PKMN, mapas, LaLiga, la Policía (CPNP) y el Consorcio de transporte conservan siempre su diseño. */
const RUTAS_CON_IDENTIDAD_PROPIA = /^\/(lpb|tvp|pkmn|maps|laliga|seleccion|policia|consorcio)(\/|$)/i;

export function rutaConIdentidadPropia(ruta: string) {
  return RUTAS_CON_IDENTIDAD_PROPIA.test(ruta);
}

type Guardado = "cuenta" | "navegador";

type TemaGlobalCtx = {
  estado: EstadoTemas;
  /** Tema que se ve ahora (incluye la vista previa del editor). */
  tema: TemaCarpeta;
  /** Si en esta página se aplica el tema (false en secciones con identidad propia). */
  aplicado: boolean;
  guardadoEn: Guardado;
  guardando: boolean;
  mensaje: string;
  guardar: (nuevo: EstadoTemas) => Promise<boolean>;
  usar: (id: string) => Promise<boolean>;
  previsualizar: (t: TemaCarpeta | null) => void;
};

const Ctx = createContext<TemaGlobalCtx | null>(null);

export function useTemaGlobal() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTemaGlobal necesita <TemaGlobalProvider>");
  return c;
}

const mezcla = (a: string, pa: number, b: string) => `color-mix(in srgb, ${a} ${pa}%, ${b})`;

/** Variables globales de un tema. Devuelve null para el tema original (se usan las de index.css). */
export function variablesGlobales(t: TemaCarpeta): Record<string, string> | null {
  if (t.id === TEMA_ORIGINAL) return null;
  const sobreAcento = contraste(t.acento, "#ffffff") >= contraste(t.acento, "#17131c") ? "#ffffff" : "#17131c";
  const ink = t.oscuro ? "#f2eff7" : "#221c27";
  const muted = t.oscuro ? "#b4adbf" : "#655d6d";
  const acentoTexto = t.oscuro ? mezcla(t.acento, 80, "white") : mezcla(t.acento, 85, "black");
  const superficie = t.oscuro ? mezcla(t.fondo, 90, "white") : "#ffffff";
  return {
    "--tm-accent": t.acento,
    "--tm-accent-strong": t.oscuro ? mezcla(t.acento, 85, "white") : mezcla(t.acento, 78, "black"),
    "--tm-accent-text": acentoTexto,
    "--tm-on-accent": sobreAcento,
    "--tm-bg": t.fondo,
    "--tm-bg-2": t.oscuro ? mezcla(t.fondo, 92, "white") : mezcla(t.fondo, 88, t.acento),
    "--tm-surface": t.oscuro ? `color-mix(in srgb, ${t.fondo} 78%, rgba(255,255,255,.35))` : "rgba(255,255,255,.82)",
    "--tm-surface-solid": superficie,
    "--tm-ink": ink,
    "--tm-muted": muted,
    "--tm-edge": t.oscuro ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.9)",
    "--tm-line": t.oscuro ? "rgba(255,255,255,.1)" : mezcla(t.acento, 12, "transparent"),
    "--tm-shadow": t.oscuro ? "rgba(0,0,0,.45)" : mezcla(t.acento, 22, "transparent"),
    // Tokens de Tailwind / shadcn
    "--primary": t.oscuro ? t.acento : acentoTexto,
    "--primary-foreground": sobreAcento,
    "--background": t.fondo,
    "--foreground": ink,
    "--card": superficie,
    "--card-foreground": ink,
    "--secondary": mezcla(t.acento, 12, t.fondo),
    "--secondary-foreground": acentoTexto,
    "--muted": t.oscuro ? mezcla(t.fondo, 88, "white") : mezcla(t.fondo, 90, "#000"),
    "--muted-foreground": muted,
    "--border": t.oscuro ? "rgba(255,255,255,.12)" : mezcla(t.acento, 16, t.fondo),
    "--input": superficie,
    "--ring": t.acento,
    "--accent": t.acento,
    "--accent-foreground": sobreAcento,
  };
}

let ultimasVariables: string[] = [];

function aplicarEnDocumento(vars: Record<string, string> | null, oscuro: boolean) {
  const root = document.documentElement;
  for (const k of ultimasVariables) root.style.removeProperty(k);
  ultimasVariables = [];
  if (!vars) {
    delete root.dataset.tema;
    root.style.removeProperty("color-scheme");
    return;
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  ultimasVariables = Object.keys(vars);
  root.dataset.tema = oscuro ? "oscuro" : "claro";
  root.style.setProperty("color-scheme", oscuro ? "dark" : "light");
}

async function pedir(metodo: "GET" | "PUT", cuerpo?: EstadoTemas) {
  const r = await fetch("/api/citizen/theme", {
    method: metodo, credentials: "same-origin",
    headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error || `Error ${r.status}`), { status: r.status });
  return data as { theme: EstadoTemas | null };
}

export function TemaGlobalProvider({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [estado, setEstado] = useState<EstadoTemas>(() => leerCache() ?? ESTADO_INICIAL);
  const [previo, setPrevio] = useState<TemaCarpeta | null>(null);
  const [guardadoEn, setGuardadoEn] = useState<Guardado>("navegador");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");

  // La cuenta manda: si hay DPI verificado, el tema guardado allí sustituye a la copia local.
  useEffect(() => {
    let vivo = true;
    pedir("GET").then(r => {
      if (!vivo) return;
      setGuardadoEn("cuenta");
      if (r.theme) { setEstado(r.theme); guardarCache(r.theme); }
    }).catch(() => { if (vivo) setGuardadoEn("navegador"); });
    return () => { vivo = false; };
  }, []);

  const tema = previo ?? buscarTema(estado, estado.activo);
  const aplicado = !rutaConIdentidadPropia(location);

  useEffect(() => {
    aplicarEnDocumento(aplicado ? variablesGlobales(tema) : null, tema.oscuro);
  }, [tema, aplicado]);

  const guardar = useCallback(async (nuevo: EstadoTemas) => {
    const anterior = estado;
    setEstado(nuevo); guardarCache(nuevo); setMensaje("");
    if (guardadoEn !== "cuenta") { setMensaje("Tema guardado en este navegador."); return true; }
    setGuardando(true);
    try {
      const r = await pedir("PUT", nuevo);
      const v = r.theme ?? nuevo;
      setEstado(v); guardarCache(v); setMensaje("Tema guardado en tu cuenta.");
      return true;
    } catch (e) {
      setEstado(anterior); guardarCache(anterior);
      setMensaje(e instanceof Error ? `No se pudo guardar: ${e.message}` : "No se pudo guardar el tema.");
      return false;
    } finally { setGuardando(false); }
  }, [estado, guardadoEn]);

  const usar = useCallback((id: string) => guardar({ ...estado, activo: id }), [estado, guardar]);

  const valor = useMemo<TemaGlobalCtx>(() => ({
    estado, tema, aplicado, guardadoEn, guardando, mensaje, guardar, usar, previsualizar: setPrevio,
  }), [estado, tema, aplicado, guardadoEn, guardando, mensaje, guardar, usar]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
