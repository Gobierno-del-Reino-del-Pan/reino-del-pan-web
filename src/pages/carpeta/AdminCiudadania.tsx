// Administración · trámites de los ciudadanos y avisos a la Bandeja (con push).
import { Fragment, useEffect, useState } from "react";
import { EditorNotificacion } from "./AdminFirma";
import BuscadorPersona from "../../components/BuscadorPersona";
import { Bell, Camera, FileSignature, CircleCheck, CircleX, Clock, FileText, Megaphone, RefreshCw, Send } from "lucide-react";

type Tramite = {
  id: number; numero: string; discord_id: string; tipo: string; asunto: string; detalle: string; datos: Record<string, string>;
  estado: string; respuesta: string | null; resuelto_por: string | null; created_at: string; updated_at: string;
  username: string | null; avatar: string | null; persona_username: string | null;
};
type Aviso = { id: number; discord_id: string | null; tipo: string; titulo: string; cuerpo: string; enlace: string | null; created_at: string; };

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body !== undefined
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || `Error ${r.status}`);
  return d as T;
}
const fecha = (s: string) => new Date(s).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, { texto: string; clase: string }> = {
  recibido: { texto: "Recibido", clase: "esp" }, en_revision: { texto: "En revisión", clase: "esp" },
  resuelto: { texto: "Resuelto", clase: "ok" }, rechazado: { texto: "Rechazado", clase: "err" }, cancelado: { texto: "Cancelado", clase: "neu" },
};

export function TramitesAdmin() {
  const [filtro, setFiltro] = useState("abiertos");
  const [datos, setDatos] = useState<{ tramites: Tramite[]; tipos: Record<string, string> } | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [respuesta, setRespuesta] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [redactando, setRedactando] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true; setError("");
    api<{ tramites: Tramite[]; tipos: Record<string, string> }>(`/api/admin/tramites?estado=${filtro}`)
      .then(d => { if (vivo) setDatos(d); }).catch(e => { if (vivo) setError((e as Error).message); });
    return () => { vivo = false; };
  }, [filtro, version]);
  async function decidir(t: Tramite, estado: "en_revision" | "resuelto" | "rechazado") {
    if (estado === "rechazado" && respuesta.trim().length < 5) { setError("Escribe al ciudadano el motivo del rechazo."); return; }
    setOcupado(true); setError("");
    try { await api(`/api/admin/tramites/${t.id}`, { estado, respuesta }); setRespuesta(""); if (estado !== "en_revision") setAbierto(null); setVersion(v => v + 1); }
    catch (e) { setError((e as Error).message); }
    finally { setOcupado(false); }
  }
  const tipos = datos?.tipos || {};
  return <section className="gst-block">
    <div className="gst-res-top"><div className="gst-h" role="heading" aria-level={3}><FileText size={16} /> Trámites de los ciudadanos</div>
      <button type="button" className="gst-copy" onClick={() => setVersion(v => v + 1)}><RefreshCw size={13} />Actualizar</button></div>
    <p className="gst-sub">Solicitudes enviadas desde la Carpeta. Al cambiar el estado, el ciudadano recibe un aviso en su Bandeja (y en el móvil si tiene la app). Los actos que requieren el bot (matrimonios, adopciones, roles de partido) se hacen después en Discord.</p>
    <div className="gst-row" style={{ margin: "10px 0" }}>
      {[["abiertos", "Abiertos"], ["resuelto", "Resueltos"], ["rechazado", "Rechazados"], ["cancelado", "Cancelados"]].map(([k, v]) =>
        <button key={k} type="button" className={`cp-btn cp-btn-light gst-btn-sm ${filtro === k ? "gst-activo" : ""}`} onClick={() => setFiltro(k)}>{v}</button>)}
    </div>
    {error && <p className="gst-aviso gst-error" role="alert">{error}</p>}
    {!datos ? <p className="gst-sub">Cargando…</p> : !datos.tramites.length ? <p className="gst-sub">No hay trámites en esta lista.</p> :
      <ul className="gst-log">{datos.tramites.map(t => <li key={t.id}>
        <button type="button" className="gst-log-row" aria-expanded={abierto === t.id} onClick={() => { setAbierto(abierto === t.id ? null : t.id); setRespuesta(t.respuesta || ""); }}>
          <span className={`gst-chip gst-${ESTADOS[t.estado]?.clase || "neu"}`}>{ESTADOS[t.estado]?.texto || t.estado}</span>
          <code>{t.numero}</code><span className="gst-sub"><b>{t.asunto}</b> · {tipos[t.tipo] || t.tipo} · @{t.username || t.discord_id} · {fecha(t.created_at)}</span>
        </button>
        {abierto === t.id && <div className="gst-tramite">
          <dl className="gst-dl">
            <dt>Ciudadano</dt><dd>@{t.username || "?"} <code>{t.discord_id}</code></dd>
            {t.datos?.persona_id && <><dt>Otra persona</dt><dd>@{t.persona_username || "?"} <code>{t.datos.persona_id}</code></dd></>}
            {Object.entries(t.datos || {}).filter(([k]) => k !== "persona_id").map(([k, v]) => <Fragment key={k}><dt>{k.replace("_", " ")}</dt><dd>{v}</dd></Fragment>)}
            {t.detalle && <><dt>Explicación</dt><dd style={{ whiteSpace: "pre-line" }}>{t.detalle}</dd></>}
            {t.resuelto_por && <><dt>Gestionado por</dt><dd><code>{t.resuelto_por}</code> · {fecha(t.updated_at)}</dd></>}
          </dl>
          {["recibido", "en_revision"].includes(t.estado) ? <>
            <label className="gst-field" style={{ marginTop: 10 }}><span className="gst-label">Respuesta al ciudadano</span>
              <textarea className="cp-input" rows={3} maxLength={2000} value={respuesta} onChange={e => setRespuesta(e.target.value)} placeholder="Opcional al resolver. Obligatoria al rechazar." /></label>
            <div className="gst-row" style={{ marginTop: 10 }}>
              {t.estado === "recibido" && <button type="button" className="cp-btn cp-btn-light" disabled={ocupado} onClick={() => void decidir(t, "en_revision")}><Clock size={14} /> Marcar en revisión</button>}
              <button type="button" className="cp-btn" disabled={ocupado} onClick={() => void decidir(t, "resuelto")}><CircleCheck size={14} /> Resolver</button>
              <button type="button" className="cp-btn cp-btn-light gst-peligro" disabled={ocupado} onClick={() => void decidir(t, "rechazado")}><CircleX size={14} /> Rechazar</button>
            </div>
          </> : t.respuesta && <p className="gst-aviso">{t.respuesta}</p>}
          {redactando === t.id
            ? <div style={{ marginTop: 12 }}><EditorNotificacion discordId={t.discord_id} tramite={{ id: t.id, numero: t.numero, estado: t.estado }} onCerrar={() => setRedactando(null)} onHecho={() => setVersion(v => v + 1)} /></div>
            : <button type="button" className="cp-btn cp-btn-light" style={{ marginTop: 10 }} onClick={() => setRedactando(t.id)}><FileSignature size={14} /> Redactar notificación firmada (PDF)</button>}
        </div>}
      </li>)}</ul>}
  </section>;
}

export function AvisosAdmin() {
  const [datos, setDatos] = useState<{ avisos: Aviso[]; push: boolean; dispositivos: number } | null>(null);
  const [procesos, setProcesos] = useState<{ id: string; titulo: string; estado: string }[]>([]);
  const [version, setVersion] = useState(0);
  const [tipo, setTipo] = useState<"aviso" | "votacion">("aviso");
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [enlace, setEnlace] = useState("");
  const [destino, setDestino] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vivo = true;
    api<{ avisos: Aviso[]; push: boolean; dispositivos: number }>("/api/admin/avisos").then(d => { if (vivo) setDatos(d); }).catch(e => { if (vivo) setMsg({ ok: false, t: (e as Error).message }); });
    api<{ procesos: { id: string; titulo: string; estado: string }[] }>("/api/admin/electa").then(d => { if (vivo) setProcesos((d.procesos || []).filter(p => p.estado === "abierto")); }).catch(() => {});
    return () => { vivo = false; };
  }, [version]);
  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    const a = destino.trim() ? `a ${destino.trim()}` : "a TODOS los ciudadanos";
    if (!window.confirm(`¿Enviar este aviso ${a}?`)) return;
    setOcupado(true); setMsg(null);
    try {
      await api("/api/admin/avisos", { tipo, titulo, cuerpo, enlace, destino: destino.trim() || "todos" });
      setMsg({ ok: true, t: "Aviso enviado." }); setTitulo(""); setCuerpo(""); setEnlace(""); setDestino(""); setVersion(v => v + 1);
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    finally { setOcupado(false); }
  }
  return <section className="gst-block">
    <div className="gst-h" role="heading" aria-level={3}><Megaphone size={16} /> Avisos a la Bandeja</div>
    <p className="gst-sub">Llegan a la Bandeja de la Carpeta de cada ciudadano{datos?.push ? ` y como notificación a ${datos.dispositivos} dispositivo${datos.dispositivos === 1 ? "" : "s"} con la app instalada` : ""}.</p>
    {datos && !datos.push && <p className="gst-aviso gst-warn">Las notificaciones push no están configuradas en el servidor (faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY). Los avisos solo se verán en la Bandeja.</p>}
    <form className="gst-fields" onSubmit={e => void enviar(e)}>
      <label className="gst-field"><span className="gst-label">Tipo</span>
        <select className="cp-input" value={tipo} onChange={e => setTipo(e.target.value as "aviso" | "votacion")}><option value="aviso">Comunicado</option><option value="votacion">Votación abierta</option></select></label>
      {tipo === "votacion" && <label className="gst-field"><span className="gst-label">Proceso</span>
        <select className="cp-input" value="" onChange={e => { const p = procesos.find(x => x.id === e.target.value); if (p) { setTitulo(`Nueva votación: ${p.titulo}`.slice(0, 120)); setCuerpo("Ya puedes votar en Electa con tu DPI. Tu voto es secreto."); setEnlace("/electa"); } }}>
          <option value="">{procesos.length ? "Rellenar con un proceso abierto…" : "No hay procesos abiertos"}</option>
          {procesos.map(p => <option key={p.id} value={p.id}>{p.titulo}</option>)}</select></label>}
      <label className="gst-field"><span className="gst-label">Título</span><input className="cp-input" required minLength={3} maxLength={120} value={titulo} onChange={e => setTitulo(e.target.value)} /></label>
      <label className="gst-field" style={{ gridColumn: "1/-1" }}><span className="gst-label">Texto</span><textarea className="cp-input" rows={3} maxLength={600} value={cuerpo} onChange={e => setCuerpo(e.target.value)} /></label>
      <label className="gst-field"><span className="gst-label">Enlace (opcional)</span><input className="cp-input" placeholder="/electa" pattern="/[^/].*" value={enlace} onChange={e => setEnlace(e.target.value)} /></label>
      <label className="gst-field"><span className="gst-label">Solo a un ciudadano (opcional; vacío = todos)</span><BuscadorPersona url="/api/admin/personas" inputClassName="cp-input" valor={destino} onCambio={id => setDestino(id)} /></label>
      <div className="gst-row" style={{ gridColumn: "1/-1" }}><button className="cp-btn" disabled={ocupado}><Send size={14} />{ocupado ? "Enviando…" : "Enviar aviso"}</button></div>
    </form>
    {msg && <p className={`gst-aviso ${msg.ok ? "" : "gst-error"}`} role="status">{msg.t}</p>}
    {!!datos?.avisos.length && <>
      <div className="gst-h" style={{ marginTop: 16 }}><Bell size={15} /> Últimos avisos</div>
      <ul className="gst-log">{datos.avisos.map(a => <li key={a.id} className="gst-log-row" style={{ cursor: "default" }}>
        <span className="gst-chip gst-neu">{a.discord_id ? "Personal" : "Todos"}</span><span className="gst-sub"><b>{a.titulo}</b>{a.cuerpo ? ` · ${a.cuerpo.slice(0, 80)}` : ""} · {fecha(a.created_at)}</span>
      </li>)}</ul>
    </>}
  </section>;
}

export const CSS_ADMIN_CIUDADANIA = `
.cp-btn.gst-btn-sm.gst-activo{background:#64406f;color:#fff;border-color:#64406f}
.cp-page[data-themed=true] .cp-btn.gst-btn-sm.gst-activo{background:var(--t-accent);color:var(--t-on-accent);border-color:var(--t-accent)}
.gst-tramite{padding:12px;margin:4px 0 8px;border-radius:12px;background:rgba(255,255,255,.5);border:1px solid rgba(131,102,147,.14)}
.cp-page[data-themed=true] .gst-tramite{background:var(--t-surface-2);border-color:var(--t-edge)}
.gst-dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;font-size:12.5px;margin:0}
.gst-dl dt{font-weight:700;opacity:.75;text-transform:capitalize}
.gst-dl dd{margin:0;overflow-wrap:anywhere}
@media(max-width:620px){.gst-dl{grid-template-columns:1fr}.gst-dl dt{margin-top:6px}}
`;

type CambioFoto = { id: number; discord_id: string; usuario: string | null; destino: string; accion: string; url: string | null; por: string; created_at: string; vigente: boolean };
/** Fotos subidas en Aiяǝ (perfil y documentos): se aplican al momento y aquí se pueden retirar. */
export function FotosAireAdmin() {
  const [datos, setDatos] = useState<CambioFoto[] | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    api<{ cambios: CambioFoto[] }>("/api/admin/aire/fotos").then(d => { if (vivo) setDatos(d.cambios); }).catch(e => { if (vivo) setMsg((e as Error).message); });
    return () => { vivo = false; };
  }, [vuelta]);
  async function retirar(c: CambioFoto) {
    if (!confirm(`¿Retirar la foto de @${c.usuario || c.discord_id}? Volverá a usar la de Discord y recibirá un aviso.`)) return;
    try { await api(`/api/admin/aire/fotos/${c.discord_id}/retirar`, { destino: "ambos" }); setVuelta(v => v + 1); }
    catch (e) { setMsg((e as Error).message); }
  }
  return <section className="gst-block">
    <div className="gst-res-top"><div className="gst-h" role="heading" aria-level={3}><Camera size={16} /> Fotos de Aiяǝ</div>
      <button type="button" className="gst-copy" onClick={() => setVuelta(v => v + 1)}><RefreshCw size={13} />Actualizar</button></div>
    <p className="gst-sub">Cada ciudadano puede cambiar su foto de perfil y la de sus documentos (DPI y carnet). Se aplica al momento; si alguna no cumple las normas, retírala aquí.</p>
    {msg && <p className="gst-aviso gst-error" role="alert">{msg}</p>}
    {!datos ? <p className="gst-sub">Cargando…</p> : !datos.length ? <p className="gst-sub">Nadie ha cambiado su foto todavía.</p> :
      <ul className="gst-log">{datos.map(c => <li key={c.id} className="gst-log-row" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {c.url ? <img src={c.url} alt="" width={44} height={44} style={{ borderRadius: 10, objectFit: "cover", opacity: c.vigente ? 1 : .4 }} /> : <span style={{ width: 44 }} />}
        <span className="gst-sub" style={{ flex: 1 }}><b>@{c.usuario || c.discord_id}</b> · {c.accion === "retirada" ? `retirada (${c.por === c.discord_id ? "por el titular" : "por admin"})` : c.destino === "ambos" ? "perfil y documentos" : "solo perfil"} · {fecha(c.created_at)}</span>
        {c.accion === "cambio" && c.vigente && <button type="button" className="cp-btn cp-btn-light gst-peligro" onClick={() => void retirar(c)}><CircleX size={14} /> Retirar</button>}
      </li>)}</ul>}
  </section>;
}
