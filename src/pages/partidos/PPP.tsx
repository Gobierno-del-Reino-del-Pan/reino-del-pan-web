import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight, BadgeCheck, BadgePercent, Briefcase, ChevronLeft, ChevronRight, Menu, RotateCcw, ShieldCheck,
  TrainFront, TrendingUp, Trophy, X, Landmark, HandCoins, UserPlus, BookOpen, Vote, Users, Home, Dices, HeartHandshake,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { Afiliarse, type Partido } from "../Partido";
import Donar, { pd, useRecaudado } from "./Donar";

// Web oficial del Partido Popular Paniense (PPP). Su líder es el Presidente del
// Estado Paniense. Nombre, logo, color, líder, afiliados y lo recaudado salen
// de la base de datos; las noticias, de TVP.

const AZUL = "#004C98";
const AZUL_OSCURO = "#002a55";
const CELESTE = "#38a8ff";
const NOCHE = "#0a0f1a";
const DISPLAY = { fontFamily: "var(--display-font)" } as const;

const SECCIONES = [
  { id: "presidente", texto: "Presidente" },
  { id: "programa", texto: "Programa" },
  { id: "afiliados", texto: "Afiliados" },
  { id: "actualidad", texto: "Actualidad" },
  { id: "dona", texto: "Dona" },
  { id: "unete", texto: "Afíliate" },
];

type Propuesta = { icono: typeof Landmark; titulo: string; texto: string };
const EJES: { numero: string; titulo: string; lema: string; tarjetas: Propuesta[] }[] = [
  {
    numero: "01", titulo: "Economía que premia el esfuerzo", lema: "Que cada paniense se quede con más de lo que gana.",
    tarjetas: [
      { icono: BadgePercent, titulo: "Menos impuestos", texto: "Rebaja de la carga fiscal para familias y comercios del Estado Paniense." },
      { icono: TrendingUp, titulo: "Subida de sueldos", texto: "Que el trabajo se pague mejor y la economía crezca para todos." },
      { icono: Briefcase, titulo: "Más trabajos", texto: "Nuevos oficios, como el de veterinaria, para que cada ciudadano encuentre su sitio." },
      { icono: Dices, titulo: "A favor del casino", texto: "Ocio y economía van de la mano: apoyo al casino y a quien lo mantiene vivo." },
    ],
  },
  {
    numero: "02", titulo: "Seguridad y segundas oportunidades", lema: "Ley y orden, pero también la oportunidad de volver a empezar.",
    tarjetas: [
      { icono: ShieldCheck, titulo: "Seguridad ciudadana", texto: "Una Policía Panacional bien dotada y leyes que se cumplan." },
      { icono: RotateCcw, titulo: "Ley de segunda oportunidad", texto: "Quien se equivoca y cumple merece empezar de nuevo con las cuentas limpias." },
      { icono: Home, titulo: "Leyes antiokupa", texto: "Tu casa es tuya: protección real de la propiedad." },
    ],
  },
  {
    numero: "03", titulo: "Un Estado al servicio de la gente", lema: "Resolver lo que de verdad importa a los panienses.",
    tarjetas: [
      { icono: BadgeCheck, titulo: "DPI cuanto antes", texto: "Regularizar lo antes posible el DPI de los nuevos ciudadanos." },
      { icono: TrainFront, titulo: "Viajar gratis entre regiones", texto: "Moverse por todo el territorio paniense sin pagar por ello." },
      { icono: Trophy, titulo: "Liga Pokémon y liga de fútbol", texto: "Competiciones oficiales para que la comunidad tenga más vida." },
      { icono: HeartHandshake, titulo: "Atender cada necesidad", texto: "Un Gobierno que escucha y mantiene lo que los ciudadanos necesitan." },
    ],
  },
];

interface Noticia { id: string; title: string; summary?: string; img_url?: string; created_at: string; category?: string }
interface Persona { id: string; avatar: string | null }

// ── Datos ────────────────────────────────────────────────────────────────────
function useGente(partido: Partido) {
  const [lider, setLider] = useState<string | null>(null);
  const [caras, setCaras] = useState<Persona[]>([]);
  useEffect(() => {
    if (!supabase) return;
    const ids = (Array.isArray(partido.afiliaciones) ? partido.afiliaciones : [])
      .map(a => String((a as { user_id?: string })?.user_id || "")).filter(id => /^\d{15,22}$/.test(id));
    const todos = Array.from(new Set([partido.lider_id, ...ids].filter(Boolean) as string[])).slice(0, 120);
    if (!todos.length) return;
    supabase.from("usuarios").select("discord_id, avatar_url").in("discord_id", todos).then(({ data }) => {
      const m = new Map((data || []).map((u: { discord_id: string; avatar_url?: string }) => [String(u.discord_id), u.avatar_url || null]));
      setLider(m.get(String(partido.lider_id)) || null);
      setCaras(ids.filter(id => id !== partido.lider_id && m.get(id) && !/\/embed\/avatars\//.test(String(m.get(id)))).slice(0, 32).map(id => ({ id, avatar: m.get(id) || null })));
    });
  }, [partido.lider_id, partido.afiliaciones]);
  return { lider, caras };
}

function useNoticias() {
  const [noticias, setNoticias] = useState<Noticia[] | null>(null);
  useEffect(() => {
    if (!supabase) return setNoticias([]);
    supabase.from("tvp_news").select("id, title, summary, img_url, created_at, category")
      .not("title", "ilike", "%prueba%").order("created_at", { ascending: false }).limit(3)
      .then(({ data }) => setNoticias((data as Noticia[]) || []));
  }, []);
  return noticias;
}

function useSeccionActiva() {
  const [activa, setActiva] = useState<string | null>(null);
  useEffect(() => {
    const obs = new IntersectionObserver(entradas => {
      const vis = entradas.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (vis) setActiva(vis.target.id === "inicio" ? null : vis.target.id);
    }, { rootMargin: "-40% 0px -50% 0px", threshold: [0, 0.25, 0.5] });
    ["inicio", ...SECCIONES.map(s => s.id)].forEach(id => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, []);
  return activa;
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "numeric", year: "numeric" });

// ── Piezas ───────────────────────────────────────────────────────────────────
const aparecer = {
  initial: { y: 28, opacity: 0 },
  whileInView: { y: 0, opacity: 1 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.55, ease: "easeOut" },
} as const;

/** Titular en dos tonos: blanco/azul + celeste en cursiva. */
function Titular({ a, b, claro = false, className = "" }: { a: string; b: string; claro?: boolean; className?: string }) {
  return (
    <h2 className={`uppercase leading-[0.95] ${className}`} style={DISPLAY}>
      <span style={{ color: claro ? "#fff" : AZUL_OSCURO }}>{a} </span>
      <span className="italic" style={{ color: CELESTE }}>{b}</span>
    </h2>
  );
}

/** Franja de texto en movimiento, alternando relleno y contorno. */
function Cinta({ frases, oscuro = false }: { frases: string[]; oscuro?: boolean }) {
  const color = oscuro ? "#fff" : AZUL;
  const items = Array.from({ length: 8 }, (_, i) => frases[i % frases.length]);
  const fila = (k: string) => (
    <div className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={k === "b"}>
      {items.map((f, i) => (
        <span key={`${k}${i}`} className="whitespace-nowrap text-lg md:text-xl font-extrabold uppercase tracking-wide"
          style={i % 2 ? { color: "transparent", WebkitTextStroke: `1px ${color}` } : { color }}>{f}</span>
      ))}
    </div>
  );
  return (
    <div className="ppp-cinta overflow-hidden py-4 select-none" role="marquee" aria-label={frases.join(" · ")}>
      <div className="ppp-cinta-pista flex w-max">{fila("a")}{fila("b")}</div>
    </div>
  );
}

function Retrato({ url, className = "", gris = false }: { url: string | null; className?: string; gris?: boolean }) {
  return url
    ? <img src={url} alt="Martini, Presidente del Estado Paniense" loading="lazy" className={`object-cover ${gris ? "grayscale" : ""} ${className}`} />
    : <div className={`flex items-center justify-center font-black text-white ${className}`} style={{ backgroundColor: AZUL_OSCURO, ...DISPLAY }} aria-hidden>M</div>;
}

/** Tarjetas apiladas que se pasan con flechas (como un mazo). */
function Mazo({ tarjetas }: { tarjetas: Propuesta[] }) {
  const [i, setI] = useState(0);
  const n = tarjetas.length;
  const fondos = [CELESTE, "#ffffff", AZUL, "#dfeeff"];
  const tintas = ["#04121f", AZUL_OSCURO, "#ffffff", AZUL_OSCURO];
  const t = tarjetas[i];
  const k = i % fondos.length;
  return (
    <div>
      <div className="relative h-72 md:h-80">
        {[2, 1].map(capa => (
          <div key={capa} aria-hidden className="absolute inset-0 rounded-[2rem]"
            style={{ backgroundColor: fondos[(i + capa) % fondos.length], transform: `translate(${capa * 10}px, ${capa * 10}px) rotate(${capa * 1.5}deg)`, opacity: 0.9 }} />
        ))}
        <AnimatePresence mode="wait">
          <motion.article key={i} initial={{ x: 40, opacity: 0, rotate: 2 }} animate={{ x: 0, opacity: 1, rotate: 0 }} exit={{ x: -40, opacity: 0, rotate: -2 }}
            transition={{ duration: 0.3 }} className="absolute inset-0 rounded-[2rem] p-8 md:p-10 flex flex-col justify-between shadow-2xl"
            style={{ backgroundColor: fondos[k], color: tintas[k] }}>
            <div className="space-y-3">
              <h4 className="text-5xl md:text-6xl uppercase leading-[0.95]">{t.titulo}</h4>
              <p className="text-base md:text-lg opacity-80 max-w-md">{t.texto}</p>
            </div>
            <div className="flex items-end justify-between">
              <t.icono size={56} strokeWidth={1.6} aria-hidden />
              <span className="text-sm font-semibold opacity-70">{i + 1} / {n}</span>
            </div>
          </motion.article>
        </AnimatePresence>
      </div>
      <div className="mt-8 flex items-center justify-end gap-3 text-white">
        <span className="text-sm font-semibold text-white/60 mr-2" aria-live="polite">{i + 1} / {n}</span>
        <button type="button" onClick={() => setI((i - 1 + n) % n)} aria-label="Propuesta anterior" className="h-12 w-12 rounded-full border border-white/25 grid place-items-center hover:bg-white/10"><ChevronLeft /></button>
        <button type="button" onClick={() => setI((i + 1) % n)} aria-label="Propuesta siguiente" className="h-12 w-12 rounded-full border border-white/25 grid place-items-center hover:bg-white/10"><ChevronRight /></button>
      </div>
    </div>
  );
}

/** Urna con la papeleta: ilustración para «Preséntate». */
function Urna() {
  return (
    <svg viewBox="0 0 320 260" className="w-full max-w-sm" role="img" aria-label="Urna electoral">
      <rect x="2" y="2" width="316" height="256" fill="none" stroke={CELESTE} strokeWidth="3" />
      <rect x="70" y="120" width="180" height="110" rx="10" fill={AZUL} />
      <rect x="120" y="116" width="80" height="10" rx="4" fill={AZUL_OSCURO} />
      <rect x="128" y="40" width="64" height="86" rx="6" fill="#fff" stroke={AZUL} strokeWidth="4" transform="rotate(-6 160 83)" />
      <path d="M142 84l12 12 24-26" fill="none" stroke={CELESTE} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" transform="rotate(-6 160 83)" />
      <text x="160" y="185" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="800" fontFamily="var(--display-font)">PPP</text>
      <rect x="236" y="54" width="20" height="96" rx="4" fill={CELESTE} transform="rotate(32 246 102)" />
    </svg>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────
export default function WebPPP({ partido }: { partido: Partido }) {
  const { lider, caras } = useGente(partido);
  const noticias = useNoticias();
  const activa = useSeccionActiva();
  const [recarga, setRecarga] = useState(0);
  const recaudado = useRecaudado(partido.id, recarga);
  const [menu, setMenu] = useState(false);
  const afiliados = Array.isArray(partido.afiliaciones) ? partido.afiliaciones.length : 0;
  const [eje, setEje] = useState(0);

  return (
    <div className="ppp min-h-screen bg-white text-slate-900 overflow-x-clip">
      <style>{`
        @keyframes ppp-cinta { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        .ppp-cinta-pista { animation: ppp-cinta 38s linear infinite }
        .ppp-cinta:hover .ppp-cinta-pista { animation-play-state: paused }
        @media (prefers-reduced-motion: reduce) { .ppp-cinta-pista { animation: none } }
        html { scroll-behavior: smooth }
        .ppp, .ppp * { font-size-adjust: none }
      `}</style>

      {/* ── Menú flotante en cápsula ─────────────────────────────────────── */}
      <header className="fixed inset-x-0 top-3 z-50 px-3">
        <div className="mx-auto max-w-5xl flex items-center gap-1 rounded-2xl border border-white/40 bg-white/85 p-1.5 shadow-lg backdrop-blur-md">
          <a href="#inicio" className="flex items-center gap-2 rounded-xl px-2 py-1.5 shrink-0" style={{ backgroundColor: AZUL }}>
            {partido.logo_url
              ? <img src={partido.logo_url} alt="Partido Popular Paniense" className="h-7 w-7 object-contain" />
              : <span className="font-extrabold text-white px-1">Partido Popular Paniense</span>}
          </a>
          <nav className="hidden md:flex flex-1 items-center justify-center gap-0.5" aria-label="Secciones">
            {SECCIONES.map(s => (
              <a key={s.id} href={`#${s.id}`} aria-current={activa === s.id ? "true" : undefined}
                className="rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors"
                style={activa === s.id ? { backgroundColor: AZUL, color: "#fff" } : { color: "#334155" }}>{s.texto}</a>
            ))}
          </nav>
          <div className="flex-1 md:hidden" />
          <button type="button" className="md:hidden rounded-xl p-2 text-slate-700" aria-label={menu ? "Cerrar menú" : "Abrir menú"} aria-expanded={menu} onClick={() => setMenu(v => !v)}>
            {menu ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {menu && (
          <nav className="md:hidden mx-auto mt-2 max-w-5xl rounded-2xl bg-white p-2 shadow-lg" aria-label="Secciones">
            {SECCIONES.map(s => <a key={s.id} href={`#${s.id}`} onClick={() => setMenu(false)} className="block rounded-xl px-4 py-3 font-semibold text-slate-700 hover:bg-slate-100">{s.texto}</a>)}
          </nav>
        )}
      </header>

      {/* ── Botones flotantes Afíliate / Dona ───────────────────────────── */}
      <div className="fixed bottom-4 right-4 z-50 flex gap-1.5 rounded-2xl bg-slate-900/85 p-1.5 shadow-xl backdrop-blur">
        <a href="#unete" className="rounded-xl px-5 py-2.5 text-sm font-bold text-white" style={{ backgroundColor: AZUL }}>Afíliate</a>
        <a href="#dona" className="rounded-xl border border-white/25 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10">Dona</a>
      </div>

      <main>
        {/* ── Portada a sangre, teñida de azul ──────────────────────────── */}
        <section id="inicio" className="relative isolate min-h-[640px] md:min-h-[720px] flex items-end overflow-hidden text-white" style={{ backgroundColor: AZUL }}>
          <div aria-hidden className="absolute inset-y-0 right-0 w-full md:w-[62%] -z-10">
            <Retrato url={lider} gris className="h-full w-full text-[22rem] opacity-60 mix-blend-luminosity" />
          </div>
          <div aria-hidden className="absolute inset-0 -z-10" style={{ background: `linear-gradient(90deg, ${AZUL} 0%, ${AZUL} 45%, ${AZUL}b3 65%, ${AZUL}40 100%)` }} />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 -z-10" style={{ background: `linear-gradient(transparent, ${AZUL_OSCURO})` }} />
          <div className="mx-auto w-full max-w-6xl px-5 pb-24 pt-32">
            <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6 }} className="max-w-xl space-y-6 [text-shadow:0_1px_12px_rgba(0,20,60,0.45)]">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em]">
                <Landmark size={14} aria-hidden /> El partido del Presidente
              </p>
              <h1 className="text-[5.5rem] md:text-[10rem] uppercase leading-[0.95]" style={DISPLAY}>
                Todo lo posible<br /><span className="italic" style={{ color: CELESTE }}>y un poco más</span>
              </h1>
              <p className="text-lg md:text-xl text-white/90 leading-relaxed">
                Menos impuestos, más trabajo, seguridad en las calles y un Estado que resuelve los problemas de la gente.
                El Partido Popular Paniense gobierna para todos los panienses, pero no podemos hacerlo sin ti:{" "}
                <a href="#unete" className="font-bold underline underline-offset-4">afíliate</a> y hagámoslo posible.
              </p>
            </motion.div>
          </div>
        </section>

        {/* ── Dos tarjetas destacadas ───────────────────────────────────── */}
        <section aria-label="Destacados" className="mx-auto max-w-6xl px-5 -mt-10 relative z-10 grid gap-6 md:grid-cols-2">
          <motion.a {...aparecer} href="#presidente" className="group relative overflow-hidden rounded-3xl p-8 min-h-[220px] flex flex-col justify-end text-white shadow-xl"
            style={{ background: `linear-gradient(135deg, ${NOCHE}, ${AZUL_OSCURO})` }}>
            <div aria-hidden className="absolute right-0 bottom-0 h-full w-1/2"><Retrato url={lider} className="h-full w-full opacity-90 text-8xl" /></div>
            <div aria-hidden className="absolute inset-0" style={{ background: `linear-gradient(90deg, ${NOCHE} 45%, transparent)` }} />
            <div className="relative space-y-2 max-w-[60%]">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/60">Nuestro líder</p>
              <p className="text-5xl md:text-6xl uppercase leading-[0.95]" style={DISPLAY}>El Presidente del Estado Paniense</p>
              <span className="inline-flex items-center gap-1 rounded-md px-3 py-1 text-sm font-bold" style={{ backgroundColor: CELESTE, color: NOCHE }}>Conócelo <ArrowRight size={14} aria-hidden /></span>
            </div>
          </motion.a>
          <motion.a {...aparecer} href="#programa" className="group relative overflow-hidden rounded-3xl p-8 min-h-[220px] flex flex-col justify-end text-white shadow-xl"
            style={{ background: `linear-gradient(135deg, ${AZUL}, #2f7ee0)` }}>
            {partido.logo_url && <img src={partido.logo_url} alt="" aria-hidden className="absolute -right-6 -top-6 h-48 w-48 object-contain opacity-20" />}
            <div className="relative space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">Nuestro programa</p>
              <p className="text-3xl md:text-4xl leading-[1.15] font-bold">3 ejes y 11 propuestas para el Estado Paniense</p>
              <span className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1 text-sm font-bold" style={{ color: AZUL }}>Léelo aquí <ArrowRight size={14} aria-hidden /></span>
            </div>
          </motion.a>
        </section>

        {/* ── Hazlo posible + cinta + baldosas ──────────────────────────── */}
        <section className="pt-24 pb-20 text-center">
          <Titular a="Hazlo" b="posible" className="text-[6rem] md:text-[11rem] px-5" />
          <div className="mt-6"><Cinta frases={["Menos impuestos", "Más trabajo", "Más seguridad", "Más Estado Paniense"]} /></div>
          <div className="mx-auto max-w-5xl px-5 mt-8 space-y-3">
            <p className="text-2xl md:text-3xl font-extrabold uppercase" style={{ color: AZUL_OSCURO }}>
              Lee nuestro programa <a href="#programa" className="underline underline-offset-4">aquí</a> <span aria-hidden>👉</span>
            </p>
            <p className="text-2xl md:text-3xl font-extrabold uppercase" style={{ color: AZUL_OSCURO }}>Ayúdanos a hacerlo realidad <span aria-hidden>👇</span></p>
          </div>
          <div className="mx-auto max-w-6xl px-5 mt-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              { texto: "Dona", href: "#dona", icono: HandCoins },
              { texto: "Afíliate", href: "#unete", icono: UserPlus },
              { texto: "Programa", href: "#programa", icono: BookOpen },
              { texto: "Candidaturas", href: "#candidatura", icono: Vote },
              { texto: "Hemiciclo", href: "/Politics", icono: Users },
            ].map(({ texto, href, icono: Icono }, i) => (
              <motion.a key={texto} {...aparecer} transition={{ ...aparecer.transition, delay: i * 0.05 }} href={href}
                className={`group relative [container-type:inline-size] aspect-[4/3] sm:aspect-[5/8] overflow-hidden flex items-center justify-center text-white ${i === 4 ? "col-span-2 sm:col-span-1 aspect-[8/3]" : ""}`}
                style={{ backgroundColor: i % 2 ? AZUL_OSCURO : AZUL }}>
                <Icono aria-hidden strokeWidth={1.2} className="absolute h-3/4 w-3/4 opacity-15 transition-transform duration-500 group-hover:scale-110" />
                                <span className="relative text-[min(4.5rem,30cqw)] uppercase italic leading-none px-2 text-center" style={DISPLAY}>{texto}</span>
              </motion.a>
            ))}
          </div>
        </section>

        {/* ── El Presidente ─────────────────────────────────────────────── */}
        <section id="presidente" className="scroll-mt-24 bg-[#eef4fb] py-24">
          <div className="mx-auto max-w-6xl px-5 grid md:grid-cols-[1fr_1.3fr] gap-12 items-center">
            <motion.div {...aparecer} className="relative mx-auto w-full max-w-sm">
              <div className="aspect-[4/5] overflow-hidden rounded-2xl shadow-2xl"><Retrato url={lider} className="h-full w-full text-9xl" /></div>
              <div className="absolute -bottom-5 left-5 right-5 rounded-xl bg-white p-4 shadow-lg">
                <p className="text-xl font-bold" style={{ color: AZUL_OSCURO }}>Martini</p>
                <p className="text-sm text-slate-500">Presidente del Estado Paniense · Líder del PPP</p>
              </div>
            </motion.div>
            <motion.div {...aparecer} className="space-y-6">
              <Titular a="El" b="Presidente" className="text-7xl md:text-[9rem]" />
              <p className="text-lg text-slate-600 leading-relaxed">
                Fundador y líder del Partido Popular Paniense, Martini preside el Estado Paniense y coordina sus reformas.
                Con él, el PPP ha pasado de las propuestas a los hechos: gobernar para todos los panienses.
              </p>
              <blockquote className="border-l-4 pl-5 text-xl italic text-slate-800" style={{ borderColor: AZUL }}>
                «Haremos todo lo que se pueda y un poco más de lo que se pueda, si es que eso es posible. Y haremos todo lo posible e incluso lo imposible, si es que lo imposible es posible.»
              </blockquote>
              <Link href="/gobierno" className="inline-flex items-center gap-2 rounded-full border-2 px-6 py-2.5 font-bold hover:bg-white" style={{ borderColor: AZUL, color: AZUL }}>
                Conoce el Gobierno <ArrowRight size={18} aria-hidden />
              </Link>
            </motion.div>
          </div>
        </section>

        {/* ── Programa: números en contorno + mazo de tarjetas ─────────── */}
        <section id="programa" className="scroll-mt-24 py-24 text-white" style={{ backgroundColor: NOCHE }}>
          <div className="mx-auto max-w-6xl px-5">
            <motion.div {...aparecer} className="space-y-3 mb-14">
              <p className="text-sm font-bold uppercase tracking-[0.25em]" style={{ color: CELESTE }}>Programa · 3 ejes</p>
              <h2 className="text-6xl md:text-8xl leading-[0.95] max-w-4xl uppercase">Un Estado que funciona <span style={{ color: CELESTE }}>para todos</span></h2>
            </motion.div>
            <div className="flex gap-2 mb-10" role="tablist" aria-label="Ejes del programa">
              {EJES.map((e, k) => (
                <button key={e.numero} type="button" role="tab" aria-selected={eje === k} onClick={() => setEje(k)}
                  className="rounded-full px-4 py-2 text-sm font-bold border transition-colors"
                  style={eje === k ? { backgroundColor: CELESTE, borderColor: CELESTE, color: NOCHE } : { borderColor: "#ffffff33", color: "#fff" }}>
                  {e.numero}
                </button>
              ))}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={eje} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.3 }}
                className="grid md:grid-cols-[0.8fr_1.4fr] gap-10 md:gap-16 items-start" role="tabpanel">
                <div className="space-y-4">
                  <p className="text-[9rem] md:text-[12rem] leading-none font-bold" aria-hidden style={{ color: "transparent", WebkitTextStroke: `2px ${CELESTE}` }}>{EJES[eje].numero}</p>
                  <h3 className="text-4xl md:text-5xl uppercase leading-[0.95]">{EJES[eje].titulo}</h3>
                  <p className="text-white/60">{EJES[eje].lema}</p>
                </div>
                <Mazo key={eje} tarjetas={EJES[eje].tarjetas} />
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* ── Afiliados ─────────────────────────────────────────────────── */}
        <section id="afiliados" className="scroll-mt-24 py-24 overflow-hidden">
          <div className="mx-auto max-w-6xl px-5">
            <motion.h2 {...aparecer} className="text-[4.5rem] md:text-[11rem] uppercase leading-[0.9]" style={{ color: AZUL_OSCURO }}>
              {afiliados.toLocaleString("es-ES")} panienses,<br /><span style={{ color: CELESTE }}>un proyecto</span>
            </motion.h2>
            <div className="mt-14 grid md:grid-cols-[1fr_auto_1fr] gap-6 items-center">
              <div className="hidden md:grid grid-cols-4 gap-2">
                {caras.slice(0, 16).map(c => <img key={c.id} src={c.avatar || ""} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} className="aspect-square w-full rounded-lg object-cover grayscale hover:grayscale-0 transition" />)}
              </div>
              <motion.figure {...aparecer} className="mx-auto w-64 md:w-80">
                <div className="aspect-[3/4] overflow-hidden rounded-2xl shadow-2xl"><Retrato url={lider} gris className="h-full w-full text-9xl" /></div>
                <figcaption className="mt-3">
                  <p className="text-xl font-semibold">Martini</p>
                  <p className="text-sm text-slate-500">Presidente del Estado Paniense y líder del PPP</p>
                </figcaption>
              </motion.figure>
              <div className="grid grid-cols-8 md:grid-cols-4 gap-2">
                {caras.slice(16, 32).map(c => <img key={c.id} src={c.avatar || ""} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} className="aspect-square w-full rounded-lg object-cover grayscale hover:grayscale-0 transition" />)}
              </div>
            </div>
            <p className="mt-8 text-center text-slate-500">Afiliados del PPP según el registro de Electa.</p>
          </div>
        </section>

        {/* ── Actualidad (TVP) ──────────────────────────────────────────── */}
        <section id="actualidad" className="scroll-mt-24 py-20 border-t border-slate-200">
          <div className="text-center px-5"><Titular a="Última" b="hora" className="text-[6rem] md:text-[11rem]" /></div>
          <div className="mt-4"><Cinta frases={["Léelo todo", "Actualidad del Estado Paniense"]} /></div>
          <div className="mx-auto max-w-6xl px-5 mt-10 grid gap-10 md:grid-cols-3">
            {noticias === null && <p className="md:col-span-3 text-center text-slate-500" role="status">Cargando noticias…</p>}
            {noticias?.length === 0 && <p className="md:col-span-3 text-center text-slate-500">No hay noticias todavía.</p>}
            {noticias?.map(n => (
              <motion.article key={n.id} {...aparecer} className="space-y-3">
                <Link href="/tvp" className="block group">
                  <div className="aspect-[7/10] overflow-hidden" style={{ backgroundColor: AZUL }}>
                    {n.img_url
                      ? <img src={n.img_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      : <div className="h-full w-full grid place-items-center text-white/30 text-7xl" style={DISPLAY}>TVP</div>}
                  </div>
                  <h3 className="mt-3 text-4xl uppercase leading-[0.95] group-hover:underline" style={{ color: AZUL_OSCURO }}>{n.title}</h3>
                </Link>
                {n.summary && <p className="text-slate-600 line-clamp-3">{n.summary}</p>}
                <p className="text-sm text-slate-500">{fechaCorta(n.created_at)} · TVP</p>
              </motion.article>
            ))}
          </div>
        </section>

        {/* ── Dona ──────────────────────────────────────────────────────── */}
        <section id="dona" className="scroll-mt-24 py-20 bg-[#eef4fb]">
          <div className="mx-auto max-w-6xl px-5 grid md:grid-cols-2 gap-12 items-center">
            <motion.div {...aparecer} className="text-center md:text-left space-y-4">
              <p className="text-4xl md:text-5xl font-light uppercase" style={{ color: AZUL_OSCURO }}>Apoya al PPP,</p>
              <p className="text-[7rem] md:text-[11rem] uppercase leading-none" style={DISPLAY}>
                <span style={{ color: AZUL_OSCURO }}>dona </span><span className="italic" style={{ color: CELESTE }}>Ᵽ</span>
              </p>
              <p className="text-lg text-slate-600 max-w-md mx-auto md:mx-0">
                Cada paneda cuenta. La mitad de tu donación va al partido y la otra mitad al Estado Paniense.
              </p>
              {recaudado && (
                <div className="inline-flex gap-6 rounded-2xl bg-white px-6 py-4 shadow-sm">
                  <div><p className="text-2xl font-extrabold" style={{ color: AZUL }}>{pd(recaudado.total)}</p><p className="text-xs uppercase tracking-wider text-slate-500">recaudado por el PPP</p></div>
                  <div><p className="text-2xl font-extrabold" style={{ color: AZUL }}>{recaudado.donaciones.toLocaleString("es-ES")}</p><p className="text-xs uppercase tracking-wider text-slate-500">donaciones</p></div>
                </div>
              )}
            </motion.div>
            <motion.div {...aparecer} className="rounded-3xl bg-white p-6 md:p-8 shadow-xl">
              <Donar siglas={partido.siglas} color={AZUL} onDonado={() => setRecarga(v => v + 1)} />
            </motion.div>
          </div>
        </section>

        {/* ── Preséntate ────────────────────────────────────────────────── */}
        <section id="candidatura" className="scroll-mt-24 py-20">
          <div className="mx-auto max-w-6xl px-5 grid md:grid-cols-2 gap-12 items-center">
            <motion.div {...aparecer} className="text-center space-y-5">
              <p className="text-4xl md:text-5xl font-light" style={{ color: AZUL_OSCURO }}>Preséntate como</p>
              <p className="text-[6rem] md:text-[9rem] uppercase leading-none" style={DISPLAY}>
                <span className="italic" style={{ color: CELESTE }}>candidato </span><span style={{ color: AZUL_OSCURO }}>PPP</span>
              </p>
              <p className="text-slate-600 max-w-md mx-auto">
                Los afiliados pueden ir en las listas del partido a las elecciones generales y regionales de Electa.
              </p>
              <Link href="/electa" className="inline-block rounded-full border-2 px-10 py-3 font-bold uppercase text-sm hover:bg-slate-50" style={{ borderColor: AZUL_OSCURO, color: AZUL_OSCURO }}>
                Ver elecciones
              </Link>
            </motion.div>
            <motion.div {...aparecer} className="flex justify-center"><Urna /></motion.div>
          </div>
        </section>

        {/* ── ¿Quieres formar parte? ────────────────────────────────────── */}
        <section id="unete" className="scroll-mt-24 relative overflow-hidden py-24 text-white" style={{ background: `linear-gradient(135deg, ${AZUL} 0%, ${AZUL_OSCURO} 100%)` }}>
          {partido.logo_url && <img src={partido.logo_url} alt="" aria-hidden className="absolute -right-20 -bottom-20 h-96 w-96 object-contain opacity-10" />}
          <div className="relative mx-auto max-w-6xl px-5 grid md:grid-cols-2 gap-12 items-center">
            <motion.div {...aparecer} className="space-y-5">
              <h2 className="text-7xl md:text-8xl uppercase leading-[0.95]">¿Quieres formar parte de lo que viene?</h2>
              <p className="text-xl text-white/80">Si has llegado hasta aquí, ya eres un poco del PPP. Afíliate con tu cuenta de Discord en un clic y recibirás el rol del partido en el servidor.</p>
            </motion.div>
            <div className="flex justify-center md:justify-end [&_section]:max-w-md">
              <Afiliarse partido={partido} color="#ffffff" texto={AZUL} />
            </div>
          </div>
        </section>
      </main>

      {/* ── Pie ──────────────────────────────────────────────────────────── */}
      <footer className="text-white" style={{ backgroundColor: AZUL_OSCURO }}>
        <div className="border-b border-white/10" style={{ backgroundColor: AZUL }}><Cinta oscuro frases={["El partido del Presidente", "Todo lo posible y un poco más"]} /></div>
        <div className="mx-auto max-w-6xl px-5 py-14 grid gap-10 md:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4">
            <p className="text-sm text-white/70 max-w-xs">El partido que gobierna el Estado Paniense. Hagámoslo posible juntos.</p>
            <a href="#unete" className="inline-block rounded-lg px-5 py-2.5 text-sm font-bold" style={{ backgroundColor: CELESTE, color: NOCHE }}>Afíliate al PPP</a>
          </div>
          <nav className="grid grid-cols-2 gap-3 text-sm text-white/80" aria-label="Pie">
            {SECCIONES.map(s => <a key={s.id} href={`#${s.id}`} className="hover:text-white">{s.texto}</a>)}
            <Link href="/Politics" className="hover:text-white">Hemiciclo</Link>
            <Link href="/gobierno" className="hover:text-white">Gobierno</Link>
          </nav>
        </div>
        <div className="mx-auto max-w-6xl px-5 pb-10">
          <div className="flex items-baseline gap-x-3 md:gap-x-5">
            {partido.logo_url && <img src={partido.logo_url} alt="" className="h-8 md:h-[3.9rem] w-auto shrink-0 object-contain object-bottom" />}
            <p className="min-w-0 text-4xl md:text-7xl font-black tracking-tight leading-none" style={{ fontFamily: "inherit" }}>Partido Popular Paniense</p>
          </div>
          <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/50">
            <p>© {new Date().getFullYear()} Partido Popular Paniense · Estado Paniense</p>
            <p>Datos en tiempo real desde Electa y TVP</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
