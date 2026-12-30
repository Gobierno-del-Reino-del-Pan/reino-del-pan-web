import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ArrowUpRight, Heart, Menu, X, Users, Scale, Stethoscope, Home, HandHeart, Sprout, Megaphone } from "lucide-react";
import { Afiliarse, type Partido } from "../Partido";
import Donar, { pd, useRecaudado } from "./Donar";
import GraficaRecaudado from "./GraficaRecaudado";
import { fechaCorta, fechaLarga, fuentes, grande, useGente, useNombre, useNoticias } from "./comun";

// Web del Partido Socialista Obrero Paniense (PSOP). Tipografía propia:
// Archivo (libre), muy gruesa en los titulares. Rojo del partido #E30713.

const ROJO = "#E30713";
const GRANATE = "#a1000a";
const TINTA = "#1d1616";
const NIEVE = "#f6f3f1";

const CSS = `${fuentes("PSOP Sans", "archivo", [400, 600, 800, 900])}
.psop, .psop * { font-size-adjust: none; }
.psop { font-family: 'PSOP Sans', 'Archivo', system-ui, sans-serif; }
.psop h1, .psop h2, .psop h3, .psop h4 { font-family: 'PSOP Sans', 'Archivo', system-ui, sans-serif; font-size-adjust: none; font-weight: revert-layer; letter-spacing: -0.03em; }
@keyframes psop-cinta { from { transform: translateX(0) } to { transform: translateX(-50%) } }
.psop-cinta { animation: psop-cinta 36s linear infinite; }
@media (prefers-reduced-motion: reduce) { .psop-cinta { animation: none; } }`;

const LEMAS = ["Contigo avanzamos", "Derechos para todos", "Ni un paso atrás", "Justicia social", "El Estado somos todos"];

// Provisional: el partido aún no ha registrado su programa en Electa.
const PLAN = [
  { I: Stethoscope, titulo: "Servicios públicos que funcionan", texto: "Sanidad, educación y transporte públicos de calidad, sin esperas y para todos." },
  { I: Home, titulo: "Vivienda y sueldos dignos", texto: "Vivienda asequible, más trabajos y salarios que permitan vivir con tranquilidad." },
  { I: Scale, titulo: "Igualdad y derechos", texto: "Los mismos derechos y oportunidades para cada paniense, sin dejar a nadie atrás." },
];

const VALORES = [
  { titulo: "Escucharnos", I: Megaphone, fondo: `linear-gradient(160deg, #ff4b52, ${ROJO})` },
  { titulo: "Protegernos", I: HandHeart, fondo: `linear-gradient(160deg, ${ROJO}, ${GRANATE})` },
  { titulo: "Avanzar juntos", I: Users, fondo: `linear-gradient(160deg, #ff6a3d, ${ROJO})` },
  { titulo: "Vivir mejor", I: Sprout, fondo: `linear-gradient(160deg, ${GRANATE}, #5c0006)` },
];

const COLUMNAS = [
  { t: "Conócenos", l: [["#plan", "Nuestro plan"], ["#equipo", "Equipo"], ["#valores", "Valores"]] },
  { t: "Actualidad", l: [["#actualidad", "Noticias"], ["/tvp", "TVP"]] },
  { t: "Transparencia", l: [["#recaudado", "Información económica"], ["#dona", "Donaciones"]] },
  { t: "Actúa", l: [["#afiliate", "Afíliate"], ["#dona", "Dona"], ["/electa", "Electa"]] },
  { t: "Estado Paniense", l: [["/partidos", "Hemiciclo"], ["/gobierno", "Gobierno"], ["/", "Inicio"]] },
] as const;

const aparecer = {
  initial: { y: 28, opacity: 0 },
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
    ? <img src={partido.logo_url} alt="Partido Socialista Obrero Paniense" className={`w-auto shrink-0 object-contain ${className}`} />
    : <span className={`inline-flex items-center text-2xl font-black ${className}`} style={{ color: ROJO }}>PSOP</span>;
}

function Cinta({ fondo, color }: { fondo: string; color: string }) {
  const trozo = Array.from({ length: 3 }, (_, k) => LEMAS.map(l => (
    <span key={`${k}-${l}`} className="mx-5 inline-flex items-center gap-5 text-lg font-black uppercase md:text-2xl">
      {l}<Heart className="h-5 w-5 fill-current" aria-hidden />
    </span>
  )));
  return (
    <div className="overflow-hidden whitespace-nowrap py-3" style={{ backgroundColor: fondo, color }} aria-hidden>
      <div className="psop-cinta inline-flex">{trozo}{trozo}</div>
    </div>
  );
}

export default function PSOP({ partido }: { partido: Partido }) {
  const [menu, setMenu] = useState(false);
  const [barra, setBarra] = useState(true);
  const [recarga, setRecarga] = useState(0);
  const { lider } = useGente(partido, 0);
  const noticias = useNoticias(3);
  const recaudado = useRecaudado(partido.id, recarga);
  const nombreLider = useNombre(partido.lider_id, partido.lider_username) || "Dirección del PSOP";

  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  return (
    <div className="psop min-h-screen overflow-x-clip bg-white" style={{ color: TINTA }}>
      <style>{CSS}</style>

      {/* Cabecera */}
      <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur" style={{ borderColor: "#0000000f" }}>
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:px-8">
          <a href="#inicio" aria-label="PSOP, inicio"><Logo partido={partido} className="h-11 md:h-12" /></a>
          <nav className="ml-6 hidden items-center gap-6 text-sm font-semibold lg:flex" aria-label="Secciones">
            {[["#plan", "Nuestro plan"], ["#equipo", "Equipo"], ["#actualidad", "Actualidad"], ["#recaudado", "Transparencia"]].map(([h, t]) => (
              <a key={h} href={h} className="hover:underline hover:underline-offset-4" style={{ textDecorationColor: ROJO }}>{t}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href="#afiliate" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white" style={{ backgroundColor: TINTA }}>Afíliate <ArrowRight className="h-3.5 w-3.5" /></a>
            <a href="#dona" className="hidden items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white sm:inline-flex" style={{ backgroundColor: ROJO }}>Dona <ArrowRight className="h-3.5 w-3.5" /></a>
            <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} className="grid h-10 w-10 place-items-center rounded-full hover:bg-black/5" aria-label={menu ? "Cerrar menú" : "Abrir menú"}>
              {menu ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t bg-white" style={{ borderColor: "#0000000f" }}>
              <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-3 md:px-8 lg:grid-cols-5">
                {COLUMNAS.map(col => (
                  <div key={col.t}>
                    <p className="border-t-4 pt-2 text-sm font-black uppercase" style={{ borderColor: ROJO }}>{col.t}</p>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {col.l.map(([h, t]) => <li key={t}><Ir to={h} onClick={() => setMenu(false)} className="text-black/70 hover:text-black hover:underline">{t}</Ir></li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Portada */}
      <section id="inicio" className="relative overflow-hidden" style={{ background: `radial-gradient(120% 90% at 20% 10%, #ff2a33, ${ROJO} 45%, ${GRANATE})`, color: "#fff" }}>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 md:grid-cols-[1.25fr_1fr] md:px-8 md:py-20">
          <div className="min-w-0">
            <h1 className="text-[clamp(2.4rem,10.5vw,4.5rem)] font-black uppercase leading-[0.9] md:text-[clamp(3rem,6vw,6rem)]">
              {["Contigo,", "avanzamos."].map((l, i) => (
                <motion.span key={l} className="block" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 * i, duration: 0.6 }}>{l}</motion.span>
              ))}
            </h1>
            <p className="mt-6 max-w-md text-lg font-semibold text-white/90">Para llegar más lejos en derechos y en bienestar, el Partido Socialista Obrero Paniense te necesita.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#plan" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-black shadow-[0_6px_0_rgba(0,0,0,.18)] transition-transform hover:-translate-y-0.5" style={{ color: ROJO }}>Consultar el plan <Heart className="h-4 w-4 fill-current" /></a>
              <a href="#afiliate" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-black shadow-[0_6px_0_rgba(0,0,0,.18)] transition-transform hover:-translate-y-0.5" style={{ color: ROJO }}>Quiero afiliarme <Heart className="h-4 w-4 fill-current" /></a>
            </div>
          </div>
          <motion.div initial={{ opacity: 0, rotate: 0, y: 30 }} animate={{ opacity: 1, rotate: 2.5, y: 0 }} transition={{ delay: 0.3, duration: 0.6 }} className="relative mx-auto w-full min-w-0 max-w-[19rem] md:max-w-md">
            <div className="aspect-[4/5] overflow-hidden rounded-[1.75rem] border-[6px] border-white shadow-2xl" style={{ backgroundColor: GRANATE }}>
              {lider ? <img src={grande(lider, 1024)} alt={nombreLider} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Logo partido={partido} className="h-28" /></div>}
            </div>
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.9, type: "spring" }}
              className="absolute -left-4 top-8 max-w-[11rem] -rotate-6 rounded-2xl bg-white px-4 py-3 text-sm font-black leading-tight shadow-xl md:-left-10" style={{ color: ROJO }}>
              Podemos hacerlo, porque tienes la fuerza.
            </motion.div>
            <p className="mt-4 text-center text-sm font-black uppercase tracking-wide">{nombreLider} · Líder del PSOP</p>
          </motion.div>
        </div>
        <Cinta fondo="#ffffff" color={ROJO} />
      </section>

      {/* Lo recaudado */}
      <section id="recaudado" className="scroll-mt-20">
        <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-14 md:grid-cols-[1.1fr_1fr] md:px-8 md:py-20">
          <motion.div {...aparecer} className="-rotate-1 rounded-xl p-7 text-white shadow-xl" style={{ backgroundColor: ROJO, backgroundImage: "radial-gradient(#ffffff22 1px, transparent 1px)", backgroundSize: "10px 10px" }}>
            <p className="text-[clamp(2.4rem,6vw,4rem)] font-black leading-none">{recaudado ? pd(recaudado.total) : "—"}</p>
            <p className="mt-1 text-sm font-black uppercase tracking-wider">recaudados</p>
            <p className="mt-4 text-[clamp(1.8rem,4vw,2.8rem)] font-black leading-none">+{recaudado ? recaudado.donaciones : 0}</p>
            <p className="text-sm font-black uppercase tracking-wider">donaciones</p>
          </motion.div>
          <motion.div {...aparecer}>
            <h2 className="text-2xl font-black">Gracias por avanzar con nosotros.</h2>
            <p className="mt-3 text-black/70">Contigo, ni un paso atrás. Cada donación ayuda a que el partido esté presente en cada región del Estado Paniense. La mitad va al PSOP y la otra mitad, al Estado.</p>
            <a href="#dona" className="mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-white" style={{ backgroundColor: ROJO }}>Quiero donar <ArrowRight className="h-4 w-4" /></a>
          </motion.div>
        </div>
        <motion.div {...aparecer} className="mx-auto max-w-5xl px-4 pb-14 md:px-8 md:pb-20">
          <div className="rounded-xl border-2 border-black/10 bg-white p-6 md:p-7">
            <GraficaRecaudado siglas={partido.siglas} color={ROJO} recarga={recarga} titulo="Así avanza la cuenta del PSOP" />
          </div>
        </motion.div>
      </section>

      {/* Nuestro plan */}
      <section id="plan" className="scroll-mt-20" style={{ backgroundColor: NIEVE }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.h2 {...aparecer} className="text-3xl font-black md:text-5xl">El plan del PSOP para el Estado Paniense</motion.h2>
          <p className="mt-3 max-w-2xl text-black/60">Las líneas principales. El programa completo se publicará en Electa.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PLAN.map(({ I, titulo, texto }, i) => (
              <motion.article key={titulo} {...aparecer} transition={{ ...aparecer.transition, delay: i * 0.08 }} className="rounded-2xl bg-white p-7 shadow-sm ring-1 ring-black/5">
                <span className="grid h-11 w-11 place-items-center rounded-xl text-white" style={{ backgroundColor: ROJO }}><I className="h-5 w-5" /></span>
                <h3 className="mt-5 text-xl font-black">{titulo}</h3>
                <p className="mt-2 text-black/65">{texto}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* Cita + afiliación */}
      <section id="afiliate" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.div {...aparecer} className="grid items-center gap-8 rounded-3xl p-8 text-white md:grid-cols-[1.2fr_1fr] md:p-12" style={{ backgroundColor: ROJO }}>
            <div>
              <p className="text-[clamp(2rem,4.6vw,3.6rem)] font-black uppercase leading-[0.98]">«Queremos un Estado que trabaje para la gente corriente, no contra ella.»</p>
              <p className="mt-5 font-semibold text-white/85">¿Estás de acuerdo? Afíliate al PSOP con tu Discord: es al momento y recibes el rol del partido.</p>
            </div>
            <div className="flex justify-center rounded-2xl p-6" style={{ backgroundColor: GRANATE }}>
              <Afiliarse partido={partido} color="#ffffff" texto={ROJO} />
            </div>
          </motion.div>
        </div>
      </section>

      {/* Valores */}
      <section id="valores" className="scroll-mt-20 overflow-hidden" style={{ backgroundColor: ROJO }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.h2 {...aparecer} className="text-[clamp(2.4rem,6vw,4.8rem)] font-black uppercase leading-[0.92] text-white">La fuerza<br />de avanzar juntos.</motion.h2>
          <div className="mt-12 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {VALORES.map(({ titulo, I, fondo }, i) => (
              <motion.div key={titulo} initial={{ y: 50, opacity: 0, rotate: 0 }} whileInView={{ y: 0, opacity: 1, rotate: i % 2 ? 2 : -2 }} whileHover={{ rotate: 0, y: -8 }}
                viewport={{ once: true }} transition={{ delay: i * 0.08 }} className="flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-2xl border-4 border-white p-4 shadow-2xl" style={{ background: fondo }}>
                <I className="h-10 w-10 text-white/90" />
                <div className="rounded-xl bg-white p-3">
                  <p className="text-[0.65rem] font-black uppercase tracking-wider" style={{ color: ROJO }}>La fuerza de</p>
                  <p className="text-xl font-black uppercase leading-none md:text-2xl">{titulo}</p>
                </div>
              </motion.div>
            ))}
          </div>
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4">
            <p className="text-2xl font-black text-white md:text-4xl">También hay un lugar para ti.</p>
            <a href="#afiliate" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-black shadow-[0_6px_0_rgba(0,0,0,.18)]" style={{ color: ROJO }}>Suma tu fuerza <Heart className="h-4 w-4 fill-current" /></a>
          </div>
        </div>
      </section>

      {/* Equipo */}
      <section id="equipo" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.h2 {...aparecer} className="text-4xl font-black md:text-6xl" style={{ color: ROJO }}>La gente del PSOP</motion.h2>
          <p className="mt-3 max-w-2xl text-lg text-black/65">De la dirección a tu vecina de región: el PSOP lo forman personas que hacen campaña para que el Estado Paniense avance.</p>
          <div className="mt-10 grid grid-cols-2 gap-5 md:grid-cols-4">
            <motion.article {...aparecer} className="col-span-2 md:col-span-1">
              <div className="aspect-[4/5] overflow-hidden rounded-xl" style={{ backgroundColor: NIEVE }}>
                {lider ? <img src={grande(lider, 1024)} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Logo partido={partido} className="h-20" /></div>}
              </div>
              <p className="mt-3 font-black">{nombreLider}</p>
              <p className="text-sm text-black/60">Líder del Partido Socialista Obrero Paniense</p>
            </motion.article>
            <motion.a {...aparecer} href="#afiliate" className="group col-span-2 flex flex-col justify-end rounded-xl p-6 md:col-span-1" style={{ backgroundColor: NIEVE }}>
              <Users className="h-9 w-9" style={{ color: ROJO }} />
              <p className="mt-4 text-2xl font-black leading-tight">Tu sitio está aquí</p>
              <p className="mt-1 inline-flex items-center gap-1 text-sm font-bold" style={{ color: ROJO }}>Afíliate <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></p>
            </motion.a>
          </div>
        </div>
      </section>

      {/* Actualidad */}
      <section id="actualidad" className="scroll-mt-20" style={{ backgroundColor: NIEVE }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <h2 className="text-center text-2xl font-black uppercase tracking-wide">Noticias destacadas</h2>
          <div className="mx-auto mt-2 h-1 w-12 rounded-full" style={{ backgroundColor: ROJO }} />
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {noticias === null && [0, 1, 2].map(i => <div key={i} className="h-72 animate-pulse rounded-2xl bg-black/5" />)}
            {noticias?.length === 0 && <p className="text-black/60">Todavía no hay noticias.</p>}
            {noticias?.map(n => (
              <Link key={n.id} href="/tvp" className="group overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
                <div className="aspect-[16/10] overflow-hidden" style={{ backgroundColor: ROJO }}>
                  {n.img_url && <img src={n.img_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                </div>
                <div className="p-5">
                  <span className="rounded-full px-2.5 py-1 text-[0.65rem] font-black uppercase text-white" style={{ backgroundColor: ROJO }}>{n.category || "Destacado"}</span>
                  <h3 className="mt-3 text-lg font-black leading-snug group-hover:underline">{n.title}</h3>
                  <p className="mt-2 text-xs text-black/50">{fechaCorta(n.created_at)}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Dona */}
      <section id="dona" className="scroll-mt-20">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:px-8 md:py-24">
          <div>
            <h2 className="text-[clamp(2.4rem,6vw,4.4rem)] font-black uppercase leading-[0.95]">Una campaña<br /><span style={{ color: ROJO }}>hecha entre todos.</span></h2>
            <p className="mt-5 max-w-md text-lg text-black/65">El PSOP vive del apoyo de gente como tú. Dona panedas con el PIN de tu banco: la mitad para el partido y la otra mitad para el Estado.</p>
          </div>
          <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-black/5 md:p-8">
            <Donar siglas={partido.siglas} color={ROJO} onDonado={() => setRecarga(r => r + 1)} />
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer className={barra ? "pb-20" : ""} style={{ background: `linear-gradient(180deg, ${ROJO}, ${GRANATE})`, color: "#fff" }}>
        <Cinta fondo={TINTA} color="#fff" />
        <div className="mx-auto max-w-7xl px-4 py-14 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <span style={{ filter: "brightness(0) invert(1)" }}><Logo partido={partido} className="h-16" /></span>
            <p className="text-4xl font-black uppercase leading-[0.9] md:text-6xl">Contigo,<br />avanzamos.</p>
          </div>
          <div className="mt-12 grid gap-8 border-t border-white/20 pt-10 sm:grid-cols-3 lg:grid-cols-5">
            {COLUMNAS.map(col => (
              <div key={col.t}>
                <p className="text-sm font-black uppercase">{col.t}</p>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {col.l.map(([h, t]) => <li key={t}><Ir to={h} className="inline-flex items-center gap-1 text-white/80 hover:text-white">{t}{!h.startsWith("#") && <ArrowUpRight className="h-3 w-3" />}</Ir></li>)}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-12 text-xs text-white/60">Partido inscrito en Electa{partido.creado_at ? ` el ${fechaLarga(partido.creado_at)}` : ""}. Las donaciones se reparten al 50 % entre el partido y el Estado.</p>
        </div>
      </footer>

      {/* Barra fija */}
      <AnimatePresence>
        {barra && (
          <motion.aside initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ delay: 1, type: "spring", damping: 24 }}
            className="fixed inset-x-0 bottom-0 z-30 border-t bg-white shadow-[0_-8px_30px_rgba(0,0,0,.12)]" style={{ borderColor: "#0000000f" }} aria-label="Apoya al PSOP">
            <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 md:px-8">
              <div className="mr-auto min-w-0">
                <p className="truncate font-black">Apoya al PSOP</p>
                <p className="hidden text-xs text-black/60 sm:block">El partido vive del apoyo de gente como tú.</p>
              </div>
              <a href="#dona" className="shrink-0 rounded-full px-5 py-2.5 text-sm font-bold text-white" style={{ backgroundColor: ROJO }}>Dona hoy</a>
              <button type="button" onClick={() => setBarra(false)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-black/5" aria-label="Cerrar"><X className="h-4 w-4" /></button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
