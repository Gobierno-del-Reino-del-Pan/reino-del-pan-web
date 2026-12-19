import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  ArrowRight, BadgeCheck, BadgePercent, Briefcase, Menu, RotateCcw, ShieldCheck,
  TrainFront, TrendingUp, Trophy, Users, X, Landmark, CalendarDays, Compass,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { Afiliarse, type Partido } from "../Partido";

// Web oficial del Partido Popular Paniense (PPP). Su líder es el Presidente del
// Estado Paniense. Nombre, logo, color, líder y afiliados salen de electa_partidos.

const AZUL = "#004C98";
const AZUL_OSCURO = "#00305f";
const AZUL_CLARO = "#e8f1fb";

const PRIORIDADES = [
  { icono: BadgePercent, titulo: "Menos impuestos", texto: "Que cada paniense se quede con más de lo que gana: rebaja de la carga fiscal para familias y comercios." },
  { icono: ShieldCheck, titulo: "Seguridad ciudadana", texto: "Calles y servidores tranquilos, con una Policía Panacional bien dotada y leyes que se cumplan." },
  { icono: TrendingUp, titulo: "Subida de sueldos", texto: "Que el trabajo se pague mejor y la economía del Reino crezca para todos." },
  { icono: Briefcase, titulo: "Más trabajos", texto: "Nuevos oficios como el de veterinaria, para que cada ciudadano encuentre su sitio." },
  { icono: RotateCcw, titulo: "Ley de segunda oportunidad", texto: "Quien se equivoca y cumple merece volver a empezar con las cuentas limpias." },
  { icono: BadgeCheck, titulo: "DPI cuanto antes", texto: "Regularizar lo antes posible el DPI de los nuevos ciudadanos." },
  { icono: TrainFront, titulo: "Viajar gratis entre regiones", texto: "Moverse por todo el territorio paniense sin pagar por ello." },
  { icono: Trophy, titulo: "Liga Pokémon y liga de fútbol", texto: "Competiciones oficiales para que la comunidad tenga más vida." },
];

const TAMBIEN = ["Leyes antiokupa", "Apoyo al casino", "Alcohol y tabaco sin impuestos", "Atender cualquier necesidad de los ciudadanos"];

const SECCIONES = [
  { id: "presidente", texto: "El Presidente" },
  { id: "prioridades", texto: "Prioridades" },
  { id: "partido", texto: "El partido" },
  { id: "unete", texto: "Únete" },
];

function fecha(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}

function useAvatar(id?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!supabase || !id) return;
    supabase.from("usuarios").select("avatar_url").eq("discord_id", id).limit(1)
      .then(({ data }) => setUrl((data?.[0] as { avatar_url?: string } | undefined)?.avatar_url || null));
  }, [id]);
  return url;
}

const aparecer = {
  initial: { y: 24, opacity: 0 },
  whileInView: { y: 0, opacity: 1 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: "easeOut" },
} as const;

function Retrato({ url, className = "" }: { url: string | null; className?: string }) {
  return url
    ? <img src={url} alt="Martini, Presidente del Estado Paniense" className={`object-cover ${className}`} />
    : <div className={`flex items-center justify-center font-black text-white ${className}`} style={{ backgroundColor: AZUL_OSCURO }} aria-hidden>M</div>;
}

export default function WebPPP({ partido }: { partido: Partido }) {
  const avatar = useAvatar(partido.lider_id);
  const afiliados = Array.isArray(partido.afiliaciones) ? partido.afiliaciones.length : null;
  const fundado = fecha(partido.creado_at);
  const [menu, setMenu] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900" style={{ fontFamily: "inherit" }}>
      {/* ── Navegación ─────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-4">
          <a href="#inicio" className="flex items-center gap-3 min-w-0">
            {partido.logo_url && (
              <img src={partido.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain p-1" style={{ backgroundColor: AZUL }} />
            )}
            <span className="font-bold leading-tight truncate" style={{ color: AZUL }}>
              <span className="hidden sm:inline">Partido Popular Paniense</span>
              <span className="sm:hidden">PPP</span>
            </span>
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600" aria-label="Secciones">
            {SECCIONES.map(s => <a key={s.id} href={`#${s.id}`} className="hover:text-slate-900">{s.texto}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <a href="#unete" className="rounded-full px-5 py-2 text-sm font-bold text-white shadow-sm hover:brightness-110" style={{ backgroundColor: AZUL }}>
              Afíliate
            </a>
            <button type="button" className="md:hidden p-2 rounded-lg text-slate-700" aria-label={menu ? "Cerrar menú" : "Abrir menú"} aria-expanded={menu} onClick={() => setMenu(v => !v)}>
              {menu ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="md:hidden border-t border-slate-200 bg-white px-4 py-2" aria-label="Secciones">
            {SECCIONES.map(s => (
              <a key={s.id} href={`#${s.id}`} onClick={() => setMenu(false)} className="block py-3 font-semibold text-slate-700 border-b border-slate-100 last:border-0">{s.texto}</a>
            ))}
          </nav>
        )}
      </header>

      <main>
        {/* ── Portada ──────────────────────────────────────────────────── */}
        <section id="inicio" className="relative overflow-hidden text-white" style={{ background: `linear-gradient(135deg, ${AZUL_OSCURO} 0%, ${AZUL} 55%, #0a63c2 100%)` }}>
          <div aria-hidden className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/5" />
          <div aria-hidden className="absolute right-40 bottom-[-120px] h-72 w-72 rounded-full bg-white/5" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 md:py-24 grid md:grid-cols-[1.25fr_1fr] gap-12 items-center">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="space-y-6">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em]">
                <Landmark size={14} aria-hidden /> Partido del Gobierno
              </p>
              <h1 className="text-5xl md:text-7xl leading-[1.15] uppercase">
                Todo lo posible.<br />Y un poco más.
              </h1>
              <p className="text-lg md:text-xl text-white/80 max-w-xl">
                El Partido Popular Paniense trabaja por el bienestar y la prosperidad de todos los ciudadanos del Reino.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a href="#unete" className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 font-bold shadow-lg hover:bg-slate-100" style={{ color: AZUL }}>
                  Afíliate al PPP <ArrowRight size={18} aria-hidden />
                </a>
                <a href="#prioridades" className="inline-flex items-center gap-2 rounded-full border-2 border-white/40 px-7 py-3.5 font-bold hover:bg-white/10">
                  Nuestras prioridades
                </a>
              </div>
            </motion.div>

            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15, duration: 0.5 }} className="justify-self-center md:justify-self-end w-full max-w-[15rem] md:max-w-sm">
              <div className="rounded-3xl bg-white p-3 shadow-2xl">
                <div className="relative rounded-2xl overflow-hidden aspect-[4/5]" style={{ backgroundColor: AZUL_CLARO }}>
                  <Retrato url={avatar} className="absolute inset-0 h-full w-full text-8xl" />
                  <div className="absolute inset-x-0 bottom-0 p-5 text-white" style={{ background: `linear-gradient(transparent, ${AZUL_OSCURO}ee)` }}>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/75">Presidente del Estado Paniense</p>
                    <p className="text-3xl uppercase mt-1" style={{ fontFamily: "var(--display-font)" }}>Martini</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ── Cifras ───────────────────────────────────────────────────── */}
        <section aria-label="El PPP en cifras" className="border-b border-slate-200" style={{ backgroundColor: AZUL_CLARO }}>
          <div className="mx-auto max-w-6xl px-4 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            {[
              { icono: Users, valor: afiliados != null ? afiliados.toLocaleString("es-ES") : "—", texto: "afiliados" },
              { icono: Landmark, valor: "Gobierno", texto: "preside el Estado" },
              { icono: Compass, valor: partido.ideologia || "Centro derecha", texto: "ideología" },
              { icono: CalendarDays, valor: fundado || "—", texto: "fundado" },
            ].map(({ icono: Icono, valor, texto }) => (
              <div key={texto} className="space-y-1">
                <Icono size={22} className="mx-auto" style={{ color: AZUL }} aria-hidden />
                <p className="text-xl md:text-2xl font-extrabold first-letter:uppercase" style={{ color: AZUL_OSCURO }}>{valor}</p>
                <p className="text-xs uppercase tracking-wider font-semibold text-slate-500">{texto}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── El Presidente ────────────────────────────────────────────── */}
        <section id="presidente" className="scroll-mt-16 mx-auto max-w-6xl px-4 py-20 grid md:grid-cols-[1fr_1.4fr] gap-12 items-center">
          <motion.div {...aparecer} className="justify-self-center">
            <div className="relative">
              <div aria-hidden className="absolute -inset-3 rounded-full" style={{ backgroundColor: AZUL_CLARO }} />
              <Retrato url={avatar} className="relative h-56 w-56 md:h-72 md:w-72 rounded-full border-8 border-white shadow-xl text-7xl" />
            </div>
          </motion.div>
          <motion.div {...aparecer} className="space-y-5">
            <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: AZUL }}>Nuestro líder</p>
            <h2 className="text-4xl md:text-5xl uppercase leading-[1.2]" style={{ color: AZUL_OSCURO }}>Martini, Presidente del Estado Paniense</h2>
            <p className="text-lg text-slate-600 leading-relaxed">
              Fundador y líder del Partido Popular Paniense, Martini preside hoy el Estado Paniense y coordina sus reformas.
              Con él, el PPP pasa de las propuestas a los hechos: gobernar para todos los panienses.
            </p>
            <blockquote className="border-l-4 pl-5 py-1 text-lg italic text-slate-700" style={{ borderColor: AZUL }}>
              «Haremos todo lo que se pueda y un poco más de lo que se pueda, si es que eso es posible. Y haremos todo lo posible e incluso lo imposible, si es que lo imposible es posible.»
            </blockquote>
            <Link href="/gobierno" className="inline-flex items-center gap-2 font-bold hover:underline underline-offset-4" style={{ color: AZUL }}>
              Conoce el Gobierno <ArrowRight size={18} aria-hidden />
            </Link>
          </motion.div>
        </section>

        {/* ── Prioridades ──────────────────────────────────────────────── */}
        <section id="prioridades" className="scroll-mt-16 py-20" style={{ backgroundColor: "#f6f8fb" }}>
          <div className="mx-auto max-w-6xl px-4 space-y-12">
            <motion.div {...aparecer} className="max-w-2xl space-y-4">
              <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: AZUL }}>Nuestro plan</p>
              <h2 className="text-4xl md:text-5xl uppercase leading-[1.2]" style={{ color: AZUL_OSCURO }}>Prioridades para el Reino</h2>
              <p className="text-lg text-slate-600">Lo que el PPP defiende en el Gobierno y en el Parlamento.</p>
            </motion.div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PRIORIDADES.map(({ icono: Icono, titulo, texto }, i) => (
                <motion.article key={titulo} {...aparecer} transition={{ ...aparecer.transition, delay: (i % 4) * 0.06 }}
                  className="group rounded-2xl bg-white p-6 border border-slate-200 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all space-y-4">
                  <div className="h-12 w-12 rounded-xl flex items-center justify-center text-white" style={{ backgroundColor: AZUL }}>
                    <Icono size={24} aria-hidden />
                  </div>
                  <h3 className="text-xl uppercase leading-[1.3]" style={{ color: AZUL_OSCURO }}>{titulo}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{texto}</p>
                </motion.article>
              ))}
            </div>
            <motion.p {...aparecer} className="text-sm text-slate-600">
              <span className="font-bold" style={{ color: AZUL_OSCURO }}>Y además: </span>{TAMBIEN.join(" · ")}.
            </motion.p>
          </div>
        </section>

        {/* ── El partido ───────────────────────────────────────────────── */}
        <section id="partido" className="scroll-mt-16 mx-auto max-w-6xl px-4 py-20 grid md:grid-cols-2 gap-12 items-center">
          <motion.div {...aparecer} className="space-y-5">
            <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: AZUL }}>Quiénes somos</p>
            <h2 className="text-4xl md:text-5xl uppercase leading-[1.2]" style={{ color: AZUL_OSCURO }}>Un partido para todos los panienses</h2>
            <p className="text-lg text-slate-600 leading-relaxed">
              Somos un partido que vela por el bienestar de todos los conciudadanos del Reino y por su prosperidad.
              {partido.ideologia ? ` De ${partido.ideologia.toLowerCase()}, ` : " "}
              creemos en menos impuestos, más trabajo y un Estado que resuelve los problemas de la gente.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/Politics" className="rounded-full border-2 px-5 py-2.5 text-sm font-bold hover:bg-slate-50" style={{ borderColor: AZUL, color: AZUL }}>Ver el hemiciclo</Link>
              <Link href="/electa" className="rounded-full border-2 px-5 py-2.5 text-sm font-bold hover:bg-slate-50" style={{ borderColor: AZUL, color: AZUL }}>Elecciones en Electa</Link>
            </div>
          </motion.div>
          <motion.div {...aparecer} className="justify-self-center">
            <div className="rounded-[2.5rem] p-10 shadow-xl" style={{ backgroundColor: AZUL }}>
              {partido.logo_url
                ? <img src={partido.logo_url} alt="Logo del Partido Popular Paniense" className="h-56 w-56 md:h-64 md:w-64 object-contain" />
                : <p className="text-white text-7xl font-black">PPP</p>}
            </div>
          </motion.div>
        </section>

        {/* ── Únete ────────────────────────────────────────────────────── */}
        <section id="unete" className="scroll-mt-16 text-white" style={{ background: `linear-gradient(135deg, ${AZUL} 0%, ${AZUL_OSCURO} 100%)` }}>
          <div className="mx-auto max-w-6xl px-4 py-20 grid md:grid-cols-2 gap-10 items-center">
            <motion.div {...aparecer} className="space-y-4">
              <h2 className="text-4xl md:text-6xl uppercase leading-[1.15]">Únete al PPP</h2>
              <p className="text-lg text-white/80 max-w-md">
                Afíliate con tu cuenta de Discord en un clic. Recibirás el rol del partido en el servidor y podrás participar en sus candidaturas.
              </p>
            </motion.div>
            <div className="flex justify-center md:justify-end [&_section]:max-w-md">
              <Afiliarse partido={partido} color="#ffffff" texto={AZUL} />
            </div>
          </div>
        </section>
      </main>

      {/* ── Pie ────────────────────────────────────────────────────────── */}
      <footer className="bg-slate-950 text-slate-400">
        <div className="mx-auto max-w-6xl px-4 py-12 grid gap-8 md:grid-cols-3">
          <div className="flex items-center gap-3">
            {partido.logo_url && <img src={partido.logo_url} alt="" className="h-12 w-12 rounded-lg object-contain p-1" style={{ backgroundColor: AZUL }} />}
            <div>
              <p className="font-bold text-white">Partido Popular Paniense</p>
              <p className="text-sm">Estado Paniense</p>
            </div>
          </div>
          <nav className="grid grid-cols-2 gap-2 text-sm" aria-label="Pie">
            {SECCIONES.map(s => <a key={s.id} href={`#${s.id}`} className="hover:text-white">{s.texto}</a>)}
            <Link href="/Politics" className="hover:text-white">Hemiciclo</Link>
            <Link href="/gobierno" className="hover:text-white">Gobierno</Link>
          </nav>
          <p className="text-xs leading-relaxed md:text-right">
            Web oficial del PPP dentro del Estado Paniense, comunidad de rol de Discord.
            Datos del partido en tiempo real desde Electa.
          </p>
        </div>
      </footer>
    </div>
  );
}
