// Firmas electrónicas compartidas por la Sede de Tramitación y el Portafirmas:
// gestión de las propias firmas, editor de documentos firmados y lista de emitidos.
import { useCallback, useEffect, useState } from "react";
import { Eye, KeyRound, PenLine, ShieldCheck, Stamp, Trash2 } from "lucide-react";
import BuscadorPersona from "../../components/BuscadorPersona";
import { Adjuntos, api, fecha, fechaHora, post, type Limites } from "./comun";

export const BASE = "/api/tramitacion";
export type Yo = { id: string; rol: "admin" | "staff" | "funcionario"; rol_nombre: string; usuario: string | null; limites: Limites; presidencia?: boolean; gestion?: boolean };
export type Firma = { id: number; nombre: string; cargo: string; huella: string; creada_at: string; bloqueada_hasta: string | null; pin_temporal?: boolean };
export type ExpRef = { id: number; numero: string; canal_id: string | null };
type NotiEnviada = { id: number; csv: string; tipo: string; discord_id: string; expediente: string | null; titulo: string; destinatario: { nombre: string }; emitida_at: string; abierta_at: string | null; dm_estado: string; firmante: { nombre: string; cargo: string } | null };
export const TIPOS_DOC = { notificacion: "Notificación", requerimiento: "Requerimiento", resolucion: "Resolución" } as const;
export type TipoDoc = keyof typeof TIPOS_DOC;

export function useFirmas() {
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
export function EditorFirmado({ yo, exp, tipoInicial, firmas, onCerrar, onHecho }: {
  yo: Yo; exp: ExpRef | null; tipoInicial: TipoDoc; firmas: Firma[]; onCerrar: () => void; onHecho: () => void;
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
      {!exp && <label>Destinatario<BuscadorPersona url={`${BASE}/personas`} valor={discordId} required onCambio={id => setDiscordId(id)} /></label>}
      <label>Asunto<input value={titulo} maxLength={140} minLength={3} required onChange={e => setTitulo(e.target.value)} /></label>
      <label>Texto<textarea value={cuerpo} maxLength={8000} minLength={10} required style={{ minHeight: 160 }} onChange={e => setCuerpo(e.target.value)}
        placeholder={tipo === "requerimiento" ? "Indica qué falta o qué hay que corregir y qué documentos debe aportar." : tipo === "resolucion" ? "Antecedentes, fundamentos y lo que se resuelve." : ""} /></label>
      <div className="rg-fila">
        {tipo === "requerimiento" && <label>Plazo (días naturales)<input type="number" min={1} max={60} value={plazo} onChange={e => setPlazo(Number(e.target.value))} /></label>}
        {exp && tipo === "resolucion" && <label>Sentido<select value={estado} onChange={e => setEstado(e.target.value)}><option value="resuelto">Estimar (resuelto)</option><option value="rechazado">Desestimar</option></select></label>}
        {exp && tipo === "notificacion" && <label>Estado del expediente<select value={estado} onChange={e => setEstado(e.target.value)}>
          <option value="">No cambiar</option><option value="en_revision">En tramitación</option><option value="resuelto">Resuelto</option><option value="rechazado">Desestimado</option></select></label>}
        <label>Firma<select value={firmaId} required onChange={e => setFirmaId(Number(e.target.value))}>
          {firmas.map(f => <option key={f.id} value={f.id}>{f.nombre} · {f.cargo}{f.pin_temporal ? " (PIN temporal)" : ""}</option>)}</select></label>
      </div>
      {firmas.find(f => f.id === firmaId)?.pin_temporal && <p className="rg-aviso" style={{ margin: 0 }}><KeyRound size={16} style={{ flex: "none" }} /> Esta firma tiene un PIN temporal: cámbialo en el Portafirmas (Mis firmas → Cambiar PIN) antes de firmar con ella.</p>}
      <div><p style={{ fontSize: 13, fontWeight: 700, color: "var(--tm-ink, #4b3554)", margin: "0 0 6px" }}>Adjuntos <small style={{ fontWeight: 500, color: "var(--tm-muted, #86728d)" }}>(su huella SHA-256 queda dentro de lo firmado)</small></p>
        <Adjuntos base={BASE} limites={yo.limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} /></div>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 600 }}><input type="checkbox" checked={dm} onChange={e => setDm(e.target.checked)} style={{ width: 18, height: 18 }} /> Enviar también por MD de Discord</label>
      <label>PIN de la firma<input type="password" autoComplete="off" value={pin} minLength={6} maxLength={32} required onChange={e => setPin(e.target.value)} /></label>
      {error && <p className="rg-msg mal">{error}</p>}
      <div className="rg-acciones">
        <button className="rg-btn" disabled={ocupado || subiendo || !firmas.length || !!firmas.find(f => f.id === firmaId)?.pin_temporal}><Stamp size={15} /> {ocupado ? "Firmando…" : `Firmar y enviar ${TIPOS_DOC[tipo].toLowerCase()}`}</button>
        <button type="button" className="rg-btn rg-btn-ghost" onClick={() => void vistaPrevia()} disabled={subiendo}><Eye size={15} /> Vista previa</button>
        <button type="button" className="rg-btn rg-btn-ghost" onClick={onCerrar}>Cancelar</button>
      </div>
    </form>
  </div>;
}

/** Cambiar el PIN de una firma propia (obligatorio si es temporal). */
function CambiarPin({ firma, onHecho, onCancelar }: { firma: Firma; onHecho: (t: string) => void; onCancelar?: () => void }) {
  const [actual, setActual] = useState("");
  const [nuevo, setNuevo] = useState("");
  const [nuevo2, setNuevo2] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return <form className="rg-form pf-cambiar-pin" onSubmit={async e => {
    e.preventDefault(); setError("");
    if (nuevo !== nuevo2) { setError("Los PIN nuevos no coinciden."); return; }
    setOcupado(true);
    try { await post(`${BASE}/firma/${firma.id}/pin`, { pin_actual: actual, pin_nuevo: nuevo }); onHecho(`PIN de «${firma.cargo}» cambiado. Guárdalo bien: no se puede recuperar.`); }
    catch (err) { setError(err instanceof Error ? err.message : "Error"); }
    finally { setOcupado(false); }
  }}>
    <label>{firma.pin_temporal ? "PIN temporal (el que te dio Panini)" : "PIN actual"}<input type="password" autoComplete="current-password" value={actual} minLength={6} maxLength={32} required onChange={e => setActual(e.target.value)} /></label>
    <div className="rg-fila">
      <label>PIN nuevo<input type="password" autoComplete="new-password" value={nuevo} minLength={6} maxLength={32} required onChange={e => setNuevo(e.target.value)} /></label>
      <label>Repite el PIN nuevo<input type="password" autoComplete="new-password" value={nuevo2} minLength={6} maxLength={32} required onChange={e => setNuevo2(e.target.value)} /></label>
    </div>
    {error && <p className="rg-msg mal" style={{ margin: 0 }}>{error}</p>}
    <div className="rg-acciones" style={{ marginTop: 0 }}><button className="rg-btn rg-btn-sm" disabled={ocupado}><KeyRound size={14} /> {ocupado ? "Cambiando…" : "Cambiar PIN"}</button>
      {onCancelar && <button type="button" className="rg-btn rg-btn-ghost rg-btn-sm" onClick={onCancelar}>Cancelar</button>}</div>
  </form>;
}

/** Pequeño diálogo con un texto (motivo de derivación, desestimación…). */
export function Firmas({ firmas, disponible, maximo, presidente, cargar }: { firmas: Firma[]; disponible: boolean; maximo: number; presidente: boolean; cargar: () => Promise<void> }) {
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [cambiando, setCambiando] = useState<number | null>(null);
  const temporales = firmas.filter(f => f.pin_temporal);
  return <div className="rg-grid-2">
    <div className="rg-card">
      <h2><ShieldCheck size={17} style={{ verticalAlign: -3 }} /> Mis firmas electrónicas</h2>
      <p className="rg-muted">{maximo === 1
        ? "Como funcionario puedes tener una firma electrónica activa."
        : `Puedes tener hasta ${maximo} firmas activas, cada una con su cargo (por ejemplo «Funcionaria del Registro» y «Ministra de Interior»). Al firmar eliges cuál usar.`} Revocar una firma no invalida lo ya firmado.{!presidente && " El cargo de Presidente está reservado a Panini."}</p>
      {!disponible && <p className="rg-msg mal">La firma electrónica no está disponible: falta FIRMA_SECRETO en el servidor.</p>}
      {temporales.length > 0 && <p className="rg-aviso"><KeyRound size={18} style={{ flex: "none" }} /><span>La Presidencia te ha creado {temporales.length === 1 ? "una firma" : `${temporales.length} firmas`} con un PIN temporal. Pídele el PIN a Panini y cámbialo para poder firmar.</span></p>}
      {firmas.length === 0 ? <p className="rg-vacio">Aún no tienes ninguna firma.</p> : <ul className="rg-lista" style={{ marginTop: 12 }}>
        {firmas.map(f => <li key={f.id} className="tr-firma">
          <div><strong>{f.nombre}{f.pin_temporal && <span className="rg-chip rg-e-requerido" style={{ marginLeft: 8 }}>PIN temporal</span>}</strong><span>{f.cargo}</span><code>{f.huella.slice(0, 32)}…</code><small>Creada el {fecha(f.creada_at)}{f.bloqueada_hasta && new Date(f.bloqueada_hasta) > new Date() ? " · bloqueada por intentos fallidos" : ""}</small></div>
          <div className="rg-acciones" style={{ marginTop: 0 }}>
          {cambiando !== f.id && <button className={`rg-btn rg-btn-sm${f.pin_temporal ? "" : " rg-btn-ghost"}`} onClick={() => { setCambiando(f.id); setMsg(null); }}><KeyRound size={14} /> Cambiar PIN</button>}
          <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={async () => {
            if (!confirm(`¿Revocar la firma «${f.cargo}»? Lo ya firmado seguirá siendo válido.`)) return;
            try { await post(`${BASE}/firma/${f.id}/revocar`); setMsg({ ok: true, t: "Firma revocada." }); void cargar(); } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : "Error" }); }
          }}><Trash2 size={14} /> Revocar</button>
          </div>
          {cambiando === f.id && <CambiarPin firma={f} onCancelar={() => setCambiando(null)} onHecho={t => { setCambiando(null); setMsg({ ok: true, t }); void cargar(); }} />}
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

export function Enviadas({ yo, firmas, irFirmas }: { yo: Yo; firmas: Firma[]; irFirmas: () => void }) {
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
