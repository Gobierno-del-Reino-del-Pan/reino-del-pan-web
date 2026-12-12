// Sede de Tramitación: bandeja de expedientes del Registro General para staff,
// funcionarios y administración. Asignación, notas, mensajes, derivación a
// administración y documentos firmados (notificación, requerimiento, resolución).
import { useCallback, useEffect, useState } from "react";
import {
  Archive, ArrowRightLeft, FilePlus2, ScrollText, ListChecks, Lock, ChevronLeft, FileText, Gavel, Hash, Inbox, KeyRound, Landmark, LogIn, Mail,
  MessageSquare, RefreshCw, RotateCcw, Search, Send, StickyNote, Trash2, Undo2, UserCheck, UserMinus,
} from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import {
  Adjuntos, api, EstadoChip, estilosRegistro, fecha, fechaHora, Historia, plazoRestante, post,
  type Expediente, type Procedimiento, type Resumen,
} from "./registro/comun";
import { RegistroCivil, estilosCivil } from "./registro/civil";
import { NuevoRegistro, Procedimientos, estilosGestion } from "./registro/gestion";
import { BASE, EditorFirmado, useFirmas, type Firma, type TipoDoc, type Yo } from "./registro/firmas";

const GUILD = "1559527103420965016";
type ExpInterno = Expediente & {
  discord_id: string; canal_id: string | null; canal_estado?: "abierto" | "cerrado" | "borrado" | "pendiente" | "sin_canal"; puedo_actuar: boolean;
  ciudadano: { id: string; usuario: string | null; nombre?: string; dpi?: string; region?: string | null };
  asignado: { id: string; nombre: string | null; desde: string } | null;
  registrado_por?: { id: string; nombre: string | null } | null;
  derivacion: { por: string; nombre: string | null; motivo: string; at: string } | null;
};
type Contadores = Record<"abiertos" | "recibido" | "requerido" | "mios" | "sin_asignar" | "derivados", number>;
const ABIERTOS = ["recibido", "en_revision", "requerido"];

function Dialogo({ titulo, texto, etiqueta, obligatorio, boton, peligro, onCerrar, onOk }: {
  titulo: string; texto: string; etiqueta: string; obligatorio?: boolean; boton: string; peligro?: boolean; onCerrar: () => void; onOk: (t: string) => Promise<void>;
}) {
  const [t, setT] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="tr-dlg-t" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
    <form className="rg-modal rg-form" onSubmit={async e => { e.preventDefault(); setOcupado(true); setError(""); try { await onOk(t); } catch (err) { setError(err instanceof Error ? err.message : "Error"); } finally { setOcupado(false); } }}>
      <h2 id="tr-dlg-t">{titulo}</h2>
      <p className="rg-muted" style={{ margin: 0 }}>{texto}</p>
      <label>{etiqueta}{!obligatorio && <small> (opcional)</small>}<textarea value={t} required={obligatorio} minLength={obligatorio ? 5 : undefined} maxLength={1000} style={{ minHeight: 90 }} onChange={e => setT(e.target.value)} /></label>
      {error && <p className="rg-msg mal">{error}</p>}
      <div className="rg-acciones"><button className={`rg-btn${peligro ? " rg-btn-danger" : ""}`} disabled={ocupado}>{boton}</button><button type="button" className="rg-btn rg-btn-ghost" onClick={onCerrar}>Cancelar</button></div>
    </form>
  </div>;
}

function Redactor({ exp, yo, onHecho }: { exp: ExpInterno; yo: Yo; onHecho: (e: ExpInterno) => void }) {
  const cerrado = !ABIERTOS.includes(exp.estado);
  const [modo, setModo] = useState<"mensaje" | "nota">(cerrado ? "nota" : "mensaje");
  const [texto, setTexto] = useState("");
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [clave, setClave] = useState(0);
  return <form className="rg-form" onSubmit={async e => {
    e.preventDefault(); setOcupado(true); setError("");
    try { const r = await post<{ expediente: ExpInterno }>(`${BASE}/expedientes/${exp.id}/${modo}`, { texto, documentos: docs }); setTexto(""); setDocs([]); setClave(k => k + 1); onHecho(r.expediente); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo enviar."); }
    finally { setOcupado(false); }
  }}>
    <div className="rg-tabs" role="group" aria-label="Tipo de anotación" style={{ margin: 0 }}>
      <button type="button" className="rg-tab" aria-pressed={modo === "mensaje"} disabled={cerrado} onClick={() => setModo("mensaje")}><MessageSquare size={14} /> Mensaje al interesado</button>
      <button type="button" className="rg-tab" aria-pressed={modo === "nota"} onClick={() => setModo("nota")}><StickyNote size={14} /> Nota interna</button>
    </div>
    <textarea aria-label={modo === "nota" ? "Nota interna" : "Mensaje al interesado"} value={texto} maxLength={4000} minLength={2} required onChange={e => setTexto(e.target.value)}
      placeholder={modo === "nota" ? "Solo la ven los tramitadores." : "Le llega al interesado por la Carpeta y al canal del expediente. No es un documento firmado."} style={{ minHeight: 90 }} />
    <Adjuntos key={clave} base={BASE} limites={yo.limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} />
    {error && <p className="rg-msg mal">{error}</p>}
    <div><button className="rg-btn" disabled={ocupado || subiendo}><Send size={15} /> {modo === "nota" ? "Guardar nota" : "Enviar mensaje"}</button></div>
  </form>;
}

function DetalleTram({ id, yo, procs, firmas, onVolver, onCambio, irFirmas, verCivil }: {
  id: number; yo: Yo; procs: Procedimiento[]; firmas: Firma[]; onVolver: () => void; onCambio: () => void; irFirmas: () => void; verCivil: (id: string) => void;
}) {
  const [exp, setExp] = useState<ExpInterno | null>(null);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<TipoDoc | null>(null);
  const [dialogo, setDialogo] = useState<null | "derivar" | "devolver" | "rechazar" | "resolver" | "archivar" | "reabrir" | "borrarCanal">(null);
  const cargar = useCallback(() => api<{ expediente: ExpInterno }>(`${BASE}/expedientes/${id}`).then(r => { setExp(r.expediente); setError(""); }).catch(e => setError(e.message)), [id]);
  useEffect(() => { void cargar(); }, [cargar]);
  const actualizar = (e: ExpInterno) => { setExp(prev => ({ ...e, puedo_actuar: e.puedo_actuar ?? prev?.puedo_actuar ?? true })); onCambio(); void cargar(); };
  const [canalMsg, setCanalMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [errorBorrar, setErrorBorrar] = useState("");
  async function accion(ruta: string, body: object = {}) {
    const r = await post<{ expediente: ExpInterno; canal?: { estado: string; error?: string } }>(`${BASE}/expedientes/${id}/${ruta}`, body);
    setDialogo(null); actualizar(r.expediente);
    setCanalMsg(r.canal?.error ? { ok: false, t: `Discord no ha aplicado el cambio en el canal: ${r.canal.error}. Se reintentará; también puedes comprobarlo ahora.` } : null);
  }
  async function comprobarCanal() {
    setComprobando(true); setCanalMsg(null);
    try {
      const r = await post<{ expediente: ExpInterno; canal: { estado: string; error?: string } }>(`${BASE}/expedientes/${id}/canal`);
      setExp(prev => ({ ...r.expediente, puedo_actuar: r.expediente.puedo_actuar ?? prev?.puedo_actuar ?? true }));
      setCanalMsg(r.canal.error ? { ok: false, t: `Sigue sin aplicarse: ${r.canal.error}` } : { ok: true, t: ({ abierto: "Comprobado: el canal está abierto.", cerrado: "Comprobado: el canal está cerrado (solo lectura).", borrado: "Comprobado: el canal está borrado.", sin_canal: "Este expediente no tiene canal." } as Record<string, string>)[r.canal.estado] || "Comprobado." });
    } catch (e) { setCanalMsg({ ok: false, t: e instanceof Error ? e.message : "Error" }); }
    finally { setComprobando(false); }
  }
  if (error) return <div className="rg-card"><button type="button" className="rg-volver" onClick={onVolver}><ChevronLeft size={15} /> Bandeja</button><p className="rg-msg mal">{error}</p></div>;
  if (!exp) return <div className="rg-card rg-vacio">Cargando expediente…</div>;
  const proc = procs.find(p => p.codigo === exp.procedimiento);
  const abierto = ABIERTOS.includes(exp.estado);
  const puedo = exp.puedo_actuar;
  const mio = exp.asignado?.id === yo.id;
  return <div className="tr-detalle">
    <div className="rg-card">
      <button type="button" className="rg-volver tr-solo-movil" onClick={onVolver}><ChevronLeft size={15} /> Bandeja</button>
      <p className="rg-eyebrow">{proc ? `${proc.emoji} ${proc.codigo} · ${proc.nombre}` : "Expediente anterior al Registro"}</p>
      <h2 style={{ fontSize: "clamp(20px,3.6vw,26px)", margin: "6px 0", fontFamily: "ui-monospace,Menlo,monospace" }}>{exp.numero}</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <EstadoChip estado={exp.estado} texto={exp.estado_texto} />
        {exp.en_administracion && <span className="rg-chip rg-chip-adm">Derivado a Administración</span>}
        {exp.asignado ? <span className="rg-chip">{mio ? "Lo llevas tú" : `Lo lleva ${exp.asignado.nombre || exp.asignado.id}`}</span> : <span className="rg-chip">Sin asignar</span>}
        {exp.estado === "requerido" && <span className="rg-chip rg-e-requerido">{plazoRestante(exp.plazo_hasta)}</span>}
      </div>
      {exp.derivacion && <div className="rg-aviso adm"><ArrowRightLeft size={18} style={{ flex: "none" }} /><span><b>Derivado por {exp.derivacion.nombre || exp.derivacion.por}</b> el {fechaHora(exp.derivacion.at)}: {exp.derivacion.motivo}{!puedo && <><br />Solo un administrador puede actuar ahora.</>}</span></div>}
      <dl className="rg-dl">
        <dt>Interesado</dt><dd>{exp.ciudadano.nombre || "—"}{exp.ciudadano.dpi ? ` · DPI ${exp.ciudadano.dpi}` : ""}<br /><small className="rg-muted">@{exp.ciudadano.usuario || "?"} · {exp.ciudadano.id}{exp.ciudadano.region ? ` · ${exp.ciudadano.region}` : ""}</small><br /><button type="button" className="rg-volver" style={{ display: "inline-flex", margin: "4px 0 0" }} onClick={() => verCivil(exp.ciudadano.id)}><ScrollText size={13} /> Ver su Registro Civil</button></dd>
        <dt>Presentado</dt><dd>{fechaHora(exp.created_at)}{exp.registrado_por && <><br /><small className="rg-muted">Registrado de oficio por {exp.registrado_por.nombre || exp.registrado_por.id}</small></>}</dd>
        <dt>Asunto</dt><dd>{exp.asunto}</dd>
        {Object.entries(exp.datos).map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{proc?.campos.find(c => c.clave === k)?.etiqueta || k}</dt><dd>{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer noopener">{v}</a> : v}</dd></div>)}
        <dt>Expone</dt><dd>{exp.expone || "—"}</dd>
        {exp.solicita && <><dt>Solicita</dt><dd>{exp.solicita}</dd></>}
      </dl>
      <div className="rg-acciones">
        {exp.canal_id && <a className="rg-btn rg-btn-ghost rg-btn-sm" href={`https://discord.com/channels/${GUILD}/${exp.canal_id}`} target="_blank" rel="noreferrer"><Hash size={14} /> Canal en Discord</a>}
        {exp.justificante_csv && <a className="rg-btn rg-btn-ghost rg-btn-sm" href={`${BASE}/expedientes/${exp.id}/justificante`} target="_blank" rel="noreferrer"><FileText size={14} /> Justificante</a>}
        {(exp.canal_id || exp.canal_estado === "pendiente") && <button type="button" className="rg-btn rg-btn-ghost rg-btn-sm" disabled={comprobando} onClick={() => void comprobarCanal()}><RefreshCw size={14} /> {comprobando ? "Comprobando…" : "Comprobar canal"}</button>}
      </div>
      {exp.canal_estado === "cerrado" && <p className="rg-muted" style={{ margin: "8px 0 0", display: "flex", gap: 6, alignItems: "center" }}><Lock size={13} style={{ flex: "none" }} /> Canal cerrado: se puede leer, pero nadie puede escribir.</p>}
      {exp.canal_estado === "borrado" && <p className="rg-muted" style={{ margin: "8px 0 0", display: "flex", gap: 6, alignItems: "center" }}><Lock size={13} style={{ flex: "none" }} /> {exp.estado === "archivado" ? "Canal de Discord borrado al archivar el expediente." : "Canal de Discord borrado (la historia sigue aquí)."}</p>}
      {exp.canal_estado === "pendiente" && <p className="rg-aviso"><Hash size={16} style={{ flex: "none" }} /><span>El canal de Discord está pendiente de {exp.estado === "archivado" ? "borrar" : ABIERTOS.includes(exp.estado) ? "reabrir" : "cerrar"}: Discord no lo ha aplicado todavía. Se reintenta solo; pulsa «Comprobar canal» para hacerlo ahora.</span></p>}
      {canalMsg && <p className={`rg-msg ${canalMsg.ok ? "ok" : "mal"}`}>{canalMsg.t}</p>}
    </div>

    {puedo && <div className="rg-card">
      <h2>Actuar</h2>
      <div className="rg-acciones">
        {abierto && !mio && <button className="rg-btn rg-btn-sm" onClick={() => void accion("asignar").catch(e => alert(e.message))}><UserCheck size={14} /> Asignármelo</button>}
        {abierto && exp.asignado && (mio || yo.rol === "admin") && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => void accion("asignar", { soltar: true }).catch(e => alert(e.message))}><UserMinus size={14} /> Soltar</button>}
        {abierto && <>
          <button className="rg-btn rg-btn-sm rg-btn-warn" onClick={() => (firmas.length ? setEditor("requerimiento") : irFirmas())}><KeyRound size={14} /> Requerir subsanación</button>
          <button className="rg-btn rg-btn-sm" onClick={() => (firmas.length ? setEditor("notificacion") : irFirmas())}><Mail size={14} /> Notificar</button>
          <button className="rg-btn rg-btn-sm rg-btn-ok" onClick={() => (firmas.length ? setEditor("resolucion") : irFirmas())}><Gavel size={14} /> Resolución firmada</button>
        </>}
      </div>
      {abierto && <div className="rg-acciones">
        <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("resolver")}>Marcar resuelto (sin firma)</button>
        <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("rechazar")}>Desestimar</button>
        {!exp.en_administracion && yo.rol !== "admin" && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("derivar")}><ArrowRightLeft size={14} /> Derivar a Administración</button>}
      </div>}
      <div className="rg-acciones">
        {exp.en_administracion && yo.rol === "admin" && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("devolver")}><Undo2 size={14} /> Devolver a tramitación ordinaria</button>}
        {["resuelto", "rechazado"].includes(exp.estado) && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("reabrir")}><RotateCcw size={14} /> Reabrir</button>}
        {["resuelto", "rechazado", "cancelado"].includes(exp.estado) && exp.canal_id && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("borrarCanal")}><Trash2 size={14} /> Borrar canal de Discord</button>}
        {exp.estado !== "archivado" && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("archivar")}><Archive size={14} /> Archivar</button>}
      </div>
      {!firmas.length && abierto && <p className="rg-muted">Para notificar, requerir o resolver con firma necesitas una firma electrónica. <button className="rg-volver" style={{ display: "inline", margin: 0 }} onClick={irFirmas}>Crear mi firma en el Portafirmas</button></p>}
      <h3>Anotar</h3>
      <Redactor exp={exp} yo={yo} onHecho={actualizar} />
    </div>}

    <div className="rg-card">
      <h2>Historia del expediente</h2>
      <div style={{ marginTop: 12 }}><Historia acts={exp.actuaciones} base={BASE} pdfBase={`${BASE}/notificaciones`} interno /></div>
    </div>

    {editor && <EditorFirmado yo={yo} exp={exp} tipoInicial={editor} firmas={firmas} onCerrar={() => setEditor(null)} onHecho={() => { setEditor(null); onCambio(); void cargar(); }} />}
    {dialogo === "derivar" && <Dialogo titulo="Derivar a Administración" texto="Úsalo si este expediente no es de tu competencia. Pasará a la Administración y solo un administrador podrá actuar en él." etiqueta="Motivo" obligatorio boton="Derivar" onCerrar={() => setDialogo(null)} onOk={t => accion("derivar", { motivo: t })} />}
    {dialogo === "devolver" && <Dialogo titulo="Devolver a tramitación ordinaria" texto="Staff y funcionarios podrán volver a actuar." etiqueta="Indicaciones" boton="Devolver" onCerrar={() => setDialogo(null)} onOk={t => accion("devolver", { texto: t })} />}
    {dialogo === "rechazar" && <Dialogo titulo="Desestimar" texto="Se cierra el expediente y se avisa al interesado con el motivo. Para una resolución con valor de documento, usa «Resolución firmada»." etiqueta="Motivo para el interesado" obligatorio boton="Desestimar" peligro onCerrar={() => setDialogo(null)} onOk={t => accion("estado", { estado: "rechazado", texto: t })} />}
    {dialogo === "resolver" && <Dialogo titulo="Marcar como resuelto" texto="Se cierra el expediente y se avisa al interesado." etiqueta="Respuesta para el interesado" boton="Resolver" onCerrar={() => setDialogo(null)} onOk={t => accion("estado", { estado: "resuelto", texto: t })} />}
    {dialogo === "reabrir" && <Dialogo titulo="Reabrir el expediente" texto="Vuelve a estar en tramitación y el interesado podrá escribir otra vez en su canal." etiqueta="Motivo" boton="Reabrir" onCerrar={() => setDialogo(null)} onOk={t => accion("estado", { estado: "en_revision", texto: t })} />}
    {dialogo === "borrarCanal" && <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="tr-bc-t" onClick={e => { if (e.target === e.currentTarget) setDialogo(null); }}>
      <form className="rg-modal rg-form" onSubmit={async e => { e.preventDefault(); setBorrando(true); setErrorBorrar(""); try { await accion("canal/borrar"); setCanalMsg({ ok: true, t: "Canal de Discord borrado." }); } catch (err) { setErrorBorrar(err instanceof Error ? err.message : "Error"); } finally { setBorrando(false); } }}>
        <h2 id="tr-bc-t">Borrar el canal de Discord</h2>
        <p className="rg-muted" style={{ margin: 0 }}>Se borra el canal <b>#{exp.numero.toLowerCase().replace(/[^a-z0-9]+/g, "-")}</b> con todos sus mensajes. No se puede deshacer. El expediente y su historia siguen en la sede; si se reabre, ya no tendrá canal.</p>
        {errorBorrar && <p className="rg-msg mal">{errorBorrar}</p>}
        <div className="rg-acciones"><button className="rg-btn rg-btn-danger" disabled={borrando}><Trash2 size={15} /> {borrando ? "Borrando…" : "Borrar canal"}</button><button type="button" className="rg-btn rg-btn-ghost" onClick={() => setDialogo(null)}>Cancelar</button></div>
      </form>
    </div>}
    {dialogo === "archivar" && <Dialogo titulo="Archivar" texto="El expediente se cierra definitivamente y se borra su canal de Discord (la historia queda en la sede)." etiqueta="Motivo" boton="Archivar" peligro onCerrar={() => setDialogo(null)} onOk={t => accion("estado", { estado: "archivado", texto: t })} />}
  </div>;
}

export default function Tramitacion() {
  const [yo, setYo] = useState<Yo | null>(null);
  const [error, setError] = useState<{ t: string; s?: number } | null>(null);
  const [procs, setProcs] = useState<Procedimiento[]>([]);
  const [estado, setEstado] = useState("abiertos");
  const [vista, setVista] = useState("todos");
  const [proc, setProc] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Resumen[] | null>(null);
  const [cont, setCont] = useState<Contadores | null>(null);
  const [sel, setSel] = useState<number | null>(() => { const n = Number(new URLSearchParams(window.location.search).get("exp")); return Number.isSafeInteger(n) && n > 0 ? n : null; });
  const { firmas, maximo } = useFirmas();
  const [seccion, setSeccion] = useState<"bandeja" | "nuevo" | "procedimientos" | "civil">("bandeja");
  const [civilDe, setCivilDe] = useState<string | null>(null);
  const cargarProcs = useCallback(() => api<{ procedimientos: Procedimiento[] }>(`${BASE}/procedimientos`).then(r => setProcs(r.procedimientos)).catch(() => {}), []);

  useEffect(() => {
    api<Yo>(`${BASE}/yo`).then(setYo).catch((e: Error & { status?: number }) => setError({ t: e.message, s: e.status }));
    void cargarProcs();
  }, [cargarProcs]);
  const cargar = useCallback(() => {
    const p = new URLSearchParams({ estado, vista, ...(proc ? { procedimiento: proc } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
    return api<{ expedientes: Resumen[]; contadores: Contadores }>(`${BASE}/bandeja?${p}`).then(r => { setLista(r.expedientes); setCont(r.contadores); }).catch(() => setLista([]));
  }, [estado, vista, proc, q]);
  useEffect(() => { if (!yo) return; const t = setTimeout(() => void cargar(), q ? 300 : 0); return () => clearTimeout(t); }, [yo, cargar, q]);
  useEffect(() => { window.history.replaceState(null, "", sel ? `/tramitacion?exp=${sel}` : "/tramitacion"); }, [sel]);

  return <div className="rg-page">
    <style>{estilosRegistro + estilosTram + estilosGestion + estilosCivil}</style>
    <Header />
    <main className="rg-main" style={{ maxWidth: 1320 }}>
      <div className="rg-hero">
        <div>
          <p className="rg-eyebrow"><Landmark size={14} /> Estado Paniense · Administración</p>
          <h1>Sede de Tramitación</h1>
          <p className="rg-sub">Expedientes del Registro General. {yo ? <>Entras como <b>{yo.rol_nombre}</b>{yo.usuario ? ` (@${yo.usuario})` : ""}.</> : null}</p>
        </div>
      </div>
      {error ? <div className="rg-card" style={{ maxWidth: 620 }}>
        <h2 style={{ fontSize: 22 }}>{error.s === 401 ? "Inicia sesión" : error.s === 403 ? "Acceso restringido" : "No se pudo abrir la Sede"}</h2>
        <p className="rg-muted">{error.t}</p>
        <div className="rg-acciones">
          {error.s === 401 ? <a className="rg-btn" href="/auth/discord?next=/tramitacion"><LogIn size={15} /> Entrar con Discord</a>
            : error.s === 403 ? <a className="rg-btn" href="/registro">Ir al Registro General</a>
            : <button className="rg-btn" onClick={() => window.location.reload()}><RefreshCw size={15} /> Reintentar</button>}
        </div>
      </div> : !yo ? <div className="rg-card rg-vacio">Comprobando tu rol en Discord…</div> : <>
        <div className="rg-tabs" role="tablist">
          <button className="rg-tab" role="tab" aria-pressed={seccion === "bandeja"} onClick={() => setSeccion("bandeja")}><Inbox size={14} /> Bandeja {cont && <span className="rg-badge">{cont.abiertos}</span>}</button>
          <button className="rg-tab" role="tab" aria-pressed={seccion === "nuevo"} onClick={() => setSeccion("nuevo")}><FilePlus2 size={14} /> Nuevo registro</button>
          <button className="rg-tab" role="tab" aria-pressed={seccion === "civil"} onClick={() => { setCivilDe(null); setSeccion("civil"); }}><ScrollText size={14} /> Registro Civil</button>
          {yo.gestion && <button className="rg-tab" role="tab" aria-pressed={seccion === "procedimientos"} onClick={() => setSeccion("procedimientos")}><ListChecks size={14} /> Tipos de expediente</button>}
          <a className="rg-tab" href="/portafirmas" style={{ textDecoration: "none" }}><KeyRound size={14} /> Portafirmas <span className="rg-badge">{firmas.length}/{maximo}</span></a>
        </div>
        {seccion === "nuevo" ? <NuevoRegistro yo={yo} procs={procs} onHecho={id => { setSeccion("bandeja"); setSel(id); void cargar(); }} />
          : seccion === "civil" ? <RegistroCivil key={civilDe || ""} inicial={civilDe} />
          : seccion === "procedimientos" && yo.gestion ? <Procedimientos onCambio={() => void cargarProcs()} />
          : <div className={`tr-layout${sel ? " con-detalle" : ""}`}>
            <aside className="rg-card tr-bandeja">
              <div className="tr-filtros">
                <label className="tr-buscar"><Search size={15} aria-hidden="true" /><input placeholder="Número, asunto o usuario" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar" /></label>
                <div className="rg-fila" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <select className="tr-sel" value={estado} onChange={e => setEstado(e.target.value)} aria-label="Estado">
                    <option value="abiertos">Abiertos</option><option value="recibido">Recibidos</option><option value="en_revision">En tramitación</option><option value="requerido">Pendientes de subsanar</option>
                    <option value="cerrados">Cerrados</option><option value="resuelto">Resueltos</option><option value="rechazado">Desestimados</option><option value="cancelado">Desistidos</option><option value="archivado">Archivados</option><option value="todos">Todos</option>
                  </select>
                  <select className="tr-sel" value={proc} onChange={e => setProc(e.target.value)} aria-label="Procedimiento">
                    <option value="">Todos los procedimientos</option>{procs.map(p => <option key={p.codigo} value={p.codigo}>{p.codigo} · {p.nombre}</option>)}
                  </select>
                </div>
                <div className="tr-vistas">
                  {([["todos", "Todos"], ["sin_asignar", "Sin asignar"], ["mios", "Míos"], ["derivados", "Derivados"]] as const).map(([v, t]) =>
                    <button key={v} className="rg-tab" aria-pressed={vista === v} onClick={() => setVista(v)}>{t}{cont && v !== "todos" && <span className="rg-badge">{cont[v]}</span>}</button>)}
                </div>
              </div>
              {!lista ? <p className="rg-vacio">Cargando…</p> : lista.length === 0 ? <p className="rg-vacio">No hay expedientes con estos filtros.</p> : <ul className="rg-lista">
                {lista.map(e => <li key={e.id}><button type="button" className="rg-item" aria-current={sel === e.id} onClick={() => setSel(e.id)}>
                  <span className="rg-item-emoji" aria-hidden="true">{e.emoji || "📄"}</span>
                  <span className="rg-item-num">{e.numero}</span>
                  <EstadoChip estado={e.estado} texto={e.estado_texto} />
                  <span className="rg-item-asunto">{e.asunto}</span>
                  <span className="rg-item-meta"><span>@{e.usuario || e.discord_id}</span><span>{fecha(e.ultima_actividad_at)}</span>
                    {e.asignado && <span>→ {e.asignado.id === yo.id ? "tú" : e.asignado.nombre}</span>}
                    {e.en_administracion && <b style={{ color: "var(--tm-accent-text, #3d2a5c)" }}>Administración</b>}
                    {e.estado === "requerido" && <b style={{ color: "var(--rg-warn, #8a5a00)" }}>{plazoRestante(e.plazo_hasta)}</b>}</span>
                </button></li>)}
              </ul>}
            </aside>
            <section className="tr-panel">
              {sel ? <DetalleTram key={sel} id={sel} yo={yo} procs={procs} firmas={firmas} onVolver={() => setSel(null)} onCambio={() => void cargar()} irFirmas={() => { window.location.href = "/portafirmas"; }} verCivil={c => { setCivilDe(c); setSeccion("civil"); window.scrollTo({ top: 0 }); }} />
                : <div className="rg-card rg-vacio tr-solo-escritorio">Elige un expediente de la bandeja.</div>}
            </section>
          </div>}
      </>}
    </main>
    <Footer />
  </div>;
}

const estilosTram = `
.tr-layout{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.tr-layout.con-detalle .tr-bandeja{display:none}
.tr-layout:not(.con-detalle) .tr-panel{display:none}
.tr-solo-escritorio{display:none}
@media(min-width:1000px){
  .tr-layout{grid-template-columns:minmax(330px,420px) minmax(0,1fr);align-items:start}
  .tr-layout.con-detalle .tr-bandeja,.tr-layout:not(.con-detalle) .tr-panel{display:block}
  .tr-bandeja{position:sticky;top:96px;max-height:calc(100dvh - 110px);overflow:auto}
  .tr-solo-movil{display:none}.tr-solo-escritorio{display:block}
}
.tr-detalle{display:grid;gap:16px}
.tr-filtros{display:grid;gap:8px;margin-bottom:12px}
.tr-buscar{display:flex;align-items:center;gap:8px;padding:0 12px;border-radius:12px;border:1px solid rgba(131,102,147,.3);background:#fff;color:#86728d}
.tr-buscar input{border:0;outline:0;font:inherit;font-size:15px;padding:10px 0;flex:1;min-width:0;background:none;color:#2c1d34}
.tr-sel{font:inherit;font-size:13px;padding:9px 10px;border-radius:12px;border:1px solid rgba(131,102,147,.3);background:#fff;color:#2c1d34;min-width:0;width:100%}
.tr-vistas{display:flex;gap:5px;flex-wrap:wrap}.tr-vistas .rg-tab{padding:7px 11px;font-size:12px}
.tr-firma,.tr-env{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;border-radius:16px;border:1px solid rgba(132,103,149,.16);background:rgba(255,255,255,.75)}
.tr-firma div,.tr-env>div:first-child{display:grid;gap:3px;min-width:0;flex:1 1 240px}
.tr-firma span{font-size:13px;color:#5b4466}.tr-firma code{font-size:11px;color:#86728d;overflow-wrap:anywhere}
.tr-firma small,.tr-env small{font-size:12px;color:#7a6782;overflow-wrap:anywhere}
.rg-grid-2{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.rg-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}}
`;
