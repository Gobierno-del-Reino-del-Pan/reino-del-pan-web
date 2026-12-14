import { useEffect, useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { motion } from "framer-motion";
import { Vote, CheckCircle2, Clock, ChevronRight, ShieldAlert, Trophy, Check, X, Minus } from "lucide-react";
import { api, useDatos } from "../datos";
import { Pantalla, Hoja, muelle, avisar } from "../componentes";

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

function Lista() {
  const [, ir] = useLocation();
  const abiertos = useDatos<Proceso[]>("/api/electoral/procesos-abiertos");
  const resultados = useDatos<Proceso[]>("/api/electoral/resultados");
  const lista = abiertos.datos ?? [];
  const votados = useVotados(lista.map(p => p.id));
  return (
    <Pantalla titulo="Electa" sub="Votaciones del Estado Paniense">
      <div className="ap-seccion">Urnas abiertas</div>
      {lista.length === 0 ? <div className="g ap-vacio"><Vote size={32} style={{ opacity: .45 }} /><p>{abiertos.cargando ? "Cargando…" : "No hay votaciones abiertas ahora mismo."}</p></div> : (
        <div className="ap-stack">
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
      )}

      {!!resultados.datos?.length && <>
        <div className="ap-seccion">Resultados recientes</div>
        <div className="ap-stack">
          {resultados.datos.slice(0, 5).map(p => <Resultado key={p.id} p={p} />)}
        </div>
      </>}
      <a href="/electa" className="ap-btn ap-btn-2" style={{ marginTop: 18 }}>Electa en la web</a>
    </Pantalla>
  );
}

function Resultado({ p }: { p: Proceso }) {
  const r = p.resultado ?? {};
  if (p.tipo === "referendum") {
    const si = r.si ?? 0, no = r.no ?? 0, abs = r.abstencion ?? 0, total = r.total ?? si + no + abs;
    const pct = (v: number) => total ? `${((v / total) * 100).toFixed(1)}%` : "0%";
    return <div className="g ap-tarjeta">
      <small style={{ color: "var(--tinta-2)" }}>{etiqueta(p)}</small>
      <div style={{ fontWeight: 700, fontSize: 16, margin: "4px 0 10px" }}>{p.titulo}</div>
      <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", background: "rgba(127,127,127,.18)" }}>
        <span style={{ width: pct(si), background: "#15803d" }} /><span style={{ width: pct(no), background: "#be123c" }} /><span style={{ width: pct(abs), background: "#64748b" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginTop: 8, color: "var(--tinta-2)", flexWrap: "wrap", gap: 6 }}>
        <span><b style={{ color: "#15803d" }}>Sí</b> {pct(si)}</span><span><b style={{ color: "#be123c" }}>No</b> {pct(no)}</span><span>Abst. {pct(abs)}</span>
        <b style={{ color: si > no ? "var(--ok)" : si < no ? "var(--mal)" : "var(--aviso)" }}>{si > no ? "Aprobado" : si < no ? "Rechazado" : "Empate"}</b>
      </div>
    </div>;
  }
  return <a href="/electa" className="g ap-tarjeta" style={{ display: "flex", gap: 12, alignItems: "center" }}>
    <Trophy size={22} style={{ color: "var(--acento-txt)", flexShrink: 0 }} />
    <span style={{ flex: 1, minWidth: 0 }}><small style={{ color: "var(--tinta-2)" }}>{etiqueta(p)}</small><strong style={{ display: "block" }}>{p.titulo}</strong></span>
    <ChevronRight size={18} style={{ color: "var(--tinta-3)" }} />
  </a>;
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
  const [es, p] = useRoute("/electa/:id");
  return es && p ? <Papeleta id={p.id} /> : <Lista />;
}
