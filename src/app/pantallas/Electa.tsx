import { useEffect, useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { motion } from "framer-motion";
import { Vote, CheckCircle2, Clock, ChevronRight, ShieldAlert, Trophy, Check, X, Minus } from "lucide-react";
import { api, useDatos, useYo, num } from "../datos";
import { Pantalla, Hoja, Fila, Avatar, Segmentado, muelle, avisar } from "../componentes";
import { useFotos, avatarDe } from "../fase3";
import { HojaPartidos } from "./RegistroCivil";
import { ESCAÑOS_POR_REGION, mayoria, posicionesHemiciclo, escrutinio, type ResultadoProceso } from "../../lib/electa";

type Proceso = { id: string; titulo: string; descripcion: string | null; tipo: string; estado: string; region_id: string | null; fecha_inicio: string | null; fecha_fin: string | null; resultado?: Record<string, number> | null };
type Censo = { enServidor: boolean; dpi: boolean; region: string | null; error: string | null };
type Candidatura = { id: string; siglas: string | null; region_id: string | null; lema: string | null; votos_totales: number;
  partido: { nombre: string; color_hex: string | null; logo_url: string | null } | null; candidato: { username: string; avatar_url: string | null } | null };

export const REGIONES: Record<string, string> = { BAGUETTE: "Baguette 🥖", PIMBO: "Pimbo 🍞", PRETZEL: "Pretzel 🥨", CROISSANT: "Croissant 🥐", SINGLUTEN: "Sin Glúten 🌾", PANPLANO: "Pan Plano/Arepa 🫓" };
const TIPO: Record<string, string> = { generales: "Elecciones generales", regionales: "Elecciones regionales", referendum: "Referéndum" };
const REFERENDUM = [
  { id: "SI", t: "Sí", d: "A favor de la propuesta", c: "#15803d", I: Check },
  { id: "NO", t: "No", d: "En contra de la propuesta", c: "#be123c", I: X },
  { id: "ABSTENCION", t: "Abstención", d: "Participo sin posicionarme", c: "#64748b", I: Minus },
];
const queda = (f: string | null) => {
  if (!f) return "Sin fecha de cierre";
  const h = Math.round((new Date(f).getTime() - Date.now()) / 3600000);
  return h <= 0 ? "Cierra ya" : h < 48 ? `Cierra en ${h} h` : `Cierra en ${Math.round(h / 24)} días`;
};
const etiqueta = (p: Proceso) => `${TIPO[p.tipo] || p.tipo}${p.region_id ? ` · ${REGIONES[p.region_id] || p.region_id}` : ""}`;

function useVotados(ids: string[]) {
  const [votados, setVotados] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!ids.length || !navigator.onLine) return;
    let vivo = true;
    void Promise.all(ids.map(id => api<{ haVotado: boolean }>(`/api/electoral/comprobar-voto?proceso_id=${id}`).then(r => [id, r.haVotado] as const).catch(() => [id, false] as const)))
      .then(l => { if (vivo) setVotados(Object.fromEntries(l)); });
    return () => { vivo = false; };
  }, [ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return votados;
}

type Partido = { siglas: string; nombre: string; ideologia: string | null; descripcion: string | null; color: string; logo: string | null; lider: string | null; afiliados: number };
type Partidos = { partidos: Partido[]; mio: { siglas: string; lider: boolean } | null };

/** Credencial del elector: quién eres en el censo y tu circunscripción. */
function Credencial() {
  const yo = useYo().datos;
  const [censo, setCenso] = useState<Censo | null>(null);
  const [fallo, setFallo] = useState(false);
  const fotos = useFotos().datos;
  const foto = yo ? avatarDe(yo, fotos, "perfil", 128) : null;
  useEffect(() => { if (navigator.onLine) api<Censo>("/api/electoral/censo").then(setCenso).catch(() => setFallo(true)); }, []);
  const ok = censo && !censo.error && censo.dpi;
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 16px" }}>
      <Avatar id={yo?.id} avatar={foto} tam={48} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--acento-txt)" }}>Credencial de elector</div>
        <div style={{ fontWeight: 700, fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{yo?.dpi ? `${yo.dpi.nombre} ${yo.dpi.apellidos}` : yo?.username ?? "…"}</div>
        <div style={{ fontSize: 12.5, color: "var(--tinta-2)" }}>Circunscripción: {censo?.region ? REGIONES[censo.region] ?? censo.region : censo ? "sin asignar" : "comprobando…"}</div>
      </div>
      <span style={{ fontSize: 11.5, fontWeight: 700, padding: "5px 9px", borderRadius: 99, flexShrink: 0,
        background: ok ? "color-mix(in srgb,var(--ok) 16%,transparent)" : "color-mix(in srgb,var(--aviso) 16%,transparent)", color: ok ? "var(--ok)" : "var(--aviso)" }}>
        {ok ? "Habilitado" : censo || fallo ? "Incidencia" : "…"}</span>
    </motion.div>
  );
}

function Lista() {
  const [, ir] = useLocation();
  const [pestana, setPestana] = useState<"urnas" | "resultados" | "partidos">("urnas");
  const abiertos = useDatos<Proceso[]>("/api/electoral/procesos-abiertos");
  const resultados = useDatos<Proceso[]>("/api/electoral/resultados");
  const lista = abiertos.datos ?? [];
  const votados = useVotados(lista.map(p => p.id));
  return (
    <Pantalla titulo="Electa" sub="Votaciones del Estado Paniense">
      <Credencial />
      <div style={{ margin: "14px 0 4px" }}>
        <Segmentado id="electa" valor={pestana} cambiar={setPestana} opciones={[{ v: "urnas", t: `Urnas${lista.length ? ` (${lista.length})` : ""}` }, { v: "resultados", t: "Resultados" }, { v: "partidos", t: "Partidos" }]} />
      </div>

      {pestana === "urnas" && (lista.length === 0 ? <div className="g ap-vacio" style={{ marginTop: 12 }}><Vote size={32} style={{ opacity: .45 }} /><p>{abiertos.cargando ? "Cargando…" : "No hay votaciones abiertas ahora mismo."}</p></div> : (
        <div className="ap-stack" style={{ marginTop: 12 }}>
          {lista.map((p, i) => (
            <motion.button key={p.id} className="g ap-tarjeta" style={{ display: "block", textAlign: "left", width: "100%" }} onClick={() => ir(`/electa/${p.id}`)}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: i * .04 }} whileTap={{ scale: .98 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span className="ap-chip" style={{ padding: "4px 9px", fontSize: 12, background: "color-mix(in srgb,var(--acento) 14%,transparent)", color: "var(--acento-txt)" }}>{etiqueta(p)}</span>
                {votados[p.id] ? <span style={{ color: "var(--ok)", fontSize: 13, fontWeight: 650, display: "flex", gap: 4, alignItems: "center" }}><CheckCircle2 size={15} />Votado</span>
                  : <span style={{ color: "var(--aviso)", fontSize: 13, fontWeight: 650, display: "flex", gap: 4, alignItems: "center" }}><Clock size={15} />{queda(p.fecha_fin)}</span>}
              </div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10, lineHeight: 1.3 }}>{p.titulo}</div>
              <div style={{ display: "flex", gap: 2, alignItems: "center", marginTop: 10, color: "var(--acento-txt)", fontWeight: 600, fontSize: 14 }}>{votados[p.id] ? "Ver papeleta" : "Votar ahora"}<ChevronRight size={16} /></div>
            </motion.button>
          ))}
        </div>
      ))}

      {pestana === "resultados" && (!resultados.datos?.length ? <div className="g ap-vacio" style={{ marginTop: 12 }}>{resultados.cargando ? "Cargando…" : "Aún no hay resultados publicados."}</div> :
        <div className="ap-stack" style={{ marginTop: 12 }}>{resultados.datos.map(p => <ResumenResultado key={p.id} p={p} />)}</div>)}

      {pestana === "partidos" && <ListaPartidos />}
    </Pantalla>
  );
}

function Barras({ si, no, abs }: { si: number; no: number; abs: number }) {
  const total = si + no + abs;
  const pct = (v: number) => total ? `${((v / total) * 100).toFixed(1)}%` : "0%";
  return <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", background: "rgba(127,127,127,.18)" }}>
    <span style={{ width: pct(si), background: "#15803d" }} /><span style={{ width: pct(no), background: "#be123c" }} /><span style={{ width: pct(abs), background: "#64748b" }} />
  </div>;
}

function ResumenResultado({ p }: { p: Proceso }) {
  const [, ir] = useLocation();
  const r = p.resultado ?? {};
  const esRef = p.tipo === "referendum";
  const si = r.si ?? 0, no = r.no ?? 0, abs = r.abstencion ?? 0;
  return <motion.button whileTap={{ scale: .98 }} onClick={() => ir(`/electa/resultado/${p.id}`)} className="g ap-tarjeta" style={{ display: "block", textAlign: "left", width: "100%" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
      <small style={{ color: "var(--tinta-2)" }}>{etiqueta(p)}</small>
      {esRef ? <b style={{ fontSize: 13, color: si > no ? "var(--ok)" : si < no ? "var(--mal)" : "var(--aviso)" }}>{si > no ? "Aprobado" : si < no ? "Rechazado" : "Empate"}</b> : <Trophy size={17} style={{ color: "var(--acento-txt)" }} />}
    </div>
    <div style={{ fontWeight: 700, fontSize: 16, margin: "4px 0 10px" }}>{p.titulo}</div>
    {esRef && <Barras si={si} no={no} abs={abs} />}
    <div style={{ display: "flex", gap: 2, alignItems: "center", marginTop: 10, color: "var(--acento-txt)", fontWeight: 600, fontSize: 14 }}>Ver escrutinio<ChevronRight size={16} /></div>
  </motion.button>;
}

function Hemiciclo({ bloques, total }: { bloques: { siglas: string; color: string; escaños: number }[]; total: number }) {
  const { puntos, radioEscaño } = useMemo(() => posicionesHemiciclo(total), [total]);
  const colores: string[] = [];
  bloques.forEach(b => { for (let i = 0; i < b.escaños; i++) colores.push(b.color); });
  return <div style={{ position: "relative" }}>
    <svg viewBox="-1.08 -1.08 2.16 1.16" style={{ width: "100%", display: "block" }} role="img" aria-label={`Hemiciclo de ${total} escaños`}>
      {puntos.map((p, i) => <motion.circle key={i} cx={p.x} cy={p.y} r={radioEscaño} initial={{ opacity: 0, scale: .4 }} animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: i * .015, duration: .25 }} fill={colores[i] ?? "rgba(127,127,127,.25)"} />)}
    </svg>
    <div style={{ position: "absolute", insetInline: 0, bottom: 0, textAlign: "center", pointerEvents: "none" }}>
      <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{colores.length}<span style={{ opacity: .35, fontSize: 20 }}>/{total}</span></div>
      <div style={{ fontSize: 10.5, letterSpacing: ".16em", textTransform: "uppercase", color: "var(--tinta-2)", fontWeight: 700, marginTop: 3 }}>Mayoría: {mayoria(total)}</div>
    </div>
  </div>;
}

function LogoSiglas({ siglas, color, logo, tam = 40 }: { siglas: string; color: string; logo?: string | null; tam?: number }) {
  const [mal, setMal] = useState(false);
  return <span style={{ width: tam, height: tam, borderRadius: tam * .3, flexShrink: 0, display: "grid", placeItems: "center", background: color, color: "#fff", overflow: "hidden", fontWeight: 800, fontSize: tam * (siglas.length > 3 ? .24 : .3) }}>
    {logo && !mal ? <img src={logo} alt="" onError={() => setMal(true)} style={{ width: "72%", height: "72%", objectFit: "contain" }} /> : siglas}
  </span>;
}

const VEREDICTO = (si: number, no: number) => si > no ? ["Aprobado", "var(--ok)"] : si < no ? ["Rechazado", "var(--mal)"] : ["Empate", "var(--aviso)"];

/** Escrutinio completo de una urna cerrada: veredicto o hemiciclo y desglose por circunscripción. */
function DetalleResultado({ id }: { id: string }) {
  const res = useDatos<Proceso[]>("/api/electoral/resultados");
  const p = res.datos?.find(x => x.id === id) ?? null;
  const [cands, setCands] = useState<Candidatura[] | null>(null);
  useEffect(() => {
    if (!p || p.tipo === "referendum") return;
    api<Candidatura[]>(`/api/electoral/candidaturas?proceso_id=${id}`).then(l => setCands(Array.isArray(l) ? l : [])).catch(() => setCands([]));
  }, [id, p?.tipo]); // eslint-disable-line react-hooks/exhaustive-deps
  const e = useMemo(() => p && cands ? escrutinio(p.tipo, p.region_id, cands.map(c => ({ ...c, siglas: c.siglas || "?" })), p.resultado as ResultadoProceso) : null, [p, cands]);
  if (!p) return <Pantalla titulo="Resultados" volver="/electa"><div className="g ap-vacio">{res.cargando ? "Cargando…" : "No encuentro ese resultado."}</div></Pantalla>;
  const r = p.resultado ?? {};
  const si = r.si ?? 0, no = r.no ?? 0, abs = r.abstencion ?? 0, total = r.total ?? si + no + abs;
  const [veredicto, colorV] = VEREDICTO(si, no);
  return (
    <Pantalla titulo="Escrutinio" sub={etiqueta(p)} volver="/electa">
      <div className="g ap-tarjeta"><div style={{ fontSize: 19, fontWeight: 720, lineHeight: 1.25 }}>{p.titulo}</div>
        {p.descripcion && <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--tinta-2)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{p.descripcion}</p>}</div>
      {p.tipo === "referendum" ? <div className="g ap-tarjeta" style={{ marginTop: 14 }}>
        <div style={{ fontSize: 11, letterSpacing: ".18em", textTransform: "uppercase", color: "var(--tinta-2)", fontWeight: 700 }}>Veredicto</div>
        <div style={{ fontSize: 36, fontWeight: 800, color: colorV }}>{veredicto}</div>
        <div style={{ fontSize: 13, color: "var(--tinta-2)", marginBottom: 14 }}>{num(total)} votos emitidos</div>
        {([["Sí", si, "#15803d"], ["No", no, "#be123c"], ["Abstención", abs, "#64748b"]] as const).map(([t, v, c]) => {
          const pct = total ? (v / total) * 100 : 0;
          return <div key={t} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}><b style={{ color: c }}>{t}</b><span style={{ color: "var(--tinta-2)" }}>{num(v)} · {pct.toFixed(1)} %</span></div>
            <div style={{ height: 10, borderRadius: 5, background: "rgba(127,127,127,.18)", marginTop: 5, overflow: "hidden" }}><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: .8 }} style={{ height: "100%", background: c, borderRadius: 5 }} /></div>
          </div>;
        })}
      </div> : !e ? <div className="g ap-vacio" style={{ marginTop: 14 }}>Cargando el escrutinio…</div> : !e.ranking.length ? <div className="g ap-vacio" style={{ marginTop: 14 }}>Este proceso no tuvo candidaturas.</div> : <>
        <div className="g ap-tarjeta" style={{ marginTop: 14 }}><Hemiciclo total={e.totalEscaños} bloques={e.ranking} /></div>
        <div className="ap-seccion">Partidos</div>
        <div className="g ap-tarjeta" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 14 }}>
          {e.ranking.map(f => { const pct = e.totalVotos ? (f.votos / e.totalVotos) * 100 : 0; return <div key={f.siglas} style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <LogoSiglas siglas={f.siglas} color={f.color} logo={f.c.partido?.logo_url} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.siglas}{f.c.partido?.nombre && <span style={{ fontWeight: 400, color: "var(--tinta-2)" }}> · {f.c.partido.nombre}</span>}</b><b style={{ color: f.color, flexShrink: 0 }}>{f.escaños} esc.</b></div>
              <div style={{ height: 7, borderRadius: 4, background: "rgba(127,127,127,.18)", marginTop: 5, overflow: "hidden" }}><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: .8 }} style={{ height: "100%", background: f.color }} /></div>
              <div style={{ fontSize: 11.5, color: "var(--tinta-2)", marginTop: 3 }}>{num(f.votos)} votos · {pct.toFixed(1)} %{f.escaños >= mayoria(e.totalEscaños) && <b style={{ color: "var(--ok)", marginLeft: 6 }}>Mayoría absoluta</b>}</div>
            </div>
          </div>; })}
        </div>
        {p.tipo === "generales" && e.regiones.length > 0 && <>
          <div className="ap-seccion">Por circunscripción</div>
          <div className="ap-stack">{e.regiones.map(rk => <div key={rk} className="g ap-tarjeta" style={{ padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}><b>{REGIONES[rk] ?? rk}</b><span style={{ fontSize: 12, color: "var(--tinta-2)" }}>{ESCAÑOS_POR_REGION[rk]} escaños</span></div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{e.ranking.map(f => { const c = e.celda(f.siglas, rk); return c && <span key={f.siglas} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 9px", borderRadius: 99, fontSize: 12.5,
              background: c.escaños ? f.color : "var(--vidrio-fuerte)", color: c.escaños ? "#fff" : "var(--tinta-2)" }}><b>{f.siglas}</b>{c.escaños} · {num(c.votos)} v.</span>; })}</div>
          </div>)}</div>
        </>}
      </>}
    </Pantalla>
  );
}

function ListaPartidos() {
  const d = useDatos<Partidos>("/api/citizen/aire/partidos");
  const [ver, setVer] = useState<Partido | null>(null);
  const [afiliarse, setAfiliarse] = useState(false);
  const mio = d.datos?.mio;
  if (!d.datos) return <div className="g ap-vacio" style={{ marginTop: 12 }}>{d.error || "Cargando…"}</div>;
  return <>
    <div className="g ap-tarjeta" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" }}>
      <span style={{ flex: 1, fontSize: 14 }}>{mio ? <>Estás afiliado a <b>{mio.siglas}</b>{mio.lider ? " (líder)" : ""}</> : "No estás afiliado a ningún partido"}</span>
      <button className="ap-btn" style={{ padding: "8px 13px", fontSize: 13.5, width: "auto", flex: "none" }} onClick={() => setAfiliarse(true)}>{mio ? "Gestionar" : "Afiliarme"}</button>
    </div>
    <div className="g ap-lista" style={{ marginTop: 12 }}>
      {d.datos.partidos.map(p => <Fila key={p.siglas} icono={<LogoSiglas siglas={p.siglas} color={p.color} logo={p.logo} tam={36} />} color="transparent"
        titulo={<>{p.siglas}{mio?.siglas === p.siglas && <CheckCircle2 size={14} style={{ marginLeft: 6, color: "var(--ok)", verticalAlign: -2 }} />}</>} sub={p.nombre} derecha={`${p.afiliados} afil.`} onClick={() => setVer(p)} />)}
    </div>
    <Hoja abierta={!!ver} cerrar={() => setVer(null)} titulo={ver?.nombre}>
      {ver && <>
        <div style={{ display: "grid", placeItems: "center", marginBottom: 14 }}><LogoSiglas siglas={ver.siglas} color={ver.color} logo={ver.logo} tam={84} /></div>
        {ver.descripcion && <p style={{ margin: "0 0 14px", fontSize: 14.5, lineHeight: 1.5, color: "var(--tinta-2)", whiteSpace: "pre-line" }}>{ver.descripcion}</p>}
        <div className="g ap-lista">
          <Fila titulo="Siglas" derecha={ver.siglas} flecha={false} />
          {ver.ideologia && <Fila titulo="Ideología" derecha={ver.ideologia} flecha={false} />}
          {ver.lider && <Fila titulo="Líder" derecha={`@${ver.lider}`} flecha={false} />}
          <Fila titulo="Afiliados" derecha={String(ver.afiliados)} flecha={false} />
        </div>
      </>}
    </Hoja>
    <Hoja abierta={afiliarse} cerrar={() => { setAfiliarse(false); d.recargar(); }} titulo="Partidos"><HojaPartidos /></Hoja>
  </>;
}

function Papeleta({ id }: { id: string }) {
  const abiertos = useDatos<Proceso[]>("/api/electoral/procesos-abiertos");
  const proceso = abiertos.datos?.find(p => p.id === id) ?? null;
  const [censo, setCenso] = useState<Censo | null>(null);
  const [errorCenso, setErrorCenso] = useState<string | null>(null);
  const [candidaturas, setCandidaturas] = useState<Candidatura[] | null>(null);
  const [yaVoto, setYaVoto] = useState<boolean | null>(null);
  const [eleccion, setEleccion] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Censo>("/api/electoral/censo").then(setCenso).catch(e => setErrorCenso((e as Error).message));
    api<{ haVotado: boolean }>(`/api/electoral/comprobar-voto?proceso_id=${id}`).then(r => setYaVoto(r.haVotado)).catch(() => setYaVoto(false));
  }, [id]);
  useEffect(() => {
    if (!proceso || proceso.tipo === "referendum") { setCandidaturas([]); return; }
    api<Candidatura[]>(`/api/electoral/candidaturas?proceso_id=${id}`).then(l => setCandidaturas(Array.isArray(l) ? l : [])).catch(() => setCandidaturas([]));
  }, [id, proceso]);

  const esRef = proceso?.tipo === "referendum";
  const opciones = useMemo(() => {
    if (!proceso) return [];
    if (esRef) return REFERENDUM.map(o => ({ id: o.id, titulo: o.t, sub: o.d, color: o.c, icono: <o.I size={20} /> }));
    return (candidaturas ?? []).filter(c => censo?.region && c.region_id === censo.region).map((c, i) => ({
      id: c.id, titulo: c.partido?.nombre || c.siglas || "Candidatura", sub: [c.candidato ? `@${c.candidato.username}` : null, c.lema].filter(Boolean).join(" · "),
      color: c.partido?.color_hex || ["#8e4fb3", "#0ea5e9", "#f59e0b", "#10b981", "#ef4444"][i % 5],
      icono: c.partido?.logo_url ? <img src={c.partido.logo_url} alt="" width={28} height={28} style={{ objectFit: "contain" }} /> : <b style={{ fontSize: 11 }}>{(c.siglas || "?").slice(0, 4)}</b>,
    }));
  }, [proceso, esRef, candidaturas, censo]);

  const bloqueo = errorCenso || (censo && !censo.dpi ? censo.error || "Necesitas el DPI verificado para votar." : null)
    || (censo && proceso && !esRef && !censo.region ? censo.error || "Tu circunscripción no es válida." : null)
    || (censo && proceso?.tipo === "regionales" && proceso.region_id !== censo.region ? `Esta elección es de ${REGIONES[proceso.region_id ?? ""] ?? "otra región"} y tu circunscripción es ${REGIONES[censo.region ?? ""] ?? "otra"}.` : null);
  const elegida = opciones.find(o => o.id === eleccion);

  async function votar() {
    if (!eleccion) return;
    setEnviando(true); setError(null);
    try {
      await api("/api/electoral/votar", { method: "POST", body: JSON.stringify({ proceso_id: id, opcion: eleccion }) });
      setYaVoto(true); setConfirmar(false); avisar("Voto registrado");
    } catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }

  if (!proceso) return <Pantalla titulo="Votación" volver="/electa"><div className="g ap-vacio">{abiertos.cargando ? "Cargando…" : "Esta urna ya no está abierta."}</div></Pantalla>;

  return (
    <Pantalla titulo={esRef ? "Referéndum" : "Papeleta"} volver="/electa" sub={etiqueta(proceso)}>
      <div className="g ap-tarjeta">
        <div style={{ fontSize: 20, fontWeight: 720, lineHeight: 1.25 }}>{proceso.titulo}</div>
        {proceso.descripcion && <p style={{ margin: "8px 0 0", fontSize: 14.5, color: "var(--tinta-2)", lineHeight: 1.5, whiteSpace: "pre-line" }}>{proceso.descripcion}</p>}
        <div style={{ marginTop: 10, fontSize: 13, color: "var(--aviso)", fontWeight: 600, display: "flex", gap: 5, alignItems: "center" }}><Clock size={14} />{queda(proceso.fecha_fin)}</div>
      </div>

      {yaVoto ? <motion.div initial={{ scale: .9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={muelle} className="g ap-tarjeta" style={{ marginTop: 14, textAlign: "center" }}>
        <CheckCircle2 size={44} style={{ color: "var(--ok)" }} />
        <div style={{ fontSize: 19, fontWeight: 720, marginTop: 6 }}>Ya has votado</div>
        <p className="ap-sub" style={{ fontSize: 14 }}>Tu voto es secreto. Los resultados se publican cuando se cierra la urna.</p>
      </motion.div> : bloqueo ? <p className="ap-aviso" style={{ marginTop: 14, color: "var(--mal)", background: "color-mix(in srgb,var(--mal) 12%,transparent)" }}><ShieldAlert size={16} />{bloqueo}</p> : <>
        <div className="ap-seccion">{esRef ? "Tu respuesta" : `Candidaturas${censo?.region ? ` · ${REGIONES[censo.region] || censo.region}` : ""}`}</div>
        {!esRef && candidaturas && opciones.length === 0 ? <div className="g ap-vacio">No hay candidaturas en tu circunscripción.</div> : (
          <div className="ap-stack" role="radiogroup" style={{ gap: 10 }}>
            {opciones.map(o => (
              <motion.button key={o.id} role="radio" aria-checked={eleccion === o.id} whileTap={{ scale: .98 }} onClick={() => setEleccion(o.id)} className="g"
                style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, textAlign: "left", width: "100%", borderRadius: 20, outline: eleccion === o.id ? `2.5px solid ${o.color}` : "none", outlineOffset: -1 }}>
                <span style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: "grid", placeItems: "center", color: "#fff", background: o.color, overflow: "hidden" }}>{o.icono}</span>
                <span style={{ flex: 1, minWidth: 0 }}><strong style={{ display: "block", fontSize: 16 }}>{o.titulo}</strong>{o.sub && <small style={{ color: "var(--tinta-2)" }}>{o.sub}</small>}</span>
                <span style={{ width: 24, height: 24, borderRadius: 12, border: `2px solid ${eleccion === o.id ? o.color : "var(--tinta-3)"}`, display: "grid", placeItems: "center", flexShrink: 0 }}>
                  {eleccion === o.id && <motion.span layoutId="voto-marca" style={{ width: 12, height: 12, borderRadius: 6, background: o.color }} />}</span>
              </motion.button>
            ))}
          </div>
        )}
        <button className="ap-btn" style={{ marginTop: 16 }} disabled={!eleccion} onClick={() => setConfirmar(true)}><Vote size={19} />Votar</button>
      </>}

      <Hoja abierta={confirmar} cerrar={() => setConfirmar(false)} titulo="Confirma tu voto">
        <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14.5, lineHeight: 1.5 }}>Vas a votar <b style={{ color: "var(--tinta)" }}>{elegida?.titulo}</b> en «{proceso.titulo}». El voto es secreto y no se puede cambiar.</p>
        {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
        <button className="ap-btn" disabled={enviando} onClick={() => void votar()}>{enviando ? "Enviando…" : "Confirmar voto"}</button>
        <button className="ap-btn ap-btn-2" style={{ marginTop: 10 }} onClick={() => setConfirmar(false)}>Cambiar</button>
      </Hoja>
    </Pantalla>
  );
}

export default function Electa() {
  const [esRes, r] = useRoute("/electa/resultado/:id");
  const [es, p] = useRoute("/electa/:id");
  return esRes && r ? <DetalleResultado id={r.id} /> : es && p ? <Papeleta id={p.id} /> : <Lista />;
}
