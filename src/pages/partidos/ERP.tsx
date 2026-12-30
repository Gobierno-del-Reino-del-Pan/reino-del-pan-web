import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ArrowUp, Menu, X, Plus, Minus, CheckCircle2, Landmark, Scale, HandCoins, CalendarDays, Megaphone } from "lucide-react";
import { Afiliarse, type Partido } from "../Partido";
import Donar, { pd, useRecaudado } from "./Donar";
import GraficaRecaudado from "./GraficaRecaudado";
import { fechaCorta, fechaLarga, fuentes, grande, useGente, useNombre, useNoticias, useSeccionActiva } from "./comun";

// Web de Esquerra Republicana Paniense (ERP). Estructura como la de NOX, con
// las animaciones de la del Frente Negro (cintas, acordeón, titulares). Tipografía
// propia: Zilla Slab en titulares y Work Sans en el texto (libres).

const CORAL = "#F95838";
const TINTA = "#1c1830";
const PAPEL = "#fbf6ef";
const SOL = "#ffd23f";

const CSS = `${fuentes("ERP Slab", "zilla-slab", [500, 700])}${fuentes("ERP Sans", "work-sans", [400, 500, 700])}
.erp, .erp * { font-size-adjust: none; }
.erp { font-family: 'ERP Sans', 'Work Sans', system-ui, sans-serif; }
.erp h1, .erp h2, .erp h3, .erp h4, .erp .erp-s { font-family: 'ERP Slab', 'Zilla Slab', Georgia, serif; font-size-adjust: none; font-weight: revert-layer; letter-spacing: -0.015em; }
@keyframes erp-cinta { from { transform: translateX(0) } to { transform: translateX(-50%) } }
.erp-cinta { animation: erp-cinta 40s linear infinite; }
.erp-cinta-r { animation: erp-cinta 46s linear infinite reverse; }
@media (prefers-reduced-motion: reduce) { .erp-cinta, .erp-cinta-r { animation: none; } }`;

const SECCIONES = [
  { id: "republica", texto: "Quiénes somos" },
  { id: "propuestas", texto: "Propuestas" },
  { id: "campanas", texto: "Campañas" },
  { id: "organizacion", texto: "Organización" },
  { id: "actualidad", texto: "Actualidad" },
  { id: "transparencia", texto: "Transparencia" },
];

const MENU = [
  { titulo: "Somos Esquerra Republicana", enlaces: [["#republica", "Quiénes somos"], ["#organizacion", "Cómo nos organizamos"]] },
  { titulo: "Propuestas", enlaces: [["#propuestas", "Nuestras propuestas"], ["#campanas", "Campañas"]] },
  { titulo: "Actualidad", enlaces: [["#actualidad", "Noticias"], ["/tvp", "TVP"]] },
  { titulo: "Transparencia", enlaces: [["#transparencia", "Portal de transparencia"], ["#dona", "Donar"]] },
  { titulo: "Estado Paniense", enlaces: [["/partidos", "Hemiciclo"], ["/electa", "Electa"]] },
] as const;

// Provisional: el partido aún no ha registrado su programa en Electa.
const PROPUESTAS = [
  { titulo: "Una república de iguales", texto: "Las mismas oportunidades para cada paniense, llegue cuando llegue y venga de donde venga." },
  { titulo: "Sueldos dignos y trabajo estable", texto: "Más trabajos en el servidor, salarios justos y menos precariedad para quien empieza." },
  { titulo: "Vivienda para vivir, no para especular", texto: "Vivienda asequible y límites a la especulación con casas vacías." },
  { titulo: "Servicios públicos fuertes", texto: "Sanidad, educación y transporte públicos, de calidad y al alcance de todos." },
  { titulo: "Las regiones deciden", texto: "Más voz y más competencias para cada región: la política se hace cerca de la gente." },
  { titulo: "Cuentas claras", texto: "Cada paneda pública, a la vista. Transparencia total en el Gobierno y en el partido." },
];

const CARTELES = [
  { arriba: "Elecciones", centro: "Un Estado para vivir", abajo: "Vota ERP", fondo: CORAL, tinta: "#fff", giro: -3 },
  { arriba: "Sin regiones", centro: "No hay Estado", abajo: "Declaración republicana", fondo: PAPEL, tinta: TINTA, giro: 2 },
  { arriba: "La encuesta popular", centro: "Ahora habla la gente", abajo: "Participa", fondo: SOL, tinta: TINTA, giro: -1.5 },
  { arriba: "Esquerra", centro: "La esperanza es la mejor respuesta", abajo: "Republicana Paniense", fondo: TINTA, tinta: SOL, giro: 3 },
];

const aparecer = {
  initial: { y: 26, opacity: 0 },
  whileInView: { y: 0, opacity: 1 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.55, ease: "easeOut" },
} as const;

function Ir({ to, children, className, onClick }: { to: string; children: React.ReactNode; className?: string; onClick?: () => void }) {
  return to.startsWith("#")
    ? <a href={to} className={className} onClick={onClick}>{children}</a>
    : <Link href={to} className={className} onClick={onClick}>{children}</Link>;
}

/** Logotipo tal cual, sin marco ni fondo. */
function Logo({ partido, className = "h-10" }: { partido: Partido; className?: string }) {
  return partido.logo_url
    ? <img src={partido.logo_url} alt="Esquerra Republicana Paniense" className={`w-auto shrink-0 object-contain ${className}`} />
    : <span className={`erp-s inline-flex items-center text-2xl font-bold ${className}`} style={{ color: CORAL }}>ERP</span>;
}

/** Cinta en movimiento (como en la web del Frente Negro). */
function Cinta({ texto, fondo, color, inversa = false }: { texto: string; fondo: string; color: string; inversa?: boolean }) {
  const trozo = Array.from({ length: 8 }, (_, i) => (
    <span key={i} className="erp-s mx-6 inline-flex items-center gap-6 text-3xl font-bold md:text-5xl">
      {texto}<span aria-hidden style={{ color: inversa ? TINTA : SOL }}>★</span>
    </span>
  ));
  return (
    <div className="overflow-hidden whitespace-nowrap py-4" style={{ backgroundColor: fondo, color }} aria-hidden>
      <div className={`${inversa ? "erp-cinta-r" : "erp-cinta"} inline-flex`}>{trozo}{trozo}</div>
    </div>
  );
}

/** Pasos con indicador lateral (como en la web de NOX). */
function Historia({ pasos }: { pasos: { titulo: React.ReactNode; texto: string; dato: string; etiqueta: string; I: typeof Landmark }[] }) {
  const [activo, setActivo] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const obs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setActivo(Number((e.target as HTMLElement).dataset.paso)); }), { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach(el => el && obs.observe(el));
    return () => obs.disconnect();
  }, [pasos.length]);
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 md:px-8 lg:grid-cols-[3rem_1fr]">
      <div className="hidden lg:block">
        <div className="sticky top-[45vh] mt-[30vh] flex flex-col items-center gap-3" aria-hidden>
          {pasos.map((_, i) => <span key={i} className="block w-1.5 rounded-full transition-all duration-300" style={{ height: i === activo ? 40 : 10, backgroundColor: i === activo ? CORAL : `${TINTA}30` }} />)}
        </div>
      </div>
      <div>
        {pasos.map((p, i) => (
          <div key={i} ref={el => { refs.current[i] = el; }} data-paso={i} className="grid min-h-[70vh] items-center gap-10 py-14 md:grid-cols-[1.2fr_1fr]">
            <motion.div {...aparecer}>
              <h2 className="text-[clamp(2.6rem,7vw,5.5rem)] font-bold leading-[0.98]" style={{ color: TINTA }}>{p.titulo}</h2>
              <p className="mt-5 max-w-lg text-lg" style={{ color: `${TINTA}b3` }}>{p.texto}</p>
            </motion.div>
            <motion.div {...aparecer} className="flex justify-center md:justify-end">
              <div className={`w-full max-w-xs rounded-3xl p-6 shadow-2xl ${i % 2 ? "md:-rotate-2" : "md:rotate-2"}`} style={{ backgroundColor: i === 1 ? SOL : i === 2 ? TINTA : CORAL, color: i === 1 ? TINTA : "#fff" }}>
                <p.I className="h-8 w-8" />
                <p className="erp-s mt-4 text-5xl font-bold tabular-nums">{p.dato}</p>
                <p className="mt-1 text-sm font-bold uppercase tracking-widest opacity-75">{p.etiqueta}</p>
              </div>
            </motion.div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ERP({ partido }: { partido: Partido }) {
  const [menu, setMenu] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(0);
  const [barra, setBarra] = useState(true);
  const [importe, setImporte] = useState<number | undefined>(undefined);
  const [recarga, setRecarga] = useState(0);
  const [verLider, setVerLider] = useState(false);
  const { lider } = useGente(partido, 0);
  const noticias = useNoticias(3);
  const recaudado = useRecaudado(partido.id, recarga);
  const activa = useSeccionActiva(SECCIONES.map(s => s.id));
  const nombreLider = useNombre(partido.lider_id, partido.lider_username) || "Presidencia de ERP";

  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  function elegir(v: number) {
    setImporte(v);
    document.getElementById("dona")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="erp min-h-screen overflow-x-clip" style={{ backgroundColor: PAPEL, color: TINTA }}>
      <style>{CSS}</style>

      {/* Cabecera */}
      <header className="fixed inset-x-0 top-0 z-40 border-b backdrop-blur-md" style={{ backgroundColor: `${PAPEL}eb`, borderColor: `${TINTA}14` }}>
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:px-8">
          <a href="#inicio" aria-label="Esquerra Republicana Paniense, inicio"><Logo partido={partido} className="h-11 md:h-12" /></a>
          <nav className="ml-6 hidden items-center gap-6 text-sm font-semibold xl:flex" aria-label="Secciones">
            {SECCIONES.map(s => (
              <a key={s.id} href={`#${s.id}`} className="relative py-1 transition-colors" style={{ color: activa === s.id ? CORAL : `${TINTA}cc` }}>
                {s.texto}
                {activa === s.id && <motion.span layoutId="erp-subrayado" className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full" style={{ backgroundColor: CORAL }} />}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href="#unete" className="rounded-full px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white md:text-sm" style={{ backgroundColor: CORAL }}><span className="sm:hidden">Únete</span><span className="hidden sm:inline">Hazte republicana/o</span></a>
            <button type="button" onClick={() => setMenu(true)} className="grid h-11 w-11 place-items-center rounded-full" aria-label="Abrir menú"><Menu className="h-6 w-6" /></button>
          </div>
        </div>
      </header>

      {/* Menú lateral */}
      <AnimatePresence>
        {menu && (
          <>
            <motion.div className="fixed inset-0 z-50 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
            <motion.nav initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 260 }}
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto px-8 py-6 text-white" style={{ backgroundColor: CORAL }} aria-label="Menú">
              <button type="button" onClick={() => setMenu(false)} className="ml-auto grid h-10 w-10 place-items-center rounded-full hover:bg-white/15" aria-label="Cerrar menú"><X className="h-6 w-6" /></button>
              <div className="mt-4 space-y-1">
                {MENU.map((col, i) => (
                  <motion.div key={col.titulo} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.05 * i + 0.1 }} className="border-b border-white/25 py-4">
                    <p className="erp-s text-2xl font-bold">{col.titulo}</p>
                    <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      {col.enlaces.map(([h, t]) => <Ir key={t} to={h} onClick={() => setMenu(false)} className="text-white/85 underline-offset-4 hover:text-white hover:underline">{t}</Ir>)}
                    </div>
                  </motion.div>
                ))}
              </div>
              <div className="mt-auto flex flex-col gap-2 pt-8">
                <a href="#unete" onClick={() => setMenu(false)} className="rounded-full bg-white px-5 py-3 text-center text-sm font-bold uppercase tracking-wider" style={{ color: CORAL }}>Hazte republicana/o</a>
                <a href="#dona" onClick={() => setMenu(false)} className="rounded-full border-2 border-white px-5 py-3 text-center text-sm font-bold uppercase tracking-wider">Haz una donación</a>
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>

      {/* Portada */}
      <section id="inicio" className="relative overflow-hidden pt-20" style={{ backgroundColor: TINTA, color: "#fff" }}>
        <div className="absolute inset-0">
          {lider && <img src={grande(lider, 1024)} alt="" className="h-full w-full object-cover opacity-30 grayscale" />}
          <div className="absolute inset-0" style={{ background: `linear-gradient(100deg, ${TINTA} 30%, ${TINTA}cc 55%, ${CORAL}66)` }} />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-14 md:px-8 md:pb-24 md:pt-24">
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-sm font-bold uppercase tracking-[0.22em]" style={{ color: SOL }}>
            {partido.ideologia || "Izquierda independiente"} · Estado Paniense
          </motion.p>
          <h1 className="mt-5 max-w-5xl text-[clamp(3rem,8.5vw,7.5rem)] font-bold leading-[1]">
            {["La izquierda", "que se hace", "desde abajo."].map((linea, i) => (
              <motion.span key={linea} className="block" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 * i + 0.1, duration: 0.6 }}
                style={i === 2 ? { color: CORAL } : undefined}>{linea}</motion.span>
            ))}
          </h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }} className="mt-6 max-w-xl text-lg text-white/80 md:text-xl">
            Esquerra Republicana Paniense: independientes, de izquierdas y al lado de cada región. Hazte republicana o republicano hoy.
          </motion.p>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href="#unete" className="inline-flex items-center gap-2 rounded-full px-7 py-4 text-sm font-bold uppercase tracking-wider text-white" style={{ backgroundColor: CORAL }}>Únete a ERP <ArrowRight className="h-4 w-4" /></a>
            <a href="#propuestas" className="inline-flex items-center gap-2 rounded-full border-2 border-white/40 px-7 py-4 text-sm font-bold uppercase tracking-wider hover:bg-white/10">Nuestras propuestas</a>
          </div>
        </div>
        {/* Barra de datos (sin afiliados) */}
        <div className="relative border-t border-white/10" style={{ backgroundColor: `${CORAL}26` }}>
          <dl className="mx-auto grid max-w-7xl grid-cols-2 px-4 md:grid-cols-4 md:divide-x md:divide-white/10 md:px-8">
            {[
              { v: recaudado ? pd(recaudado.total) : "—", t: "Recaudado" },
              { v: recaudado ? String(recaudado.donaciones) : "—", t: "Donaciones" },
              { v: partido.creado_at ? fechaCorta(partido.creado_at) : "—", t: "En Electa desde" },
              { v: "50 / 50", t: "Partido / Estado" },
            ].map(d => (
              <div key={d.t} className="px-2 py-5 text-center md:px-6">
                <dd className="erp-s text-2xl font-bold tabular-nums md:text-3xl">{d.v}</dd>
                <dt className="mt-1 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-white/60">{d.t}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Cinta texto="Esquerra Republicana Paniense" fondo={CORAL} color="#fff" />

      {/* Quiénes somos (historia por pasos) */}
      <section id="republica" className="scroll-mt-20">
        <Historia pasos={[
          { titulo: <>Haz historia, <span style={{ color: CORAL }}>sigue república.</span></>, texto: "Somos un partido de izquierda independiente del Estado Paniense. Creemos en una república de iguales, hecha desde las regiones y desde la gente.", dato: partido.creado_at ? fechaCorta(partido.creado_at) : "—", etiqueta: "en Electa desde", I: CalendarDays },
          { titulo: <>Cada paneda <span style={{ color: CORAL }}>suma.</span></>, texto: "ERP se sostiene con las donaciones de su gente. La mitad de cada donación va al partido y la otra mitad al Estado.", dato: recaudado ? pd(recaudado.total) : "—", etiqueta: "recaudados", I: HandCoins },
          { titulo: <>Ahora toca <span style={{ color: CORAL }}>decidir.</span></>, texto: "Las próximas elecciones se votan en Electa. Con más voces republicanas, el hemiciclo se parecerá más a la calle.", dato: "Electa", etiqueta: "donde se vota", I: Landmark },
        ]} />
      </section>

      {/* Propuestas (acordeón) */}
      <section id="propuestas" className="scroll-mt-20" style={{ backgroundColor: SOL }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.div {...aparecer} className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-6xl font-bold leading-[0.95] md:text-8xl">Qué<br />defendemos</h2>
            <p className="max-w-sm text-lg font-medium">Pulsa cada propuesta para leerla. El programa completo llegará pronto.</p>
          </motion.div>
          <ol className="mt-12 border-t-4" style={{ borderColor: TINTA }}>
            {PROPUESTAS.map((p, i) => {
              const abierto = abierta === i;
              return (
                <li key={p.titulo} className="border-b-2" style={{ borderColor: TINTA }}>
                  <button type="button" onClick={() => setAbierta(abierto ? null : i)} aria-expanded={abierto} className="group flex w-full items-center gap-4 py-5 text-left md:gap-8 md:py-6">
                    <span className="erp-s w-12 shrink-0 text-2xl font-bold md:w-20 md:text-4xl" style={{ color: abierto ? CORAL : `${TINTA}80` }}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="erp-s flex-1 text-[clamp(1.7rem,4.6vw,3.8rem)] font-bold leading-[1.02]">{p.titulo}</span>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2" style={{ borderColor: TINTA, backgroundColor: abierto ? TINTA : "transparent", color: abierto ? SOL : TINTA }}>
                      {abierto ? <Minus className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {abierto && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                        <p className="max-w-2xl pb-7 pl-16 pr-4 text-lg md:pl-28 md:text-xl">{p.texto}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Campañas (carteles) */}
      <section id="campanas" className="scroll-mt-20 overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.h2 {...aparecer} className="text-5xl font-bold md:text-7xl">Campañas</motion.h2>
          <div className="mt-12 grid grid-cols-2 gap-5 lg:grid-cols-4">
            {CARTELES.map((c, i) => (
              <motion.a key={c.centro} href="#unete" initial={{ y: 40, opacity: 0, rotate: 0 }} whileInView={{ y: 0, opacity: 1, rotate: c.giro }} viewport={{ once: true }} transition={{ delay: i * 0.08, duration: 0.5 }}
                whileHover={{ rotate: 0, scale: 1.04 }} className="flex aspect-[3/4] flex-col justify-between rounded-2xl p-5 shadow-xl md:p-6" style={{ backgroundColor: c.fondo, color: c.tinta, border: `2px solid ${TINTA}` }}>
                <span className="text-xs font-bold uppercase tracking-widest opacity-80">{c.arriba}</span>
                <span className="erp-s text-[clamp(1.5rem,3.4vw,2.6rem)] font-bold leading-[1]">{c.centro}</span>
                <span className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">{c.abajo}<Megaphone className="h-4 w-4" /></span>
              </motion.a>
            ))}
          </div>
        </div>
      </section>

      {/* Organización */}
      <section id="organizacion" className="scroll-mt-20 border-t" style={{ borderColor: `${TINTA}14` }}>
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-[1fr_1.1fr] md:px-8 md:py-24">
          <div>
            <motion.h2 {...aparecer} className="text-5xl font-bold uppercase leading-[0.95] md:text-6xl" style={{ color: CORAL }}>¿Cómo nos organizamos?</motion.h2>
            <div className="mt-8 space-y-6 text-lg">
              <div><h3 className="text-2xl font-bold">La militancia</h3><p className="mt-1" style={{ color: `${TINTA}b3` }}>Afiliarse a ERP es personal y se hace con tu Discord y tu DPI. Al momento recibes el rol del partido en el servidor.</p></div>
              <div><h3 className="text-2xl font-bold">La asamblea</h3><p className="mt-1" style={{ color: `${TINTA}b3` }}>Las decisiones importantes las toma la militancia. Cada voz cuenta igual.</p></div>
              <div>
                <h3 className="text-2xl font-bold">La ejecutiva</h3>
                <ul className="mt-2 space-y-2">
                  {[`La presidencia: ${nombreLider}.`, "La portavocía en el hemiciclo.", "Las áreas sectoriales del programa."].map(t => (
                    <li key={t} className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-5 w-5 shrink-0" style={{ color: CORAL }} />{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <motion.button {...aparecer} type="button" onClick={() => setVerLider(v => !v)} onMouseEnter={() => setVerLider(true)} onMouseLeave={() => setVerLider(false)}
            className="relative aspect-[4/5] w-full overflow-hidden rounded-3xl text-left md:max-w-md md:justify-self-end" style={{ backgroundColor: `${TINTA}12` }} aria-label={`Conoce a ${nombreLider}`}>
            {lider ? <img src={grande(lider, 1024)} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Logo partido={partido} className="h-28" /></div>}
            <AnimatePresence>
              {verLider && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center p-8" style={{ backgroundColor: `${PAPEL}f0` }}>
                  <p className="erp-s text-4xl font-bold leading-tight" style={{ color: CORAL }}>¿Quieres conocer mejor a {nombreLider}?<span className="mt-4 flex items-center gap-2 text-base font-bold" style={{ color: TINTA }}>Afíliate y habla con la ejecutiva <ArrowRight className="h-4 w-4" /></span></p>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="absolute inset-x-0 bottom-0 p-6" style={{ background: `linear-gradient(transparent, ${TINTA}e6)` }}>
              <p className="erp-s text-3xl font-bold text-white">{nombreLider}</p>
              <p className="text-xs font-bold uppercase tracking-widest" style={{ color: SOL }}>Presidencia</p>
            </div>
          </motion.button>
        </div>
      </section>

      <Cinta texto="Haz historia, sigue república" fondo={TINTA} color={PAPEL} inversa />

      {/* Actualidad */}
      <section id="actualidad" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <h2 className="text-center text-3xl font-medium uppercase tracking-[0.12em] md:text-4xl">Actualidad republicana</h2>
          <div className="mt-12 grid gap-8 md:grid-cols-[1.2fr_1fr]">
            {noticias === null && <div className="h-80 animate-pulse rounded-2xl" style={{ backgroundColor: `${TINTA}10` }} />}
            {noticias?.length === 0 && <p style={{ color: `${TINTA}99` }}>Todavía no hay noticias.</p>}
            {noticias?.[0] && (
              <Link href="/tvp" className="group">
                <div className="aspect-[16/10] overflow-hidden rounded-2xl" style={{ backgroundColor: CORAL }}>
                  {noticias[0].img_url && <img src={noticias[0].img_url} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                </div>
                <h3 className="mt-4 text-3xl font-bold leading-tight group-hover:underline">{noticias[0].title}</h3>
                <p className="mt-1 text-sm" style={{ color: `${TINTA}99` }}>{fechaLarga(noticias[0].created_at)} · TVP</p>
              </Link>
            )}
            <div className="space-y-6">
              {noticias?.slice(1).map(n => (
                <Link key={n.id} href="/tvp" className="group flex gap-4">
                  <div className="aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-xl md:w-40" style={{ backgroundColor: `${CORAL}40` }}>
                    {n.img_url && <img src={n.img_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div>
                    <h3 className="text-xl font-bold leading-snug group-hover:underline">{n.title}</h3>
                    <p className="mt-1 text-sm" style={{ color: `${TINTA}99` }}>{fechaLarga(n.created_at)}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Portal de transparencia */}
      <section id="transparencia" className="scroll-mt-20" style={{ backgroundColor: TINTA, color: "#fff" }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-20">
          <h2 className="text-4xl font-bold md:text-5xl">Portal de transparencia</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { I: HandCoins, t: "Recaudado", v: recaudado ? pd(recaudado.total) : "—" },
              { I: Scale, t: "Donaciones", v: recaudado ? String(recaudado.donaciones) : "—" },
              { I: Landmark, t: "Reparto de cada donación", v: "50 % partido · 50 % Estado" },
            ].map(({ I, t, v }) => (
              <motion.div key={t} {...aparecer} className="rounded-2xl border border-white/15 p-6">
                <I className="h-7 w-7" style={{ color: CORAL }} />
                <p className="mt-4 text-sm font-bold uppercase tracking-widest text-white/60">{t}</p>
                <p className="erp-s mt-1 text-3xl font-bold">{v}</p>
              </motion.div>
            ))}
          </div>
          <motion.div {...aparecer} className="mt-4 rounded-2xl border border-white/15 p-6" style={{ ["--grafica-fondo" as string]: TINTA }}>
            <GraficaRecaudado siglas={partido.siglas} color={CORAL} recarga={recarga} titulo="Evolución de la cuenta de ERP" />
          </motion.div>
        </div>
      </section>

      {/* Dona */}
      <section id="dona" className="scroll-mt-20">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:px-8 md:py-24">
          <div>
            <h2 className="text-5xl font-bold leading-[0.98] md:text-7xl">Haz posible<br /><span style={{ color: CORAL }}>la república.</span></h2>
            <p className="mt-5 max-w-md text-lg" style={{ color: `${TINTA}b3` }}>Dona panedas desde tu banco con tu PIN. La mitad va a ERP y la otra mitad al Estado.</p>
          </div>
          <div className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
            <Donar siglas={partido.siglas} color={CORAL} importeInicial={importe} onDonado={() => setRecarga(r => r + 1)} />
          </div>
        </div>
      </section>

      {/* Únete */}
      <section id="unete" className="relative scroll-mt-20 overflow-hidden" style={{ backgroundColor: CORAL, color: "#fff" }}>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:px-8 md:py-24">
          <div>
            <h2 className="text-[clamp(2.8rem,7vw,5.5rem)] font-bold leading-[0.98]">Hazte<br />republicana/o<br /><span style={{ color: TINTA }}>hoy.</span></h2>
            <p className="mt-5 max-w-md text-lg text-white/90">Con tu cuenta de Discord y tu DPI verificado. Te ponemos el rol de ERP en el servidor al momento.</p>
          </div>
          <div className="flex justify-center rounded-3xl p-6 md:p-10" style={{ backgroundColor: TINTA }}>
            <Afiliarse partido={partido} color={CORAL} texto="#fff" />
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer className={barra ? "pb-20" : ""} style={{ backgroundColor: TINTA, color: "#fff" }}>
        <div className="mx-auto max-w-7xl px-4 py-14 md:px-8">
          <div className="grid gap-10 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
            <div>
              <Logo partido={partido} className="h-16" />
              <p className="mt-4 max-w-xs text-sm text-white/70">Nuestra fuerza son las personas que deciden hacerse responsables de su Estado. <strong style={{ color: SOL }}>Participa, milita, organízate.</strong></p>
            </div>
            {[
              { t: "ERP", l: [["#republica", "Quiénes somos"], ["#propuestas", "Propuestas"], ["#organizacion", "Organización"]] },
              { t: "Más", l: [["#campanas", "Campañas"], ["#transparencia", "Transparencia"], ["#dona", "Donaciones"]] },
              { t: "Estado Paniense", l: [["/partidos", "Hemiciclo"], ["/electa", "Electa"], ["/tvp", "TVP"]] },
            ].map(col => (
              <div key={col.t}>
                <p className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: CORAL }}>{col.t}</p>
                <ul className="mt-4 space-y-2 text-sm font-semibold uppercase tracking-wide">
                  {col.l.map(([h, t]) => <li key={t}><Ir to={h} className="text-white/80 hover:text-white">{t}</Ir></li>)}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/50">
            <p>Partido inscrito en Electa{partido.creado_at ? ` el ${fechaLarga(partido.creado_at)}` : ""}. Las donaciones se reparten al 50 % entre el partido y el Estado.</p>
            <a href="#inicio" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 hover:bg-white/10" aria-label="Volver arriba"><ArrowUp className="h-4 w-4" /></a>
          </div>
        </div>
      </footer>

      {/* Barra de donación fija */}
      <AnimatePresence>
        {barra && (
          <motion.aside initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ delay: 1, type: "spring", damping: 24 }}
            className="fixed inset-x-0 bottom-0 z-30 border-t shadow-[0_-10px_40px_rgba(0,0,0,.25)]" style={{ backgroundColor: TINTA, borderColor: `${CORAL}55`, color: "#fff" }} aria-label="Donar a ERP">
            <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2.5 md:gap-3 md:px-8 md:py-3">
              <p className="mr-auto hidden text-sm font-bold md:block">Apoya a ERP <span className="font-normal text-white/60">· elige un importe</span></p>
              <div className="flex min-w-0 flex-1 gap-1.5 md:flex-none md:gap-2">
                {[100, 500, 1000, 5000].map(v => (
                  <button key={v} type="button" onClick={() => elegir(v)} className="flex-1 whitespace-nowrap rounded-full border border-white/30 px-1 py-2 text-[0.7rem] font-bold tabular-nums hover:bg-white/10 md:flex-none md:px-4 md:text-sm">{pd(v)}</button>
                ))}
              </div>
              <a href="#dona" className="shrink-0 rounded-full px-3 py-2 text-xs font-bold uppercase tracking-wider text-white md:px-5 md:text-sm" style={{ backgroundColor: CORAL }}>Donar</a>
              <button type="button" onClick={() => setBarra(false)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-white/10" aria-label="Cerrar la barra de donación"><X className="h-4 w-4" /></button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
