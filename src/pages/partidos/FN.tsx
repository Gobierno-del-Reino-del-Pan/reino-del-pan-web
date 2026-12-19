import { useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronDown, Menu, X, Plus, Minus, MessagesSquare, Vote, Newspaper, Landmark } from "lucide-react";
import { Afiliarse, type Partido } from "../Partido";
import Donar, { pd, useRecaudado } from "./Donar";
import { fechaCorta, fechaLarga, fuentes, idsAfiliados, grande, limpiar, useGente, useNoticias } from "./comun";

// Web del Frente Negro (FN). Tipografía propia, distinta de la del resto de la
// web: Barlow y Barlow Condensed en los titulares (libres, parecidas a Marr Sans
// y Marr Sans Condensed). Las propuestas son las que el partido registró en Electa.

const NEGRO = "#0b0b0b";
const HUESO = "#f1ece2";
const ROJO = "#ff3d1f";
const GRIS = "#8a857c";

const CSS = `${fuentes("FN Sans", "barlow", [400, 500, 700])}${fuentes("FN Condensed", "barlow-condensed", [600, 800, 900])}
.fn, .fn * { font-size-adjust: none; }
.fn { font-family: 'FN Sans', 'Barlow', system-ui, sans-serif; }
.fn h1, .fn h2, .fn h3, .fn h4, .fn .fn-c { font-family: 'FN Condensed', 'Barlow Condensed', 'Arial Narrow', sans-serif; font-size-adjust: none; letter-spacing: -0.01em; font-weight: revert-layer; }
@keyframes fn-cinta { from { transform: translateX(0) } to { transform: translateX(-50%) } }
.fn-cinta { animation: fn-cinta 38s linear infinite; }
@media (prefers-reduced-motion: reduce) { .fn-cinta { animation: none; } }`;

const LEMA = "Por un pueblo, hagamos juntos Países Panienses";

const MENU = [
  { titulo: "Propuestas", enlaces: [["#propuestas", "Las nueve propuestas"], ["#ludopata", "¿Qué rol te tocaría?"], ["#propuestas", "Eventos con premios"]] },
  { titulo: "El Frente", enlaces: [["#frente", "Quiénes somos"], ["#militancia", "Militancia"], ["#transparencia", "Transparencia"]] },
  { titulo: "Actualidad", enlaces: [["#actualidad", "Últimas noticias"], ["/tvp", "TVP"], ["/partidos", "Hemiciclo"]] },
  { titulo: "Participa", enlaces: [["#unete", "Únete al Frente"], ["#dona", "Donar"], ["/electa", "Electa"]] },
] as const;

type Propuesta = { titulo: string; detalle: string; puntos?: string[] };
const PROPUESTAS: Propuesta[] = [
  { titulo: "Eventos con premios para el casino", detalle: "Eventos semanales y mensuales con premios para el casino.", puntos: ["Panvelada del año", "Pantorneo de FIFA", "Gran Torneo de Pokémon", "Partidas de Among Us con premios"] },
  { titulo: "Más trabajos y mejores sueldos", detalle: "Expandir el bot de trabajos para que haya mucha más variedad y diferentes sueldos." },
  { titulo: "Nuevos roles de economía", detalle: "Rol de ludópata al llegar a 100.000 Ᵽ, de ludópata profesional al millón y de dios ludópata a los 10 millones." },
  { titulo: "Libertad de expresión", detalle: "Seremos promotores de la libertad de expresión." },
  { titulo: "Con las luchas sociales", detalle: "Todas las luchas sociales, como las de los baneos, tendrán el apoyo del partido." },
  { titulo: "Fuera especuladores y estafadores", detalle: "Acabaremos con los especuladores y los estafadores." },
  { titulo: "Libre circulación sin fronteras", detalle: "Tratados de transporte entre regiones: libre circulación y sin fronteras (o, como mínimo, un rol de turista)." },
  { titulo: "Regularizar a quien aún no es ciudadano", detalle: "Regularización de las personas que todavía no son ciudadanas." },
  { titulo: "Voz y voto para siempre", detalle: "Todos aquellos mafiosos tendrán voz y voto para siempre." },
];

const ROLES = [
  { desde: 100_000, nombre: "Ludópata" },
  { desde: 1_000_000, nombre: "Ludópata profesional" },
  { desde: 10_000_000, nombre: "Dios ludópata" },
];

const aparecer = {
  initial: { y: 24, opacity: 0 },
  whileInView: { y: 0, opacity: 1 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: "easeOut" },
} as const;

function Enlace({ to, children, className, onClick }: { to: string; children: React.ReactNode; className?: string; onClick?: () => void }) {
  return to.startsWith("#")
    ? <a href={to} className={className} onClick={onClick}>{children}</a>
    : <Link href={to} className={className} onClick={onClick}>{children}</Link>;
}

/** Logo sobre una chapa clara: el logotipo del partido es oscuro. */
function Chapa({ partido, className = "h-11 w-11" }: { partido: Partido; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${className}`} style={{ backgroundColor: HUESO }}>
      {partido.logo_url
        ? <img src={partido.logo_url} alt="" className="h-[82%] w-[82%] object-contain" />
        : <span className="fn-c text-lg font-black" style={{ color: NEGRO }}>FN</span>}
    </span>
  );
}

function Cinta({ texto, fondo, color }: { texto: string; fondo: string; color: string }) {
  const trozo = Array.from({ length: 8 }, (_, i) => (
    <span key={i} className="fn-c mx-6 inline-flex items-center gap-6 text-4xl font-black uppercase md:text-6xl">
      {texto}<span aria-hidden style={{ color: ROJO }}>✦</span>
    </span>
  ));
  return (
    <div className="overflow-hidden whitespace-nowrap py-4" style={{ backgroundColor: fondo, color }} aria-hidden>
      <div className="fn-cinta inline-flex">{trozo}{trozo}</div>
    </div>
  );
}

/** Bandera negra al viento, en contorno. */
function Bandera({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 240" className={className} fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="M30 230V12" />
      <path d="M30 18c34-14 58 14 92 2s52-10 80 4v104c-28-14-46-16-80-4s-58-16-92-2z" />
      <path d="M30 18l172 110" strokeDasharray="4 12" opacity=".6" />
    </svg>
  );
}

function Calculadora() {
  const [saldo, setSaldo] = useState("250000");
  const n = Math.max(0, Number(saldo.replace(/\D/g, "")) || 0);
  const actual = [...ROLES].reverse().find(r => n >= r.desde) || null;
  const siguiente = ROLES.find(r => n < r.desde) || null;
  const base = actual?.desde || 0;
  const progreso = siguiente ? Math.min(100, ((n - base) / (siguiente.desde - base)) * 100) : 100;
  return (
    <div className="grid gap-8 md:grid-cols-[1.1fr_1fr] md:items-center">
      <div>
        <p className="fn-c text-sm font-extrabold uppercase tracking-[0.2em]" style={{ color: ROJO }}>Propuesta 3 · Nuevos roles de economía</p>
        <h2 className="mt-3 text-6xl font-black uppercase leading-[0.9] md:text-8xl">Si ganamos,<br />ganas.</h2>
        <p className="mt-5 max-w-md text-lg text-white/75">Escribe cuántas panedas tienes y mira qué rol te daríamos con el Frente Negro en el Gobierno.</p>
      </div>
      <div className="rounded-3xl p-6 md:p-8" style={{ backgroundColor: HUESO, color: NEGRO }}>
        <label className="block text-sm font-bold uppercase tracking-wide" htmlFor="fn-saldo">Tus panedas</label>
        <div className="mt-2 flex items-center gap-2 rounded-2xl border-2 bg-white px-4" style={{ borderColor: NEGRO }}>
          <input id="fn-saldo" inputMode="numeric" value={n ? n.toLocaleString("es-ES") : ""} onChange={e => setSaldo(e.target.value)}
            className="fn-c w-full bg-transparent py-3 text-4xl font-black outline-none" placeholder="0" />
          <span className="fn-c text-3xl font-black">Ᵽ</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[50_000, 250_000, 2_000_000, 15_000_000].map(v => (
            <button key={v} type="button" onClick={() => setSaldo(String(v))}
              className="rounded-full border-2 px-3 py-1 text-sm font-bold transition-colors hover:bg-black hover:text-white" style={{ borderColor: NEGRO }}>
              {pd(v)}
            </button>
          ))}
        </div>
        <div className="mt-6 rounded-2xl p-5 text-white" style={{ backgroundColor: NEGRO }} aria-live="polite">
          <p className="text-xs font-bold uppercase tracking-widest text-white/60">Tu rol</p>
          <p className="fn-c mt-1 text-4xl font-black uppercase leading-none md:text-5xl" style={{ color: actual ? ROJO : "#fff" }}>
            {actual ? actual.nombre : "Aún ninguno"}
          </p>
          {siguiente && (
            <>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full transition-all" style={{ width: `${progreso}%`, backgroundColor: ROJO }} />
              </div>
              <p className="mt-2 text-sm text-white/70">Te faltan <strong className="text-white">{pd(siguiente.desde - n)}</strong> para ser <strong className="text-white">{siguiente.nombre.toLowerCase()}</strong>.</p>
            </>
          )}
          {!siguiente && <p className="mt-3 text-sm text-white/70">Has llegado a lo más alto. No hay más roles por encima.</p>}
        </div>
      </div>
    </div>
  );
}

export default function FN({ partido }: { partido: Partido }) {
  const [menu, setMenu] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(0);
  const [recarga, setRecarga] = useState(0);
  const { lider, caras } = useGente(partido, 40);
  const noticias = useNoticias(3);
  const recaudado = useRecaudado(partido.id, recarga);
  const militantes = idsAfiliados(partido).length;
  const portavoz = limpiar(partido.lider_username) || "Dirección del Frente";

  return (
    <div className="fn min-h-screen overflow-x-clip" style={{ backgroundColor: NEGRO, color: "#fff" }}>
      <style>{CSS}</style>

      {/* Cabecera */}
      <header className="sticky top-0 z-40 border-b border-white/10" style={{ backgroundColor: NEGRO }}>
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:px-8">
          <a href="#inicio" className="flex items-center gap-3" aria-label="Frente Negro, inicio">
            <Chapa partido={partido} className="h-11 w-11" />
          </a>
          <nav className="ml-6 hidden items-center gap-7 text-sm font-semibold lg:flex" aria-label="Secciones">
            {[["#propuestas", "Propuestas"], ["#ludopata", "Calculadora"], ["#frente", "El Frente"], ["#actualidad", "Actualidad"], ["#transparencia", "Transparencia"]].map(([h, t]) => (
              <a key={h} href={h} className="text-white/80 transition-colors hover:text-white">{t}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href="#dona" className="hidden rounded-full px-5 py-2.5 text-sm font-bold sm:inline-flex" style={{ backgroundColor: ROJO, color: NEGRO }}>Hacer una donación</a>
            <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-controls="fn-menu"
              className="inline-flex items-center gap-2 rounded-full border border-white/25 px-4 py-2.5 text-sm font-bold">
              {menu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />} Menú
            </button>
          </div>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.div id="fn-menu" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.2 }}
              className="absolute inset-x-0 top-full border-b border-black/10 shadow-2xl" style={{ backgroundColor: HUESO, color: NEGRO }}>
              <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:grid-cols-2 md:px-8 lg:grid-cols-4">
                {MENU.map(col => (
                  <div key={col.titulo}>
                    <p className="fn-c border-b-2 pb-2 text-2xl font-black uppercase" style={{ borderColor: NEGRO }}>{col.titulo}</p>
                    <ul className="mt-3 space-y-2">
                      {col.enlaces.map(([h, t]) => (
                        <li key={t}><Enlace to={h} onClick={() => setMenu(false)} className="group inline-flex items-center gap-2 font-semibold hover:underline">
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" style={{ color: ROJO }} />{t}
                        </Enlace></li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Portada */}
      <section id="inicio" className="relative overflow-hidden" style={{ backgroundColor: ROJO, color: NEGRO }}>
        <div className="mx-auto grid max-w-7xl items-end gap-6 px-4 pt-10 md:grid-cols-[1.35fr_1fr] md:px-8 md:pt-16">
          <div className="pb-10 md:pb-20">
            <p className="fn-c text-lg font-extrabold uppercase tracking-[0.18em]">{partido.ideologia || "Anarquista"} · Estado Paniense</p>
            <h1 className="mt-4 text-[clamp(3.6rem,13vw,9.5rem)] font-black uppercase leading-[0.98]">
              Por un pueblo,<br /><span style={{ color: HUESO, WebkitTextStroke: `2px ${NEGRO}` }}>hagamos juntos</span><br />Países Panienses
            </h1>
            <p className="mt-6 max-w-xl text-lg font-medium md:text-xl">
              Velamos por todos los ciudadanos. Apostamos por una libertad justa y sin diferencias entre miembros. Únete y hagamos el cambio.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#unete" className="inline-flex items-center gap-2 rounded-full px-7 py-4 text-base font-bold text-white" style={{ backgroundColor: NEGRO }}>
                Únete al Frente <ArrowRight className="h-5 w-5" />
              </a>
              <a href="#propuestas" className="inline-flex items-center gap-2 rounded-full border-2 px-7 py-4 text-base font-bold" style={{ borderColor: NEGRO }}>
                Las propuestas
              </a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm self-end md:max-w-none">
            <Bandera className="absolute -right-10 -top-6 h-[120%] w-auto text-black/20" />
            <div className="relative aspect-[4/5] overflow-hidden rounded-t-[2.5rem] border-x-4 border-t-4" style={{ borderColor: NEGRO, backgroundColor: NEGRO }}>
              {lider
                ? <img src={grande(lider, 1024)} alt={portavoz} className="h-full w-full object-cover grayscale contrast-125" />
                : <div className="grid h-full place-items-center"><Chapa partido={partido} className="h-40 w-40" /></div>}
              <div className="absolute inset-x-0 bottom-0 p-5" style={{ background: `linear-gradient(transparent, ${NEGRO})` }}>
                <p className="text-xs font-bold uppercase tracking-widest text-white/60">Líder del Frente</p>
                <p className="fn-c text-4xl font-black uppercase leading-none text-white">{portavoz}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Únete (franja) */}
      <section id="unete" className="scroll-mt-20 border-y border-white/10">
        <div className="mx-auto grid max-w-7xl items-center gap-6 px-4 py-10 md:grid-cols-[1fr_auto] md:px-8">
          <div>
            <h2 className="text-5xl font-black uppercase leading-none md:text-6xl">No te quedes fuera</h2>
            <p className="mt-3 max-w-xl text-white/70">Afíliate con tu cuenta de Discord: es al momento y te ponemos el rol del Frente Negro en el servidor.</p>
          </div>
          <div className="flex justify-center md:justify-end"><Afiliarse partido={partido} color={ROJO} texto={NEGRO} /></div>
        </div>
      </section>

      <Cinta texto="Frente Negro" fondo={NEGRO} color={HUESO} />

      {/* Propuestas */}
      <section id="propuestas" className="scroll-mt-20" style={{ backgroundColor: HUESO, color: NEGRO }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.div {...aparecer} className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-7xl font-black uppercase leading-[0.92] md:text-9xl">Nueve<br />propuestas</h2>
            <p className="max-w-sm text-lg font-medium">Las que el Frente Negro ha registrado en Electa. Pulsa cada una para leerla entera.</p>
          </motion.div>
          <ol className="mt-12 border-t-4" style={{ borderColor: NEGRO }}>
            {PROPUESTAS.map((p, i) => {
              const abierto = abierta === i;
              return (
                <li key={p.titulo} className="border-b-2" style={{ borderColor: NEGRO }}>
                  <button type="button" onClick={() => setAbierta(abierto ? null : i)} aria-expanded={abierto}
                    className="group flex w-full items-center gap-4 py-5 text-left md:gap-8 md:py-6">
                    <span className="fn-c w-12 shrink-0 text-2xl font-black md:w-20 md:text-4xl" style={{ color: abierto ? ROJO : GRIS }}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="fn-c flex-1 text-[clamp(1.9rem,5.4vw,4.5rem)] font-black uppercase leading-[0.92] transition-colors group-hover:text-[color:var(--rojo)]" style={{ ["--rojo" as string]: ROJO }}>{p.titulo}</span>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2" style={{ borderColor: NEGRO, backgroundColor: abierto ? NEGRO : "transparent", color: abierto ? HUESO : NEGRO }}>
                      {abierto ? <Minus className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {abierto && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                        <div className="pb-7 pl-16 pr-4 md:pl-28">
                          <p className="max-w-2xl text-lg md:text-xl">{p.detalle}</p>
                          {p.puntos && (
                            <ul className="mt-4 flex flex-wrap gap-2">
                              {p.puntos.map(x => <li key={x} className="rounded-full px-4 py-2 text-sm font-bold text-white" style={{ backgroundColor: NEGRO }}>{x}</li>)}
                            </ul>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Calculadora */}
      <section id="ludopata" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24"><Calculadora /></div>
      </section>

      {/* El Frente */}
      <section id="frente" className="scroll-mt-20 border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <motion.h2 {...aparecer} className="text-6xl font-black uppercase leading-[0.88] md:text-8xl">Quiénes<br /><span style={{ color: ROJO }}>somos</span></motion.h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <motion.article {...aparecer} className="relative overflow-hidden rounded-3xl md:row-span-2" style={{ backgroundColor: "#1a1a1a" }}>
              <div className="aspect-[3/4] md:aspect-auto md:h-full">
                {lider
                  ? <img src={grande(lider, 1024)} alt="" className="h-full w-full object-cover grayscale" />
                  : <div className="grid h-full min-h-72 place-items-center"><Chapa partido={partido} className="h-32 w-32" /></div>}
              </div>
              <div className="absolute inset-x-0 bottom-0 p-6" style={{ background: "linear-gradient(transparent, rgba(0,0,0,.9))" }}>
                <p className="fn-c text-[clamp(2.6rem,6vw,4.5rem)] font-black uppercase leading-[0.92]" style={{ color: HUESO }}>{portavoz}</p>
                <p className="mt-2 text-sm font-bold uppercase tracking-widest" style={{ color: ROJO }}>Líder</p>
              </div>
            </motion.article>
            <motion.div {...aparecer} className="rounded-3xl p-7 md:col-span-2" style={{ backgroundColor: HUESO, color: NEGRO }}>
              <p className="fn-c text-2xl font-black uppercase">Una libertad justa y sin diferencias</p>
              <p className="mt-3 text-lg">
                El Frente Negro es un partido {partido.ideologia ? partido.ideologia.toLowerCase() : "anarquista"} del Estado Paniense, en Electa desde el {partido.creado_at ? fechaLarga(partido.creado_at) : "2026"}.
                Velamos por todos los ciudadanos, sin diferencias entre miembros: la misma voz para quien acaba de llegar que para quien lleva siempre.
              </p>
            </motion.div>
            <motion.div {...aparecer} className="flex flex-col justify-between rounded-3xl p-7" style={{ backgroundColor: ROJO, color: NEGRO }}>
              <p className="fn-c text-8xl font-black leading-none">{militantes}</p>
              <p className="mt-2 text-lg font-bold">militantes con carné en Electa</p>
            </motion.div>
            <motion.div {...aparecer} className="flex flex-col justify-between rounded-3xl border-2 border-white/15 p-7">
              <p className="fn-c text-6xl font-black leading-none md:text-7xl">{recaudado ? pd(recaudado.total) : "—"}</p>
              <p className="mt-2 text-lg font-bold text-white/80">recaudados para el Frente</p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Militancia */}
      <section id="militancia" className="relative scroll-mt-20 overflow-hidden" style={{ backgroundColor: ROJO, color: NEGRO }}>
        <Bandera className="pointer-events-none absolute -bottom-10 right-0 h-[115%] w-auto text-black/25 md:right-10" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <h2 className="max-w-4xl text-[clamp(3.2rem,10vw,8rem)] font-black uppercase leading-[0.98]">
            Ya somos {militantes}.<br /><span style={{ color: HUESO, WebkitTextStroke: `2px ${NEGRO}` }}>Contigo,</span> seremos más.
          </h2>
          {caras.length > 0 && (
            <ul className="mt-10 flex max-w-3xl flex-wrap gap-2" aria-label="Militantes del Frente">
              {caras.map(c => (
                <li key={c.id}><img src={c.avatar || ""} alt="" loading="lazy" className="h-11 w-11 rounded-full border-2 object-cover grayscale md:h-14 md:w-14" style={{ borderColor: NEGRO }} /></li>
              ))}
              {militantes > caras.length && (
                <li className="fn-c grid h-11 min-w-11 place-items-center rounded-full px-3 text-lg font-black text-white md:h-14 md:min-w-14" style={{ backgroundColor: NEGRO }}>+{militantes - caras.length}</li>
              )}
            </ul>
          )}
          <a href="#unete" className="mt-10 inline-flex items-center gap-2 rounded-full px-7 py-4 font-bold text-white" style={{ backgroundColor: NEGRO }}>
            Quiero militar <ArrowRight className="h-5 w-5" />
          </a>
        </div>
      </section>
      <Cinta texto={LEMA} fondo={HUESO} color={NEGRO} />

      {/* Actualidad */}
      <section id="actualidad" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-6xl font-black uppercase leading-none md:text-8xl">Últimas noticias</h2>
            <Link href="/tvp" className="inline-flex items-center gap-2 font-bold underline-offset-4 hover:underline" style={{ color: ROJO }}>Todo en TVP <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {noticias === null && [0, 1, 2].map(i => <div key={i} className="h-80 animate-pulse rounded-3xl bg-white/5" />)}
            {noticias?.length === 0 && <p className="text-white/60">Todavía no hay noticias.</p>}
            {noticias?.map(n => (
              <Link key={n.id} href="/tvp" className="group overflow-hidden rounded-3xl" style={{ backgroundColor: HUESO, color: NEGRO }}>
                <div className="aspect-[16/10] overflow-hidden bg-black">
                  {n.img_url && <img src={n.img_url} alt="" loading="lazy" className="h-full w-full object-cover grayscale transition duration-500 group-hover:scale-105 group-hover:grayscale-0" />}
                </div>
                <div className="p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase">
                    <span className="rounded-full px-3 py-1 text-white" style={{ backgroundColor: NEGRO }}>{n.category || "Actualidad"}</span>
                    <span style={{ color: GRIS }}>{fechaCorta(n.created_at)}</span>
                  </div>
                  <h3 className="mt-3 text-3xl font-extrabold uppercase leading-[0.95]">{n.title}</h3>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Dona */}
      <section id="dona" className="scroll-mt-20" style={{ backgroundColor: HUESO, color: NEGRO }}>
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-2 md:px-8 md:py-24">
          <div>
            <h2 className="text-6xl font-black uppercase leading-[0.88] md:text-8xl">Sin dinero<br />no hay <span style={{ color: ROJO }}>lucha</span></h2>
            <p className="mt-5 max-w-md text-lg">Cada paneda cuenta. La mitad de lo que dones va al Frente Negro y la otra mitad al Estado.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <div className="rounded-2xl px-5 py-4 text-white" style={{ backgroundColor: NEGRO }}>
                <p className="fn-c text-4xl font-black">{recaudado ? pd(recaudado.total) : "—"}</p>
                <p className="text-sm text-white/70">recaudado</p>
              </div>
              <div className="rounded-2xl border-2 px-5 py-4" style={{ borderColor: NEGRO }}>
                <p className="fn-c text-4xl font-black">{recaudado ? recaudado.donaciones : "—"}</p>
                <p className="text-sm">donaciones</p>
              </div>
            </div>
          </div>
          <div className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
            <Donar siglas={partido.siglas} color={NEGRO} onDonado={() => setRecarga(r => r + 1)} />
          </div>
        </div>
      </section>

      {/* Dónde encontrarnos */}
      <section id="transparencia" className="scroll-mt-20 border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-14 md:px-8">
          <h2 className="text-4xl font-black uppercase md:text-5xl">Dónde encontrarnos</h2>
          <div className="mt-8 grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { I: MessagesSquare, t: "Discord", d: "El rol del Frente Negro te abre los canales del partido.", h: "#unete" },
              { I: Vote, t: "Electa", d: `${militantes} militantes registrados. Ideología: ${partido.ideologia || "anarquista"}.`, h: "/electa" },
              { I: Landmark, t: "Hemiciclo", d: "Nuestro sitio entre los grupos políticos del Estado Paniense.", h: "/partidos" },
              { I: Newspaper, t: "TVP", d: "La actualidad del Estado Paniense, cada día.", h: "/tvp" },
            ].map(({ I, t, d, h }) => (
              <Enlace key={t} to={h} className="group bg-[#0b0b0b] p-6 transition-colors hover:bg-[#181818]">
                <span className="block">
                  <I className="h-7 w-7" style={{ color: ROJO }} />
                  <span className="fn-c mt-4 flex items-center gap-2 text-3xl font-black uppercase">{t}<ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" /></span>
                  <span className="mt-1 block text-sm text-white/65">{d}</span>
                </span>
              </Enlace>
            ))}
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer style={{ backgroundColor: NEGRO }}>
        <div className="mx-auto max-w-7xl px-4 py-12 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <Chapa partido={partido} className="h-16 w-16" />
              <p className="fn-c text-5xl font-black uppercase leading-[0.92]">Frente<br />Negro</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[["#unete", "Únete"], ["#dona", "Donar"], ["#propuestas", "Propuestas"]].map(([h, t]) => (
                <a key={h} href={h} className="rounded-full border border-white/25 px-4 py-2 text-sm font-bold hover:bg-white hover:text-black">{t}</a>
              ))}
            </div>
          </div>
          <div className="mt-10 grid gap-6 border-t border-white/10 pt-8 text-sm text-white/60 md:grid-cols-3">
            <p><strong className="text-white">Transparencia.</strong> Recaudado: {recaudado ? pd(recaudado.total) : "—"} en {recaudado?.donaciones ?? 0} donaciones. Militantes: {militantes}.</p>
            <p>Partido inscrito en Electa{partido.creado_at ? ` el ${fechaLarga(partido.creado_at)}` : ""}. Las donaciones se reparten al 50 % entre el partido y el Estado.</p>
            <p className="md:text-right">
              <Link href="/partidos" className="inline-flex items-center gap-1 font-bold text-white hover:underline"><ChevronDown className="h-4 w-4 rotate-90" />Todos los partidos</Link>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
