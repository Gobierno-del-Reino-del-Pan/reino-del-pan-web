import { useEffect, useState, useMemo } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import { motion, AnimatePresence } from "framer-motion";

// ── INTERFACES ──
interface DPIData {
    dpi_number: string;
    nombre: string;
    apellidos: string;
    region: string;
}

interface DiscordUser {
    id: string;
    username: string;
    avatar: string;
    inGuild: boolean;
    verificado: boolean;
    dpi: DPIData | null;
}

interface ProcesoElectoral {
    id: string;
    titulo: string;
    descripcion?: string;
    tipo: "referendum" | "generales" | "regionales";
    estado: "abierto" | "finalizado";
    region_id?: string;
    fecha_inicio: string;
}

interface CandidatosJson {
    user_id: string;
    rol: string;
    posicion: number;
}

interface Persona {
    username: string;
    avatar_url?: string | null;
}

interface Candidatura {
    id: string;
    proceso_id: string;
    partido_id: string;
    siglas: string;
    candidato_user_id: string;
    vicepresidente_user_id?: string;
    region_id?: string;
    candidatos?: CandidatosJson[];
    votos_totales: number;
    votos_por_region?: Record<string, number>;
    // Añadidos por /api/electoral/candidaturas
    partido?: { nombre?: string; color_hex?: string | null; logo_url?: string | null } | null;
    candidato?: Persona | null;
    vicepresidente?: Persona | null;
}

const REGIONES_NOMBRES: Record<string, string> = {
    BAGUETTE: "Baguette 🥖",
    PIMBO: "Pimbo 🍞",
    PRETZEL: "Pretzel 🥨",
    CROISSANT: "Croissant 🥐",
    SINGLUTEN: "Sin Glúten 🌾",
    PANPLANO: "Pan Plano/Arepa 🫓",
};

// Debe coincidir con ESCANOS_POR_REGION del bot Electoral (50 escaños).
const ESCAÑOS_POR_REGION: Record<string, number> = {
    BAGUETTE: 9,
    PIMBO: 8,
    PRETZEL: 8,
    CROISSANT: 9,
    SINGLUTEN: 8,
    PANPLANO: 8,
};

const TOTAL_ESCAÑOS = Object.values(ESCAÑOS_POR_REGION).reduce((a, b) => a + b, 0);
const mayoria = (total: number) => Math.floor(total / 2) + 1;

interface Censo {
    enServidor: boolean;
    dpi: boolean;
    region: string | null;
    error: string | null;
}

interface ProcesoFinalizado extends ProcesoElectoral {
    fecha_fin?: string;
    resultado?: {
        escanos?: Record<string, number>;
        escanos_por_candidatura?: Record<string, number>;
        si?: number;
        no?: number;
        abstencion?: number;
        total?: number;
        resultado?: string;
    } | null;
}

// Colores de reserva para partidos sin color_hex registrado.
const COLORES_RESERVA = ["#630B57", "#C2410C", "#0F766E", "#1D4ED8", "#B45309", "#6D28D9", "#BE123C", "#15803D"];

const TIPO_INFO: Record<ProcesoElectoral["tipo"], { etiqueta: string; icono: string; clase: string }> = {
    generales: { etiqueta: "Generales", icono: "🏛️", clase: "bg-[#630B57]/10 text-[#630B57]" },
    regionales: { etiqueta: "Regionales", icono: "📍", clase: "bg-amber-500/10 text-amber-700" },
    referendum: { etiqueta: "Referéndum", icono: "🗳️", clase: "bg-sky-500/10 text-sky-700" },
};

const OPCIONES_REFERENDUM = [
    { id: "SI", titulo: "Sí", detalle: "A favor de la propuesta", color: "#15803D", icono: "M5 12l5 5L20 7" },
    { id: "NO", titulo: "No", detalle: "En contra de la propuesta", color: "#BE123C", icono: "M6 6l12 12M18 6L6 18" },
    { id: "ABSTENCION", titulo: "Abstención", detalle: "Participo sin posicionarme", color: "#64748B", icono: "M5 12h14" },
] as const;

function colorPartido(c: Candidatura, idx: number) {
    const hex = c.partido?.color_hex?.trim();
    return hex && /^#?[0-9a-f]{6}$/i.test(hex) ? (hex.startsWith("#") ? hex : `#${hex}`) : COLORES_RESERVA[idx % COLORES_RESERVA.length];
}

function formatearFecha(fecha: string) {
    const d = new Date(fecha);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
}

// Posiciones de los escaños en un hemiciclo, ordenadas de izquierda a derecha.
function posicionesHemiciclo(total: number) {
    const filas = total <= 12 ? 2 : total <= 30 ? 3 : total <= 60 ? 4 : 6;
    const interior = 0.42;
    const radios = Array.from({ length: filas }, (_, i) => interior + ((1 - interior) * i) / Math.max(filas - 1, 1));
    const sumaRadios = radios.reduce((a, b) => a + b, 0);
    const porFila = radios.map((r) => Math.max(1, Math.round((total * r) / sumaRadios)));
    porFila[filas - 1] += total - porFila.reduce((a, b) => a + b, 0);

    const puntos: { x: number; y: number; angulo: number; r: number }[] = [];
    radios.forEach((r, i) => {
        const n = porFila[i];
        for (let j = 0; j < n; j++) {
            const angulo = n === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (n - 1);
            puntos.push({ x: Math.cos(angulo) * r, y: -Math.sin(angulo) * r, angulo, r });
        }
    });
    puntos.sort((a, b) => b.angulo - a.angulo || a.r - b.r);
    return { puntos, radioEscaño: ((1 - interior) / filas) * 0.36 };
}

// ── PIEZAS VISUALES ──
function Avatar({ persona, fallbackId, size = 32 }: { persona?: Persona | null; fallbackId?: string; size?: number }) {
    const [fallo, setFallo] = useState(false);
    const nombre = persona?.username ?? "";
    if (persona?.avatar_url && !fallo) {
        return (
            <img
                src={persona.avatar_url}
                alt=""
                onError={() => setFallo(true)}
                className="rounded-full object-cover ring-2 ring-white"
                style={{ width: size, height: size }}
            />
        );
    }
    const inicial = (nombre || fallbackId || "?").charAt(0).toUpperCase();
    return (
        <span
            className="rounded-full bg-[#630B57]/10 text-[#630B57] font-bold flex items-center justify-center ring-2 ring-white"
            style={{ width: size, height: size, fontSize: size * 0.42 }}
        >
            {inicial}
        </span>
    );
}

function nombrePersona(persona: Persona | null | undefined, id?: string) {
    if (persona?.username) return `@${persona.username}`;
    return id ? `Ciudadano #${id.slice(-4)}` : "Sin asignar";
}

function LogoPartido({ c, color, size = 48 }: { c: Candidatura; color: string; size?: number }) {
    const [fallo, setFallo] = useState(false);
    if (c.partido?.logo_url && !fallo) {
        return (
            <span className="rounded-2xl bg-white border border-border flex items-center justify-center overflow-hidden shrink-0" style={{ width: size, height: size }}>
                <img src={c.partido.logo_url} alt="" onError={() => setFallo(true)} className="w-full h-full object-contain p-1" />
            </span>
        );
    }
    return (
        <span
            className="rounded-2xl flex items-center justify-center text-white font-black shrink-0 tracking-tight"
            style={{ width: size, height: size, background: color, fontSize: size * (c.siglas.length > 3 ? 0.24 : 0.3) }}
        >
            {c.siglas}
        </span>
    );
}

function Hemiciclo({ bloques, total }: { bloques: { id: string; siglas: string; color: string; escaños: number }[]; total: number }) {
    const { puntos, radioEscaño } = useMemo(() => posicionesHemiciclo(total), [total]);
    const colores: (string | null)[] = [];
    bloques.forEach((b) => {
        for (let i = 0; i < b.escaños; i++) colores.push(b.color);
    });
    const asignados = colores.length;

    return (
        <div className="relative">
            <svg viewBox="-1.08 -1.08 2.16 1.16" className="w-full max-w-md mx-auto block" role="img" aria-label={`Hemiciclo de ${total} escaños`}>
                {puntos.map((p, i) => (
                    <motion.circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={radioEscaño}
                        initial={{ opacity: 0, scale: 0.4 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: i * 0.02, duration: 0.25 }}
                        fill={colores[i] ?? "#E6D8E2"}
                        stroke="#fff"
                        strokeWidth={0.012}
                    />
                ))}
            </svg>
            <div className="absolute inset-x-0 bottom-0 text-center pointer-events-none">
                <p className="text-4xl font-black text-foreground leading-none tabular-nums">{asignados}<span className="text-foreground/30 text-2xl">/{total}</span></p>
                <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-foreground/50 font-semibold">Mayoría: {mayoria(total)}</p>
            </div>
        </div>
    );
}

function PantallaAviso({ icono, titulo, children }: { icono: string; titulo: string; children: ReactNode }) {
    return (
        <div className="electa-page min-h-screen flex flex-col bg-transparent text-foreground">
            <Header />
            <main className="flex-1 flex items-center justify-center py-16 px-4">
                <motion.div
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="max-w-md w-full text-center rounded-[28px] border border-border bg-white/80 backdrop-blur p-8 shadow-[0_20px_60px_-30px_rgba(99,11,87,0.45)]"
                >
                    <img src="/electa/electa.png" alt="Electa" className="w-14 h-14 mx-auto object-contain" />
                    <div className="mt-5 text-4xl">{icono}</div>
                    <h1 className="mt-3 text-3xl text-[#381032]">{titulo}</h1>
                    <div className="mt-4 space-y-5">{children}</div>
                </motion.div>
            </main>
            <Footer />
        </div>
    );
}

// ── RESULTADOS OFICIALES (urnas finalizadas por el bot) ──
function ResultadosProceso({ proceso }: { proceso: ProcesoFinalizado }) {
    const [candidaturas, setCandidaturas] = useState<Candidatura[] | null>(null);
    const esReferendum = proceso.tipo === "referendum";

    useEffect(() => {
        if (esReferendum) return;
        setCandidaturas(null);
        fetch(`/api/electoral/candidaturas?proceso_id=${proceso.id}`)
            .then((r) => r.json())
            .then((d) => setCandidaturas(Array.isArray(d) ? d : []))
            .catch(() => setCandidaturas([]));
    }, [proceso.id, esReferendum]);

    const r = proceso.resultado ?? {};

    if (esReferendum) {
        const si = r.si ?? 0, no = r.no ?? 0, abs = r.abstencion ?? 0;
        const total = r.total ?? si + no + abs;
        const filas = [
            { id: "SI", titulo: "Sí", votos: si, color: "#15803D" },
            { id: "NO", titulo: "No", votos: no, color: "#BE123C" },
            { id: "ABS", titulo: "Abstención", votos: abs, color: "#64748B" },
        ];
        const aprobado = si > no, empate = si === no;
        return (
            <div className="p-6 sm:p-8 grid md:grid-cols-[auto_1fr] gap-8 items-center">
                <div className="text-center md:text-left">
                    <p className="text-[11px] uppercase tracking-[0.25em] text-foreground/45 font-bold">Veredicto</p>
                    <p className={`mt-1 text-5xl font-black ${empate ? "text-amber-600" : aprobado ? "text-emerald-600" : "text-rose-600"}`}>
                        {empate ? "Empate" : aprobado ? "Aprobado" : "Rechazado"}
                    </p>
                    <p className="mt-2 text-sm text-foreground/50 tabular-nums">{total.toLocaleString("es-ES")} votos emitidos</p>
                </div>
                <div className="space-y-4">
                    {filas.map((f) => {
                        const pct = total > 0 ? (f.votos / total) * 100 : 0;
                        return (
                            <div key={f.id}>
                                <div className="flex justify-between text-sm">
                                    <span className="font-bold" style={{ color: f.color }}>{f.titulo}</span>
                                    <span className="tabular-nums text-foreground/60">{f.votos.toLocaleString("es-ES")} · {pct.toFixed(1)}%</span>
                                </div>
                                <div className="mt-1.5 h-3 rounded-full bg-muted overflow-hidden">
                                    <motion.div className="h-full rounded-full" style={{ background: f.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    }

    if (candidaturas === null) {
        return <div className="p-10 text-center text-sm text-foreground/50">Cargando el escrutinio…</div>;
    }

    const totalEscaños = proceso.tipo === "regionales" ? ESCAÑOS_POR_REGION[proceso.region_id ?? ""] ?? 0 : TOTAL_ESCAÑOS;
    const porCandidatura = r.escanos_por_candidatura ?? {};
    const usarPorCandidatura = Object.keys(porCandidatura).length > 0;

    // Agrupar por partido (en generales hay una lista por región).
    const partidos = new Map<string, { siglas: string; c: Candidatura; color: string; votos: number; escaños: number }>();
    candidaturas.forEach((c) => {
        const actual = partidos.get(c.siglas);
        const esc = usarPorCandidatura ? porCandidatura[c.id] ?? 0 : 0;
        if (actual) {
            actual.votos += c.votos_totales || 0;
            actual.escaños += esc;
        } else {
            partidos.set(c.siglas, { siglas: c.siglas, c, color: colorPartido(c, partidos.size), votos: c.votos_totales || 0, escaños: esc });
        }
    });
    if (!usarPorCandidatura && r.escanos) {
        partidos.forEach((p) => (p.escaños = r.escanos?.[p.siglas] ?? 0));
    }
    const totalVotos = Array.from(partidos.values()).reduce((a, p) => a + p.votos, 0);
    const ranking = Array.from(partidos.values()).sort((a, b) => b.escaños - a.escaños || b.votos - a.votos);
    const regiones = Object.keys(REGIONES_NOMBRES).filter((rk) => candidaturas.some((c) => c.region_id === rk));

    if (ranking.length === 0) {
        return <div className="p-10 text-center text-sm text-foreground/50">Este proceso no tiene candidaturas registradas.</div>;
    }

    return (
        <>
            <div className="p-6 sm:p-8 grid lg:grid-cols-[1.1fr_1fr] gap-8 items-center">
                <Hemiciclo total={totalEscaños} bloques={ranking.map((p) => ({ id: p.siglas, siglas: p.siglas, color: p.color, escaños: p.escaños }))} />
                <div className="space-y-3">
                    {ranking.map((p) => {
                        const pct = totalVotos > 0 ? (p.votos / totalVotos) * 100 : 0;
                        return (
                            <div key={p.siglas} className="flex items-center gap-3">
                                <LogoPartido c={p.c} color={p.color} size={40} />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-baseline justify-between gap-2">
                                        <p className="font-bold text-sm text-[#381032] truncate">
                                            {p.siglas}
                                            {p.c.partido?.nombre && <span className="font-normal text-foreground/45"> · {p.c.partido.nombre}</span>}
                                        </p>
                                        <p className="text-sm font-black tabular-nums" style={{ color: p.color }}>{p.escaños} esc.</p>
                                    </div>
                                    <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                                        <motion.div className="h-full rounded-full" style={{ background: p.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: "easeOut" }} />
                                    </div>
                                    <p className="mt-1 text-[11px] text-foreground/50 tabular-nums">
                                        {p.votos.toLocaleString("es-ES")} votos · {pct.toFixed(1)}%
                                        {p.escaños >= mayoria(totalEscaños) && <span className="ml-2 font-bold text-emerald-600">Mayoría absoluta</span>}
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {proceso.tipo === "generales" && regiones.length > 0 && (
                <div className="px-6 sm:px-8 pb-8">
                    <h3 className="text-2xl text-[#381032] mb-3">Desglose por circunscripción</h3>
                    <div className="overflow-x-auto rounded-2xl border border-border">
                        <table className="w-full text-left text-sm border-collapse min-w-[560px]">
                            <thead>
                                <tr className="bg-[#fbf6fa] text-[11px] uppercase tracking-wider text-foreground/50">
                                    <th className="py-3 px-4 font-semibold">Región</th>
                                    <th className="py-3 px-4 font-semibold text-center">Escaños</th>
                                    {ranking.map((p) => (
                                        <th key={p.siglas} className="py-3 px-4 text-center font-bold">
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
                                                {p.siglas}
                                            </span>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                                {regiones.map((rk) => {
                                    const celdas = ranking.map((p) => {
                                        const c = candidaturas.find((x) => x.siglas === p.siglas && x.region_id === rk);
                                        return { p, votos: c?.votos_totales ?? 0, esc: c ? porCandidatura[c.id] ?? 0 : 0, existe: !!c };
                                    });
                                    const max = Math.max(0, ...celdas.map((x) => x.esc));
                                    return (
                                        <tr key={rk} className="hover:bg-[#fbf6fa]/70">
                                            <td className="py-3 px-4 font-semibold text-[#381032]">{REGIONES_NOMBRES[rk]}</td>
                                            <td className="py-3 px-4 text-center">
                                                <span className="inline-block min-w-7 px-2 py-0.5 rounded-full bg-muted font-mono text-xs">{ESCAÑOS_POR_REGION[rk]}</span>
                                            </td>
                                            {celdas.map(({ p, votos, esc, existe }) => (
                                                <td key={p.siglas} className="py-3 px-4 text-center">
                                                    {existe ? (
                                                        <>
                                                            <span
                                                                className="inline-flex items-center justify-center min-w-8 px-2 py-0.5 rounded-lg font-black tabular-nums"
                                                                style={esc > 0 && esc === max ? { background: p.color, color: "#fff" } : { color: esc ? p.color : "rgba(26,20,16,0.3)" }}
                                                            >
                                                                {esc}
                                                            </span>
                                                            <span className="text-foreground/40 block text-[10px] mt-0.5 tabular-nums">{votos} votos</span>
                                                        </>
                                                    ) : (
                                                        <span className="text-foreground/25">—</span>
                                                    )}
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </>
    );
}

export default function Electa() {
    const [, navigate] = useLocation();
    const [user, setUser] = useState<DiscordUser | null>(null);
    const [loading, setLoading] = useState(true);

    // Aviso de mantenimiento al entrar
    const [showMaintenanceModal, setShowMaintenanceModal] = useState(true);

    // Estados del módulo Electoral
    const [procesos, setProcesos] = useState<ProcesoElectoral[]>([]);
    const [procesoSeleccionado, setProcesoSeleccionado] = useState<ProcesoElectoral | null>(null);
    const [candidaturas, setCandidaturas] = useState<Candidatura[]>([]);

    // Estado de votación
    const [votoSeleccionado, setVotoSeleccionado] = useState<string | null>(null);
    const [yaVoto, setYaVoto] = useState<boolean>(false);
    const [votando, setVotando] = useState<boolean>(false);
    const [mensajeForm, setMensajeForm] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

    // Censo (DPI + región según roles de Discord, igual que el bot) y resultados oficiales
    const [censo, setCenso] = useState<Censo | null>(null);
    const [censoError, setCensoError] = useState<string | null>(null);
    const [vista, setVista] = useState<"votar" | "resultados">("votar");
    const [finalizados, setFinalizados] = useState<ProcesoFinalizado[]>([]);
    const [finalSeleccionado, setFinalSeleccionado] = useState<ProcesoFinalizado | null>(null);

    // 1. Cargar Usuario desde Auth (Discord)
    useEffect(() => {
        fetch("/api/me")
            .then((r) => {
                if (r.status === 401) {
                    window.location.href = "/auth/discord";
                    return null;
                }
                return r.json();
            })
            .then((d) => {
                if (!d) return;
                if (!d.user) {
                    navigate("/");
                    return;
                }
                setUser(d.user);
            })
            .catch(() => navigate("/"))
            .finally(() => setLoading(false));
    }, [navigate]);

    // 2. Cargar Procesos Electorales Abiertos
    useEffect(() => {
        if (!user || !user.inGuild || !user.dpi) return;

        fetch("/api/electoral/procesos-abiertos")
            .then((res) => res.json())
            .then((data) => {
                if (Array.isArray(data)) {
                    setProcesos(data);
                    if (data.length > 0) {
                        setProcesoSeleccionado(data[0]);
                    }
                }
            })
            .catch((err) => console.error("Error al cargar procesos:", err));

        fetch("/api/electoral/censo")
            .then(async (r) => {
                const d = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(d.error || "No se pudo comprobar tu censo.");
                setCenso(d);
            })
            .catch((err: Error) => setCensoError(err.message));

        fetch("/api/electoral/resultados")
            .then((r) => r.json())
            .then((d) => {
                if (Array.isArray(d)) {
                    setFinalizados(d);
                    if (d.length > 0) setFinalSeleccionado(d[0]);
                }
            })
            .catch(() => setFinalizados([]));
    }, [user]);

    // 3. Cargar Datos del Proceso Seleccionado
    useEffect(() => {
        if (!procesoSeleccionado) return;

        setVotoSeleccionado(null);
        setMensajeForm(null);

        fetch(`/api/electoral/comprobar-voto?proceso_id=${procesoSeleccionado.id}`)
            .then((res) => (res.ok ? res.json() : { haVotado: false }))
            .then((d) => setYaVoto(!!d.haVotado))
            .catch(() => setYaVoto(false));

        if (procesoSeleccionado.tipo !== "referendum") {
            fetch(`/api/electoral/candidaturas?proceso_id=${procesoSeleccionado.id}`)
                .then((res) => res.json())
                .then((data) => setCandidaturas(Array.isArray(data) ? data : []))
                .catch((err) => console.error("Error al cargar candidaturas:", err));
        } else {
            setCandidaturas([]);
        }
    }, [procesoSeleccionado]);

    const coloresPorCandidatura = useMemo(() => {
        const mapa: Record<string, string> = {};
        candidaturas.forEach((c, i) => (mapa[c.id] = colorPartido(c, i)));
        return mapa;
    }, [candidaturas]);

    // Papeleta: en generales/regionales solo las listas de tu circunscripción (como en el bot).
    const papeleta = useMemo(() => {
        if (!procesoSeleccionado || procesoSeleccionado.tipo === "referendum") return candidaturas;
        if (!censo?.region) return [];
        return candidaturas.filter((c) => c.region_id === censo.region);
    }, [candidaturas, procesoSeleccionado, censo]);

    const bloqueoVoto = useMemo(() => {
        if (censoError) return censoError;
        if (!censo) return null;
        if (!censo.dpi) return censo.error;
        if (procesoSeleccionado && procesoSeleccionado.tipo !== "referendum") {
            if (!censo.region) return censo.error;
            if (procesoSeleccionado.tipo === "regionales" && procesoSeleccionado.region_id !== censo.region) {
                return `Esta elección es de ${REGIONES_NOMBRES[procesoSeleccionado.region_id ?? ""] ?? "otra región"} y tu circunscripción es ${REGIONES_NOMBRES[censo.region]}.`;
            }
        }
        return null;
    }, [censo, censoError, procesoSeleccionado]);

    // Emitir Voto
    const handleVotar = async () => {
        if (!votoSeleccionado || !procesoSeleccionado) return;

        setVotando(true);
        setMensajeForm(null);

        try {
            const bodyPayload = { proceso_id: procesoSeleccionado.id, opcion: votoSeleccionado };

            const res = await fetch("/api/electoral/votar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(bodyPayload),
            });

            const data = await res.json().catch(() => ({}));

            if (res.ok) {
                setYaVoto(true);
                setMensajeForm({ tipo: "ok", texto: "¡Tu voto ha sido emitido e inscrito en las urnas con éxito!" });

            } else {
                setMensajeForm({ tipo: "error", texto: data.error || data.message || "No se pudo emitir el voto." });
            }
        } catch {
            setMensajeForm({ tipo: "error", texto: "Error de conexión con el tribunal electoral." });
        } finally {
            setVotando(false);
        }
    };

    const handleLogout = () => {
        window.location.href = "/auth/logout";
    };

    if (loading) {
        return (
            <div className="electa-page min-h-screen flex flex-col bg-transparent text-foreground">
                <Header />
                <main className="flex-1 flex items-center justify-center">
                    <div className="text-center space-y-4">
                        <div className="relative w-16 h-16 mx-auto">
                            <div className="absolute inset-0 rounded-full border-4 border-[#630B57]/15 border-t-[#630B57] animate-spin" />
                            <img src="/electa/electa.png" alt="" className="absolute inset-3 w-10 h-10 object-contain" />
                        </div>
                        <p className="text-foreground/50 text-sm">Validando credenciales en Discord…</p>
                    </div>
                </main>
                <Footer />
            </div>
        );
    }

    if (!user) return null;

    if (!user.inGuild) {
        return (
            <PantallaAviso icono="🍞" titulo="Acceso denegado a Electa">
                <p className="text-foreground/60 text-sm leading-relaxed">
                    Para ejercer tu derecho al voto en el Estado Paniense necesitas formar parte del servidor oficial de Discord.
                </p>
                <div className="space-y-3">
                    <a
                        href="/acceso?ref=electa"
                        className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl font-bold text-sm text-white bg-[#5865F2] hover:brightness-110 transition"
                    >
                        Unirme al servidor
                    </a>
                    <button onClick={handleLogout} className="w-full py-3 rounded-2xl border border-border text-foreground/60 text-sm hover:border-[#630B57]/40 transition">
                        Cerrar sesión
                    </button>
                </div>
            </PantallaAviso>
        );
    }

    if (!user.dpi) {
        return (
            <PantallaAviso icono="📋" titulo="Padrón electoral no registrado">
                <p className="text-foreground/60 text-sm leading-relaxed">
                    Hola <strong className="text-foreground">{user.username}</strong>, para votar en <strong>Electa</strong> necesitas tu Documento Personal de Identificación (DPI).
                </p>
                <div className="space-y-3">
                    <Link
                        href="/dpi/create"
                        className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-[#630B57] text-white font-bold text-sm hover:brightness-110 transition"
                    >
                        Crear mi DPI
                    </Link>
                    <button onClick={handleLogout} className="w-full py-3 rounded-2xl border border-border text-foreground/60 text-sm hover:border-red-500/50 hover:text-red-500 transition">
                        Cerrar sesión
                    </button>
                </div>
            </PantallaAviso>
        );
    }

    const candidaturaElegida = candidaturas.find((c) => c.id === votoSeleccionado);
    const opcionElegida = OPCIONES_REFERENDUM.find((o) => o.id === votoSeleccionado);
    const resumenVoto = candidaturaElegida
        ? candidaturaElegida.partido?.nombre || candidaturaElegida.siglas
        : opcionElegida?.titulo;

    return (
        <div className="electa-page min-h-screen flex flex-col bg-transparent text-foreground relative">
            <Header />

            {/* Aviso de mantenimiento */}
            <AnimatePresence>
                {showMaintenanceModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-[#1a0716]/40 backdrop-blur-md"
                    >
                        <motion.div
                            role="alertdialog"
                            aria-labelledby="electa-aviso-titulo"
                            initial={{ scale: 0.92, opacity: 0, y: 10 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.96, opacity: 0, y: 10 }}
                            transition={{ type: "spring", duration: 0.4, bounce: 0.15 }}
                            className="w-full max-w-sm rounded-[28px] bg-white shadow-2xl overflow-hidden"
                        >
                            <div className="h-1.5 bg-gradient-to-r from-[#630B57] via-[#A6659D] to-amber-400" />
                            <div className="p-7 text-center">
                                <div className="w-14 h-14 mx-auto flex items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                                    <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                                    </svg>
                                </div>
                                <h3 id="electa-aviso-titulo" className="mt-4 text-2xl text-[#381032]">Electa en mantenimiento</h3>
                                <p className="mt-2 text-sm text-foreground/60 leading-relaxed">
                                    Puedes explorar la plataforma, pero la votación todavía no está operativa.
                                </p>
                            </div>
                            <div className="px-5 pb-5 grid gap-2">
                                <button
                                    onClick={() => setShowMaintenanceModal(false)}
                                    className="w-full py-3 rounded-2xl bg-[#630B57] text-white font-bold text-sm hover:brightness-110 transition"
                                >
                                    Ver Electa
                                </button>
                                <button
                                    onClick={() => navigate("/carpeta")}
                                    className="w-full py-3 rounded-2xl text-[#630B57] font-semibold text-sm hover:bg-[#630B57]/5 transition"
                                >
                                    Volver a mi Carpeta
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <main className="flex-1 pb-16">
                {/* Cabecera */}
                <section className="px-4 pt-6">
                    <motion.div
                        initial={{ opacity: 0, y: -12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="relative overflow-hidden mx-auto max-w-5xl rounded-[32px] bg-gradient-to-br from-[#630B57] via-[#4d0a44] to-[#2a0b26] text-white px-6 sm:px-10 pt-10 pb-24"
                    >
                        <div aria-hidden="true" className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#A6659D]/30 blur-3xl" />
                        <div aria-hidden="true" className="absolute -bottom-32 -left-16 w-80 h-80 rounded-full bg-amber-400/15 blur-3xl" />
                        <div className="relative flex flex-col sm:flex-row items-center sm:items-end gap-6 text-center sm:text-left">
                            <div className="w-24 h-24 shrink-0 rounded-[28px] bg-white electa-logo flex items-center justify-center shadow-xl">
                                <img src="/electa/electa.png" alt="Logo de Electa" className="w-16 h-16 object-contain" />
                            </div>
                            <div className="flex-1">
                                <p className="text-[11px] uppercase tracking-[0.35em] text-white/60 font-semibold">Tribunal Electoral del Estado Paniense</p>
                                <h1 className="mt-2 text-5xl sm:text-6xl" style={{ lineHeight: 1.12, fontSizeAdjust: "none" }}>Electa</h1>
                                <p className="mt-2 text-sm text-white/70 max-w-lg">
                                    Votación directa, escrutinio público y reparto proporcional de escaños por el sistema D'Hondt.
                                </p>
                            </div>
                            <div className="flex gap-6 sm:gap-8 text-center">
                                <div>
                                    <p className="text-3xl font-black tabular-nums">{procesos.length}</p>
                                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50">Abiertos</p>
                                </div>
                                <div>
                                    <p className="text-3xl font-black tabular-nums">{TOTAL_ESCAÑOS}</p>
                                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50">Escaños</p>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </section>

                <div className="mx-auto max-w-5xl px-4 space-y-10">
                    {/* Credencial del elector */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 }}
                        className="relative -mt-14 mx-auto max-w-4xl rounded-[24px] border border-border bg-white shadow-[0_24px_60px_-30px_rgba(56,16,50,0.5)] p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5"
                    >
                        <img src={user.avatar} alt="" className="w-16 h-16 rounded-2xl object-cover ring-4 ring-[#630B57]/10" />
                        <div className="flex-1 min-w-0 text-center sm:text-left">
                            <p className="text-[10px] uppercase tracking-[0.3em] text-[#A6659D] font-bold">Credencial de elector</p>
                            <p className="mt-1 text-xl font-bold text-[#381032] truncate">
                                {user.dpi.nombre} {user.dpi.apellidos}
                            </p>
                            <div className="mt-2 flex flex-wrap justify-center sm:justify-start gap-2 text-xs">
                                <span className="px-2.5 py-1 rounded-full bg-muted text-foreground/70 font-mono">DPI {user.dpi.dpi_number}</span>
                                <span className="px-2.5 py-1 rounded-full bg-muted text-foreground/70">
                                    Circunscripción: {censo?.region ? REGIONES_NOMBRES[censo.region] : censo ? "sin asignar" : "comprobando…"}
                                </span>
                            </div>
                        </div>
                        {censo && !censo.error ? (
                            <div className="px-4 py-2 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2 shrink-0">
                                <span className="relative flex w-2 h-2">
                                    <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                                    <span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-500" />
                                </span>
                                Elector habilitado
                            </div>
                        ) : censo || censoError ? (
                            <div className="px-4 py-2 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold shrink-0">
                                Censo con incidencias
                            </div>
                        ) : (
                            <div className="px-4 py-2 rounded-full bg-muted text-foreground/50 text-xs font-semibold shrink-0">Comprobando censo…</div>
                        )}
                    </motion.div>

                    {/* Pestañas */}
                    <div role="tablist" aria-label="Secciones de Electa" className="flex justify-center">
                        <div className="inline-flex p-1 rounded-full bg-white border border-border shadow-sm">
                            {([
                                ["votar", "Votar", procesos.length],
                                ["resultados", "Resultados", finalizados.length],
                            ] as const).map(([id, etiqueta, n]) => (
                                <button
                                    key={id}
                                    role="tab"
                                    aria-selected={vista === id}
                                    onClick={() => setVista(id)}
                                    className={`px-5 py-2 rounded-full text-sm font-bold transition ${vista === id ? "bg-[#630B57] text-white" : "text-foreground/60 hover:text-[#630B57]"}`}
                                >
                                    {etiqueta}
                                    <span className={`ml-2 text-[11px] px-1.5 py-0.5 rounded-full ${vista === id ? "bg-white/20" : "bg-muted"}`}>{n}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {vista === "votar" && (<>
                    {/* Procesos */}
                    <section className="space-y-4">
                        <div className="flex items-end justify-between gap-4">
                            <h2 className="text-3xl text-[#381032]">Procesos abiertos</h2>
                            {procesos.length > 0 && <p className="text-xs text-foreground/50">{procesos.length} en curso</p>}
                        </div>

                        {procesos.length === 0 ? (
                            <div className="p-10 rounded-[24px] border border-dashed border-[#A6659D]/40 bg-white/60 text-center space-y-2">
                                <p className="text-3xl">🏛️</p>
                                <p className="text-foreground/70 font-semibold">No hay votaciones abiertas en este momento.</p>
                                <p className="text-xs text-foreground/45">Los Notificadores anunciarán el inicio de nuevos referéndums o elecciones.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {procesos.map((p) => {
                                    const isSelected = procesoSeleccionado?.id === p.id;
                                    const info = TIPO_INFO[p.tipo] ?? TIPO_INFO.generales;
                                    const fecha = formatearFecha(p.fecha_inicio);
                                    return (
                                        <button
                                            key={p.id}
                                            onClick={() => setProcesoSeleccionado(p)}
                                            aria-pressed={isSelected}
                                            className={`group relative p-5 rounded-[22px] border text-left transition-all duration-200 ${isSelected
                                                ? "border-[#630B57] bg-white shadow-[0_16px_40px_-24px_rgba(99,11,87,0.7)]"
                                                : "border-border bg-white/60 hover:bg-white hover:border-[#A6659D]/50"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${info.clase}`}>
                                                    {info.icono} {info.etiqueta}
                                                </span>
                                                <span className={`w-2.5 h-2.5 rounded-full transition ${isSelected ? "bg-[#630B57]" : "bg-border group-hover:bg-[#A6659D]/50"}`} />
                                            </div>
                                            <p className="mt-3 font-bold text-[15px] leading-snug text-[#381032] line-clamp-2">{p.titulo}</p>
                                            <p className="mt-2 text-xs text-foreground/50 flex flex-wrap gap-x-3">
                                                {p.region_id && <span>📍 {REGIONES_NOMBRES[p.region_id] || p.region_id}</span>}
                                                {fecha && <span>Desde el {fecha}</span>}
                                            </p>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Cabina de votación */}
                    {procesoSeleccionado && (
                        <motion.section
                            key={procesoSeleccionado.id}
                            initial={{ opacity: 0, y: 15 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="rounded-[28px] border border-border bg-white overflow-hidden"
                        >
                            <div className="px-6 sm:px-8 pt-7 pb-6 border-b border-border bg-gradient-to-b from-[#fbf6fa] to-white">
                                <p className="text-[11px] uppercase tracking-[0.3em] text-[#A6659D] font-bold">Cabina de votación</p>
                                <h2 className="mt-3 text-3xl sm:text-4xl leading-tight text-[#381032]">{procesoSeleccionado.titulo}</h2>
                                {procesoSeleccionado.descripcion && (
                                    <p className="text-sm text-foreground/65 mt-2 leading-relaxed max-w-2xl">{procesoSeleccionado.descripcion}</p>
                                )}
                            </div>

                            <div className="p-6 sm:p-8">
                                {yaVoto ? (
                                    <div className="max-w-md mx-auto text-center py-6">
                                        <motion.div
                                            initial={{ scale: 0.6, opacity: 0 }}
                                            animate={{ scale: 1, opacity: 1 }}
                                            transition={{ type: "spring", bounce: 0.4 }}
                                            className="w-20 h-20 mx-auto rounded-full bg-emerald-50 border-4 border-emerald-100 flex items-center justify-center text-emerald-600"
                                        >
                                            <svg viewBox="0 0 24 24" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                                        </motion.div>
                                        <p className="mt-5 text-xl font-bold text-[#381032]">Tu voto está en la urna</p>
                                        <p className="mt-2 text-sm text-foreground/60">
                                            Tu participación en este proceso ha quedado registrada de forma segura. El voto es secreto: nadie puede ver qué has elegido.
                                        </p>
                                        {mensajeForm?.tipo === "ok" && <p className="mt-4 text-xs font-semibold text-emerald-600">{mensajeForm.texto}</p>}
                                    </div>
                                ) : bloqueoVoto ? (
                                    <div className="max-w-lg mx-auto text-center py-6">
                                        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-2xl">🪪</div>
                                        <p className="mt-4 text-lg font-bold text-[#381032]">No puedes votar en este proceso</p>
                                        <p className="mt-2 text-sm text-foreground/60">{bloqueoVoto}</p>
                                        <p className="mt-3 text-xs text-foreground/45">Puedes revisar tu estado en Discord con <code className="px-1.5 py-0.5 rounded bg-muted">/censo-electoral</code>.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {procesoSeleccionado.tipo !== "referendum" && censo?.region && (
                                            <p className="text-xs text-foreground/55">
                                                Papeleta de tu circunscripción: <strong className="text-[#381032]">{REGIONES_NOMBRES[censo.region]}</strong>. Solo se permite un voto por proceso.
                                            </p>
                                        )}
                                        {procesoSeleccionado.tipo === "referendum" ? (
                                            <div role="radiogroup" aria-label="Opciones del referéndum" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                {OPCIONES_REFERENDUM.map((op) => {
                                                    const activo = votoSeleccionado === op.id;
                                                    return (
                                                        <button
                                                            key={op.id}
                                                            role="radio"
                                                            aria-checked={activo}
                                                            onClick={() => setVotoSeleccionado(op.id)}
                                                            className="relative p-6 rounded-[22px] border-2 text-left transition-all bg-white hover:-translate-y-0.5"
                                                            style={{
                                                                borderColor: activo ? op.color : "var(--border)",
                                                                background: activo ? `${op.color}0D` : undefined,
                                                                boxShadow: activo ? `0 16px 36px -22px ${op.color}` : undefined,
                                                            }}
                                                        >
                                                            <span className="w-12 h-12 rounded-2xl flex items-center justify-center text-white" style={{ background: op.color }}>
                                                                <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={op.icono} /></svg>
                                                            </span>
                                                            <p className="mt-4 text-2xl font-black" style={{ color: activo ? op.color : "#381032" }}>{op.titulo}</p>
                                                            <p className="text-xs text-foreground/55 mt-1">{op.detalle}</p>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : papeleta.length === 0 ? (
                                            <div className="p-8 rounded-[22px] border border-dashed border-border text-center text-sm text-foreground/50">
                                                Tu circunscripción todavía no tiene candidaturas válidas en este proceso.
                                            </div>
                                        ) : (
                                            <div role="radiogroup" aria-label="Candidaturas" className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {papeleta.map((c) => {
                                                    const isSelected = votoSeleccionado === c.id;
                                                    const color = coloresPorCandidatura[c.id];
                                                    const regionTxt = c.region_id ? REGIONES_NOMBRES[c.region_id] || c.region_id : "Circunscripción general";

                                                    return (
                                                        <button
                                                            key={c.id}
                                                            role="radio"
                                                            aria-checked={isSelected}
                                                            onClick={() => setVotoSeleccionado(c.id)}
                                                            className="relative text-left rounded-[22px] border-2 bg-white p-5 pl-6 overflow-hidden transition-all hover:-translate-y-0.5"
                                                            style={{
                                                                borderColor: isSelected ? color : "var(--border)",
                                                                boxShadow: isSelected ? `0 18px 40px -24px ${color}` : undefined,
                                                            }}
                                                        >
                                                            <span aria-hidden="true" className="absolute left-0 inset-y-0 w-1.5" style={{ background: color }} />
                                                            <div className="flex items-start gap-4">
                                                                <LogoPartido c={c} color={color} />
                                                                <div className="flex-1 min-w-0">
                                                                    <p className="font-black text-lg leading-tight" style={{ color }}>{c.siglas}</p>
                                                                    <p className="text-sm font-semibold text-[#381032] truncate">{c.partido?.nombre || "Candidatura registrada"}</p>
                                                                    <p className="mt-1 text-[11px] text-foreground/45">{regionTxt}</p>
                                                                </div>
                                                                <span
                                                                    className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition"
                                                                    style={{ borderColor: isSelected ? color : "var(--border)", background: isSelected ? color : "transparent" }}
                                                                >
                                                                    {isSelected && (
                                                                        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                                                                    )}
                                                                </span>
                                                            </div>

                                                            <div className="mt-4 pt-4 border-t border-border/70 grid gap-2.5">
                                                                <div className="flex items-center gap-2.5">
                                                                    <Avatar persona={c.candidato} fallbackId={c.candidato_user_id} />
                                                                    <div className="min-w-0">
                                                                        <p className="text-[10px] uppercase tracking-wider text-foreground/45 font-semibold">Candidatura a la Presidencia</p>
                                                                        <p className="text-sm font-semibold text-foreground truncate">{nombrePersona(c.candidato, c.candidato_user_id)}</p>
                                                                    </div>
                                                                </div>
                                                                {c.vicepresidente_user_id && (
                                                                    <div className="flex items-center gap-2.5">
                                                                        <Avatar persona={c.vicepresidente} fallbackId={c.vicepresidente_user_id} />
                                                                        <div className="min-w-0">
                                                                            <p className="text-[10px] uppercase tracking-wider text-foreground/45 font-semibold">Vicepresidencia</p>
                                                                            <p className="text-sm font-semibold text-foreground truncate">{nombrePersona(c.vicepresidente, c.vicepresidente_user_id)}</p>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {/* Confirmación */}
                                        <div className="rounded-[22px] bg-[#fbf6fa] border border-border p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4">
                                            <div className="flex-1 text-center sm:text-left">
                                                <p className="text-[10px] uppercase tracking-[0.25em] text-foreground/45 font-bold">Tu papeleta</p>
                                                <p className="mt-0.5 font-bold text-[#381032]">
                                                    {resumenVoto ?? <span className="text-foreground/40 font-medium">Selecciona una opción</span>}
                                                </p>
                                            </div>
                                            <button
                                                disabled={!votoSeleccionado || votando}
                                                onClick={handleVotar}
                                                className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-[#630B57] text-white font-bold text-sm hover:brightness-110 transition disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_12px_30px_-14px_rgba(99,11,87,0.9)]"
                                            >
                                                {votando ? (
                                                    <>
                                                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                        Depositando voto…
                                                    </>
                                                ) : (
                                                    "Emitir voto oficial"
                                                )}
                                            </button>
                                        </div>

                                        <AnimatePresence>
                                            {mensajeForm && (
                                                <motion.p
                                                    role="status"
                                                    initial={{ opacity: 0, y: 5 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0 }}
                                                    className={`text-center text-sm font-medium ${mensajeForm.tipo === "ok" ? "text-emerald-600" : "text-red-600"}`}
                                                >
                                                    {mensajeForm.texto}
                                                </motion.p>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                )}
                            </div>
                        </motion.section>
                    )}

                    </>)}

                    {vista === "resultados" && (
                        <section className="space-y-4">
                            <div className="flex items-end justify-between gap-4">
                                <h2 className="text-3xl text-[#381032]">Resultados oficiales</h2>
                                <p className="text-xs text-foreground/50">Se publican al cerrar cada urna</p>
                            </div>

                            {finalizados.length === 0 ? (
                                <div className="p-10 rounded-[24px] border border-dashed border-[#A6659D]/40 bg-white/60 text-center space-y-2">
                                    <p className="text-3xl">📊</p>
                                    <p className="text-foreground/70 font-semibold">Todavía no hay resultados publicados.</p>
                                    <p className="text-xs text-foreground/45">Cuando el Tribunal cierre una urna, el escrutinio aparecerá aquí.</p>
                                </div>
                            ) : (
                                <>
                                    <div className="flex gap-2 overflow-x-auto pb-1">
                                        {finalizados.map((p) => {
                                            const activo = finalSeleccionado?.id === p.id;
                                            const info = TIPO_INFO[p.tipo] ?? TIPO_INFO.generales;
                                            return (
                                                <button
                                                    key={p.id}
                                                    onClick={() => setFinalSeleccionado(p)}
                                                    aria-pressed={activo}
                                                    className={`shrink-0 px-4 py-2.5 rounded-2xl border text-left transition ${activo ? "border-[#630B57] bg-white shadow-sm" : "border-border bg-white/60 hover:bg-white"}`}
                                                >
                                                    <span className="block text-[10px] uppercase tracking-wider text-foreground/45 font-bold">{info.icono} {info.etiqueta}</span>
                                                    <span className="block text-sm font-bold text-[#381032] max-w-[220px] truncate">{p.titulo}</span>
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {finalSeleccionado && (
                                        <motion.div
                                            key={finalSeleccionado.id}
                                            initial={{ opacity: 0, y: 15 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            className="rounded-[28px] border border-border bg-white overflow-hidden"
                                        >
                                            <div className="px-6 sm:px-8 pt-7 pb-5 border-b border-border">
                                                <p className="text-[11px] uppercase tracking-[0.3em] text-[#A6659D] font-bold">
                                                    Escrutinio final{finalSeleccionado.region_id ? ` · ${REGIONES_NOMBRES[finalSeleccionado.region_id] ?? finalSeleccionado.region_id}` : ""}
                                                </p>
                                                <h2 className="mt-2 text-3xl text-[#381032]">{finalSeleccionado.titulo}</h2>
                                                {finalSeleccionado.tipo !== "referendum" && (
                                                    <p className="text-xs text-foreground/50 mt-1">Reparto por la ley D'Hondt en cada circunscripción.</p>
                                                )}
                                            </div>
                                            <ResultadosProceso proceso={finalSeleccionado} />
                                        </motion.div>
                                    )}
                                </>
                            )}
                        </section>
                    )}

                    {/* Cierre de sesión */}
                    <div className="flex justify-center">
                        <button
                            onClick={handleLogout}
                            className="text-xs uppercase tracking-[0.2em] text-foreground/35 hover:text-red-500 transition-colors duration-200"
                        >
                            Cerrar sesión
                        </button>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
}
