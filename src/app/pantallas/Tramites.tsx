// Trámites dentro de Aiяǝ: atajos (antecedentes, partidos, Registro Civil…), expedientes del
// Registro General, presentar un escrito nuevo y seguir cada expediente.
import { useEffect, useMemo, useState } from "react";
import { useLocation, useRoute, useSearch } from "wouter";
import { motion } from "framer-motion";
import { ShieldCheck, Users, ScrollText, IdCard, MapPin, FilePlus2, FileText, Copy, Paperclip, Send, Undo2, ChevronRight, Inbox } from "lucide-react";
import { api, useDatos, useYo, fecha, fechaCorta } from "../datos";
import { Renovar, Adjuntos, abrirDocumento } from "../fase4ui";
import { HojaPartidos, HojaCivil } from "./RegistroCivil";
import { Pantalla, Hoja, Fila, avisar, muelle } from "../componentes";

type Campo = { tipo: "texto" | "select" | "url"; clave: string; etiqueta: string; opciones?: string[]; obligatorio?: boolean; ayuda?: string };
type Procedimiento = { codigo: string; nombre: string; descripcion: string | null; categoria: string; emoji: string | null; campos: Campo[] };
type Expediente = { id: number; numero: string; procedimiento: string; procedimiento_nombre: string | null; emoji: string | null; asunto: string; estado: string; estado_texto: string; plazo_hasta: string | null; created_at: string; ultima_actividad_at: string };
type Documento = { id: string; nombre: string; mime: string; bytes: number };
type Detalle = Omit<Expediente, "procedimiento_nombre" | "emoji"> & { expone: string; solicita: string | null; datos: Record<string, string>; respuesta: string | null; justificante_csv: string | null;
  actuaciones: { id: number; tipo: string; texto: string | null; autor_tipo: string; created_at: string; notificacion: { csv: string; titulo: string; abierta_at: string | null; plazo_hasta: string | null } | null; documentos: Documento[] }[] };
type Antecedentes = { sanciones: unknown[]; certificados: { codigo: string; resultado: string; emitido: string; caduca: string | null }[] };

const ABIERTOS = ["recibido", "en_revision", "requerido"];
const COLOR_ESTADO: Record<string, string> = { recibido: "#007aff", en_revision: "#af52de", requerido: "#ff9500", resuelto: "#34c759", rechazado: "#ff3b30", cancelado: "#8e8e93", archivado: "#8e8e93" };
const ACTUACION: Record<string, string> = { presentacion: "Presentación", aportacion: "Aportación", requerimiento: "Requerimiento", resolucion: "Resolución", cambio_estado: "Cambio de estado", comunicacion: "Comunicación", nota: "Nota" };

export const Estado = ({ e, t }: { e: string; t: string }) =>
  <span className="ap-estado" style={{ color: COLOR_ESTADO[e] || "var(--tinta-2)", background: `color-mix(in srgb,${COLOR_ESTADO[e] || "#8e8e93"} 14%,transparent)` }}>{t}</span>;

// ── Lista: atajos + expedientes ────────────────────────────────────────────
function Inicio() {
  const [, ir] = useLocation();
  const exps = useDatos<Expediente[]>("/api/registro/expedientes", { transformar: j => (j as { expedientes: Expediente[] }).expedientes || [] });
  const busqueda = new URLSearchParams(useSearch());
  const [hoja, setHoja] = useState<null | "antecedentes" | "partido" | "civil" | "dpi">(busqueda.get("civil") ? "civil" : busqueda.get("partidos") ? "partido" : null);
  const abiertos = (exps.datos ?? []).filter(e => ABIERTOS.includes(e.estado));
  const cerrados = (exps.datos ?? []).filter(e => !ABIERTOS.includes(e.estado));
  const ATAJOS = [
    { t: "Certificado de antecedentes", d: "Al momento, con código de verificación", I: ShieldCheck, c: "#34c759", f: () => setHoja("antecedentes") },
    { t: "Partidos políticos", d: "Afíliate al momento", I: Users, c: "#af52de", f: () => setHoja("partido") },
    { t: "Registro Civil", d: "Bodas, adopciones y actas", I: ScrollText, c: "#ff2d55", f: () => setHoja("civil") },
    { t: "Renovar el DPI", d: "Al momento: 10 años más", I: IdCard, c: "#007aff", f: () => setHoja("dpi") },
    { t: "Cambio de región", d: "Traslada tu residencia", I: MapPin, c: "#ff9500", f: () => ir("/tramites/nuevo?proc=CAREG") },
    { t: "Otro trámite", d: "Todos los procedimientos", I: FilePlus2, c: "#5856d6", f: () => ir("/tramites/nuevo") },
  ];
  return (
    <Pantalla titulo="Trámites" volver="/mas" sub="Registro General del Estado Paniense">
      <div className="ap-tiles">
        {ATAJOS.map(({ t, d, I, c, f }, i) => (
          <motion.button key={t} className="g ap-tile" onClick={f} whileTap={{ scale: .96 }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: i * .03 }}>
            <span style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", background: c, color: "#fff" }}><I size={19} /></span>
            <span><b style={{ display: "block" }}>{t}</b><small>{d}</small></span>
          </motion.button>
        ))}
      </div>

      <div className="ap-seccion">En curso</div>
      {exps.error && !exps.datos ? <p className="ap-aviso">{exps.error}</p> : abiertos.length === 0
        ? <div className="g ap-vacio"><Inbox size={28} style={{ opacity: .45 }} /><p>{exps.cargando ? "Cargando…" : "No tienes trámites abiertos."}</p></div>
        : <div className="g ap-lista">{abiertos.map(e => <FilaExp key={e.id} e={e} />)}</div>}
      {cerrados.length > 0 && <>
        <div className="ap-seccion">Terminados</div>
        <div className="g ap-lista">{cerrados.slice(0, 15).map(e => <FilaExp key={e.id} e={e} />)}</div>
      </>}

      <Hoja abierta={hoja === "antecedentes"} cerrar={() => setHoja(null)} titulo="Certificado de antecedentes"><HojaAntecedentes /></Hoja>
      <Hoja abierta={hoja === "partido"} cerrar={() => setHoja(null)} titulo="Partidos políticos"><HojaPartidos /></Hoja>
      <Hoja abierta={hoja === "dpi"} cerrar={() => setHoja(null)} titulo="Renovar el DPI"><HojaDpi /></Hoja>
      <Hoja abierta={hoja === "civil"} cerrar={() => setHoja(null)} titulo="Registro Civil"><HojaCivil ir={r => { setHoja(null); ir(r); }} /></Hoja>
    </Pantalla>
  );
}

function FilaExp({ e }: { e: Expediente }) {
  return <Fila titulo={<>{e.emoji ? `${e.emoji} ` : ""}{e.asunto}</>} href={`/tramites/${e.id}`}
    sub={<span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 3 }}><Estado e={e.estado} t={e.estado_texto} /><span>{e.numero} · {fechaCorta(e.ultima_actividad_at)}</span></span>} />;
}

function HojaDpi() {
  const yo = useYo();
  const dpi = yo.datos?.dpi;
  if (!dpi) return <div className="ap-vacio">{yo.cargando ? "Cargando…" : "No tienes un DPI vinculado."}</div>;
  return <>
    <div className="g ap-lista">
      <Fila titulo="Número" derecha={<span className="ap-mono">{dpi.dpi_number.replace(/^DPI - /, "")}</span>} flecha={false} />
      <Fila titulo="Expedición" derecha={fecha(dpi.issued_at)} flecha={false} />
      <Fila titulo="Validez" derecha={fecha(dpi.valid_until)} flecha={false} />
    </div>
    <Renovar que="dpi" caduca={dpi.valid_until} hecho={yo.recargar} />
  </>;
}

function HojaAntecedentes() {
  const datos = useDatos<Antecedentes>("/api/citizen/antecedentes");
  const [nuevo, setNuevo] = useState<{ codigo: string; resultado: string; anotaciones: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function emitir() {
    setEnviando(true); setError(null);
    try { setNuevo(await api("/api/citizen/certificados/buena-conducta", { method: "POST" })); datos.recargar(); }
    catch (e) { setError((e as Error).message); } finally { setEnviando(false); }
  }
  const url = (c: string) => `${location.origin}/verificar/${c}`;
  const pdf = (c: string) => `/api/citizen/aire/certificados/${c}/pdf`;
  return <>
    <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14, lineHeight: 1.5 }}>Certifica si tienes sanciones en los últimos 12 meses. Cualquiera puede comprobarlo con el código.</p>
    {nuevo && <motion.div initial={{ scale: .95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={muelle} className="g ap-tarjeta" style={{ textAlign: "center", marginBottom: 14 }}>
      <ShieldCheck size={36} style={{ color: nuevo.resultado === "sin_antecedentes" ? "var(--ok)" : "var(--aviso)" }} />
      <div style={{ fontWeight: 720, fontSize: 18, marginTop: 4 }}>{nuevo.resultado === "sin_antecedentes" ? "Sin antecedentes" : `Con ${nuevo.anotaciones} anotación${nuevo.anotaciones === 1 ? "" : "es"}`}</div>
      <div className="ap-mono" style={{ fontSize: 18, fontWeight: 700, margin: "8px 0" }}>{nuevo.codigo}</div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="ap-btn ap-btn-2" style={{ minHeight: 42 }} onClick={() => void navigator.clipboard?.writeText(url(nuevo.codigo)).then(() => avisar("Enlace copiado"))}><Copy size={16} />Copiar enlace</button>
        <a className="ap-btn ap-btn-2" style={{ minHeight: 42 }} href={pdf(nuevo.codigo)} target="_blank" rel="noopener"><FileText size={16} />PDF</a>
      </div>
    </motion.div>}
    {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
    <button className="ap-btn" disabled={enviando} onClick={() => void emitir()}><ShieldCheck size={18} />{enviando ? "Emitiendo…" : "Emitir certificado"}</button>
    {!!datos.datos?.certificados.length && <>
      <div className="ap-seccion">Emitidos</div>
      <div className="g ap-lista">{datos.datos.certificados.map(c => <Fila key={c.codigo} titulo={<span className="ap-mono">{c.codigo}</span>}
        sub={`${c.resultado === "sin_antecedentes" ? "Sin antecedentes" : "Con anotaciones"} · ${fechaCorta(c.emitido)}`} icono={<FileText size={17} />} color="#34c759" href={pdf(c.codigo)} externo />)}</div>
    </>}
  </>;
}

// ── Nuevo escrito ──────────────────────────────────────────────────────────
function Nuevo() {
  const [, ir] = useLocation();
  const busqueda = new URLSearchParams(useSearch());
  const procs = useDatos<Procedimiento[]>("/api/registro/procedimientos", { transformar: j => (j as { procedimientos: Procedimiento[] }).procedimientos || [] });
  const [codigo, setCodigo] = useState<string | null>(busqueda.get("proc"));
  const proc = procs.datos?.find(p => p.codigo === codigo) ?? null;
  const [asunto, setAsunto] = useState("");
  const [expone, setExpone] = useState("");
  const [solicita, setSolicita] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (proc && !asunto) setAsunto(proc.nombre.slice(0, 120)); }, [proc]); // eslint-disable-line react-hooks/exhaustive-deps
  const grupos = useMemo(() => {
    const m = new Map<string, Procedimiento[]>();
    for (const p of procs.datos ?? []) m.set(p.categoria, [...(m.get(p.categoria) ?? []), p]);
    return Array.from(m.entries());
  }, [procs.datos]);

  async function presentar() {
    if (!proc) return;
    setEnviando(true); setError(null);
    try {
      const r = await api<{ expediente: { id: number } }>("/api/registro/expedientes", { method: "POST", body: JSON.stringify({ procedimiento: proc.codigo, asunto, expone, solicita, campos, documentos: docs, via: "aire" }) });
      avisar("Escrito presentado"); ir(`/tramites/${r.expediente.id}`);
    } catch (e) { setError((e as Error).message); } finally { setEnviando(false); }
  }

  if (!proc) return (
    <Pantalla titulo="Nuevo trámite" volver="/tramites" sub="Elige el procedimiento">
      {procs.error && <p className="ap-aviso">{procs.error}</p>}
      {grupos.map(([cat, lista]) => <div key={cat}>
        <div className="ap-seccion">{cat}</div>
        <div className="g ap-lista">{lista.map(p => <Fila key={p.codigo} icono={<span style={{ fontSize: 17 }}>{p.emoji || "📄"}</span>} color="rgba(127,127,127,.14)" titulo={p.nombre} sub={p.descripcion || undefined} onClick={() => setCodigo(p.codigo)} />)}</div>
      </div>)}
    </Pantalla>
  );

  const listo = asunto.trim().length >= 3 && expone.trim().length >= 10 && (proc.codigo !== "INSGE" || solicita.trim().length >= 5)
    && proc.campos.every(c => !c.obligatorio || (campos[c.clave] || "").trim());
  return (
    <Pantalla titulo={proc.nombre} volver="/tramites" sub={proc.descripcion || undefined}>
      <div className="g ap-tarjeta">
        <label className="ap-campo"><span>Asunto</span><input className="ap-input" value={asunto} maxLength={120} onChange={e => setAsunto(e.target.value)} /></label>
        {proc.campos.map(c => (
          <label key={c.clave} className="ap-campo"><span>{c.etiqueta}{c.obligatorio ? " *" : ""}</span>
            {c.tipo === "select"
              ? <select className="ap-input" value={campos[c.clave] || ""} onChange={e => setCampos({ ...campos, [c.clave]: e.target.value })}>
                <option value="">Elige…</option>{(c.opciones || []).map(o => <option key={o}>{o}</option>)}</select>
              : <input className="ap-input" type={c.tipo === "url" ? "url" : "text"} inputMode={c.tipo === "url" ? "url" : undefined} maxLength={300}
                value={campos[c.clave] || ""} onChange={e => setCampos({ ...campos, [c.clave]: e.target.value })} placeholder={c.tipo === "url" ? "https://…" : undefined} />}
            {c.ayuda && <small>{c.ayuda}</small>}
          </label>
        ))}
        <label className="ap-campo"><span>Expone *</span><textarea className="ap-input" value={expone} maxLength={4000} onChange={e => setExpone(e.target.value)} placeholder="Cuenta los hechos y motivos" />
          <small>{expone.trim().length < 10 ? `Al menos 10 caracteres` : `${expone.length}/4000`}</small></label>
        <label className="ap-campo" style={{ marginBottom: 0 }}><span>Solicita{proc.codigo === "INSGE" ? " *" : ""}</span><textarea className="ap-input" value={solicita} maxLength={2000} onChange={e => setSolicita(e.target.value)} placeholder="Qué pides a la administración" style={{ minHeight: 80 }} /></label>
      </div>
      <Adjuntos onChange={setDocs} onOcupado={setSubiendo} />
      {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
      <button className="ap-btn" disabled={!listo || enviando || subiendo} onClick={() => void presentar()}><Send size={18} />{enviando ? "Presentando…" : "Presentar"}</button>
    </Pantalla>
  );
}

// ── Detalle de un expediente ───────────────────────────────────────────────
function Detalle({ id }: { id: string }) {
  const [, ir] = useLocation();
  const d = useDatos<Detalle>(`/api/registro/expedientes/${id}`, { transformar: j => (j as { expediente: Detalle }).expediente });
  const [texto, setTexto] = useState("");
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [desistir, setDesistir] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const e = d.datos;
  async function aportar() {
    setEnviando(true); setError(null);
    try { await api(`/api/registro/expedientes/${id}/aportar`, { method: "POST", body: JSON.stringify({ texto, documentos: docs }) }); setTexto(""); setDocs([]); setVuelta(v => v + 1); avisar("Aportación enviada"); d.recargar(); }
    catch (x) { setError((x as Error).message); } finally { setEnviando(false); }
  }
  async function retirar() {
    setEnviando(true); setError(null);
    try { await api(`/api/registro/expedientes/${id}/desistir`, { method: "POST", body: JSON.stringify({}) }); setDesistir(false); avisar("Has desistido"); d.recargar(); }
    catch (x) { setError((x as Error).message); } finally { setEnviando(false); }
  }
  if (!e) return <Pantalla titulo="Expediente" volver="/tramites"><div className="g ap-vacio">{d.cargando ? "Cargando…" : d.error || "No encontrado."}</div></Pantalla>;
  const abierto = ABIERTOS.includes(e.estado);
  return (
    <Pantalla titulo={e.numero} volver="/tramites" sub={<Estado e={e.estado} t={e.estado_texto} />}>
      <div className="g ap-tarjeta">
        <div style={{ fontSize: 18, fontWeight: 720, lineHeight: 1.3 }}>{e.asunto}</div>
        <div style={{ fontSize: 13, color: "var(--tinta-2)", marginTop: 4 }}>Presentado el {fechaCorta(e.created_at)}{e.plazo_hasta && abierto ? ` · Plazo hasta ${fechaCorta(e.plazo_hasta)}` : ""}</div>
        {e.estado === "requerido" && <p className="ap-aviso" style={{ margin: "12px 0 0" }}>La administración te pide que subsanes o aportes algo. Contesta abajo.</p>}
        {e.respuesta && <div style={{ marginTop: 12, padding: 12, borderRadius: 14, background: "rgba(127,127,127,.1)", fontSize: 14.5, lineHeight: 1.5, whiteSpace: "pre-line" }}><b>Respuesta</b><br />{e.respuesta}</div>}
        {e.justificante_csv && <a className="ap-btn ap-btn-2" style={{ marginTop: 12, minHeight: 42 }} href={`/api/registro/expedientes/${e.id}/justificante`}><FileText size={16} />Justificante de registro</a>}
      </div>

      <div className="ap-seccion">Historial</div>
      <div className="g ap-tarjeta" style={{ padding: "6px 16px" }}>
        {e.actuaciones.map((a, i) => (
          <div key={a.id} style={{ display: "grid", gridTemplateColumns: "14px minmax(0,1fr)", gap: 12, padding: "12px 0", borderTop: i ? ".5px solid var(--linea)" : "none" }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, background: a.autor_tipo === "ciudadano" ? "var(--acento)" : "#34c759" }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: "var(--tinta-2)" }}>
                <b style={{ color: "var(--tinta)" }}>{ACTUACION[a.tipo] || a.tipo}</b><span>{fechaCorta(a.created_at)}</span></div>
              {a.texto && <p style={{ margin: "4px 0 0", fontSize: 14.5, lineHeight: 1.45, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{a.texto}</p>}
              {a.notificacion && <a href={`/api/citizen/notificaciones-oficiales/${a.notificacion.csv}/pdf`} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8, color: "var(--acento-txt)", fontWeight: 600, fontSize: 14 }}>
                <FileText size={15} />{a.notificacion.titulo}{!a.notificacion.abierta_at && <span className="ap-estado" style={{ background: "var(--mal)", color: "#fff" }}>Nueva</span>}</a>}
              {a.documentos.map(doc => <button key={doc.id} onClick={() => void abrirDocumento(doc.id)} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, color: "var(--acento-txt)", fontSize: 14, background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left", font: "inherit", overflowWrap: "anywhere" }}><Paperclip size={14} style={{ flexShrink: 0 }} />{doc.nombre}</button>)}
            </div>
          </div>
        ))}
      </div>

      {abierto && <>
        <div className="ap-seccion">{e.estado === "requerido" ? "Contestar al requerimiento" : "Aportar información"}</div>
        <div className="g ap-tarjeta">
          <textarea className="ap-input" value={texto} maxLength={4000} onChange={x => setTexto(x.target.value)} placeholder="Escribe aquí" />
          <Adjuntos key={vuelta} onChange={setDocs} onOcupado={setSubiendo} />
          {error && <p className="ap-aviso" style={{ color: "var(--mal)", marginTop: 10 }}>{error}</p>}
          <button className="ap-btn" style={{ marginTop: 10 }} disabled={texto.trim().length < 3 || enviando || subiendo} onClick={() => void aportar()}><Send size={18} />Enviar</button>
        </div>
        <button className="ap-btn ap-btn-2" style={{ marginTop: 12, color: "var(--mal)" }} onClick={() => setDesistir(true)}><Undo2 size={18} />Desistir de la solicitud</button>
      </>}
      <button className="ap-btn ap-btn-2" style={{ marginTop: 12 }} onClick={() => ir("/tramites")}>Volver a mis trámites<ChevronRight size={16} /></button>

      <Hoja abierta={desistir} cerrar={() => setDesistir(false)} titulo="¿Desistir?">
        <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14.5, lineHeight: 1.5 }}>Retiras tu solicitud y el expediente se cierra. No se puede deshacer.</p>
        {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
        <button className="ap-btn" style={{ background: "var(--mal)", color: "#fff" }} disabled={enviando} onClick={() => void retirar()}>Sí, desistir</button>
        <button className="ap-btn ap-btn-2" style={{ marginTop: 10 }} onClick={() => setDesistir(false)}>No</button>
      </Hoja>
    </Pantalla>
  );
}

export default function Tramites() {
  const [esNuevo] = useRoute("/tramites/nuevo");
  const [esDetalle, p] = useRoute("/tramites/:id");
  if (esNuevo) return <Nuevo />;
  if (esDetalle && p) return <Detalle id={p.id} />;
  return <Inicio />;
}
