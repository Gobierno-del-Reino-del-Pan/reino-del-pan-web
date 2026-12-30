import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Menu, X, ShieldCheck, TrendingUp, Scale, Flag, Users, HandCoins, CalendarDays, Star } from "lucide-react";
import { Afiliarse, type Partido } from "../Partido";
import Donar, { pd, useRecaudado } from "./Donar";
import GraficaRecaudado from "./GraficaRecaudado";
import { fechaCorta, fechaLarga, fuentes, idsAfiliados, grande, limpiar, useGente, useNoticias, useSeccionActiva } from "./comun";

// Web de NOX. Tipografía propia: Montserrat, libre y la más parecida a Gotham
// (Gotham es de pago; si el partido aporta los archivos, basta con cambiar la
// familia en CSS). Color del partido #3F595A, con oro de acento: NOX es «noche».

const NOCHE = "#0a1314";
const PIZARRA = "#3F595A";
const ORO = "#d9b25f";
const NIEBLA = "#e9efee";

const CSS = `${fuentes("NOX Sans", "montserrat", [400, 500, 700, 900])}
.nox, .nox * { font-size-adjust: none; }
.nox { font-family: 'Gotham', 'NOX Sans', 'Montserrat', system-ui, sans-serif; }
.nox h1, .nox h2, .nox h3, .nox h4 { font-family: 'Gotham', 'NOX Sans', 'Montserrat', system-ui, sans-serif; font-size-adjust: none; letter-spacing: -0.02em; font-weight: revert-layer; }
.nox-cielo { background-image:
  radial-gradient(1px 1px at 12% 18%, #fff9 50%, transparent 51%), radial-gradient(1px 1px at 72% 12%, #fff8 50%, transparent 51%),
  radial-gradient(1.5px 1.5px at 38% 62%, #fff7 50%, transparent 51%), radial-gradient(1px 1px at 88% 48%, #fff9 50%, transparent 51%),
  radial-gradient(1px 1px at 22% 82%, #fff6 50%, transparent 51%), radial-gradient(1.5px 1.5px at 58% 32%, #fff8 50%, transparent 51%),
  radial-gradient(1px 1px at 92% 86%, #fff7 50%, transparent 51%), radial-gradient(1px 1px at 4% 52%, #fff8 50%, transparent 51%);
  background-size: 340px 340px; }
@keyframes nox-flota { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
.nox-flota { animation: nox-flota 6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .nox-flota { animation: none; } }`;

const SECCIONES = [
  { id: "crece", texto: "NOX" },
  { id: "programa", texto: "Programa" },
  { id: "equipo", texto: "Equipo" },
  { id: "actualidad", texto: "Actualidad" },
  { id: "afiliate", texto: "Afiliación" },
];

// Programa electoral de NOX, tal como lo ha enviado el partido.
const PRINCIPIOS = [
  { I: ShieldCheck, titulo: "Seguridad", texto: "Proteger a las personas y garantizar la convivencia." },
  { I: TrendingUp, titulo: "Prosperidad", texto: "Crear empleo, apoyar a las familias y fortalecer la economía." },
  { I: Scale, titulo: "Responsabilidad", texto: "Gestionar los recursos públicos con transparencia y rendición de cuentas." },
  { I: Flag, titulo: "Unidad", texto: "Defender una identidad compartida y respetar la diversidad de la ciudadanía." },
];

const AREAS: { titulo: string; medidas: string[] }[] = [
  { titulo: "Sanidad y ayudas", medidas: [
    "Distribución gratuita de compresas y otros productos básicos de higiene menstrual, para garantizar que nadie quede excluido por motivos económicos.",
    "Refuerzo de la sanidad pública y mejora de la atención primaria.",
    "Plan de reducción de las listas de espera y ampliación de horarios cuando sea necesario.",
    "Ayudas para personas con discapacidad, mayores, dependientes y hogares en situación de vulnerabilidad.",
    "Acceso a atención psicológica y programas de prevención y bienestar emocional.",
  ] },
  { titulo: "Justicia y seguridad", medidas: [
    "Endurecimiento de las penas para los delitos de violación y asesinato, con especial atención a la protección de las víctimas.",
    "Defensa de la prisión permanente revisable y apertura de un debate público sobre la pena de muerte para los delitos de máxima gravedad, sujeto a las garantías y reformas legales que correspondan.",
    "Refuerzo de los cuerpos policiales y mejora de sus medios materiales y humanos.",
    "Mayor asistencia jurídica, psicológica y económica a las víctimas de delitos.",
    "Plan nacional contra el tráfico de drogas, las mafias y la violencia.",
    "Endurecimiento de las sanciones por maltrato animal y mejora de los mecanismos de denuncia.",
    "Programas de reinserción y prevención de la reincidencia cuando resulten adecuados.",
  ] },
  { titulo: "Inmigración y control fronterizo", medidas: [
    "Fin de la inmigración irregular mediante el refuerzo de los controles fronterizos y la cooperación contra las mafias de tráfico de personas.",
    "Acogida e integración de las personas extranjeras que lleguen legalmente, quieran trabajar, contribuir y respetar las leyes del país.",
    "Orientación y apoyo administrativo para quienes cumplan los requisitos legales para solicitar la nacionalidad.",
    "Aplicación de los procedimientos de expulsión previstos en la ley a extranjeros condenados por delitos graves, respetando las garantías jurídicas y las circunstancias individuales.",
    "Medidas contra la explotación laboral y el empleo irregular.",
    "Programas de integración lingüística, laboral y cívica para nuevos residentes.",
  ] },
  { titulo: "Símbolos e identidad nacional", medidas: [
    "Respeto institucional a la bandera, el himno y los símbolos oficiales del Estado Paniense.",
    "Protección de los símbolos nacionales y de los actos oficiales frente a conductas que constituyan infracciones conforme a la legislación.",
    "Creación de un Día Nacional del Pan como jornada de celebración y convivencia.",
    "Promoción de la historia, el patrimonio, las tradiciones y la cultura común.",
    "Fomento de la unidad nacional y del respeto entre todos los ciudadanos.",
  ] },
  { titulo: "Economía y empleo", medidas: [
    "Revisión de la carga fiscal para aliviar a trabajadores, autónomos y pequeñas empresas.",
    "Programa de apoyo al emprendimiento juvenil y a la creación de nuevos negocios.",
    "Incentivos a las empresas que generen empleo estable y de calidad dentro del país.",
    "Plan de formación y recualificación profesional para personas desempleadas.",
    "Protección del pequeño comercio y simplificación de trámites administrativos.",
    "Diálogo con agentes sociales para mejorar salarios y condiciones laborales.",
  ] },
  { titulo: "Vivienda", medidas: [
    "Impulso de la construcción y rehabilitación de vivienda pública y asequible.",
    "Ayudas y avales para facilitar el acceso de los jóvenes a su primera vivienda.",
    "Medidas contra la ocupación ilegal, con procedimientos ágiles y garantías judiciales.",
    "Protección equilibrada de los derechos de propietarios e inquilinos.",
    "Movilización de viviendas vacías mediante incentivos y acuerdos voluntarios.",
  ] },
  { titulo: "Educación", medidas: [
    "Defensa de una educación pública accesible, exigente y de calidad.",
    "Refuerzo de la autoridad del profesorado y protocolos eficaces contra el acoso escolar.",
    "Ampliación de becas para estudiantes con dificultades económicas y buen rendimiento.",
    "Impulso de la Formación Profesional y de las prácticas vinculadas al empleo.",
    "Formación en educación financiera, competencias digitales y pensamiento crítico.",
    "Colaboración con las familias y transparencia sobre los contenidos educativos.",
  ] },
  { titulo: "Familia, infancia y natalidad", medidas: [
    "Apoyo a las familias mediante ayudas transparentes y criterios públicos.",
    "Medidas de conciliación laboral y familiar para madres, padres y cuidadores.",
    "Ampliación de plazas de educación infantil y apoyo a la crianza.",
    "Protección reforzada de menores frente al abandono, el abuso y la explotación.",
    "Programas de acompañamiento a familias en situación de vulnerabilidad.",
  ] },
  { titulo: "Agricultura, ganadería y alimentación", medidas: [
    "Defensa de agricultores, ganaderos y productores nacionales.",
    "Reducción de trabas burocráticas y apoyo a las explotaciones familiares.",
    "Promoción del consumo de productos locales y de temporada.",
    "Controles de calidad y seguridad alimentaria.",
    "Plan de apoyo a panaderías, obradores y comercios tradicionales.",
    "Creación de reservas estratégicas para responder a emergencias de abastecimiento.",
  ] },
  { titulo: "Defensa y soberanía nacional", medidas: [
    "Protección de las fronteras, las infraestructuras críticas y los servicios esenciales.",
    "Refuerzo de la ciberseguridad y de la capacidad de respuesta ante amenazas digitales.",
    "Defensa de la autonomía institucional y de los intereses nacionales.",
    "Planes de preparación y coordinación ante emergencias y catástrofes.",
  ] },
  { titulo: "Transporte e infraestructuras", medidas: [
    "Modernización de carreteras, estaciones y redes de transporte público.",
    "Mejora de la conexión entre zonas urbanas y rurales.",
    "Bonificaciones de transporte para colectivos vulnerables y jóvenes, según disponibilidad presupuestaria.",
    "Planes de mantenimiento de infraestructuras para mejorar la seguridad vial.",
    "Apoyo a la movilidad sostenible y accesible.",
  ] },
  { titulo: "Transparencia y lucha contra la corrupción", medidas: [
    "Publicación periódica y comprensible de los gastos y contratos públicos.",
    "Auditorías independientes de las cuentas de las instituciones.",
    "Códigos éticos para cargos públicos y mecanismos eficaces de denuncia protegida.",
    "Exigencia de responsabilidades y recuperación de fondos cuando exista enriquecimiento ilícito acreditado.",
    "Prohibición del uso de recursos públicos para fines personales o partidistas.",
  ] },
  { titulo: "Tecnología e innovación", medidas: [
    "Digitalización de la administración para reducir esperas y trámites.",
    "Acceso a internet de calidad en todo el territorio.",
    "Ayudas a proyectos de investigación, innovación y emprendimiento tecnológico.",
    "Programas de alfabetización digital para todas las edades.",
    "Protección de los ciudadanos frente a fraudes, suplantaciones y delitos digitales.",
  ] },
  { titulo: "Deporte y juventud", medidas: [
    "Renovación de instalaciones deportivas y creación de espacios públicos para practicar deporte.",
    "Apoyo a clubes de barrio, escuelas deportivas y entidades sin ánimo de lucro.",
    "Becas y ayudas para jóvenes deportistas.",
    "Promoción de competiciones y eventos nacionales de fútbol, motociclismo, automovilismo y otras disciplinas.",
    "Programas de ocio saludable, participación juvenil y voluntariado.",
  ] },
];

const COMPROMISO = "NOX se compromete a someter sus propuestas al debate público, respetar las garantías jurídicas y explicar de forma transparente los recursos necesarios para llevarlas a cabo. Las medidas que requieran cambios normativos se tramitarán mediante los procedimientos legales e institucionales correspondientes.";

const num = (i: number) => String(i + 1).padStart(2, "0");

function Medidas({ area }: { area: (typeof AREAS)[number] }) {
  return (
    <ul className="space-y-3">
      {area.medidas.map(m => (
        <li key={m} className="flex gap-3 text-white/85">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: ORO }} />
          <span>{m}</span>
        </li>
      ))}
    </ul>
  );
}

/** Las 14 áreas: lista y panel en escritorio, acordeón en móvil. */
function Areas() {
  const [activa, setActiva] = useState(0);
  const area = AREAS[activa];
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <ol className="space-y-1.5" aria-label="Áreas del programa">
        {AREAS.map((a, i) => {
          const sel = i === activa;
          return (
            <li key={a.titulo}>
              <button type="button" onClick={() => setActiva(sel ? (typeof window !== "undefined" && window.innerWidth < 1024 ? -1 : i) : i)} aria-expanded={sel}
                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors"
                style={sel ? { backgroundColor: ORO, color: NOCHE } : { backgroundColor: `${NOCHE}55` }}>
                <span className="text-sm font-black tabular-nums" style={{ color: sel ? NOCHE : ORO }}>{num(i)}</span>
                <span className="flex-1 text-sm font-bold uppercase leading-tight tracking-wide">{a.titulo}</span>
                <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${sel ? "rotate-90 lg:rotate-0" : ""}`} />
              </button>
              <AnimatePresence initial={false}>
                {sel && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden lg:hidden">
                    <div className="px-4 pb-2 pt-4"><Medidas area={a} /></div>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>
      <div className="hidden lg:block">
        {area && (
          <AnimatePresence mode="wait">
            <motion.div key={activa} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }}
              className="sticky top-24 rounded-3xl border border-white/15 p-8 xl:p-10" style={{ backgroundColor: `${NOCHE}66` }}>
              <p className="text-6xl font-black tabular-nums" style={{ color: ORO }}>{num(activa)}</p>
              <h3 className="mt-2 text-3xl font-black uppercase leading-tight">{area.titulo}</h3>
              <div className="mt-6 text-lg"><Medidas area={area} /></div>
              <div className="mt-8 flex items-center justify-between border-t border-white/10 pt-5 text-sm font-bold">
                <button type="button" disabled={activa === 0} onClick={() => setActiva(activa - 1)} className="inline-flex items-center gap-1 text-white/70 hover:text-white disabled:opacity-30"><ChevronLeft className="h-4 w-4" />Anterior</button>
                <span className="text-white/50">{activa + 1} de {AREAS.length}</span>
                <button type="button" disabled={activa === AREAS.length - 1} onClick={() => setActiva(activa + 1)} className="inline-flex items-center gap-1 text-white/70 hover:text-white disabled:opacity-30">Siguiente<ChevronRight className="h-4 w-4" /></button>
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

const RAPIDOS = [100, 500, 1000, 5000];

const aparecer = {
  initial: { y: 30, opacity: 0 },
  whileInView: { y: 0, opacity: 1 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.6, ease: "easeOut" },
} as const;

/** Logotipo tal cual, sin fondo ni marco. Es blanco: sobre fondo claro se pinta oscuro. */
function Logo({ partido, className = "h-10", claro = false }: { partido: Partido; className?: string; claro?: boolean }) {
  return partido.logo_url
    ? <img src={partido.logo_url} alt="NOX" className={`w-auto shrink-0 object-contain ${className}`} style={claro ? { filter: "brightness(0)", opacity: 0.85 } : undefined} />
    : <span className={`inline-flex items-center text-2xl font-black tracking-[0.2em] ${className}`}>NOX</span>;
}

function Resaltado({ children }: { children: React.ReactNode }) {
  return <span style={{ color: ORO }}>{children}</span>;
}

function Cristal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-3xl border border-white/15 bg-white/[0.06] p-6 shadow-2xl backdrop-blur-md ${className}`}>{children}</div>
  );
}

/** Historia por pasos con un indicador de progreso lateral. */
function Historia({ pasos }: { pasos: { titulo: React.ReactNode; texto: string; dato: string; etiqueta: string; I: typeof Users }[] }) {
  const [activo, setActivo] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const obs = new IntersectionObserver(es => {
      es.forEach(e => { if (e.isIntersecting) setActivo(Number((e.target as HTMLElement).dataset.paso)); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach(el => el && obs.observe(el));
    return () => obs.disconnect();
  }, [pasos.length]);
  return (
    <div className="relative mx-auto grid max-w-7xl gap-6 px-4 md:px-8 lg:grid-cols-[3rem_1fr]">
      <div className="hidden lg:block">
        <div className="sticky top-[45vh] mt-[30vh] flex flex-col items-center gap-3" aria-hidden>
          {pasos.map((_, i) => (
            <span key={i} className="block w-1.5 rounded-full transition-all duration-300" style={{ height: i === activo ? 40 : 10, backgroundColor: i === activo ? ORO : "rgba(255,255,255,.25)" }} />
          ))}
        </div>
      </div>
      <div>
        {pasos.map((p, i) => (
          <div key={i} ref={el => { refs.current[i] = el; }} data-paso={i} className="grid min-h-[75vh] items-center gap-10 py-14 md:grid-cols-[1.2fr_1fr]">
            <motion.div {...aparecer}>
              <h2 className="text-[clamp(2.6rem,7vw,5.5rem)] font-black uppercase leading-[0.95]">{p.titulo}</h2>
              <p className="mt-5 max-w-lg text-lg text-white/70">{p.texto}</p>
            </motion.div>
            <motion.div {...aparecer} className="flex justify-center md:justify-end">
              <Cristal className={`nox-flota w-full max-w-xs ${i % 2 ? "md:-rotate-2" : "md:rotate-2"}`}>
                <p.I className="h-8 w-8" style={{ color: ORO }} />
                <p className="mt-4 text-5xl font-black tabular-nums">{p.dato}</p>
                <p className="mt-1 text-sm font-bold uppercase tracking-widest text-white/60">{p.etiqueta}</p>
              </Cristal>
            </motion.div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function NOX({ partido }: { partido: Partido }) {
  const [menu, setMenu] = useState(false);
  const [barra, setBarra] = useState(true);
  const [importe, setImporte] = useState<number | undefined>(undefined);
  const [recarga, setRecarga] = useState(0);
  const carrusel = useRef<HTMLDivElement>(null);
  const { lider, caras } = useGente(partido, 12);
  const noticias = useNoticias(3);
  const recaudado = useRecaudado(partido.id, recarga);
  const activa = useSeccionActiva(SECCIONES.map(s => s.id));
  const afiliados = idsAfiliados(partido).length;
  const nombreLider = limpiar(partido.lider_username) || "Dirección de NOX";
  const dias = partido.creado_at ? Math.max(1, Math.floor((Date.now() - new Date(partido.creado_at).getTime()) / 86_400_000)) : null;

  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menu]);

  function elegir(v: number) {
    setImporte(v);
    document.getElementById("dona")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const mover = (d: number) => carrusel.current?.scrollBy({ left: d * (carrusel.current.clientWidth * 0.8), behavior: "smooth" });

  return (
    <div className="nox min-h-screen overflow-x-clip text-white" style={{ backgroundColor: NOCHE }}>
      <style>{CSS}</style>

      {/* Cabecera */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 backdrop-blur-md" style={{ backgroundColor: `${NOCHE}d9` }}>
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:px-8">
          <a href="#inicio" className="flex items-center gap-3" aria-label="NOX, inicio">
            <Logo partido={partido} className="h-11 md:h-12" />
          </a>
          <nav className="ml-8 hidden items-center gap-7 text-[0.8rem] font-bold uppercase tracking-[0.14em] lg:flex" aria-label="Secciones">
            {SECCIONES.map(s => (
              <a key={s.id} href={`#${s.id}`} className="transition-colors" style={{ color: activa === s.id ? ORO : "rgba(255,255,255,.75)" }}>{s.texto}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:gap-4">
            <a href="#dona" className="hidden text-[0.8rem] font-bold uppercase tracking-[0.14em] text-white/80 hover:text-white sm:inline">Donar</a>
            <a href="#afiliate" className="rounded-full px-5 py-2.5 text-[0.8rem] font-black uppercase tracking-[0.12em]" style={{ backgroundColor: ORO, color: NOCHE }}>Afíliate</a>
            <button type="button" onClick={() => setMenu(true)} className="grid h-10 w-10 place-items-center rounded-full border border-white/20 lg:hidden" aria-label="Abrir menú">
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Menú a pantalla completa (móvil) */}
      <AnimatePresence>
        {menu && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex flex-col" style={{ backgroundColor: NIEBLA, color: NOCHE }} role="dialog" aria-label="Menú">
            <div className="flex items-center justify-between px-4 py-3">
              <Logo partido={partido} className="h-11" claro />
              <button type="button" onClick={() => setMenu(false)} className="grid h-10 w-10 place-items-center rounded-full border" style={{ borderColor: `${NOCHE}33` }} aria-label="Cerrar menú"><X className="h-5 w-5" /></button>
            </div>
            <nav className="flex flex-1 flex-col justify-center gap-2 px-6" aria-label="Secciones">
              {[...SECCIONES, { id: "dona", texto: "Donar" }].map((s, i) => (
                <motion.a key={s.id} href={`#${s.id}`} onClick={() => setMenu(false)} initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.04 * i }}
                  className="border-b py-3 text-4xl font-black uppercase" style={{ borderColor: `${PIZARRA}40`, color: PIZARRA }}>{s.texto}</motion.a>
              ))}
            </nav>
            <p className="px-6 pb-8 text-sm" style={{ color: PIZARRA }}>NOX · {partido.ideologia || "Partido político"} · Estado Paniense</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Portada */}
      <section id="inicio" className="nox-cielo relative overflow-hidden pt-28 md:pt-36" style={{ backgroundColor: NOCHE }}>
        <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 50% at 75% 30%, ${PIZARRA}88, transparent 70%)` }} />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 md:grid-cols-[1.3fr_1fr] md:px-8 md:pb-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-white/80">
              <Star className="h-3.5 w-3.5" style={{ color: ORO }} /> {partido.ideologia || "Partido político"}
            </p>
            <h1 className="mt-6 text-[clamp(3rem,9vw,7.2rem)] font-black uppercase leading-[0.92]">
              Orden.<br />Trabajo.<br /><Resaltado>Estado Paniense.</Resaltado>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/75 md:text-xl">
              Cae la noche sobre lo que no funciona. NOX es el partido de quienes quieren normas claras, menos impuestos y un Estado que rinda cuentas.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#afiliate" className="inline-flex items-center gap-2 rounded-full px-7 py-4 text-sm font-black uppercase tracking-[0.12em]" style={{ backgroundColor: ORO, color: NOCHE }}>
                Únete a NOX <ArrowRight className="h-4 w-4" />
              </a>
              <a href="#programa" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-7 py-4 text-sm font-black uppercase tracking-[0.12em] hover:bg-white/10">
                El programa
              </a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-6 rounded-full blur-3xl" style={{ backgroundColor: `${ORO}22` }} />
            <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] border border-white/15" style={{ backgroundColor: PIZARRA }}>
              {lider
                ? <img src={grande(lider, 1024)} alt={nombreLider} className="h-full w-full object-cover" />
                : <div className="grid h-full place-items-center"><Logo partido={partido} className="h-32" /></div>}
              <div className="absolute inset-x-0 bottom-0 p-5" style={{ background: `linear-gradient(transparent, ${NOCHE}f0)` }}>
                <p className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: ORO }}>Líder de NOX</p>
                <p className="text-2xl font-black">{nombreLider}</p>
                <p className="mt-1 text-sm font-semibold text-white/80">Primer Ministro del Estado Paniense</p>
              </div>
            </div>
          </div>
        </div>
        {/* Barra de datos */}
        <div className="relative border-t border-white/10" style={{ backgroundColor: `${PIZARRA}55` }}>
          <dl className="mx-auto grid max-w-7xl grid-cols-2 divide-white/10 px-4 md:grid-cols-4 md:divide-x md:px-8">
            {[
              { v: String(afiliados), t: "Afiliados" },
              { v: recaudado ? pd(recaudado.total) : "—", t: "Recaudado" },
              { v: recaudado ? String(recaudado.donaciones) : "—", t: "Donaciones" },
              { v: partido.creado_at ? fechaCorta(partido.creado_at) : "—", t: "En Electa desde" },
            ].map(d => (
              <div key={d.t} className="px-2 py-5 text-center md:px-6">
                <dd className="text-2xl font-black tabular-nums md:text-3xl">{d.v}</dd>
                <dt className="mt-1 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-white/60">{d.t}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* NOX crece */}
      <section id="crece" className="nox-cielo scroll-mt-20" style={{ backgroundColor: NOCHE }}>
        <Historia pasos={[
          { titulo: <>NOX <Resaltado>crece.</Resaltado></>, texto: "Cada semana más panienses se suman a un proyecto serio para el Estado. Afiliarse es al momento y con tu Discord.", dato: String(afiliados), etiqueta: "afiliados", I: Users },
          { titulo: <>Cada paneda <Resaltado>cuenta.</Resaltado></>, texto: "NOX se sostiene con las donaciones de su gente. La mitad de cada donación va al partido y la otra mitad al Estado.", dato: recaudado ? pd(recaudado.total) : "—", etiqueta: "recaudados", I: HandCoins },
          { titulo: <>Ha llegado <Resaltado>la hora.</Resaltado></>, texto: "Las próximas elecciones se deciden en Electa. Cuantos más seamos, más fuerza tendrá nuestra voz en el hemiciclo.", dato: dias ? String(dias) : "—", etiqueta: "días en Electa", I: CalendarDays },
        ]} />
      </section>

      {/* Programa */}
      <section id="programa" className="scroll-mt-20" style={{ backgroundColor: PIZARRA }}>
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-28">
          <motion.div {...aparecer} className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: ORO }}>Programa electoral</p>
            <h2 className="mt-3 text-[clamp(2.4rem,6vw,4.8rem)] font-black uppercase leading-[0.95]">Principios de <Resaltado>actuación</Resaltado></h2>
          </motion.div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPIOS.map(({ I, titulo, texto }, i) => (
              <motion.article key={titulo} {...aparecer} transition={{ ...aparecer.transition, delay: i * 0.08 }}
                className="flex flex-col rounded-3xl border border-white/15 p-6 transition-colors hover:bg-white/10" style={{ backgroundColor: `${NOCHE}55` }}>
                <I className="h-9 w-9" style={{ color: ORO }} />
                <h3 className="mt-5 text-2xl font-black uppercase leading-tight">{titulo}</h3>
                <p className="mt-3 text-white/75">{texto}</p>
              </motion.article>
            ))}
          </div>

          <motion.div {...aparecer} className="mt-24 flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[clamp(2.2rem,5vw,4rem)] font-black uppercase leading-[0.95]">Las <Resaltado>14 áreas</Resaltado> del programa</h2>
            <p className="max-w-sm text-white/70">Elige un área para ver todas sus medidas.</p>
          </motion.div>
          <div className="mt-10"><Areas /></div>

          <motion.aside {...aparecer} className="mt-16 rounded-3xl p-8 md:p-10" style={{ backgroundColor: NOCHE }}>
            <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: ORO }}>Compromiso de NOX</p>
            <p className="mt-4 max-w-4xl text-lg leading-relaxed text-white/85 md:text-xl">{COMPROMISO}</p>
          </motion.aside>
        </div>
      </section>

      {/* Equipo */}
      <section id="equipo" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-28">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[clamp(2.4rem,6vw,4.8rem)] font-black uppercase leading-[0.95]">NOX va <Resaltado>en serio</Resaltado></h2>
            <div className="flex gap-2">
              <button type="button" onClick={() => mover(-1)} className="grid h-12 w-12 place-items-center rounded-full border border-white/20 hover:bg-white/10" aria-label="Anterior"><ChevronLeft className="h-5 w-5" /></button>
              <button type="button" onClick={() => mover(1)} className="grid h-12 w-12 place-items-center rounded-full border border-white/20 hover:bg-white/10" aria-label="Siguiente"><ChevronRight className="h-5 w-5" /></button>
            </div>
          </div>
          <div ref={carrusel} className="mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [scrollbar-width:none]">
            <article className="relative aspect-[3/4] w-[78%] shrink-0 snap-start overflow-hidden rounded-3xl sm:w-[46%] lg:w-[30%]" style={{ backgroundColor: PIZARRA }}>
              {lider && <img src={grande(lider, 1024)} alt="" className="h-full w-full object-cover" />}
              <div className="absolute inset-x-0 bottom-0 p-6" style={{ background: `linear-gradient(transparent, ${NOCHE})` }}>
                <p className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: ORO }}>Líder de NOX</p>
                <p className="mt-1 text-3xl font-black">{nombreLider}</p>
                <p className="mt-1 text-sm font-semibold text-white/80">Primer Ministro del Estado Paniense</p>
              </div>
            </article>
            {caras.map(c => (
              <article key={c.id} className="relative aspect-[3/4] w-[78%] shrink-0 snap-start overflow-hidden rounded-3xl sm:w-[46%] lg:w-[30%]" style={{ backgroundColor: PIZARRA }}>
                <img src={grande(c.avatar, 512)} alt="" loading="lazy" className="h-full w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 p-6" style={{ background: `linear-gradient(transparent, ${NOCHE})` }}>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">Afiliado</p>
                </div>
              </article>
            ))}
            <a href="#afiliate" className="group flex aspect-[3/4] w-[78%] shrink-0 snap-start flex-col justify-end rounded-3xl border-2 border-dashed p-6 sm:w-[46%] lg:w-[30%]" style={{ borderColor: `${ORO}88` }}>
              <Users className="h-10 w-10" style={{ color: ORO }} />
              <p className="mt-4 text-3xl font-black uppercase leading-tight">Tu sitio<br />está aquí</p>
              <p className="mt-2 inline-flex items-center gap-2 font-bold" style={{ color: ORO }}>Afíliate <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></p>
            </a>
          </div>
        </div>
      </section>

      {/* Dona */}
      <section id="dona" className="scroll-mt-20 border-y border-white/10" style={{ backgroundColor: "#0f1c1d" }}>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 md:grid-cols-2 md:px-8 md:py-28">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: ORO }}>Impulsa el proyecto</p>
            <h2 className="mt-3 text-[clamp(2.4rem,6vw,4.8rem)] font-black uppercase leading-[0.95]">Dale <Resaltado>combustible</Resaltado> a NOX</h2>
            <p className="mt-5 max-w-md text-lg text-white/70">Dona panedas desde tu banco con tu PIN. La mitad va a NOX y la otra mitad al Estado.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {[{ v: recaudado ? pd(recaudado.total) : "—", t: "recaudado" }, { v: recaudado ? String(recaudado.donaciones) : "—", t: "donaciones" }, { v: String(afiliados), t: "afiliados" }].map(c => (
                <span key={c.t} className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm"><strong className="font-black">{c.v}</strong> <span className="text-white/60">{c.t}</span></span>
              ))}
            </div>
          </div>
          <div className="rounded-3xl bg-white p-6 text-slate-900 shadow-2xl md:p-8">
            <Donar siglas={partido.siglas} color={PIZARRA} importeInicial={importe} onDonado={() => setRecarga(r => r + 1)} />
          </div>
        </div>
        <div className="mx-auto max-w-7xl px-4 pb-20 md:px-8 md:pb-28">
          <div className="rounded-3xl border border-white/15 bg-white/5 p-6 text-white md:p-8" style={{ ["--grafica-fondo" as string]: "#0f1c1d" }}>
            <GraficaRecaudado siglas={partido.siglas} color={ORO} recarga={recarga} titulo="El combustible de NOX, día a día" />
          </div>
        </div>
      </section>

      {/* Actualidad */}
      <section id="actualidad" className="scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-28">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[clamp(2.4rem,6vw,4.8rem)] font-black uppercase leading-[0.95]">Actualidad</h2>
            <Link href="/tvp" className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.14em]" style={{ color: ORO }}>Ver TVP <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {noticias === null && [0, 1, 2].map(i => <div key={i} className="h-80 animate-pulse rounded-3xl bg-white/5" />)}
            {noticias?.length === 0 && <p className="text-white/60">Todavía no hay noticias.</p>}
            {noticias?.map((n, i) => (
              <Link key={n.id} href="/tvp" className={`group overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] ${i === 0 ? "md:col-span-2 md:row-span-2" : ""}`}>
                <div className={`overflow-hidden ${i === 0 ? "aspect-[16/9]" : "aspect-[16/10]"}`} style={{ backgroundColor: PIZARRA }}>
                  {n.img_url && <img src={n.img_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                </div>
                <div className="p-6">
                  <p className="text-xs font-bold uppercase tracking-[0.18em]" style={{ color: ORO }}>{n.category || "Actualidad"} · {fechaCorta(n.created_at)}</p>
                  <h3 className={`mt-2 font-black leading-tight ${i === 0 ? "text-2xl md:text-3xl" : "text-xl"}`}>{n.title}</h3>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Afíliate */}
      <section id="afiliate" className="relative scroll-mt-20" style={{ backgroundColor: NIEBLA, color: NOCHE }}>
        <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="absolute -top-px left-0 h-10 w-full md:h-16" aria-hidden>
          <path d="M0 0h1440v30c-180 40-360 50-540 20S540-10 360 20 120 70 0 40z" fill={NOCHE} />
        </svg>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-20 pt-24 md:grid-cols-2 md:px-8 md:pb-28 md:pt-32">
          <div>
            <h2 className="text-[clamp(2.6rem,7vw,5.5rem)] font-black uppercase leading-[0.92]" style={{ color: PIZARRA }}>Da el paso.<br /><span style={{ color: NOCHE }}>Únete a NOX.</span></h2>
            <p className="mt-5 max-w-md text-lg" style={{ color: `${NOCHE}cc` }}>Con tu cuenta de Discord y tu DPI verificado. Al afiliarte te ponemos el rol de NOX en el servidor al momento.</p>
          </div>
          <div className="flex justify-center rounded-3xl p-6 md:p-10" style={{ backgroundColor: NOCHE }}>
            <Afiliarse partido={partido} color={ORO} texto={NOCHE} />
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer className={`border-t border-white/10 ${barra ? "pb-20" : ""}`} style={{ backgroundColor: NOCHE }}>
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8">
          <div className="flex flex-col items-center text-center">
            <Logo partido={partido} className="h-24" />
            <p className="mt-4 text-6xl font-black tracking-[0.25em] md:text-8xl">NOX</p>
            <p className="mt-2 text-sm font-bold uppercase tracking-[0.2em] text-white/50">{partido.ideologia || "Partido político"} · Estado Paniense</p>
          </div>
          <div className="mt-14 grid gap-8 border-t border-white/10 pt-10 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              { t: "Sitio web", l: [["#crece", "NOX"], ["#programa", "Programa"], ["#equipo", "Equipo"]] },
              { t: "Afiliados", l: [["#afiliate", "Afíliate"], ["/dpi", "Tu DPI"], ["/carpeta", "Carpeta"]] },
              { t: "Participa", l: [["#dona", "Donar"], ["/electa", "Electa"], ["/partidos", "Hemiciclo"]] },
              { t: "Estado Paniense", l: [["/gobierno", "Gobierno"], ["/tvp", "TVP"], ["/", "Inicio"]] },
            ].map(col => (
              <div key={col.t}>
                <p className="text-xs font-black uppercase tracking-[0.2em]" style={{ color: ORO }}>{col.t}</p>
                <ul className="mt-4 space-y-2">
                  {col.l.map(([h, t]) => (
                    <li key={t}>{h.startsWith("#") ? <a href={h} className="text-white/70 hover:text-white">{t}</a> : <Link href={h} className="text-white/70 hover:text-white">{t}</Link>}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-12 text-xs text-white/40">
            Partido inscrito en Electa{partido.creado_at ? ` el ${fechaLarga(partido.creado_at)}` : ""}. Las donaciones se reparten al 50 % entre el partido y el Estado.
          </p>
        </div>
      </footer>

      {/* Barra de donación fija */}
      <AnimatePresence>
        {barra && (
          <motion.aside initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ delay: 1, type: "spring", damping: 24 }}
            className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 shadow-[0_-10px_40px_rgba(0,0,0,.4)]" style={{ backgroundColor: PIZARRA }} aria-label="Donar a NOX">
            <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2.5 md:gap-3 md:px-8 md:py-3">
              <p className="mr-auto hidden text-sm font-black uppercase tracking-[0.12em] md:block">Apoya a NOX <span className="hidden font-medium normal-case tracking-normal text-white/70 sm:inline">· elige un importe</span></p>
              <div className="flex min-w-0 flex-1 gap-1.5 md:flex-none md:gap-2">
                {RAPIDOS.map(v => (
                  <button key={v} type="button" onClick={() => elegir(v)} className="flex-1 whitespace-nowrap rounded-full border border-white/30 px-1 py-2 text-[0.7rem] font-bold tabular-nums hover:bg-white/10 md:flex-none md:px-4 md:text-sm">{pd(v)}</button>
                ))}
              </div>
              <a href="#dona" className="shrink-0 rounded-full px-3 py-2 text-xs font-black md:px-5 md:text-sm uppercase tracking-[0.1em]" style={{ backgroundColor: ORO, color: NOCHE }}>Donar</a>
              <button type="button" onClick={() => setBarra(false)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-white/10" aria-label="Cerrar la barra de donación"><X className="h-4 w-4" /></button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
