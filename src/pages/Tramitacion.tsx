// Sede de Tramitación: bandeja de expedientes del Registro General para staff,
// funcionarios y administración. Asignación, notas, mensajes, derivación a
// administración y documentos firmados (notificación, requerimiento, resolución).
import { useCallback, useEffect, useState } from "react";
import {
  Archive, ArrowRightLeft, ChevronLeft, Eye, FileText, Gavel, Hash, Inbox, KeyRound, Landmark, LogIn, Mail,
  MessageSquare, PenLine, RefreshCw, RotateCcw, Search, Send, ShieldCheck, Stamp, StickyNote, Trash2, Undo2, UserCheck, UserMinus,
} from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import {
  Adjuntos, api, EstadoChip, estilosRegistro, fecha, fechaHora, Historia, plazoRestante, post,
  type Expediente, type Limites, type Procedimiento, type Resumen,
} from "./registro/comun";

const BASE = "/api/tramitacion";
const GUILD = "1559527103420965016";
type Yo = { id: string; rol: "admin" | "staff" | "funcionario"; rol_nombre: string; usuario: string | null; limites: Limites };
type Firma = { id: number; nombre: string; cargo: string; huella: string; creada_at: string; bloqueada_hasta: string | null };
type ExpInterno = Expediente & {
  discord_id: string; canal_id: string | null; puedo_actuar: boolean;
  ciudadano: { id: string; usuario: string | null; nombre?: string; dpi?: string; region?: string | null };
  asignado: { id: string; nombre: string | null; desde: string } | null;
  derivacion: { por: string; nombre: string | null; motivo: string; at: string } | null;
};
type Contadores = Record<"abiertos" | "recibido" | "requerido" | "mios" | "sin_asignar" | "derivados", number>;
type NotiEnviada = { id: number; csv: string; tipo: string; discord_id: string; expediente: string | null; titulo: string; destinatario: { nombre: string }; emitida_at: string; abierta_at: string | null; dm_estado: string; firmante: { nombre: string; cargo: string } | null };
const ABIERTOS = ["recibido", "en_revision", "requerido"];
const TIPOS_DOC = { notificacion: "Notificación", requerimiento: "Requerimiento", resolucion: "Resolución" } as const;
type TipoDoc = keyof typeof TIPOS_DOC;

function useFirmas() {
  const [firmas, setFirmas] = useState<Firma[]>([]);
  const [disponible, setDisponible] = useState(true);
  const [maximo, setMaximo] = useState(1);
  const [presidente, setPresidente] = useState(false);
  const cargar = useCallback(() => api<{ firmas: Firma[]; disponible: boolean; maximo: number; presidente: boolean }>(`${BASE}/firma`)
    .then(r => { setFirmas(r.firmas); setDisponible(r.disponible); setMaximo(r.maximo); setPresidente(r.presidente); }).catch(() => {}), []);
  useEffect(() => { void cargar(); }, [cargar]);
  return { firmas, disponible, maximo, presidente, cargar };
}

/** Editor de documento firmado (con o sin expediente). */
function EditorFirmado({ yo, exp, tipoInicial, firmas, onCerrar, onHecho }: {
  yo: Yo; exp: ExpInterno | null; tipoInicial: TipoDoc; firmas: Firma[]; onCerrar: () => void; onHecho: () => void;
}) {
  const [tipo, setTipo] = useState<TipoDoc>(tipoInicial);
  const [discordId, setDiscordId] = useState("");
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [plazo, setPlazo] = useState(10);
  const [estado, setEstado] = useState(tipoInicial === "resolucion" ? "resuelto" : "");
  const [firmaId, setFirmaId] = useState<number | "">(firmas[0]?.id ?? "");
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [dm, setDm] = useState(true);
  const [pin, setPin] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const datos = () => ({
    tipo, titulo, cuerpo, documentos: docs, firma_id: firmaId || undefined, enviar_dm: dm,
    ...(exp ? { tramite_id: exp.id } : { discord_id: discordId.trim() }),
    ...(tipo === "requerimiento" ? { plazo_dias: plazo } : {}),
    ...(exp && tipo !== "requerimiento" && estado ? { estado_tramite: estado } : {}),
  });
  async function vistaPrevia() {
    setError("");
    const ventana = window.open("", "_blank");
    try {
      const r = await fetch(`${BASE}/notificaciones/vista-previa`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos()) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Error ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      if (ventana) ventana.location.href = url; else window.open(url, "_blank");
    } catch (e) { ventana?.close(); setError(e instanceof Error ? e.message : "No se pudo generar."); }
  }
  async function firmar(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setError("");
    try { await post(`${BASE}/notificaciones`, { ...datos(), pin }); onHecho(); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo firmar."); setPin(""); }
    finally { setOcupado(false); }
  }
  return <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="tr-ed-t">
    <form className="rg-modal rg-form" onSubmit={firmar} style={{ width: "min(680px,100%)" }}>
      <h2 id="tr-ed-t"><PenLine size={17} style={{ verticalAlign: -3 }} /> Documento firmado {exp ? `· ${exp.numero}` : ""}</h2>
      <p className="rg-muted" style={{ margin: 0 }}>Se firma con tu firma electrónica, se genera el PDF con CSV y QR, y llega al ciudadano por la Carpeta{exp?.canal_id ? ", el canal del expediente" : ""} y, si quieres, por MD.</p>
      <div className="rg-tabs" role="group" aria-label="Tipo de documento" style={{ margin: 0 }}>
        {(Object.keys(TIPOS_DOC) as TipoDoc[]).filter(t => exp || t === "notificacion").map(t => <button key={t} type="button" className="rg-tab" aria-pressed={tipo === t}
          onClick={() => { setTipo(t); setEstado(t === "resolucion" ? "resuelto" : ""); }}>{TIPOS_DOC[t]}</button>)}
      </div>
      {!exp && <label>ID de Discord del ciudadano<input value={discordId} inputMode="numeric" pattern="\d{15,22}" required onChange={e => setDiscordId(e.target.value)} /></label>}
      <label>Asunto<input value={titulo} maxLength={140} minLength={3} required onChange={e => setTitulo(e.target.value)} /></label>
      <label>Texto<textarea value={cuerpo} maxLength={8000} minLength={10} required style={{ minHeight: 160 }} onChange={e => setCuerpo(e.target.value)}
        placeholder={tipo === "requerimiento" ? "Indica qué falta o qué hay que corregir y qué documentos debe aportar." : tipo === "resolucion" ? "Antecedentes, fundamentos y lo que se resuelve." : ""} /></label>
      <div className="rg-fila">
        {tipo === "requerimiento" && <label>Plazo (días naturales)<input type="number" min={1} max={60} value={plazo} onChange={e => setPlazo(Number(e.target.value))} /></label>}
        {exp && tipo === "resolucion" && <label>Sentido<select value={estado} onChange={e => setEstado(e.target.value)}><option value="resuelto">Estimar (resuelto)</option><option value="rechazado">Desestimar</option></select></label>}
        {exp && tipo === "notificacion" && <label>Estado del expediente<select value={estado} onChange={e => setEstado(e.target.value)}>
          <option value="">No cambiar</option><option value="en_revision">En tramitación</option><option value="resuelto">Resuelto</option><option value="rechazado">Desestimado</option></select></label>}
        <label>Firma<select value={firmaId} required onChange={e => setFirmaId(Number(e.target.value))}>
          {firmas.map(f => <option key={f.id} value={f.id}>{f.nombre} · {f.cargo}</option>)}</select></label>
      </div>
      <div><p style={{ fontSize: 13, fontWeight: 700, color: "#4b3554", margin: "0 0 6px" }}>Adjuntos <small style={{ fontWeight: 500, color: "#86728d" }}>(su huella SHA-256 queda dentro de lo firmado)</small></p>
        <Adjuntos base={BASE} limites={yo.limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} /></div>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 600 }}><input type="checkbox" checked={dm} onChange={e => setDm(e.target.checked)} style={{ width: 18, height: 18 }} /> Enviar también por MD de Discord</label>
      <label>PIN de la firma<input type="password" autoComplete="off" value={pin} minLength={6} maxLength={32} required onChange={e => setPin(e.target.value)} /></label>
      {error && <p className="rg-msg mal">{error}</p>}
      <div className="rg-acciones">
        <button className="rg-btn" disabled={ocupado || subiendo || !firmas.length}><Stamp size={15} /> {ocupado ? "Firmando…" : `Firmar y enviar ${TIPOS_DOC[tipo].toLowerCase()}`}</button>
        <button type="button" className="rg-btn rg-btn-ghost" onClick={() => void vistaPrevia()} disabled={subiendo}><Eye size={15} /> Vista previa</button>
        <button type="button" className="rg-btn rg-btn-ghost" onClick={onCerrar}>Cancelar</button>
      </div>
    </form>
  </div>;
}

/** Pequeño diálogo con un texto (motivo de derivación, desestimación…). */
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

function DetalleTram({ id, yo, procs, firmas, onVolver, onCambio, irFirmas }: {
  id: number; yo: Yo; procs: Procedimiento[]; firmas: Firma[]; onVolver: () => void; onCambio: () => void; irFirmas: () => void;
}) {
  const [exp, setExp] = useState<ExpInterno | null>(null);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<TipoDoc | null>(null);
  const [dialogo, setDialogo] = useState<null | "derivar" | "devolver" | "rechazar" | "resolver" | "archivar" | "reabrir">(null);
  const cargar = useCallback(() => api<{ expediente: ExpInterno }>(`${BASE}/expedientes/${id}`).then(r => { setExp(r.expediente); setError(""); }).catch(e => setError(e.message)), [id]);
  useEffect(() => { void cargar(); }, [cargar]);
  const actualizar = (e: ExpInterno) => { setExp(prev => ({ ...e, puedo_actuar: e.puedo_actuar ?? prev?.puedo_actuar ?? true })); onCambio(); void cargar(); };
  async function accion(ruta: string, body: object = {}) {
    const r = await post<{ expediente: ExpInterno }>(`${BASE}/expedientes/${id}/${ruta}`, body);
    setDialogo(null); actualizar(r.expediente);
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
        <dt>Interesado</dt><dd>{exp.ciudadano.nombre || "—"}{exp.ciudadano.dpi ? ` · DPI ${exp.ciudadano.dpi}` : ""}<br /><small className="rg-muted">@{exp.ciudadano.usuario || "?"} · {exp.ciudadano.id}{exp.ciudadano.region ? ` · ${exp.ciudadano.region}` : ""}</small></dd>
        <dt>Presentado</dt><dd>{fechaHora(exp.created_at)}</dd>
        <dt>Asunto</dt><dd>{exp.asunto}</dd>
        {Object.entries(exp.datos).map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{proc?.campos.find(c => c.clave === k)?.etiqueta || k}</dt><dd>{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer noopener">{v}</a> : v}</dd></div>)}
        <dt>Expone</dt><dd>{exp.expone || "—"}</dd>
        {exp.solicita && <><dt>Solicita</dt><dd>{exp.solicita}</dd></>}
      </dl>
      <div className="rg-acciones">
        {exp.canal_id && <a className="rg-btn rg-btn-ghost rg-btn-sm" href={`https://discord.com/channels/${GUILD}/${exp.canal_id}`} target="_blank" rel="noreferrer"><Hash size={14} /> Canal en Discord</a>}
        {exp.justificante_csv && <a className="rg-btn rg-btn-ghost rg-btn-sm" href={`${BASE}/expedientes/${exp.id}/justificante`} target="_blank" rel="noreferrer"><FileText size={14} /> Justificante</a>}
      </div>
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
        {exp.estado !== "archivado" && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setDialogo("archivar")}><Archive size={14} /> Archivar</button>}
      </div>
      {!firmas.length && abierto && <p className="rg-muted">Para notificar, requerir o resolver con firma necesitas una firma electrónica. <button className="rg-volver" style={{ display: "inline", margin: 0 }} onClick={irFirmas}>Crear mi firma</button></p>}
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
    {dialogo === "archivar" && <Dialogo titulo="Archivar" texto="El expediente se cierra definitivamente y se borra su canal de Discord (la historia queda en la sede)." etiqueta="Motivo" boton="Archivar" peligro onCerrar={() => setDialogo(null)} onOk={t => accion("estado", { estado: "archivado", texto: t })} />}
  </div>;
}

function Firmas({ firmas, disponible, maximo, presidente, cargar }: { firmas: Firma[]; disponible: boolean; maximo: number; presidente: boolean; cargar: () => Promise<void> }) {
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return <div className="rg-grid-2">
    <div className="rg-card">
      <h2><ShieldCheck size={17} style={{ verticalAlign: -3 }} /> Mis firmas electrónicas</h2>
      <p className="rg-muted">{maximo === 1
        ? "Como funcionario puedes tener una firma electrónica activa."
        : `Puedes tener hasta ${maximo} firmas activas, cada una con su cargo (por ejemplo «Funcionaria del Registro» y «Ministra de Interior»). Al firmar eliges cuál usar.`} Revocar una firma no invalida lo ya firmado.{!presidente && " El cargo de Presidente está reservado a Panini."}</p>
      {!disponible && <p className="rg-msg mal">La firma electrónica no está disponible: falta FIRMA_SECRETO en el servidor.</p>}
      {firmas.length === 0 ? <p className="rg-vacio">Aún no tienes ninguna firma.</p> : <ul className="rg-lista" style={{ marginTop: 12 }}>
        {firmas.map(f => <li key={f.id} className="tr-firma">
          <div><strong>{f.nombre}</strong><span>{f.cargo}</span><code>{f.huella.slice(0, 32)}…</code><small>Creada el {fecha(f.creada_at)}{f.bloqueada_hasta && new Date(f.bloqueada_hasta) > new Date() ? " · bloqueada por intentos fallidos" : ""}</small></div>
          <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={async () => {
            if (!confirm(`¿Revocar la firma «${f.cargo}»? Lo ya firmado seguirá siendo válido.`)) return;
            try { await post(`${BASE}/firma/${f.id}/revocar`); setMsg({ ok: true, t: "Firma revocada." }); void cargar(); } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : "Error" }); }
          }}><Trash2 size={14} /> Revocar</button>
        </li>)}
      </ul>}
      {msg && <p className={`rg-msg ${msg.ok ? "ok" : "mal"}`}>{msg.t}</p>}
    </div>
    {firmas.length < maximo && <form className="rg-card rg-form" onSubmit={async e => {
      e.preventDefault(); setMsg(null);
      if (pin !== pin2) { setMsg({ ok: false, t: "Los PIN no coinciden." }); return; }
      try { await post(`${BASE}/firma`, { nombre, cargo, pin }); setNombre(""); setCargo(""); setPin(""); setPin2(""); setMsg({ ok: true, t: "Firma creada. Guarda bien el PIN: no se puede recuperar." }); void cargar(); }
      catch (err) { setMsg({ ok: false, t: err instanceof Error ? err.message : "Error" }); }
    }}>
      <h2>{maximo === 1 ? "Crear mi firma" : `Crear firma (${firmas.length + 1} de ${maximo})`}</h2>
      <label>Nombre que aparecerá<input value={nombre} minLength={3} maxLength={80} required onChange={e => setNombre(e.target.value)} /></label>
      <label>Cargo<input value={cargo} minLength={2} maxLength={80} required onChange={e => setCargo(e.target.value)} placeholder="Funcionario del Registro General" /></label>
      <div className="rg-fila">
        <label>PIN<input type="password" autoComplete="new-password" value={pin} minLength={6} maxLength={32} required onChange={e => setPin(e.target.value)} /></label>
        <label>Repite el PIN<input type="password" autoComplete="new-password" value={pin2} minLength={6} maxLength={32} required onChange={e => setPin2(e.target.value)} /></label>
      </div>
      <p className="rg-muted" style={{ margin: 0 }}>La clave privada se guarda cifrada con tu PIN: nadie (ni la base de datos ni el servidor por sí solos) puede firmar por ti. Si lo olvidas, revoca la firma y crea otra.</p>
      <div><button className="rg-btn" disabled={!disponible}><KeyRound size={15} /> Crear firma</button></div>
    </form>}
  </div>;
}

function Enviadas({ yo, firmas, irFirmas }: { yo: Yo; firmas: Firma[]; irFirmas: () => void }) {
  const [lista, setLista] = useState<NotiEnviada[] | null>(null);
  const [nueva, setNueva] = useState(false);
  const cargar = useCallback(() => api<{ notificaciones: NotiEnviada[] }>(`${BASE}/notificaciones`).then(r => setLista(r.notificaciones)).catch(() => setLista([])), []);
  useEffect(() => { void cargar(); }, [cargar]);
  const DM: Record<string, string> = { no_solicitado: "Sin MD", pendiente: "MD en cola", enviando: "Enviando MD", enviado: "MD entregado", fallido: "MD fallido" };
  return <div className="rg-card">
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
      <div><h2>Documentos firmados</h2><p className="rg-muted" style={{ margin: 0 }}>Los últimos 40 emitidos por la Administración.</p></div>
      <button className="rg-btn" onClick={() => (firmas.length ? setNueva(true) : irFirmas())}><PenLine size={15} /> Notificación sin expediente</button>
    </div>
    {!lista ? <p className="rg-vacio">Cargando…</p> : lista.length === 0 ? <p className="rg-vacio">Todavía no hay documentos firmados.</p> : <ul className="rg-lista" style={{ marginTop: 12 }}>
      {lista.map(n => <li key={n.csv} className="tr-env">
        <div><span className="rg-chip">{TIPOS_DOC[n.tipo as TipoDoc] || "Notificación"}</span> <strong>{n.titulo}</strong>
          <small>{n.destinatario?.nombre} · {n.expediente || "sin expediente"} · {fechaHora(n.emitida_at)} · {n.firmante ? `${n.firmante.nombre} (${n.firmante.cargo})` : ""}</small>
          <small>{n.abierta_at ? `✔ Leída ${fechaHora(n.abierta_at)}` : "Sin abrir"} · {DM[n.dm_estado] || n.dm_estado} · {n.csv}</small></div>
        <div className="rg-acciones" style={{ marginTop: 0 }}>
          <a className="rg-btn rg-btn-ghost rg-btn-sm" href={`${BASE}/notificaciones/${n.csv}/pdf`} target="_blank" rel="noreferrer">PDF</a>
          {n.dm_estado === "fallido" && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => void post(`${BASE}/notificaciones/${n.csv}/reenviar-dm`).then(cargar).catch(e => alert(e.message))}>Reintentar MD</button>}
        </div>
      </li>)}
    </ul>}
    {nueva && <EditorFirmado yo={yo} exp={null} tipoInicial="notificacion" firmas={firmas} onCerrar={() => setNueva(false)} onHecho={() => { setNueva(false); void cargar(); }} />}
  </div>;
}

export default function Tramitacion() {
  const [yo, setYo] = useState<Yo | null>(null);
  const [error, setError] = useState<{ t: string; s?: number } | null>(null);
  const [procs, setProcs] = useState<Procedimiento[]>([]);
  const [seccion, setSeccion] = useState<"bandeja" | "firmas" | "enviadas">("bandeja");
  const [estado, setEstado] = useState("abiertos");
  const [vista, setVista] = useState("todos");
  const [proc, setProc] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Resumen[] | null>(null);
  const [cont, setCont] = useState<Contadores | null>(null);
  const [sel, setSel] = useState<number | null>(() => { const n = Number(new URLSearchParams(window.location.search).get("exp")); return Number.isSafeInteger(n) && n > 0 ? n : null; });
  const { firmas, disponible, maximo, presidente, cargar: cargarFirmas } = useFirmas();

  useEffect(() => {
    api<Yo>(`${BASE}/yo`).then(setYo).catch((e: Error & { status?: number }) => setError({ t: e.message, s: e.status }));
    api<{ procedimientos: Procedimiento[] }>(`${BASE}/procedimientos`).then(r => setProcs(r.procedimientos)).catch(() => {});
  }, []);
  const cargar = useCallback(() => {
    const p = new URLSearchParams({ estado, vista, ...(proc ? { procedimiento: proc } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
    return api<{ expedientes: Resumen[]; contadores: Contadores }>(`${BASE}/bandeja?${p}`).then(r => { setLista(r.expedientes); setCont(r.contadores); }).catch(() => setLista([]));
  }, [estado, vista, proc, q]);
  useEffect(() => { if (!yo) return; const t = setTimeout(() => void cargar(), q ? 300 : 0); return () => clearTimeout(t); }, [yo, cargar, q]);
  useEffect(() => { window.history.replaceState(null, "", sel ? `/tramitacion?exp=${sel}` : "/tramitacion"); }, [sel]);

  return <div className="rg-page">
    <style>{estilosRegistro + estilosTram}</style>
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
          <button className="rg-tab" role="tab" aria-pressed={seccion === "enviadas"} onClick={() => setSeccion("enviadas")}><Stamp size={14} /> Documentos firmados</button>
          <button className="rg-tab" role="tab" aria-pressed={seccion === "firmas"} onClick={() => setSeccion("firmas")}><KeyRound size={14} /> {maximo === 1 ? "Mi firma" : "Mis firmas"} <span className="rg-badge">{firmas.length}/{maximo}</span></button>
        </div>
        {seccion === "firmas" ? <Firmas firmas={firmas} disponible={disponible} maximo={maximo} presidente={presidente} cargar={cargarFirmas} />
          : seccion === "enviadas" ? <Enviadas yo={yo} firmas={firmas} irFirmas={() => setSeccion("firmas")} />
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
                    {e.en_administracion && <b style={{ color: "#3d2a5c" }}>Administración</b>}
                    {e.estado === "requerido" && <b style={{ color: "#8a5a00" }}>{plazoRestante(e.plazo_hasta)}</b>}</span>
                </button></li>)}
              </ul>}
            </aside>
            <section className="tr-panel">
              {sel ? <DetalleTram key={sel} id={sel} yo={yo} procs={procs} firmas={firmas} onVolver={() => setSel(null)} onCambio={() => void cargar()} irFirmas={() => setSeccion("firmas")} />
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
