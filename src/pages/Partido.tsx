import { lazy, Suspense, useEffect, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { supabase } from "../lib/supabaseClient";

// Web propia de cada partido: /partidos/<siglas>.
// Los partidos con web propia están en WEBS; el resto muestra «en construcción».

const GUILD_ID = "1559527103420965016";

const WEBS: Record<string, LazyExoticComponent<ComponentType<{ partido: Partido }>>> = {
  ppp: lazy(() => import("./partidos/PPP")),
  fn: lazy(() => import("./partidos/FN")),
  nox: lazy(() => import("./partidos/NOX")),
  erp: lazy(() => import("./partidos/ERP")),
  psop: lazy(() => import("./partidos/PSOP")),
};

export interface Partido {
  id: string;
  nombre: string;
  siglas: string;
  ideologia?: string;
  logo_url?: string;
  color_hex?: string;
  lider_id?: string;
  lider_username?: string;
  creado_at?: string;
  afiliaciones?: unknown[];
}

export function slugPartido(siglas: string) {
  return siglas.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function colorPartido(hex?: string) {
  const limpio = (hex || "").trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(limpio) ? `#${limpio}` : "#8b8b8b";
}

// Texto blanco o negro según la luminosidad del color del partido.
export function tinta(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35 ? "#111111" : "#ffffff";
}

type Afiliacion =
  | { tipo: "cargando" }
  | { tipo: "sin-sesion" }
  | { tipo: "sin-dpi"; mensaje: string }
  | { tipo: "libre" }
  | { tipo: "aqui"; lider: boolean }
  | { tipo: "otro"; siglas: string }
  | { tipo: "error" };

async function pedir<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T & { error?: string } }> {
  const r = await fetch(url, { credentials: "same-origin", ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// Alta y baja en el partido con la sesión de Discord de la web (las mismas reglas que /afiliarse-partido).
export function Afiliarse({ partido, color, texto }: { partido: Partido; color: string; texto: string }) {
  const [estado, setEstado] = useState<Afiliacion>({ tipo: "cargando" });
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [confirmarBaja, setConfirmarBaja] = useState(false);

  async function cargar() {
    try {
      const { status, data } = await pedir<{ mio: { siglas: string; lider: boolean } | null }>("/api/citizen/aire/partidos");
      if (status === 401) return setEstado({ tipo: "sin-sesion" });
      if (status === 403) return setEstado({ tipo: "sin-dpi", mensaje: data.error || "Necesitas un DPI verificado." });
      if (status !== 200) return setEstado({ tipo: "error" });
      const mio = data.mio;
      if (!mio) return setEstado({ tipo: "libre" });
      if (mio.siglas.toUpperCase() === partido.siglas.toUpperCase()) return setEstado({ tipo: "aqui", lider: mio.lider });
      setEstado({ tipo: "otro", siglas: mio.siglas });
    } catch { setEstado({ tipo: "error" }); }
  }
  useEffect(() => { cargar(); }, [partido.siglas]);

  async function accion(baja: boolean) {
    setOcupado(true); setAviso(null);
    try {
      const { status, data } = await pedir<{ rol?: boolean }>(
        baja ? "/api/citizen/aire/partidos/baja" : "/api/citizen/aire/partidos/afiliarme",
        { method: "POST", body: baja ? "{}" : JSON.stringify({ siglas: partido.siglas }) },
      );
      if (status >= 400) { setAviso({ ok: false, texto: data.error || "No se pudo completar." }); }
      else {
        const base = baja ? `Te has dado de baja de ${partido.siglas}.` : `¡Ya formas parte de ${partido.siglas}!`;
        const rol = data.rol
          ? (baja ? " Se te ha quitado su rol en Discord." : " Ya tienes su rol en Discord.")
          : " El rol de Discord se actualizará en unos minutos.";
        setAviso({ ok: true, texto: base + rol });
      }
      setConfirmarBaja(false);
      await cargar();
    } finally { setOcupado(false); }
  }

  const volver = typeof window !== "undefined" ? window.location.pathname : `/partidos/${slugPartido(partido.siglas)}`;
  const boton = "inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold transition-opacity disabled:opacity-50";
  const caja = "rounded-2xl px-6 py-5 w-full max-w-md backdrop-blur-sm text-white space-y-3";

  let cuerpo: ReactNode = null;
  switch (estado.tipo) {
    case "cargando":
      cuerpo = <p className="text-sm text-white/60" role="status">Comprobando tu sesión…</p>; break;
    case "sin-sesion":
      cuerpo = <>
        <p className="text-sm text-white/75">Inicia sesión con Discord para afiliarte a {partido.siglas}.</p>
        <a href={`/auth/discord?next=${encodeURIComponent(volver)}`} className={boton} style={{ backgroundColor: "#5865F2", color: "#fff" }}>Iniciar sesión con Discord</a>
      </>; break;
    case "sin-dpi":
      cuerpo = <>
        <p className="text-sm text-white/75">Para afiliarte a un partido necesitas el DPI verificado. ({estado.mensaje})</p>
        <a href="/dpi" className={boton} style={{ backgroundColor: "#fff", color: "#111" }}>Ir al DPI</a>
      </>; break;
    case "libre":
      cuerpo = <>
        <p className="text-sm text-white/75">Solo puedes pertenecer a un partido. Al afiliarte recibirás su rol en Discord.</p>
        <button type="button" disabled={ocupado} onClick={() => accion(false)} className={boton} style={{ backgroundColor: color, color: texto, border: `1px solid ${texto}33` }}>
          {ocupado ? "Afiliando…" : `Afiliarme a ${partido.siglas}`}
        </button>
      </>; break;
    case "aqui":
      cuerpo = <>
        <p className="font-bold">✅ {estado.lider ? `Lideras ${partido.siglas}` : `Estás afiliado a ${partido.siglas}`}</p>
        {estado.lider
          ? <p className="text-xs text-white/60">Para salir, transfiere antes el liderazgo o disuelve el partido en Discord.</p>
          : confirmarBaja
            ? <div className="flex flex-wrap justify-center gap-2">
                <button type="button" disabled={ocupado} onClick={() => accion(true)} className={boton} style={{ backgroundColor: "#c0392b", color: "#fff" }}>{ocupado ? "Dando de baja…" : "Sí, darme de baja"}</button>
                <button type="button" disabled={ocupado} onClick={() => setConfirmarBaja(false)} className={boton} style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#fff" }}>Cancelar</button>
              </div>
            : <button type="button" onClick={() => setConfirmarBaja(true)} className="text-xs underline underline-offset-4 text-white/60 hover:text-white">Darme de baja</button>}
      </>; break;
    case "otro":
      cuerpo = <>
        <p className="text-sm text-white/75">Ya estás afiliado a <strong>{estado.siglas}</strong>. Solo se puede pertenecer a un partido: date de baja allí antes de afiliarte a {partido.siglas}.</p>
        <a href={`/partidos/${slugPartido(estado.siglas)}`} className="text-xs underline underline-offset-4 text-white/70 hover:text-white">Ir a la web de {estado.siglas}</a>
      </>; break;
    case "error":
      cuerpo = <p className="text-sm text-white/70">No se pudo comprobar tu afiliación. Recarga la página.</p>; break;
  }

  return (
    <motion.section
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.4, duration: 0.45 }}
      className={caja}
      style={{ backgroundColor: "rgba(0,0,0,0.35)" }}
      aria-label="Afiliación"
    >
      {cuerpo}
      {aviso && <p role="status" className={`text-sm ${aviso.ok ? "text-emerald-300" : "text-red-300"}`}>{aviso.texto}</p>}
    </motion.section>
  );
}

export default function PartidoPage({ params }: { params: { siglas: string } }) {
  const [partido, setPartido] = useState<Partido | null>(null);
  const [estado, setEstado] = useState<"cargando" | "ok" | "no">("cargando");

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!supabase) { setEstado("no"); return; }
      const { data } = await supabase
        .from("electa_partidos")
        .select("id, nombre, siglas, ideologia, logo_url, color_hex, lider_id, lider_username, creado_at, afiliaciones")
        .eq("guild_id", GUILD_ID)
        .eq("activo", true);
      if (!vivo) return;
      const buscado = slugPartido(decodeURIComponent(params.siglas || ""));
      const p = (data || []).find((x: Partido) => slugPartido(x.siglas) === buscado);
      setPartido(p || null);
      setEstado(p ? "ok" : "no");
    })();
    return () => { vivo = false; };
  }, [params.siglas]);

  useEffect(() => {
    // Los partidos con web tienen su título SEO en seo/rutas.json (componente Seo).
    if (partido && !WEBS[slugPartido(partido.siglas)]) document.title = `${partido.nombre} (${partido.siglas}) · En construcción · Estado Paniense`;
  }, [partido]);

  if (estado === "cargando") {
    return <div className="min-h-screen bg-neutral-950" role="status" aria-label="Cargando" />;
  }

  if (estado === "no" || !partido) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-neutral-950 text-white px-6 text-center">
        <h1 className="text-3xl font-bold">Partido no encontrado</h1>
        <p className="text-white/60 max-w-md">No hay ningún partido activo con esas siglas en el registro de Electa.</p>
        <Link href="/Politics" className="rounded-full border border-white/20 px-5 py-2 text-sm hover:bg-white/10">
          Ver el hemiciclo
        </Link>
      </main>
    );
  }

  const Web = WEBS[slugPartido(partido.siglas)];
  if (Web) {
    return <Suspense fallback={<div className="min-h-screen bg-white" role="status" aria-label="Cargando" />}><Web partido={partido} /></Suspense>;
  }

  const color = colorPartido(partido.color_hex);
  const texto = tinta(color);

  return (
    <main
      className="relative min-h-screen overflow-hidden flex flex-col"
      style={{ background: `radial-gradient(120% 90% at 50% 0%, ${color} 0%, ${color}cc 35%, #0b0b0b 100%)`, color: texto }}
    >
      {/* Franjas de obra */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-3 opacity-80"
        style={{ background: "repeating-linear-gradient(-45deg,#f5c400 0 18px,#111 18px 36px)" }}
      />

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center gap-8">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="rounded-3xl p-4 shadow-2xl"
          style={{ backgroundColor: color, border: `1px solid ${texto}33` }}
        >
          {partido.logo_url ? (
            <img src={partido.logo_url} alt={`Logo de ${partido.siglas}`} className="w-32 h-32 md:w-40 md:h-40 object-contain" />
          ) : (
            <div className="w-32 h-32 md:w-40 md:h-40 flex items-center justify-center text-4xl font-black">{partido.siglas}</div>
          )}
        </motion.div>

        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.15, duration: 0.45 }}
          className="space-y-3"
        >
          <p className="text-xs font-mono uppercase tracking-[0.3em] opacity-70">{partido.siglas}</p>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight max-w-3xl leading-[1.45] md:leading-[1.45]">{partido.nombre}</h1>
          {partido.ideologia && <p className="text-sm md:text-base opacity-75">{partido.ideologia}</p>}
        </motion.div>

        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3, duration: 0.45 }}
          className="rounded-2xl px-6 py-5 max-w-md backdrop-blur-sm"
          style={{ backgroundColor: "rgba(0,0,0,0.35)", color: "#fff" }}
        >
          <p className="text-lg font-bold flex items-center justify-center gap-2">
            <span aria-hidden>🚧</span> Web en construcción
          </p>
          <p className="text-sm text-white/70 mt-1">
            Estamos preparando la web oficial del partido. Vuelve pronto.
          </p>
        </motion.div>

        <Afiliarse partido={partido} color={color} texto={texto} />

        <Link
          href="/Politics"
          className="text-sm font-medium rounded-full px-5 py-2 text-white/85 hover:text-white"
          style={{ backgroundColor: "rgba(0,0,0,0.35)" }}
        >
          ← Volver al hemiciclo
        </Link>
      </div>

      <div
        aria-hidden
        className="h-3 opacity-80"
        style={{ background: "repeating-linear-gradient(-45deg,#f5c400 0 18px,#111 18px 36px)" }}
      />
    </main>
  );
}
