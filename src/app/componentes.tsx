// Piezas comunes de la app: pantalla con título grande, hojas, filas, interruptores y QR.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { ChevronLeft, ChevronRight, X, Download, Share } from "lucide-react";
import { useInstalacion, esStandalone } from "../pwa";
import QRCode from "qrcode";
import { useLocation } from "wouter";

export const muelle = { type: "spring", stiffness: 420, damping: 34, mass: .9 } as const;

/** Pantalla con título grande que se recoge en la barra de cristal al hacer scroll (como en iOS). */
export function Pantalla({ titulo, sub, children, derecha, volver, izquierda }: {
  titulo: string; sub?: ReactNode; children: ReactNode; derecha?: ReactNode; volver?: string; izquierda?: ReactNode;
}) {
  const [, ir] = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const alMover = () => el?.style.setProperty("--nav-op", String(Math.min(1, Math.max(0, (window.scrollY - 24) / 30))));
    alMover();
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, []);
  return (
    <div ref={ref} className="ap-pantalla">
      <header className="ap-nav">
        <div className="ap-nav-izq">
          {volver ? <button className="ap-volver" onClick={() => history.length > 1 ? history.back() : ir(volver)}><ChevronLeft size={24} strokeWidth={2.2} />Atrás</button> : izquierda}
        </div>
        <div className="ap-nav-titulo">{titulo}</div>
        <div className="ap-nav-der">{derecha}</div>
      </header>
      <div className="ap-cabecera">
        <h1 className="ap-titulo">{titulo}</h1>
        {sub && <p className="ap-sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Hoja que sube desde abajo; se cierra tocando fuera, con la X o arrastrando hacia abajo. */
export function Hoja({ abierta, cerrar, titulo, children }: { abierta: boolean; cerrar: () => void; titulo?: ReactNode; children: ReactNode }) {
  // Solo se arrastra desde el asa: así hacer scroll dentro de la hoja no la mueve (Android).
  const arrastre = useDragControls();
  useEffect(() => {
    if (!abierta) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [abierta, cerrar]);
  return (
    <AnimatePresence>
      {abierta && <>
        <motion.div className="ap-velo" onClick={cerrar} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
        <motion.div className="ap-hoja" role="dialog" aria-modal="true"
          initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={muelle}
          drag="y" dragControls={arrastre} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .6 }}
          onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) cerrar(); }}>
          <div className="ap-hoja-asa" onPointerDown={e => arrastre.start(e)} aria-hidden="true" />
          {titulo !== undefined && <div className="ap-hoja-cab"><h2>{titulo}</h2>
            <button className="ap-boton-redondo g" style={{ width: 34, height: 34 }} onClick={cerrar} aria-label="Cerrar"><X size={18} /></button></div>}
          {children}
        </motion.div>
      </>}
    </AnimatePresence>
  );
}

type FilaProps = { icono?: ReactNode; color?: string; titulo: ReactNode; sub?: ReactNode; derecha?: ReactNode; flecha?: boolean; onClick?: () => void; href?: string; externo?: boolean };
/** Fila de lista estilo Ajustes de iOS. */
export function Fila({ icono, color = "var(--acento)", titulo, sub, derecha, flecha, onClick, href, externo }: FilaProps) {
  const [, ir] = useLocation();
  const dentro = <>
    {icono && <span className="ap-fila-ico" style={{ background: color }}>{icono}</span>}
    <span className="ap-fila-txt"><strong>{titulo}</strong>{sub && <small>{sub}</small>}</span>
    <span className="ap-fila-der">{derecha}{(flecha ?? !!(onClick || href)) && <ChevronRight size={18} />}</span>
  </>;
  if (href && externo) return <a className="ap-fila" href={href}>{dentro}</a>;
  if (href) return <button className="ap-fila" onClick={() => ir(href)}>{dentro}</button>;
  if (onClick) return <button className="ap-fila" onClick={onClick}>{dentro}</button>;
  return <div className="ap-fila">{dentro}</div>;
}

export function Interruptor({ valor, cambiar, etiqueta }: { valor: boolean; cambiar: (v: boolean) => void; etiqueta: string }) {
  return <button role="switch" aria-checked={valor} aria-label={etiqueta} className="ap-switch" onClick={() => cambiar(!valor)} />;
}

/** Control segmentado con la selección deslizándose. */
export function Segmentado<T extends string>({ opciones, valor, cambiar, id }: { opciones: { v: T; t: string }[]; valor: T; cambiar: (v: T) => void; id: string }) {
  return (
    <div className="ap-seg" role="radiogroup">
      {opciones.map(o => (
        <button key={o.v} role="radio" aria-checked={valor === o.v} onClick={() => cambiar(o.v)}>
          {valor === o.v && <motion.span layoutId={`seg-${id}`} className="ap-seg-sel" transition={muelle} />}
          <span>{o.t}</span>
        </button>
      ))}
    </div>
  );
}

export function Qr({ texto, tam = 240, apagado }: { texto: string | null; tam?: number; apagado?: boolean }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!texto) { setSrc(""); return; }
    void QRCode.toDataURL(texto, { margin: 1, width: tam * 2, errorCorrectionLevel: "M", color: { dark: "#16101b", light: "#ffffff" } }).then(setSrc);
  }, [texto, tam]);
  return <div style={{ width: tam, height: tam, borderRadius: 18, background: "#fff", padding: 10, margin: "0 auto", transition: "opacity .3s, filter .3s", opacity: apagado ? .25 : 1, filter: apagado ? "blur(4px)" : "none" }}>
    {src && <img src={src} alt="Código QR" width={tam - 20} height={tam - 20} />}
  </div>;
}

/** Mantiene la pantalla encendida mientras se enseña un QR (si el navegador lo permite). */
export function usePantallaEncendida(activo: boolean) {
  useEffect(() => {
    if (!activo || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const pedir = () => (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } })
      .wakeLock.request("screen").then(l => { lock = l; }).catch(() => { });
    void pedir();
    const alVolver = () => { if (document.visibilityState === "visible") void pedir(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { document.removeEventListener("visibilitychange", alVolver); void lock?.release().catch(() => { }); };
  }, [activo]);
}

/** Aviso breve tipo «Copiado». */
let ponerAviso: ((t: string) => void) | null = null;
export const avisar = (t: string) => ponerAviso?.(t);
export function Avisos() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => {
    let reloj: number | undefined;
    ponerAviso = v => { setT(v); window.clearTimeout(reloj); reloj = window.setTimeout(() => setT(null), 1800); };
    return () => { ponerAviso = null; window.clearTimeout(reloj); };
  }, []);
  return <AnimatePresence>{t && <motion.div className="g" role="status"
    style={{ position: "fixed", zIndex: 60, left: "50%", top: "calc(env(safe-area-inset-top) + 10px)", padding: "10px 18px", borderRadius: 99, fontWeight: 600, fontSize: 14, x: "-50%" }}
    initial={{ y: -40, opacity: 0, scale: .9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -40, opacity: 0 }} transition={muelle}>{t}</motion.div>}</AnimatePresence>;
}

/** Pokémon favorito (arte oficial de PokéAPI). */
const cachePoke = new Map<string, string | null>();
export function Pokemon({ nombre, tam = 84 }: { nombre: string; tam?: number }) {
  const clave = nombre.trim().toLowerCase().replace(/\s+/g, "-");
  const [src, setSrc] = useState<string | null | undefined>(() => cachePoke.get(clave));
  useEffect(() => {
    if (cachePoke.has(clave)) { setSrc(cachePoke.get(clave)); return; }
    const c = new AbortController();
    fetch(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(clave)}`, { signal: c.signal })
      .then(r => r.ok ? r.json() : null)
      .then(d => { const s = d?.sprites?.other?.["official-artwork"]?.front_default || d?.sprites?.front_default || null; cachePoke.set(clave, s); setSrc(s); })
      .catch(() => { });
    return () => c.abort();
  }, [clave]);
  return src ? <img src={src} alt={nombre} width={tam} height={tam} style={{ objectFit: "contain", filter: "drop-shadow(0 6px 10px rgba(0,0,0,.2))" }} />
    : <span style={{ width: tam, height: tam, display: "grid", placeItems: "center", fontSize: tam / 2.4 }}>◓</span>;
}

export function Avatar({ id, avatar, tam = 44 }: { id?: string; avatar?: string | null; tam?: number }) {
  const [mal, setMal] = useState(false);
  const url = avatar && id ? (avatar.startsWith("http") ? avatar : `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=128`) : null;
  return <span style={{ width: tam, height: tam, borderRadius: "50%", overflow: "hidden", flexShrink: 0, display: "grid", placeItems: "center", background: "linear-gradient(135deg,var(--acento),var(--acento-2))", boxShadow: "0 0 0 2px var(--vidrio-borde)" }}>
    {url && !mal ? <img src={url} alt="" width={tam} height={tam} onError={() => setMal(true)} /> : <img src="/logo.png" alt="" className="ap-escudo-blanco" width={tam * .62} height={tam * .62} />}
  </span>;
}

const esAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
/** Instalar Aiяǝ como app propia (botón, instrucciones de iPhone o aviso de Android). */
export function Instalar({ margen = 10 }: { margen?: number }) {
  const { estado, instalar } = useInstalacion();
  const texto = { fontSize: 13, color: "var(--tinta-2)", lineHeight: 1.5, margin: `${margen + 4}px 0 0` } as const;
  if (estado === "disponible") return <button className="ap-btn ap-btn-2" style={{ marginTop: margen }} onClick={() => void instalar()}><Download size={18} />Instalar Aiяǝ</button>;
  if (estado === "ios") return <p style={texto}>Para instalarla en el iPhone: toca <Share size={14} style={{ display: "inline", verticalAlign: "-2px" }} /> <b>Compartir</b> y luego <b>Añadir a pantalla de inicio</b>.</p>;
  // En Android, si ya está instalada la app «Estado Paniense» (la web), Chrome cree que Aiяǝ también lo está.
  if (estado === "no" && esAndroid() && !esStandalone()) return <p style={texto}>
    ¿Chrome no te deja instalarla o dice que «ya está instalada»? Desinstala primero la app <b>Estado Paniense</b> (Carpeta Ciudadana) y vuelve a esta página: menú <b>⋮</b> → <b>Instalar aplicación</b>.</p>;
  return null;
}
