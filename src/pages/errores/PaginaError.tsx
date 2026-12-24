import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft, ArrowUpRight, CornerDownRight, FileWarning, Gauge, Home, Hourglass, Lock, LogIn,
  MessageCircle, RotateCw, Search, SearchX, ServerCrash, Timer, Unplug, Wrench,
} from "lucide-react";
import LogoPan from "../../components/LogoPan";
import seo from "../../../seo/rutas.json";
import { ERRORES, MOTIVOS_LOGIN, esCodigo, type Codigo } from "./datos";

/**
 * Páginas de error del Estado Paniense (400, 401, 403, 404, 408, 429, 500, 502, 503, 504).
 * Rutas: /404, /error/:codigo y cualquier dirección desconocida (404).
 * Parámetros opcionales: ?desde=/ruta (página que falló) y ?motivo=… (fallos del login).
 */

const DISCORD = "https://discord.gg/RQE6DeqGcN";

const ICONOS: Record<Codigo, ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>> = {
  400: FileWarning, 401: LogIn, 403: Lock, 404: SearchX, 408: Timer,
  429: Gauge, 500: ServerCrash, 502: Unplug, 503: Wrench, 504: Hourglass,
};

type Seccion = { ruta: string; titulo: string; migas?: string };
const SECCIONES = (seo.rutas as Seccion[]).filter(r => r.ruta !== "/");
const POPULARES = ["/gobierno", "/partidos", "/electa", "/tvp", "/pkmn", "/dpi"];
const nombre = (s: Seccion) => s.migas ?? s.titulo;

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function distancia(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Sección más parecida a la dirección que no existe (p. ej. /goberno → /gobierno).
export function parecida(ruta: string): Seccion | null {
  const r = sinAcentos(ruta.replace(/\/+$/, ""));
  if (r.length < 3) return null;
  let mejor: Seccion | null = null, min = Infinity;
  for (const s of SECCIONES) {
    const x = sinAcentos(s.ruta);
    const dist = r.startsWith(x + "/") ? 0 : distancia(r, x);
    if (dist < min) { min = dist; mejor = s; }
  }
  return mejor && min <= Math.max(2, Math.floor(mejor.ruta.length / 3)) ? mejor : null;
}

const rutaSegura = (v: string | null) => (v && /^\/(?!\/)[\w\-/?=&.%]*$/.test(v) && v.length < 200 ? v : null);

export default function PaginaError({ codigo: codigoProp }: { codigo?: number }) {
  const reduceMotion = useReducedMotion();
  const params = useParams<{ codigo?: string }>();
  const [ubicacion] = useLocation();
  const query = new URLSearchParams(useSearch());

  const n = Number(codigoProp ?? params.codigo ?? 404);
  const codigo: Codigo = esCodigo(n) ? n : 404;
  const e = ERRORES[codigo];
  const Icono = ICONOS[codigo];
  const desde = rutaSegura(query.get("desde"));
  const motivo = codigo === 401 ? MOTIVOS_LOGIN[query.get("motivo") ?? ""] : undefined;
  const rutaFallida = codigo === 404 && !params.codigo && ubicacion !== "/404" ? ubicacion : desde;
  const sugerida = codigo === 404 && rutaFallida ? parecida(rutaFallida) : null;
  const [hora] = useState(() => new Date().toLocaleString("es-ES", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Madrid" }));

  useEffect(() => {
    document.title = `${e.etiqueta} (${codigo}) · Estado Paniense`;
  }, [codigo, e.etiqueta]);

  // 502/503/504: reintento automático a los 30 s (se puede cancelar).
  const autoReintento = codigo === 502 || codigo === 503 || codigo === 504;
  const [cuenta, setCuenta] = useState(autoReintento ? 30 : 0);
  useEffect(() => {
    if (!autoReintento || cuenta <= 0) return;
    const t = setTimeout(() => setCuenta(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [autoReintento, cuenta]);
  const reintentar = () => (desde ? window.location.assign(desde) : window.location.reload());
  useEffect(() => { if (autoReintento && cuenta === 0) reintentar(); }, [cuenta]); // eslint-disable-line react-hooks/exhaustive-deps

  const [busca, setBusca] = useState("");
  const resultados = useMemo(() => {
    const q = sinAcentos(busca.trim());
    if (!q) return SECCIONES.filter(s => POPULARES.includes(s.ruta)).sort((a, b) => POPULARES.indexOf(a.ruta) - POPULARES.indexOf(b.ruta));
    return SECCIONES.filter(s => sinAcentos(`${nombre(s)} ${s.titulo} ${s.ruta}`).includes(q)).slice(0, 6);
  }, [busca]);

  const atras = () => (window.history.length > 1 ? window.history.back() : window.location.assign("/"));
  const transition = reduceMotion ? { duration: 0 } : { duration: 0.7, ease: [0.16, 1, 0.3, 1] as const };

  const botonPrincipal = "ap-err-action ap-err-focus group relative inline-flex min-h-12 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl border border-white/25 px-6 py-3.5 text-[13px] font-bold text-white transition-transform duration-300 hover:-translate-y-0.5 active:scale-[.985] sm:w-auto";
  const botonSecundario = "ap-err-focus inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#630B57]/15 bg-white/60 px-5 py-3.5 text-[13px] font-bold text-[#630B57] transition-colors hover:bg-white/90 active:scale-[.985] sm:w-auto";

  return (
    <div className="ap-err relative isolate flex min-h-[100svh] w-full flex-col overflow-hidden text-[#2A1828] antialiased selection:bg-[#630B57]/20">
      <style>{`
        .ap-err {
          background:
            radial-gradient(ellipse 70% 48% at 50% -12%, rgba(99,11,87,.13), transparent 76%),
            radial-gradient(ellipse 45% 55% at 103% 85%, rgba(166,101,157,.14), transparent 75%),
            linear-gradient(155deg, #fff 0%, #F8F4F8 52%, #F3EDF3 100%);
        }
        .ap-err h1 { font-family: var(--body-font, Inter, ui-sans-serif, system-ui); font-size-adjust: none; font-weight: 650; }
        .ap-err-glass {
          background: linear-gradient(135deg, rgba(255,255,255,.85), rgba(255,255,255,.55) 55%, rgba(249,233,246,.7));
          border: 1px solid rgba(255,255,255,.96);
          -webkit-backdrop-filter: blur(30px) saturate(170%); backdrop-filter: blur(30px) saturate(170%);
          box-shadow: inset 0 2px 2px rgba(255,255,255,.85), 0 30px 75px -28px rgba(54,19,49,.19), 0 4px 16px rgba(54,19,49,.055);
        }
        .ap-err-action { background: linear-gradient(145deg, #812676, #630B57 72%, #510747); box-shadow: inset 0 1px 0 rgba(255,255,255,.3), 0 12px 28px -8px rgba(99,11,87,.32); }
        .ap-err-action:hover { box-shadow: inset 0 1px 0 rgba(255,255,255,.3), 0 16px 34px -8px rgba(99,11,87,.43); }
        .ap-err-focus:focus-visible { outline: 3px solid #A6659D; outline-offset: 4px; }
        .ap-err-chip { border: 1px solid rgba(99,11,87,.12); background: rgba(255,255,255,.6); }
        .ap-err-chip:hover { background: #fff; border-color: rgba(99,11,87,.3); }
        @media (prefers-reduced-motion: reduce) { .ap-err *, .ap-err *::before, .ap-err *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
      `}</style>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 opacity-[.46]" style={{
        backgroundImage: "linear-gradient(to right, rgba(99,11,87,.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,11,87,.055) 1px, transparent 1px)",
        backgroundSize: "52px 52px",
        maskImage: "radial-gradient(ellipse 75% 70% at 50% 48%, black 0%, transparent 100%)",
        WebkitMaskImage: "radial-gradient(ellipse 75% 70% at 50% 48%, black 0%, transparent 100%)",
      }} />
      <motion.div aria-hidden="true" className="pointer-events-none absolute -left-32 top-[20%] z-0 h-80 w-80 rounded-full bg-[#A6659D]/20 blur-[90px] sm:h-[440px] sm:w-[440px]"
        animate={reduceMotion ? undefined : { x: [0, 28, 0], y: [0, -18, 0], scale: [1, 1.1, 1] }} transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }} />
      <motion.div aria-hidden="true" className="pointer-events-none absolute -right-40 bottom-[8%] z-0 h-80 w-80 rounded-full bg-[#630B57]/[.11] blur-[100px] sm:h-[480px] sm:w-[480px]"
        animate={reduceMotion ? undefined : { x: [0, -22, 0], y: [0, 16, 0], scale: [1, 1.13, 1] }} transition={{ duration: 13, repeat: Infinity, ease: "easeInOut" }} />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 pt-4 sm:px-7 sm:pt-7 lg:px-10">
        <Link href="/" aria-label="Estado Paniense: volver al inicio" className="ap-err-focus inline-flex min-w-0 items-center gap-3 rounded-2xl px-1 py-1 transition-opacity hover:opacity-80">
          <LogoPan className="block h-11 w-11 shrink-0" />
          <span className="flex min-w-0 flex-col gap-1 leading-none">
            <span className="text-[9px] font-bold uppercase tracking-[.25em] text-[#98638F]">Artis Panis</span>
            <span className="whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[.08em] text-[#630B57]">Estado Paniense</span>
          </span>
        </Link>
        <span className="hidden rounded-full border border-white/90 bg-white/55 px-3 py-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#815477] shadow-sm backdrop-blur-xl min-[380px]:inline-flex">
          Error {codigo}
        </span>
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-center px-4 py-8 sm:px-7 sm:py-12 lg:px-10 lg:py-16">
        <div className="grid w-full items-center gap-6 sm:gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-12 xl:gap-20">
          <motion.div initial={reduceMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={transition}
            className="relative flex min-w-0 flex-col items-center text-center lg:items-start lg:text-left">
            <span className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#630B57]/10 bg-white/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.22em] text-[#805176] backdrop-blur-xl">
              <span className="h-1.5 w-1.5 rounded-full bg-[#630B57]" />{e.etiqueta}
            </span>
            <div aria-hidden="true" className="pointer-events-none select-none font-black leading-[.95] tracking-[-.08em] text-transparent" style={{
              fontFamily: "var(--body-font, Inter, ui-sans-serif, system-ui)", fontSize: "clamp(6.5rem, 24vw, 18rem)",
              backgroundImage: "linear-gradient(148deg, #440A3D 2%, #630B57 48%, #BE84B5 95%)", backgroundClip: "text", WebkitBackgroundClip: "text",
              filter: "drop-shadow(0 18px 25px rgba(99,11,87,.12))",
            }}>{codigo}</div>
          </motion.div>

          <motion.section initial={reduceMotion ? false : { opacity: 0, y: 28, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...transition, delay: reduceMotion ? 0 : .12 }} aria-labelledby="error-titulo"
            className="ap-err-glass relative min-w-0 overflow-hidden rounded-[28px] p-6 sm:rounded-[36px] sm:p-9 lg:p-11">
            <span className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#630B57]/10 bg-[#630B57]/[.07] text-[#630B57]">
              <Icono aria-hidden className="h-6 w-6" strokeWidth={1.8} />
            </span>
            <h1 id="error-titulo" className="text-[clamp(1.9rem,5vw,3.2rem)] leading-[1.1] tracking-[-.04em] text-[#34112E]">
              {e.titulo} <span className="text-[#630B57]">{e.destacado}</span>
            </h1>
            <p className="mt-4 max-w-[50ch] text-[15px] leading-[1.75] text-[#705F6B] sm:text-[16px]">{e.texto}</p>

            {motivo && (
              <p role="status" className="mt-4 rounded-2xl border border-[#630B57]/12 bg-[#630B57]/[.05] px-4 py-3 text-[14px] leading-relaxed text-[#5a2a52]">{motivo}</p>
            )}

            {sugerida && (
              <Link href={sugerida.ruta} className="ap-err-focus mt-5 flex items-center gap-2 rounded-2xl border border-[#630B57]/15 bg-white/70 px-4 py-3 text-[14px] text-[#5a2a52] transition hover:bg-white">
                <CornerDownRight aria-hidden className="h-4 w-4 shrink-0 text-[#630B57]" />
                <span>¿Querías ir a <strong className="text-[#630B57]">{nombre(sugerida)}</strong>?</span>
                <ArrowUpRight aria-hidden className="ml-auto h-4 w-4 shrink-0" />
              </Link>
            )}

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              {codigo === 401 ? (
                <a href={`/auth/discord${desde ? `?next=${encodeURIComponent(desde)}` : ""}`} className={botonPrincipal}>
                  <LogIn aria-hidden className="h-4 w-4" /> Iniciar sesión con Discord
                </a>
              ) : e.tipo === "servidor" ? (
                <button type="button" onClick={reintentar} className={botonPrincipal}>
                  <RotateCw aria-hidden className="h-4 w-4" /> {autoReintento && cuenta > 0 ? `Reintentar (${cuenta} s)` : "Reintentar"}
                </button>
              ) : (
                <Link href="/" className={botonPrincipal}>
                  <Home aria-hidden className="h-4 w-4" /> Volver al inicio
                  <ArrowUpRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              )}
              {e.tipo === "cliente" || codigo === 403 ? (
                <button type="button" onClick={atras} className={botonSecundario}><ArrowLeft aria-hidden className="h-4 w-4" /> Página anterior</button>
              ) : (
                <Link href="/" className={botonSecundario}><Home aria-hidden className="h-4 w-4" /> Inicio</Link>
              )}
              {(codigo === 403 || e.tipo === "servidor") && (
                <a href={DISCORD} target="_blank" rel="noopener noreferrer" className={botonSecundario}>
                  <MessageCircle aria-hidden className="h-4 w-4" /> {codigo === 403 ? "Pedir acceso en Discord" : "Avisar en Discord"}
                </a>
              )}
              {autoReintento && cuenta > 0 && (
                <button type="button" onClick={() => setCuenta(-1)} className="text-[12px] font-semibold text-[#8a6a83] underline-offset-4 hover:underline">Cancelar reintento</button>
              )}
            </div>

            {codigo === 404 && (
              <div className="mt-8 border-t border-[#630B57]/10 pt-6">
                <label htmlFor="error-busca" className="text-[11px] font-bold uppercase tracking-[.16em] text-[#8a5f83]">Buscar una sección</label>
                <div className="relative mt-2">
                  <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b7a94]" />
                  <input id="error-busca" type="search" value={busca} onChange={ev => setBusca(ev.target.value)} placeholder="Gobierno, Electa, TVP, Pokémon…"
                    autoComplete="off" className="ap-err-focus w-full rounded-2xl border border-[#630B57]/15 bg-white/75 py-3 pl-10 pr-4 text-[15px] text-[#34112E] placeholder:text-[#a58d9f]" />
                </div>
                <ul className="mt-3 flex flex-wrap gap-2" aria-live="polite">
                  {resultados.map(s => (
                    <li key={s.ruta}><Link href={s.ruta} className="ap-err-chip ap-err-focus inline-flex rounded-full px-3.5 py-2 text-[13px] font-semibold text-[#630B57] transition">{nombre(s)}</Link></li>
                  ))}
                  {resultados.length === 0 && <li className="text-[13px] text-[#8a7585]">No hay ninguna sección con ese nombre.</li>}
                </ul>
              </div>
            )}

            <div className="mt-8 flex items-start gap-2.5 border-t border-[#630B57]/10 pt-5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#A6659D]" />
              <p className="text-[13px] leading-relaxed text-[#887585]">{e.consejo}</p>
            </div>
          </motion.section>
        </div>
      </main>

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pb-5 sm:px-7 sm:pb-7 lg:px-10">
        <p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#967C90]">Estado Paniense · Artis Panis</p>
        {/* Referencia para avisar de un fallo: código, página y hora. */}
        <span className="text-[10px] font-bold tracking-[.12em] text-[#A17D99]">
          {codigo}{rutaFallida ? ` · ${rutaFallida.slice(0, 60)}` : ""} · {hora}
        </span>
      </div>
    </div>
  );
}
