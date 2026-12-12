// Administración · firma electrónica y notificaciones oficiales en PDF.
import { useEffect, useState } from "react";
import BuscadorPersona from "../../components/BuscadorPersona";
import { Eye, FilePen, FileSignature, KeyRound, MessageSquare, PenLine, RefreshCw, Send, ShieldCheck, ShieldOff, X } from "lucide-react";

type Firma = { nombre: string; cargo: string; huella: string; creada_at: string; bloqueada_hasta: string | null };
type NotiAdmin = { id: number; csv: string; discord_id: string; expediente: string | null; titulo: string; destinatario: { nombre: string }; emitida_at: string; abierta_at: string | null; firmante: { nombre: string; cargo: string } | null; dm_estado?: DmEstado; dm_enviada_at?: string | null; dm_error?: string | null };
type DmEstado = "no_solicitado" | "pendiente" | "enviando" | "enviado" | "fallido";
const DM_TXT: Record<DmEstado, [string, string]> = {
  no_solicitado: ["Sin MD", ""], pendiente: ["MD en cola", "gst-esp"], enviando: ["Enviando MD", "gst-esp"],
  enviado: ["MD entregado", "gst-ok"], fallido: ["MD fallido", "gst-mal-chip"],
};

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body !== undefined
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || `Error ${r.status}`);
  return d as T;
}
const fecha = (s: string) => new Date(s).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const huellaCorta = (h: string) => h.slice(0, 16).match(/.{4}/g)!.join(" ").toUpperCase();

// Avisa a los editores abiertos cuando se crea o revoca la firma.
const oyentes = new Set<() => void>();
const avisarFirma = () => oyentes.forEach(f => f());
function useFirma() {
  const [firma, setFirma] = useState<Firma | null | undefined>(undefined);
  const [disponible, setDisponible] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const cargar = () => api<{ firma: Firma | null; disponible: boolean }>("/api/admin/firma")
      .then(d => { setFirma(d.firma); setDisponible(d.disponible); }).catch(e => setError((e as Error).message));
    cargar(); oyentes.add(cargar); return () => { oyentes.delete(cargar); };
  }, []);
  return { firma, disponible, error };
}

export function FirmaAdmin() {
  const { firma, disponible, error } = useFirma();
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function crear(ev: React.FormEvent) {
    ev.preventDefault();
    if (pin !== pin2) { setMsg({ ok: false, t: "Los PIN no coinciden." }); return; }
    setOcupado(true); setMsg(null);
    try { await api("/api/admin/firma", { nombre, cargo, pin }); setPin(""); setPin2(""); setMsg({ ok: true, t: "Firma creada. Guarda bien tu PIN: no se puede recuperar." }); avisarFirma(); }
    catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    finally { setOcupado(false); }
  }
  async function revocar() {
    if (!window.confirm("¿Revocar tu firma? No podrás firmar con ella. Lo que ya firmaste seguirá siendo válido y verificable.")) return;
    try { await api("/api/admin/firma/revocar", {}); setMsg({ ok: true, t: "Firma revocada. Puedes crear una nueva." }); avisarFirma(); }
    catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  }
  return <section className="gst-block">
    <div className="gst-h" role="heading" aria-level={3}><KeyRound size={16} /> Mi firma electrónica</div>
    <p className="gst-sub">Con ella firmas las notificaciones oficiales. Es un par de claves Ed25519: la pública se publica para que cualquiera compruebe tus firmas; la privada se guarda cifrada con tu PIN, así que <b>nadie puede firmar por ti sin tu PIN</b>, ni siquiera desde la base de datos.</p>
    {error && <p className="gst-aviso gst-error">{error}</p>}
    {!disponible && <p className="gst-aviso gst-warn">Falta FIRMA_SECRETO (o JWT_SECRET) en el servidor.</p>}
    {firma === undefined ? <p className="gst-sub" style={{ marginTop: 10 }}>Comprobando…</p> : firma ? <div className="gst-firma">
      <ShieldCheck size={26} />
      <div><strong>{firma.nombre}</strong><span>{firma.cargo}</span>
        <small>Huella <code>{huellaCorta(firma.huella)}</code> · creada {fecha(firma.creada_at)}</small>
        {firma.bloqueada_hasta && new Date(firma.bloqueada_hasta).getTime() > Date.now() && <small className="gst-mal">Bloqueada por intentos fallidos hasta {fecha(firma.bloqueada_hasta)}</small>}</div>
      <button type="button" className="cp-btn cp-btn-light gst-btn-sm gst-peligro" onClick={() => void revocar()}><ShieldOff size={14} /> Revocar</button>
    </div> : <form className="gst-fields" onSubmit={e => void crear(e)}>
      <label className="gst-field"><span className="gst-label">Nombre que aparecerá en los documentos</span><input className="cp-input" required minLength={3} maxLength={80} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej. Laura Pan García" /></label>
      <label className="gst-field"><span className="gst-label">Cargo</span><input className="cp-input" required minLength={2} maxLength={80} value={cargo} onChange={e => setCargo(e.target.value)} placeholder="Ej. Ministra del Interior" /></label>
      <label className="gst-field"><span className="gst-label">PIN de firma (6 a 32 caracteres)</span><input className="cp-input" type="password" autoComplete="new-password" required minLength={6} maxLength={32} value={pin} onChange={e => setPin(e.target.value)} /></label>
      <label className="gst-field"><span className="gst-label">Repite el PIN</span><input className="cp-input" type="password" autoComplete="new-password" required minLength={6} maxLength={32} value={pin2} onChange={e => setPin2(e.target.value)} /></label>
      <p className="gst-sub" style={{ gridColumn: "1/-1" }}>Si olvidas el PIN no se puede recuperar: tendrás que revocar la firma y crear otra.</p>
      <div className="gst-row" style={{ gridColumn: "1/-1" }}><button className="cp-btn" disabled={ocupado || !disponible}><PenLine size={14} />{ocupado ? "Creando…" : "Crear mi firma"}</button></div>
    </form>}
    {msg && <p className={`gst-aviso ${msg.ok ? "" : "gst-error"}`} role="status">{msg.t}</p>}
  </section>;
}

const PLANTILLAS: { nombre: string; titulo: string; cuerpo: string; estado?: "resuelto" | "rechazado" | "en_revision" }[] = [
  { nombre: "Resolución favorable", estado: "resuelto", titulo: "Resolución favorable de su solicitud",
    cuerpo: "Vista la solicitud presentada{EXP} y comprobado que cumple los requisitos establecidos,\n\nRESUELVO:\n\nPrimero. ESTIMAR la solicitud.\n\nSegundo. [Describa aquí lo concedido y, si procede, los pasos siguientes.]\n\nContra esta resolución puede presentar una reclamación desde la Carpeta Ciudadana en el plazo de 7 días." },
  { nombre: "Desestimación", estado: "rechazado", titulo: "Resolución desestimatoria de su solicitud",
    cuerpo: "Vista la solicitud presentada{EXP},\n\nRESUELVO:\n\nDESESTIMAR la solicitud por los siguientes motivos:\n\n- [Motivo]\n\nContra esta resolución puede presentar una reclamación desde la Carpeta Ciudadana en el plazo de 7 días." },
  { nombre: "Requerimiento", estado: "en_revision", titulo: "Requerimiento de subsanación",
    cuerpo: "En relación con su solicitud{EXP}, se le REQUIERE para que, en el plazo de 3 días, aporte o corrija lo siguiente:\n\n- [Documento o dato]\n\nPuede responder abriendo un ticket en Discord. Si no lo hace en el plazo indicado, se le tendrá por desistido de su petición." },
  { nombre: "Citación", titulo: "Citación",
    cuerpo: "Por medio de la presente se le CITA a comparecer:\n\nLugar: [canal de voz o canal de Discord]\nFecha y hora: [fecha]\nMotivo: [motivo]\n\nEn caso de no poder asistir, comuníquelo con antelación." },
  { nombre: "Sanción", titulo: "Notificación de sanción",
    cuerpo: "Tras analizar los hechos ocurridos el [fecha] en [canal], que constituyen [infracción],\n\nSE ACUERDA imponer la siguiente sanción: [sanción].\n\nPuede presentar una reclamación desde la Carpeta Ciudadana en el plazo de 7 días." },
  { nombre: "En blanco", titulo: "", cuerpo: "" },
];

/** Editor de notificaciones: redactar, ver el borrador en PDF y firmar con el PIN. */
export function EditorNotificacion({ discordId: idFijo, tramite, onHecho, onCerrar }: {
  discordId?: string; tramite?: { id: number; numero: string; estado: string } | null; onHecho?: () => void; onCerrar?: () => void;
}) {
  const { firma } = useFirma();
  const [discordId, setDiscordId] = useState(idFijo || "");
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [estado, setEstado] = useState("");
  const [pin, setPin] = useState("");
  const [enviarDm, setEnviarDm] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState<"" | "previa" | "firma">("");
  const abiertoTramite = !!tramite && ["recibido", "en_revision"].includes(tramite.estado);
  function plantilla(i: number) {
    const p = PLANTILLAS[i];
    if ((titulo || cuerpo) && !window.confirm("Se sustituirá el texto actual. ¿Continuar?")) return;
    setTitulo(p.titulo); setCuerpo(p.cuerpo.replace("{EXP}", tramite ? ` (expediente ${tramite.numero})` : ""));
    if (abiertoTramite) setEstado(p.estado || "");
  }
  const datos = () => ({ discord_id: discordId.trim(), tramite_id: tramite?.id ?? null, titulo, cuerpo });
  async function vistaPrevia() {
    setOcupado("previa"); setMsg(null);
    const ventana = window.open("", "_blank");
    try {
      const r = await fetch("/api/admin/notificaciones/vista-previa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos()) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      if (ventana) ventana.location.href = url; else window.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { ventana?.close(); setMsg({ ok: false, t: (e as Error).message }); }
    finally { setOcupado(""); }
  }
  async function firmarYEnviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!window.confirm(`Vas a firmar como ${firma?.nombre} y enviar la notificación al ciudadano. Una vez firmada no se puede modificar. ¿Continuar?`)) return;
    setOcupado("firma"); setMsg(null);
    try {
      const r = await api<{ notificacion: { csv: string } }>("/api/admin/notificaciones", { ...datos(), pin, estado_tramite: estado || null, enviar_dm: enviarDm });
      setPin(""); setTitulo(""); setCuerpo(""); setEstado("");
      setMsg({ ok: true, t: `Notificación firmada y enviada. CSV ${r.notificacion.csv}.${enviarDm ? " El Bot del Estado la mandará por MD en unos segundos." : ""}` });
      onHecho?.();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    finally { setOcupado(""); }
  }
  return <form className="gst-editor" onSubmit={e => void firmarYEnviar(e)}>
    <div className="gst-res-top"><div className="gst-h"><FilePen size={16} /> Notificación oficial{tramite ? ` · ${tramite.numero}` : ""}</div>
      {onCerrar && <button type="button" className="gst-copy" onClick={onCerrar}><X size={13} />Cerrar</button>}</div>
    {firma === null && <p className="gst-aviso gst-warn">Para firmar necesitas crear tu firma electrónica en Administración → Notificaciones.</p>}
    <div className="gst-plantillas" role="group" aria-label="Plantillas">
      {PLANTILLAS.map((p, i) => <button key={p.nombre} type="button" className="cp-btn cp-btn-light gst-btn-sm" onClick={() => plantilla(i)}>{p.nombre}</button>)}
    </div>
    <div className="gst-fields">
      {!idFijo && <label className="gst-field"><span className="gst-label">Ciudadano</span><BuscadorPersona url="/api/admin/personas" inputClassName="cp-input" valor={discordId} required onCambio={id => setDiscordId(id)} /></label>}
      <label className="gst-field" style={{ gridColumn: idFijo ? "1/-1" : undefined }}><span className="gst-label">Asunto</span><input className="cp-input" required minLength={3} maxLength={140} value={titulo} onChange={e => setTitulo(e.target.value)} /></label>
      <label className="gst-field" style={{ gridColumn: "1/-1" }}><span className="gst-label">Contenido del documento</span>
        <textarea className="cp-input gst-cuerpo" required minLength={10} maxLength={8000} rows={12} value={cuerpo} onChange={e => setCuerpo(e.target.value)} placeholder="Escribe aquí el texto de la notificación. Los saltos de línea se respetan en el PDF." />
        <small className="gst-sub">{cuerpo.length}/8000 · Los emojis no se incluyen en el PDF.</small></label>
      {abiertoTramite && <label className="gst-field"><span className="gst-label">Al enviar, el trámite pasa a</span>
        <select className="cp-input" value={estado} onChange={e => setEstado(e.target.value)}><option value="">No cambiar</option><option value="en_revision">En revisión</option><option value="resuelto">Resuelto</option><option value="rechazado">Rechazado</option></select></label>}
      <label className="gst-field"><span className="gst-label">PIN de tu firma</span><input className="cp-input" type="password" autoComplete="off" required minLength={6} maxLength={32} value={pin} onChange={e => setPin(e.target.value)} /></label>
      <label className="gst-check" style={{ gridColumn: "1/-1" }}><input type="checkbox" checked={enviarDm} onChange={e => setEnviarDm(e.target.checked)} /><span><MessageSquare size={14} /> Enviar también por MD de Discord, con el PDF adjunto (Bot del Estado)</span></label>
    </div>
    <div className="gst-row" style={{ marginTop: 12 }}>
      <button type="button" className="cp-btn cp-btn-light" disabled={!!ocupado || titulo.trim().length < 3 || cuerpo.trim().length < 10 || !/^\d{15,22}$/.test(discordId.trim())} onClick={() => void vistaPrevia()}><Eye size={14} />{ocupado === "previa" ? "Generando…" : "Ver borrador PDF"}</button>
      <button className="cp-btn" disabled={!!ocupado || !firma}><FileSignature size={14} />{ocupado === "firma" ? "Firmando…" : "Firmar y enviar"}</button>
    </div>
    {msg && <p className={`gst-aviso ${msg.ok ? "" : "gst-error"}`} role="status">{msg.t}</p>}
  </form>;
}

export function NotificacionesAdmin() {
  const [lista, setLista] = useState<NotiAdmin[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => { void api<{ notificaciones: NotiAdmin[] }>("/api/admin/notificaciones").then(d => setLista(d.notificaciones)).catch(() => setLista([])); }, [version]);
  // Mientras haya MD en cola, se refresca solo para ver cuándo los entrega el bot.
  const enCola = !!lista?.some(n => n.dm_estado === "pendiente" || n.dm_estado === "enviando");
  useEffect(() => { if (!enCola) return; const t = window.setTimeout(() => setVersion(v => v + 1), 6000); return () => window.clearTimeout(t); }, [enCola, lista]);
  async function reenviarDm(csv: string) {
    try { await api(`/api/admin/notificaciones/${csv}/reenviar-dm`, {}); setVersion(v => v + 1); }
    catch (e) { window.alert((e as Error).message); }
  }
  return <>
    <FirmaAdmin />
    <section className="gst-block">
      <p className="gst-sub" style={{ marginBottom: 10 }}>Para notificar dentro de un trámite, ábrelo en «Trámites» y pulsa «Redactar notificación firmada». Aquí puedes notificar a cualquier ciudadano sin trámite.</p>
      <EditorNotificacion onHecho={() => setVersion(v => v + 1)} />
    </section>
    <section className="gst-block">
      <div className="gst-res-top"><div className="gst-h" role="heading" aria-level={3}><FileSignature size={16} /> Notificaciones enviadas</div>
        <button type="button" className="gst-copy" onClick={() => setVersion(v => v + 1)}><RefreshCw size={13} />Actualizar</button></div>
      {!lista ? <p className="gst-sub">Cargando…</p> : !lista.length ? <p className="gst-sub">Todavía no se ha enviado ninguna.</p> :
        <ul className="gst-log">{lista.map(n => <li key={n.id} className="gst-log-row gst-noti">
          <span className={`gst-chip ${n.abierta_at ? "gst-ok" : "gst-esp"}`}>{n.abierta_at ? "Leída" : "Sin abrir"}</span>
          <code>{n.csv}</code>
          <span className="gst-sub"><b>{n.titulo}</b> · {n.destinatario?.nombre}{n.expediente ? ` · ${n.expediente}` : ""} · {n.firmante?.nombre} · {fecha(n.emitida_at)}{n.abierta_at ? ` · abierta ${fecha(n.abierta_at)}` : ""}</span>
          {n.dm_estado && n.dm_estado !== "no_solicitado" && <span className={`gst-chip ${DM_TXT[n.dm_estado][1]}`} title={n.dm_error || (n.dm_enviada_at ? `Entregado ${fecha(n.dm_enviada_at)}` : "")}>{DM_TXT[n.dm_estado][0]}</span>}
          {n.dm_estado && ["no_solicitado", "fallido", "enviado"].includes(n.dm_estado) && <button type="button" className="gst-copy" onClick={() => void reenviarDm(n.csv)}><Send size={13} />{n.dm_estado === "no_solicitado" ? "Enviar por MD" : "Reenviar MD"}</button>}
          <a className="gst-copy" href={`/api/admin/notificaciones/${n.csv}/pdf`} target="_blank" rel="noreferrer">PDF</a>
          {n.dm_estado === "fallido" && n.dm_error && <small className="gst-sub gst-dm-error">{n.dm_error}</small>}
        </li>)}</ul>}
    </section>
  </>;
}

export const CSS_ADMIN_FIRMA = `
.gst-firma{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:12px;padding:14px;border-radius:14px;background:rgba(22,163,74,.08);border:1px solid rgba(22,163,74,.22)}
.gst-firma>svg{color:#15803d;flex:none}
.gst-firma>div{display:grid;gap:2px;flex:1;min-width:200px}
.gst-firma strong{font-size:14px}.gst-firma span{font-size:12.5px}.gst-firma small{font-size:11.5px;color:#6b5a72}
.gst-mal{color:#b91c1c!important;font-weight:700}
.gst-editor{display:grid;gap:10px}
.gst-plantillas{display:flex;gap:6px;flex-wrap:wrap}
.gst-cuerpo{font-family:Georgia,"Times New Roman",serif!important;font-size:14px!important;line-height:1.55!important;resize:vertical;min-height:220px}
.gst-noti{display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:default}
.gst-noti .gst-sub{flex:1;min-width:200px}
.gst-noti .gst-dm-error{flex-basis:100%;color:#b91c1c}
.gst-mal-chip{background:rgba(220,38,38,.12)!important;color:#b91c1c!important}
.gst-check{display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer}
.gst-check span{display:inline-flex;gap:6px;align-items:center}
.gst-check svg{flex:none}
.gst-check input{width:16px;height:16px;accent-color:#64406f}
.cp-page[data-themed=true] .gst-firma{background:color-mix(in srgb,#16a34a 12%,transparent);border-color:color-mix(in srgb,#16a34a 30%,transparent)}
.cp-page[data-themed=true] .gst-firma>svg{color:color-mix(in srgb,#16a34a 70%,var(--t-ink))}
.cp-page[data-themed=true] .gst-firma small{color:var(--t-muted)}
`;
