// Carpeta Ciudadana · lo que tengo pendiente, lo que puedo hacer y lo que el Estado sabe de mí.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import QRCode from "qrcode";
import {
  ArrowDownLeft, ArrowUpRight, BadgeCheck, Bell, BellOff, Briefcase, CalendarClock, CircleCheck, CircleX, Clock,
  Download, ExternalLink, FileText, Flag, History, Inbox, Landmark, Medal, Plus, Printer, QrCode, RefreshCw,
  Scale, Send, Share, ShieldCheck, Smartphone, SquarePlus, Trash2, Vote, X,
  FileSignature,
} from "lucide-react";
import { Panel, api, fmtDate, fmtNum } from "./ui";
import { activarPush, desactivarPush, estadoPush, useInstalacion, type EstadoPush } from "../../pwa";

// ── Tipos ──────────────────────────────────────────────────────────────────
export type Resumen = {
  votaciones: { id: string; titulo: string; tipo: string; region: string | null; fecha_fin: string | null; votado: boolean; }[];
  dpi: { valido_hasta: string | null; dias: number | null; } | null;
  sanciones: { total: number; ultimoAno: number; };
  noLeidas: number; tramitesAbiertos: number; push: boolean;
};
type Notificacion = { id: number; tipo: string; titulo: string; cuerpo: string; enlace: string | null; general: boolean; fecha: string; leida: boolean; };
type Tramite = { numero: string; tipo: string; asunto: string; detalle: string; datos: Record<string, string>; estado: string; respuesta: string | null; created_at: string; updated_at: string; notificaciones?: { csv: string; titulo: string; emitida_at: string }[]; };
type NotiOficial = { csv: string; expediente: string | null; titulo: string; emitida_at: string; abierta_at: string | null; firmante: { nombre: string; cargo: string } | null; };
type Movimiento = { fecha: string; importe: number; concepto: string; origen: string; };
type Sancion = { numero: number; tipo: string; nombre: string; motivo: string | null; fecha: string; };
type CertEmitido = { codigo: string; tipo: string; resultado: string; emitido: string; caduca: string; };
type Certificado = { codigo: string; nombre: string; dpi: string; region: string | null; resultado: string; anotaciones: number; periodo_meses: number; };
type Acceso = { accion: string; dispositivo: string | null; pais: string | null; created_at: string; };
type Historial = {
  alta: string | null; dpi_emitido: string | null;
  partidos: { siglas: string; nombre: string; color: string | null; logo: string | null; lider: boolean; desde: string | null; }[];
  cargos: { cargo: string; desde: string | null; hasta?: string | null; }[];
  candidaturas: { siglas: string; lema: string | null; validada: boolean; votos: number | null; fecha: string | null; proceso: string | null; }[];
  condecoraciones: { nombre: string; descripcion: string | null; emoji: string | null; fecha: string | null; }[];
};

const TIPO_PROCESO: Record<string, string> = { referendum: "Referéndum", generales: "Elecciones generales", regionales: "Elecciones regionales" };
const ESTADO_TRAMITE: Record<string, { texto: string; clase: string; }> = {
  recibido: { texto: "Recibido", clase: "info" }, en_revision: { texto: "En revisión", clase: "aviso" },
  resuelto: { texto: "Resuelto", clase: "ok" }, rechazado: { texto: "Rechazado", clase: "mal" }, cancelado: { texto: "Cancelado", clase: "neutro" },
};
const fmtHora = (s?: string | null) => s ? new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(s)) : "—";
const fmtCorta = (s?: string | null) => s ? new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(s)) : "—";
const PAISES = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["es"], { type: "region" }) : null;
const pais = (c: string | null) => { try { return c ? PAISES?.of(c) || c : null; } catch { return c; } };

function useCarga<T>(url: string, deps: unknown[] = []) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let vivo = true; setCargando(true); setError("");
    api<T>(url).then(d => { if (vivo) setDatos(d); }).catch(e => { if (vivo) setError(e.message); }).finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [url, version, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { datos, error, cargando, recargar: () => setVersion(v => v + 1), setDatos };
}

function Estado({ estado }: { estado: string }) {
  const e = ESTADO_TRAMITE[estado] || { texto: estado, clase: "neutro" };
  return <span className={`cpe-estado cpe-${e.clase}`}>{e.texto}</span>;
}
function Vacio({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return <div className="cpe-vacio">{icono}<p>{children}</p></div>;
}

// ── Resumen en la cabecera ──────────────────────────────────────────────────
export function ResumenCabecera({ resumen, onIr }: { resumen: Resumen | null; onIr: (tab: "bandeja" | "tramites" | "datos") => void; }) {
  if (!resumen) return <div className="cpe-resumen" aria-busy="true"><span className="cpe-pastilla cpe-cargando">Comprobando lo pendiente…</span></div>;
  const sinVotar = resumen.votaciones.filter(v => !v.votado).length;
  const dias = resumen.dpi?.dias;
  return <div className="cpe-resumen" aria-label="Resumen de lo pendiente">
    <button type="button" className="cpe-pastilla" data-alerta={sinVotar > 0} onClick={() => onIr("bandeja")}>
      <Vote size={14} />{sinVotar ? `${sinVotar} votación${sinVotar > 1 ? "es" : ""} abierta${sinVotar > 1 ? "s" : ""}` : "Sin votaciones pendientes"}
    </button>
    <button type="button" className="cpe-pastilla" data-alerta={dias != null && dias <= 30} onClick={() => onIr("bandeja")}>
      <CalendarClock size={14} />{dias == null ? "DPI sin fecha de caducidad" : dias < 0 ? "DPI caducado" : `DPI válido hasta ${fmtCorta(resumen.dpi?.valido_hasta)}`}
    </button>
    <button type="button" className="cpe-pastilla" onClick={() => onIr("datos")}>
      <Scale size={14} />{resumen.sanciones.ultimoAno ? `${resumen.sanciones.ultimoAno} sanción${resumen.sanciones.ultimoAno > 1 ? "es" : ""} este año` : "0 sanciones"}
    </button>
    {resumen.noLeidas > 0 && <button type="button" className="cpe-pastilla" data-alerta="true" onClick={() => onIr("bandeja")}><Bell size={14} />{resumen.noLeidas} aviso{resumen.noLeidas > 1 ? "s" : ""} sin leer</button>}
    {resumen.tramitesAbiertos > 0 && <button type="button" className="cpe-pastilla" onClick={() => onIr("tramites")}><FileText size={14} />{resumen.tramitesAbiertos} trámite{resumen.tramitesAbiertos > 1 ? "s" : ""} en curso</button>}
  </div>;
}

// ── App y notificaciones ────────────────────────────────────────────────────
export function TarjetaApp({ servidorPush }: { servidorPush: boolean }) {
  const { estado, instalar } = useInstalacion();
  const [push, setPush] = useState<EstadoPush | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { void estadoPush().then(setPush).catch(() => setPush("no-soportado")); }, [estado]);
  async function alternar() {
    setOcupado(true); setMsg("");
    try {
      const nuevo = push === "activo" ? await desactivarPush() : await activarPush();
      setPush(nuevo);
      if (nuevo === "sin-servidor") setMsg("Las notificaciones aún no están activadas en el servidor del Estado.");
      if (nuevo === "bloqueado") setMsg("Has bloqueado las notificaciones. Actívalas en los ajustes del navegador para esta web.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "No se pudo cambiar."); }
    finally { setOcupado(false); }
  }
  return <div className="cpe-app">
    <div className="cpe-app-icono"><img src="/pwa/icon-192.png" alt="" /></div>
    <div className="cpe-app-texto">
      <strong>{estado === "instalada" ? "Estás usando la app del Estado" : "Lleva la Carpeta en tu móvil"}</strong>
      {estado === "ios" && <p>En iPhone o iPad: abre esta página en Safari, pulsa <Share size={13} aria-label="Compartir" /> <b>Compartir</b> y luego <SquarePlus size={13} aria-hidden="true" /> <b>Añadir a pantalla de inicio</b>. Después podrás activar los avisos.</p>}
      {estado === "disponible" && <p>Instálala como una app: icono en tu pantalla de inicio, pantalla completa y avisos de votaciones y trámites.</p>}
      {estado === "no" && <p>Desde el móvil podrás añadirla a la pantalla de inicio. En el ordenador, usa el icono de instalar de la barra de direcciones.</p>}
      {push === "bloqueado" && !msg && <p className="cpe-app-msg">Las notificaciones están bloqueadas para esta web. Actívalas en los ajustes del navegador o del móvil.</p>}
      {estado === "instalada" && <p>Recibe avisos cuando se abra una votación o cambie el estado de tus trámites.</p>}
      {msg && <p className="cpe-app-msg" role="status">{msg}</p>}
    </div>
    <div className="cpe-app-botones">
      {estado === "disponible" && <button className="cp-btn" onClick={() => void instalar()}><Smartphone size={15} /> Instalar app</button>}
      {push && push !== "no-soportado" && push !== "requiere-instalar" && servidorPush &&
        <button className={`cp-btn ${push === "activo" ? "cp-btn-light" : ""}`} disabled={ocupado || push === "bloqueado"} onClick={() => void alternar()}>
          {push === "activo" ? <><BellOff size={15} /> Desactivar avisos</> : <><Bell size={15} /> Activar avisos</>}
        </button>}
    </div>
  </div>;
}

// ── Bandeja: lo pendiente + avisos del Estado ──────────────────────────────
export function Bandeja({ resumen, onCambio, irA }: { resumen: Resumen | null; onCambio: () => void; irA: (tab: "tramites" | "datos") => void; }) {
  const { datos, error, cargando, recargar } = useCarga<{ notificaciones: Notificacion[] }>("/api/citizen/bandeja");
  const lista = datos?.notificaciones || [];
  async function leer(ids?: number[]) {
    await api("/api/citizen/bandeja/leer", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) }).catch(() => {});
    recargar(); onCambio();
  }
  const pendientes: { icono: ReactNode; titulo: string; texto: string; accion?: ReactNode; urgente?: boolean }[] = [];
  for (const v of resumen?.votaciones || []) {
    pendientes.push(v.votado
      ? { icono: <CircleCheck size={20} />, titulo: v.titulo, texto: `${TIPO_PROCESO[v.tipo] || "Votación"} · Ya has votado. Tu voto es secreto: aquí solo consta que participaste.` }
      : { icono: <Vote size={20} />, titulo: v.titulo, urgente: true,
        texto: `Votación abierta · ${TIPO_PROCESO[v.tipo] || "Proceso electoral"}${v.region ? ` · ${v.region}` : ""}${v.fecha_fin ? ` · cierra el ${fmtHora(v.fecha_fin)}` : ""}`,
        accion: <a className="cp-btn" href="/electa"><Vote size={15} /> Votar en Electa</a> });
  }
  const dias = resumen?.dpi?.dias;
  if (dias != null && dias <= 60) pendientes.push({
    icono: <CalendarClock size={20} />, urgente: dias <= 15,
    titulo: dias < 0 ? "Tu DPI ha caducado" : `Tu DPI caduca en ${dias} día${dias === 1 ? "" : "s"}`,
    texto: `Válido hasta el ${fmtDate(resumen?.dpi?.valido_hasta)}. Renuévalo para seguir votando y haciendo trámites.`,
    accion: <a className="cp-btn" href="/dpi"><RefreshCw size={15} /> Renovar DPI</a>,
  });
  if (resumen?.sanciones.ultimoAno) pendientes.push({
    icono: <Scale size={20} />, titulo: `${resumen.sanciones.ultimoAno} sanción${resumen.sanciones.ultimoAno > 1 ? "es" : ""} en los últimos 12 meses`,
    texto: "Consulta el detalle en tus antecedentes. Si crees que es un error, puedes reclamar.",
    accion: <button className="cp-btn cp-btn-light" onClick={() => irA("datos")}>Ver antecedentes</button>,
  });
  if (resumen?.tramitesAbiertos) pendientes.push({
    icono: <FileText size={20} />, titulo: `${resumen.tramitesAbiertos} trámite${resumen.tramitesAbiertos > 1 ? "s" : ""} en curso`,
    texto: "Te avisaremos aquí cuando cambie su estado.",
    accion: <button className="cp-btn cp-btn-light" onClick={() => irA("tramites")}>Ver trámites</button>,
  });

  return <>
    <Panel title="Lo que tienes pendiente" eyebrow="Bandeja del Estado" action={<Inbox size={26} />}>
      {!resumen ? <p className="cp-sub">Comprobando…</p> : pendientes.length ? <div className="cpe-lista">
        {pendientes.map((p, i) => <div key={i} className="cpe-item" data-urgente={p.urgente || undefined}>
          <span className="cpe-item-icono">{p.icono}</span>
          <div className="cpe-item-texto"><strong>{p.titulo}</strong><small>{p.texto}</small></div>
          {p.accion && <div className="cpe-item-accion">{p.accion}</div>}
        </div>)}
      </div> : <Vacio icono={<CircleCheck size={28} />}>Estás al día. No tienes votaciones, caducidades ni trámites pendientes.</Vacio>}
    </Panel>
    <NotificacionesOficiales />
    <Panel title="Avisos" eyebrow="Notificaciones del Estado" action={lista.some(n => !n.leida) ? <button className="cp-btn cp-btn-light" onClick={() => void leer()}>Marcar todo como leído</button> : <Bell size={26} />}>
      {error && <p className="cp-notice cp-danger">{error}</p>}
      {cargando && !datos ? <p className="cp-sub">Cargando avisos…</p> : lista.length ? <div className="cpe-lista">
        {lista.map(n => <div key={n.id} className="cpe-item cpe-aviso" data-leida={n.leida || undefined}>
          <span className="cpe-item-icono">{n.tipo === "votacion" ? <Vote size={19} /> : n.tipo === "tramite" ? <FileText size={19} /> : <Bell size={19} />}</span>
          <div className="cpe-item-texto">
            <strong>{!n.leida && <span className="cpe-punto" aria-label="Sin leer" />}{n.titulo}</strong>
            {n.cuerpo && <small className="cpe-cuerpo">{n.cuerpo}</small>}
            <small>{fmtHora(n.fecha)}{n.general ? " · Para todos los ciudadanos" : ""}</small>
          </div>
          <div className="cpe-item-accion">
            {n.enlace && <a className="cp-btn cp-btn-light" href={n.enlace} onClick={() => { if (!n.leida) void leer([n.id]); }}>Abrir</a>}
            {!n.leida && <button className="cp-icon-btn cpe-icono-btn" aria-label="Marcar como leído" title="Marcar como leído" onClick={() => void leer([n.id])}><CircleCheck size={16} /></button>}
          </div>
        </div>)}
      </div> : <Vacio icono={<Bell size={28} />}>Aún no has recibido avisos. Aquí llegarán las respuestas a tus trámites y los comunicados del Estado.</Vacio>}
    </Panel>
    <Panel title="App y notificaciones" eyebrow="En tu móvil" action={<Smartphone size={26} />}>
      <TarjetaApp servidorPush={resumen?.push ?? false} />
    </Panel>
  </>;
}

// ── Notificaciones oficiales firmadas ──────────────────────────────────────
function NotificacionesOficiales() {
  const { datos, recargar } = useCarga<{ notificaciones: NotiOficial[] }>("/api/citizen/notificaciones-oficiales");
  const lista = datos?.notificaciones || [];
  if (!lista.length) return null;
  return <Panel title="Notificaciones oficiales" eyebrow="Documentos firmados por la Administración" action={<FileSignature size={26} />}>
    <div className="cpe-lista">
      {lista.map(n => <div key={n.csv} className="cpe-item" data-urgente={!n.abierta_at || undefined}>
        <span className="cpe-item-icono"><FileSignature size={19} /></span>
        <div className="cpe-item-texto">
          <strong>{!n.abierta_at && <span className="cpe-punto" aria-label="Sin abrir" />}{n.titulo}</strong>
          <small>{n.firmante ? `Firmada por ${n.firmante.nombre} · ${n.firmante.cargo}` : "Firmada electrónicamente"}{n.expediente ? ` · ${n.expediente}` : ""}</small>
          <small>{fmtHora(n.emitida_at)} · CSV {n.csv}{n.abierta_at ? ` · Abierta el ${fmtHora(n.abierta_at)}` : " · Sin abrir"}</small>
        </div>
        <div className="cpe-item-accion">
          <a className="cp-btn" href={`/api/citizen/notificaciones-oficiales/${n.csv}/pdf`} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(recargar, 1500)}>Abrir PDF</a>
          <a className="cp-icon-btn cpe-icono-btn" href={`/verificar/${n.csv}`} target="_blank" rel="noreferrer" aria-label="Verificar firma" title="Verificar firma"><ShieldCheck size={16} /></a>
        </div>
      </div>)}
    </div>
    <p className="cp-sub" style={{ marginTop: 12 }}>Al abrir una notificación por primera vez queda registrada la fecha de lectura (acuse de recibo). Cualquiera puede comprobar su firma con el código CSV.</p>
  </Panel>;
}

// ── Trámites ────────────────────────────────────────────────────────────────
const AYUDA_TRAMITE: Record<string, string> = {
  cambio_datos: "Corrige un dato de tu DPI (nombre, apellidos, fecha…). Indica qué dato cambia y el valor correcto.",
  cambio_region: "Pide el traslado a otra región del Estado.",
  matrimonio: "Solicita el matrimonio con otro ciudadano. El Registro Civil lo confirmará con los dos en Discord.",
  adopcion: "Solicita adoptar a otro ciudadano. El Registro Civil lo confirmará con ambos en Discord.",
  denuncia: "Denuncia un hecho ante la CPNP. Recibirás un número de expediente para seguirla.",
  reclamacion: "Reclama una sanción, una multa o una decisión de la Administración.",
  afiliacion: "Pide afiliarte a un partido. El partido y la Administración lo revisarán.",
  baja_partido: "Solicita darte de baja de un partido.",
  candidatura: "Presenta tu candidatura a un proceso electoral.",
  borrado_datos: "Pide que se borren tus datos del Estado. Se revisará a mano: perderás tu DPI y tu carpeta.",
  otro: "Cualquier otra solicitud a la Administración.",
};
const CAMPOS_DPI = ["Nombre", "Apellidos", "Fecha de nacimiento", "Género"];

export function Tramites({ onCambio, regiones }: { onCambio: () => void; regiones: string[]; }) {
  const { datos, error, cargando, recargar } = useCarga<{ tramites: Tramite[]; tipos: Record<string, string> }>("/api/citizen/tramites");
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState("cambio_datos");
  const [asunto, setAsunto] = useState("");
  const [detalle, setDetalle] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [partidos, setPartidos] = useState<{ siglas: string; nombre: string }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const tipos = datos?.tipos || {};
  useEffect(() => {
    if (abierto && ["afiliacion", "baja_partido", "candidatura"].includes(tipo) && !partidos.length)
      void api<{ partidos: { siglas: string; nombre: string }[] }>("/api/citizen/partidos").then(d => setPartidos(d.partidos)).catch(() => {});
  }, [abierto, tipo, partidos.length]);
  function asuntoPorDefecto(t: string, e: Record<string, string>) {
    if (t === "cambio_datos" && e.campo) return `Cambio de ${e.campo.toLowerCase()}`;
    if (t === "cambio_region" && e.region) return `Traslado a ${e.region}`;
    if ((t === "afiliacion" || t === "baja_partido") && e.partido) return `${t === "afiliacion" ? "Afiliación a" : "Baja de"} ${e.partido}`;
    if (t === "matrimonio") return "Solicitud de matrimonio";
    if (t === "adopcion") return "Solicitud de adopción";
    if (t === "borrado_datos") return "Supresión de mis datos";
    return "";
  }
  async function enviar(ev: React.FormEvent) {
    ev.preventDefault(); setEnviando(true); setMsg(null);
    try {
      const a = asunto.trim() || asuntoPorDefecto(tipo, extra);
      const r = await api<{ tramite: Tramite }>("/api/citizen/tramites", { method: "POST", body: JSON.stringify({ tipo, asunto: a, detalle, datos: extra }) });
      setMsg({ ok: true, texto: `Trámite registrado con el expediente ${r.tramite.numero}.` });
      setAsunto(""); setDetalle(""); setExtra({}); setAbierto(false); recargar(); onCambio();
    } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "No se pudo enviar." }); }
    finally { setEnviando(false); }
  }
  async function cancelar(numero: string) {
    if (!window.confirm(`¿Cancelar el trámite ${numero}?`)) return;
    try { await api(`/api/citizen/tramites/${encodeURIComponent(numero)}/cancelar`, { method: "POST" }); recargar(); onCambio(); }
    catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "No se pudo cancelar." }); }
  }
  const set = (k: string, v: string) => setExtra(x => ({ ...x, [k]: v }));
  return <>
    <Panel title="Mis trámites" eyebrow="Sede electrónica" action={!abierto ? <button className="cp-btn" onClick={() => { setAbierto(true); setMsg(null); }}><Plus size={15} /> Nuevo trámite</button> : <FileText size={26} />}>
      {msg && <p className={`cp-notice ${msg.ok ? "" : "cp-danger"}`} role="status" style={{ marginBottom: 16 }}>{msg.texto}</p>}
      {abierto && <form className="cp-form cpe-form" onSubmit={e => void enviar(e)}>
        <div className="cpe-form-cabecera"><strong>Nueva solicitud</strong><button type="button" className="cp-icon-btn cpe-icono-btn" aria-label="Cerrar" onClick={() => setAbierto(false)}><X size={16} /></button></div>
        <label><span className="cp-label">Tipo de trámite</span>
          <select className="cp-input" value={tipo} onChange={e => { setTipo(e.target.value); setExtra({}); }}>
            {Object.entries(tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <p className="cp-sub cpe-ayuda">{AYUDA_TRAMITE[tipo]}</p>
        {tipo === "cambio_datos" && <div className="cp-two">
          <label><span className="cp-label">Dato que cambia</span><select className="cp-input" required value={extra.campo || ""} onChange={e => set("campo", e.target.value)}><option value="">Elige…</option>{CAMPOS_DPI.map(c => <option key={c}>{c}</option>)}</select></label>
          <label><span className="cp-label">Valor correcto</span><input className="cp-input" required maxLength={120} value={extra.valor_nuevo || ""} onChange={e => set("valor_nuevo", e.target.value)} /></label>
        </div>}
        {tipo === "cambio_region" && <label><span className="cp-label">Nueva región</span>
          {regiones.length ? <select className="cp-input" required value={extra.region || ""} onChange={e => set("region", e.target.value)}><option value="">Elige…</option>{regiones.map(r => <option key={r}>{r}</option>)}</select>
            : <input className="cp-input" required maxLength={60} value={extra.region || ""} onChange={e => set("region", e.target.value)} />}</label>}
        {(tipo === "matrimonio" || tipo === "adopcion") && <label><span className="cp-label">ID de Discord de la otra persona</span>
          <input className="cp-input" required inputMode="numeric" pattern="\d{15,22}" placeholder="Ej. 123456789012345678" value={extra.persona_id || ""} onChange={e => set("persona_id", e.target.value.trim())} />
          <small className="cp-sub">En Discord: clic derecho sobre su nombre → Copiar ID de usuario.</small></label>}
        {["afiliacion", "baja_partido", "candidatura"].includes(tipo) && <label><span className="cp-label">Partido</span>
          <select className="cp-input" required={tipo !== "candidatura"} value={extra.partido || ""} onChange={e => set("partido", e.target.value)}><option value="">{tipo === "candidatura" ? "Independiente" : "Elige…"}</option>{partidos.map(p => <option key={p.siglas} value={p.siglas}>{p.nombre} ({p.siglas})</option>)}</select></label>}
        <label><span className="cp-label">Asunto {asuntoPorDefecto(tipo, extra) ? "(opcional)" : ""}</span>
          <input className="cp-input" maxLength={120} required={!asuntoPorDefecto(tipo, extra)} value={asunto} placeholder={asuntoPorDefecto(tipo, extra) || "Resume tu solicitud"} onChange={e => setAsunto(e.target.value)} /></label>
        <label><span className="cp-label">Explicación {["denuncia", "reclamacion"].includes(tipo) ? "(mínimo 20 caracteres)" : "(opcional)"}</span>
          <textarea className="cp-input cpe-textarea" maxLength={2000} rows={4} required={["denuncia", "reclamacion"].includes(tipo)} minLength={["denuncia", "reclamacion"].includes(tipo) ? 20 : undefined} value={detalle} onChange={e => setDetalle(e.target.value)} placeholder={tipo === "denuncia" ? "Qué pasó, cuándo, dónde y quién estaba implicado. Puedes pegar enlaces a mensajes de Discord." : ""} /></label>
        <div className="cpe-form-botones"><button className="cp-btn" disabled={enviando}><Send size={15} />{enviando ? "Enviando…" : "Enviar solicitud"}</button><button type="button" className="cp-btn cp-btn-light" onClick={() => setAbierto(false)}>Cancelar</button></div>
      </form>}
      {error && <p className="cp-notice cp-danger">{error}</p>}
      {cargando && !datos ? <p className="cp-sub">Cargando trámites…</p> : datos?.tramites.length ? <div className="cpe-lista" style={{ marginTop: abierto ? 22 : 0 }}>
        {datos.tramites.map(t => <details key={t.numero} className="cpe-tramite">
          <summary>
            <span className="cpe-item-icono"><FileText size={19} /></span>
            <span className="cpe-item-texto"><strong>{t.asunto}</strong><small>{t.numero} · {tipos[t.tipo] || t.tipo} · {fmtCorta(t.created_at)}</small></span>
            <Estado estado={t.estado} />
          </summary>
          <ol className="cpe-pasos" aria-label="Seguimiento">
            <li data-hecho="true"><b>Recibido</b><small>{fmtHora(t.created_at)}</small></li>
            <li data-hecho={["en_revision", "resuelto", "rechazado"].includes(t.estado)}><b>En revisión</b></li>
            <li data-hecho={["resuelto", "rechazado", "cancelado"].includes(t.estado)} data-mal={t.estado === "rechazado" || t.estado === "cancelado" || undefined}>
              <b>{t.estado === "rechazado" ? "Rechazado" : t.estado === "cancelado" ? "Cancelado" : "Resuelto"}</b>{["resuelto", "rechazado", "cancelado"].includes(t.estado) && <small>{fmtHora(t.updated_at)}</small>}</li>
          </ol>
          {t.detalle && <p className="cpe-detalle">{t.detalle}</p>}
          {Object.keys(t.datos || {}).length > 0 && <p className="cp-sub">{Object.entries(t.datos).map(([k, v]) => `${k.replace("_", " ")}: ${v}`).join(" · ")}</p>}
          {t.respuesta && <div className="cp-notice"><b>Respuesta de la Administración:</b> {t.respuesta}</div>}
          {!!t.notificaciones?.length && <div className="cpe-lista" style={{ marginTop: 8 }}>{t.notificaciones.map(n => <a key={n.csv} className="cp-certificate cpe-noti-link" href={`/api/citizen/notificaciones-oficiales/${n.csv}/pdf`} target="_blank" rel="noreferrer">
            <span style={{ display: "flex", gap: 10, alignItems: "center" }}><FileSignature size={19} /><span><strong>{n.titulo}</strong><small>Notificación firmada · {n.csv} · {fmtCorta(n.emitida_at)}</small></span></span><span className="cp-btn cp-btn-light">Abrir PDF</span></a>)}</div>}
          {t.estado === "recibido" && <button className="cp-btn cp-btn-light" style={{ marginTop: 10 }} onClick={() => void cancelar(t.numero)}><X size={14} /> Cancelar trámite</button>}
        </details>)}
      </div> : !abierto && <Vacio icono={<FileText size={28} />}>No has presentado ningún trámite. Pulsa «Nuevo trámite» para empezar.</Vacio>}
    </Panel>
    <Hacienda />
  </>;
}

// ── Hacienda ───────────────────────────────────────────────────────────────
export function Hacienda() {
  const { datos, error, cargando, recargar } = useCarga<{ movimientos: Movimiento[]; mes: { ingresos: number; gastos: number } }>("/api/citizen/hacienda");
  const [todos, setTodos] = useState(false);
  const lista = datos?.movimientos || [];
  return <Panel title="Hacienda" eyebrow="Mis movimientos de Panedas" action={<button className="cp-btn cp-btn-light" onClick={recargar} disabled={cargando}><RefreshCw size={15} /> Actualizar</button>}>
    {error && <p className="cp-notice cp-danger">{error}</p>}
    {datos && <div className="cp-two" style={{ marginBottom: 16 }}>
      <div className="cp-fact"><small>Ingresos (30 días)</small><strong className="cpe-mas">+{fmtNum(datos.mes.ingresos)} Ᵽ</strong></div>
      <div className="cp-fact"><small>Gastos (30 días)</small><strong className="cpe-menos">−{fmtNum(datos.mes.gastos)} Ᵽ</strong></div>
    </div>}
    {cargando && !datos ? <p className="cp-sub">Consultando movimientos…</p> : lista.length ? <>
      <ul className="cpe-movimientos">
        {(todos ? lista : lista.slice(0, 12)).map((m, i) => <li key={i}>
          <span className={`cpe-mov-icono ${m.importe > 0 ? "cpe-mas" : "cpe-menos"}`}>{m.importe > 0 ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
          <span className="cpe-item-texto"><strong>{m.concepto}</strong><small>{m.origen} · {fmtHora(m.fecha)}</small></span>
          <b className={m.importe > 0 ? "cpe-mas" : "cpe-menos"}>{m.importe > 0 ? "+" : "−"}{fmtNum(Math.abs(m.importe))} Ᵽ</b>
        </li>)}
      </ul>
      {lista.length > 12 && <button className="cp-btn cp-btn-light" style={{ marginTop: 12 }} onClick={() => setTodos(t => !t)}>{todos ? "Ver menos" : `Ver los ${lista.length} movimientos`}</button>}
    </> : <Vacio icono={<Landmark size={28} />}>No constan movimientos registrados de BetPan, Pokémon ni CaixaPan.</Vacio>}
    <p className="cp-sub" style={{ marginTop: 14 }}>El Estado Paniense no cobra impuestos por ahora. Si algún día los hay, aparecerán aquí.</p>
  </Panel>;
}

// ── Identidad: QR del DPI e historial ──────────────────────────────────────
export function DpiQr({ dpi }: { dpi: string }) {
  const [src, setSrc] = useState("");
  const url = `${window.location.origin}/api/dpi/verify/${encodeURIComponent(dpi.replace(/^DPI - /, ""))}`;
  useEffect(() => { void QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M", color: { dark: "#2b1d33", light: "#ffffff" } }).then(setSrc); }, [url]);
  return <div className="cpe-qr">
    {src ? <img src={src} alt="Código QR para verificar tu DPI" /> : <div className="cpe-qr-hueco" />}
    <div><p className="cpe-qr-titulo"><QrCode size={16} /> Verificación del DPI</p>
      <p className="cp-sub">Enséñalo a la CPNP o a un ministerio: al escanearlo se abre la página oficial que confirma que tu documento es auténtico.</p>
      <a className="cp-btn cp-btn-light" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Ver página de verificación</a></div>
  </div>;
}

export function HistorialCiudadano() {
  const { datos, error, cargando } = useCarga<Historial>("/api/citizen/historial");
  const hitos: { fecha: string | null; icono: ReactNode; texto: string; detalle?: string }[] = [];
  if (datos) {
    if (datos.alta) hitos.push({ fecha: datos.alta, icono: <BadgeCheck size={16} />, texto: "Alta como ciudadano verificado" });
    if (datos.dpi_emitido) hitos.push({ fecha: datos.dpi_emitido, icono: <FileText size={16} />, texto: "Emisión del DPI actual" });
    for (const p of datos.partidos) hitos.push({ fecha: p.desde, icono: <Flag size={16} />, texto: p.lider ? `Líder de ${p.nombre}` : `Afiliación a ${p.nombre}`, detalle: p.siglas });
    for (const c of datos.cargos) hitos.push({ fecha: c.desde, icono: <Briefcase size={16} />, texto: c.cargo, detalle: c.hasta ? `hasta ${fmtCorta(c.hasta)}` : "en activo" });
    for (const c of datos.candidaturas) hitos.push({ fecha: c.fecha, icono: <Vote size={16} />, texto: `Candidatura${c.proceso ? ` a «${c.proceso}»` : ""}`, detalle: [c.siglas, c.validada ? "validada" : "pendiente de validar", c.votos != null ? `${fmtNum(c.votos)} votos` : ""].filter(Boolean).join(" · ") });
    for (const c of datos.condecoraciones) hitos.push({ fecha: c.fecha, icono: <Medal size={16} />, texto: `${c.emoji ? `${c.emoji} ` : ""}${c.nombre}`, detalle: c.descripcion || undefined });
    hitos.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));
  }
  return <Panel title="Mi trayectoria" eyebrow="Historial del ciudadano" action={<History size={26} />}>
    {error && <p className="cp-notice cp-danger">{error}</p>}
    {cargando ? <p className="cp-sub">Reconstruyendo tu historial…</p> : hitos.length ? <ol className="cpe-linea">
      {hitos.map((h, i) => <li key={i}><span className="cpe-linea-icono">{h.icono}</span><div><strong>{h.texto}</strong><small>{h.fecha ? fmtDate(h.fecha) : "Fecha no registrada"}{h.detalle ? ` · ${h.detalle}` : ""}</small></div></li>)}
    </ol> : <Vacio icono={<History size={28} />}>Tu historial empezará a llenarse con tus afiliaciones, cargos, candidaturas y condecoraciones.</Vacio>}
    {datos && !datos.partidos.length && <p className="cp-sub" style={{ marginTop: 12 }}>No estás afiliado a ningún partido. Puedes solicitarlo desde Trámites.</p>}
  </Panel>;
}

// ── Mis datos: antecedentes, certificado, accesos y descarga ───────────────
export function MisDatos({ onSolicitarBorrado }: { onSolicitarBorrado: () => void; }) {
  const ant = useCarga<{ sanciones: Sancion[]; certificados: CertEmitido[] }>("/api/citizen/antecedentes");
  const acc = useCarga<{ accesos: Acceso[] }>("/api/citizen/accesos");
  const [cert, setCert] = useState<Certificado | null>(null);
  const [emitiendo, setEmitiendo] = useState(false);
  const [msg, setMsg] = useState("");
  const hace12m = Date.now() - 365 * 864e5;
  const sanciones = ant.datos?.sanciones || [];
  const recientes = sanciones.filter(s => new Date(s.fecha).getTime() > hace12m);
  async function emitir() {
    setEmitiendo(true); setMsg("");
    try { setCert(await api<Certificado>("/api/citizen/certificados/buena-conducta", { method: "POST" })); ant.recargar(); acc.recargar(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "No se pudo emitir."); }
    finally { setEmitiendo(false); }
  }
  async function verEmitido(c: CertEmitido) {
    // Reconstruye el papel con los datos de la verificación pública.
    try {
      const r = await api<{ certificado: Certificado & { emitido: string } }>(`/api/verificar/${c.codigo}`);
      setCert({ ...r.certificado, codigo: c.codigo, dpi: r.certificado.dpi });
    } catch (e) { setMsg(e instanceof Error ? e.message : "No se pudo abrir."); }
  }
  return <>
    <Panel title="Antecedentes" eyebrow="Registro de sanciones" action={<Scale size={26} />}>
      {ant.error && <p className="cp-notice cp-danger">{ant.error}</p>}
      {ant.cargando && !ant.datos ? <p className="cp-sub">Consultando el registro de la moderación…</p> : <>
        <div className="cpe-veredicto" data-limpio={!recientes.length}>
          {recientes.length ? <CircleX size={26} /> : <ShieldCheck size={26} />}
          <div><strong>{recientes.length ? `${recientes.length} anotación${recientes.length > 1 ? "es" : ""} en los últimos 12 meses` : "Sin antecedentes en los últimos 12 meses"}</strong>
            <small>{sanciones.length} en total desde que hay registros. Datos del bot de moderación del servidor.</small></div>
        </div>
        {sanciones.length > 0 && <ul className="cpe-movimientos" style={{ marginTop: 14 }}>
          {sanciones.slice(0, 20).map(s => <li key={s.numero}>
            <span className="cpe-mov-icono cpe-menos"><Scale size={15} /></span>
            <span className="cpe-item-texto"><strong>{s.nombre}</strong><small>Caso #{s.numero} · {fmtCorta(s.fecha)}{s.motivo ? ` · ${s.motivo}` : ""}</small></span>
          </li>)}
        </ul>}
        <div className="cpe-cert-cabecera">
          <div><strong>Certificado de buena conducta</strong><small className="cp-sub">Documento con código QR que cualquiera puede comprobar. Válido 90 días.</small></div>
          <button className="cp-btn" disabled={emitiendo} onClick={() => void emitir()}><FileText size={15} />{emitiendo ? "Emitiendo…" : "Emitir certificado"}</button>
        </div>
        {msg && <p className="cp-notice cp-danger" role="alert">{msg}</p>}
        {!!ant.datos?.certificados.length && <div className="cpe-lista" style={{ marginTop: 12 }}>
          {ant.datos.certificados.map(c => <div className="cp-certificate" key={c.codigo}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}><FileText size={21} /><div><strong>Buena conducta · {c.resultado === "sin_antecedentes" ? "Sin antecedentes" : "Con anotaciones"}</strong><small>Código {c.codigo} · emitido {fmtCorta(c.emitido)} · {new Date(c.caduca).getTime() > Date.now() ? `válido hasta ${fmtCorta(c.caduca)}` : "caducado"}</small></div></div>
            <button className="cp-btn cp-btn-light" onClick={() => void verEmitido(c)}><Printer size={15} /> Ver</button>
          </div>)}
        </div>}
        <p className="cp-sub" style={{ marginTop: 12 }}>¿No estás de acuerdo con una sanción? Presenta una reclamación desde Trámites.</p>
      </>}
    </Panel>

    <Panel title="Mis datos" eyebrow="Transparencia" action={<ShieldCheck size={26} />}>
      <p className="cp-sub">El Estado guarda tu DPI, tu perfil de Discord (nombre y avatar), tu nivel y experiencia, tu dinero y movimientos, tus Pokémon, tus trámites, tus sanciones y el registro de accesos a esta carpeta. Tu voto en Electa es secreto: solo consta que participaste.</p>
      <div className="cpe-form-botones" style={{ marginTop: 16 }}>
        <a className="cp-btn" href="/api/citizen/mis-datos" download onClick={() => window.setTimeout(acc.recargar, 1500)}><Download size={15} /> Descargar todos mis datos</a>
        <button className="cp-btn cp-btn-light" onClick={onSolicitarBorrado}><Trash2 size={15} /> Pedir que se borren</button>
      </div>
    </Panel>

    <Panel title="Registro de accesos" eyebrow="Quién ha consultado tu carpeta" action={<Clock size={26} />}>
      {acc.error && <p className="cp-notice cp-danger">{acc.error}</p>}
      {acc.cargando && !acc.datos ? <p className="cp-sub">Cargando…</p> : acc.datos?.accesos.length ? <ul className="cpe-movimientos">
        {acc.datos.accesos.map((a, i) => <li key={i}>
          <span className="cpe-mov-icono"><Smartphone size={15} /></span>
          <span className="cpe-item-texto"><strong>{a.accion}</strong><small>{[a.dispositivo, pais(a.pais)].filter(Boolean).join(" · ") || "Dispositivo desconocido"}</small></span>
          <small className="cpe-hora">{fmtHora(a.created_at)}</small>
        </li>)}
      </ul> : <Vacio icono={<Clock size={28} />}>Aún no hay accesos registrados.</Vacio>}
      <p className="cp-sub" style={{ marginTop: 12 }}>Solo tú puedes abrir tu carpeta. No guardamos tu IP: solo el tipo de dispositivo y el país aproximado. Si ves un acceso que no reconoces, cierra sesión en Discord y cambia tu contraseña.</p>
    </Panel>
    {cert && <CertificadoPapel cert={cert} onCerrar={() => setCert(null)} />}
  </>;
}

function CertificadoPapel({ cert, onCerrar }: { cert: Certificado; onCerrar: () => void; }) {
  const [qr, setQr] = useState("");
  const url = `${window.location.origin}/verificar/${cert.codigo}`;
  useEffect(() => { void QRCode.toDataURL(url, { margin: 1, width: 300 }).then(setQr); }, [url]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [onCerrar]);
  const limpio = cert.resultado === "sin_antecedentes";
  return <div className="cpe-modal" role="dialog" aria-modal="true" aria-label="Certificado de buena conducta" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
    <div className="cpe-modal-caja">
      <div className="cpe-modal-barra"><button className="cp-btn" onClick={() => window.print()}><Printer size={15} /> Imprimir o guardar PDF</button><button className="cp-btn cp-btn-light" onClick={onCerrar}><X size={15} /> Cerrar</button></div>
      <article className="cpe-papel" id="cpe-papel">
        <header><img src="/logo.png" alt="" /><div><p>ESTADO PANIENSE</p><p>Ministerio del Interior · Registro de Antecedentes</p></div></header>
        <h2>Certificado de buena conducta</h2>
        <p>El Registro de Antecedentes del Estado Paniense <b>CERTIFICA</b> que <b>{cert.nombre}</b>, con DPI <b>{cert.dpi}</b>{cert.region ? <>, residente en la región de <b>{cert.region}</b></> : null},</p>
        <p className={`cpe-papel-resultado ${limpio ? "ok" : "mal"}`}>{limpio ? `NO CONSTAN sanciones en los últimos ${cert.periodo_meses} meses.` : `${cert.anotaciones > 1 ? "CONSTAN" : "CONSTA"} ${cert.anotaciones} anotación${cert.anotaciones > 1 ? "es" : ""} en los últimos ${cert.periodo_meses} meses.`}</p>
        <p>Y para que conste a los efectos oportunos, se expide el presente certificado, válido durante 90 días desde su emisión.</p>
        <footer>
          {qr && <img src={qr} alt="Código QR de verificación" />}
          <div><p><b>Código de verificación:</b> {cert.codigo}</p><p>Compruébalo en {window.location.host}/verificar/{cert.codigo}</p><p className="cpe-papel-nota">Documento del juego de rol del Estado Paniense en Discord. Sin validez legal real.</p></div>
        </footer>
      </article>
    </div>
  </div>;
}

export const CSS_ESTADO = `
.cpe-resumen{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.cpe-pastilla{display:inline-flex;align-items:center;gap:7px;border-radius:999px;padding:8px 13px;font-size:12px;font-weight:700;border:1px solid rgba(123,90,138,.18);background:rgba(255,255,255,.62);color:#5e4669;cursor:pointer;line-height:1.2;transition:background .15s}
.cpe-noti-link{text-decoration:none;color:inherit}
.cpe-noti-link small{display:block;font-size:12px;color:var(--cp-muted)}
.cpe-pastilla:hover{background:rgba(255,255,255,.9)}
.cpe-pastilla[data-alerta=true]{background:#64406f;border-color:#64406f;color:#fff}
.cpe-cargando{cursor:default;opacity:.7}
.cpe-lista{display:grid;gap:10px}
.cpe-item,.cpe-tramite>summary{display:flex;align-items:center;gap:13px;padding:14px;border-radius:17px;border:1px solid rgba(143,114,158,.14);background:rgba(255,255,255,.55);min-width:0}
.cpe-item[data-urgente]{border-color:rgba(100,64,111,.45);box-shadow:inset 3px 0 0 #64406f}
.cpe-item[data-leida]{opacity:.72}
.cpe-item-icono{flex:0 0 auto;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:rgba(100,64,111,.1);color:#64406f}
.cpe-item-texto{display:grid;gap:3px;min-width:0;flex:1}
.cpe-item-texto strong{font-size:14px;line-height:1.35;display:flex;align-items:center;gap:7px}
.cpe-item-texto small{font-size:12px;color:var(--cp-muted);line-height:1.45;overflow-wrap:anywhere}
.cpe-cuerpo{white-space:pre-line}
.cpe-item-accion{display:flex;gap:8px;align-items:center;flex:0 0 auto}
.cpe-punto{width:8px;height:8px;border-radius:50%;background:#c2416b;flex:0 0 auto}
.cpe-icono-btn{display:grid;place-items:center;width:36px;height:36px;border-radius:11px;border:1px solid rgba(136,103,152,.24);background:rgba(255,255,255,.6);color:inherit;cursor:pointer}
.cpe-vacio{display:grid;justify-items:center;gap:10px;text-align:center;padding:22px 10px;color:var(--cp-muted)}
.cpe-vacio p{max-width:420px;font-size:13px;line-height:1.6}
.cpe-app{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.cpe-app-icono img{width:64px;height:64px;border-radius:16px;box-shadow:0 6px 18px rgba(60,30,70,.18);background:#f6f0fa}
.cpe-app-texto{flex:1 1 260px;display:grid;gap:5px}
.cpe-app-texto strong{font-size:15px}
.cpe-app-texto p{font-size:13px;line-height:1.6;color:var(--cp-muted)}
.cpe-app-texto svg{display:inline;vertical-align:-2px}
.cpe-app-msg{color:inherit!important;font-weight:650}
.cpe-app-botones{display:flex;gap:8px;flex-wrap:wrap}
.cpe-form{max-width:none;padding:18px;border-radius:19px;border:1px solid rgba(143,114,158,.16);background:rgba(255,255,255,.45)}
.cpe-form-cabecera{display:flex;justify-content:space-between;align-items:center}
.cpe-form-cabecera strong{font-size:16px}
.cpe-ayuda{margin-top:-8px}
.cpe-textarea{resize:vertical;min-height:96px;font-family:inherit;line-height:1.5}
.cpe-form-botones{display:flex;gap:10px;flex-wrap:wrap}
.cpe-tramite>summary{cursor:pointer;list-style:none}
.cpe-tramite>summary::-webkit-details-marker{display:none}
.cpe-tramite[open]>summary{border-bottom-left-radius:6px;border-bottom-right-radius:6px}
.cpe-tramite>:not(summary){margin:10px 4px 0}
.cpe-estado{flex:0 0 auto;font-size:11px;font-weight:760;padding:5px 10px;border-radius:999px;border:1px solid transparent}
.cpe-info{background:#e8eefc;color:#2f4f8f}.cpe-estado.cpe-aviso{background:#fff3d9;color:#8a5a00}.cpe-ok{background:#e3f5e8;color:#22673a}.cpe-mal{background:#ffe6eb;color:#97304f}.cpe-neutro{background:rgba(0,0,0,.06);color:#6b6070}
.cpe-pasos{display:flex;gap:6px;list-style:none;padding:0;counter-reset:p}
.cpe-pasos li{flex:1;display:grid;gap:2px;padding:9px 10px;border-radius:12px;border:1px dashed rgba(143,114,158,.3);font-size:12px;color:var(--cp-muted)}
.cpe-pasos li[data-hecho=true]{border-style:solid;border-color:rgba(46,125,72,.35);background:rgba(46,125,72,.07);color:inherit}
.cpe-pasos li[data-mal]{border-color:rgba(171,48,79,.35);background:rgba(171,48,79,.07)}
.cpe-pasos small{font-size:11px;opacity:.8}
.cpe-detalle{font-size:13px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere}
.cpe-movimientos{list-style:none;padding:0;display:grid;gap:2px}
.cpe-movimientos li{display:flex;align-items:center;gap:12px;padding:10px 4px;border-bottom:1px solid rgba(143,114,158,.13);min-width:0}
.cpe-movimientos li:last-child{border-bottom:0}
.cpe-movimientos b{flex:0 0 auto;font-size:14px}
.cpe-mov-icono{flex:0 0 auto;display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(100,64,111,.09);color:#64406f}
.cpe-mas{color:#24804a!important}.cpe-menos{color:#b23a5c!important}
.cpe-mov-icono.cpe-mas{background:rgba(36,128,74,.1)}.cpe-mov-icono.cpe-menos{background:rgba(178,58,92,.1)}
.cpe-hora{flex:0 0 auto;font-size:11px;color:var(--cp-muted)}
.cpe-qr{display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-top:16px;padding:16px;border-radius:18px;border:1px solid rgba(143,114,158,.14);background:rgba(255,255,255,.55)}
.cpe-qr img,.cpe-qr-hueco{width:132px;height:132px;border-radius:12px;background:#fff;padding:6px;box-sizing:border-box;flex:0 0 auto}
.cpe-qr>div{flex:1 1 220px;display:grid;gap:8px;justify-items:start}
.cpe-qr-titulo{display:flex;align-items:center;gap:7px;font-weight:800;font-size:14px}
.cpe-linea{list-style:none;padding:0;display:grid;gap:0;position:relative}
.cpe-linea li{display:flex;gap:12px;padding:0 0 16px;position:relative}
.cpe-linea li:not(:last-child)::before{content:"";position:absolute;left:15px;top:32px;bottom:2px;width:2px;background:rgba(100,64,111,.15)}
.cpe-linea-icono{flex:0 0 auto;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:rgba(100,64,111,.1);color:#64406f}
.cpe-linea div{display:grid;gap:3px;padding-top:5px}
.cpe-linea strong{font-size:14px}
.cpe-linea small{font-size:12px;color:var(--cp-muted)}
.cpe-veredicto{display:flex;gap:14px;align-items:center;padding:16px;border-radius:18px;background:#ffe9ee;color:#8c2f4c}
.cpe-veredicto[data-limpio=true]{background:#e4f5e9;color:#1f6337}
.cpe-veredicto div{display:grid;gap:3px}
.cpe-veredicto small{font-size:12px;opacity:.85}
.cpe-cert-cabecera{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-top:20px;padding-top:18px;border-top:1px solid rgba(143,114,158,.15)}
.cpe-cert-cabecera>div{display:grid;gap:3px}
.cpe-modal{position:fixed;inset:0;z-index:1000;background:rgba(25,15,30,.55);backdrop-filter:blur(6px);display:grid;place-items:center;padding:16px;overflow:auto}
.cpe-modal-caja{width:min(720px,100%);display:grid;gap:12px}
.cpe-modal-barra{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}
.cpe-papel{background:#fffdf8;color:#2a2230;border-radius:6px;padding:clamp(22px,5vw,48px);box-shadow:0 20px 60px rgba(0,0,0,.3);font-family:Georgia,"Times New Roman",serif;line-height:1.65;font-size:15px}
.cpe-papel header{display:flex;gap:14px;align-items:center;border-bottom:2px solid #64406f;padding-bottom:14px;margin-bottom:22px}
.cpe-papel header img{width:58px;height:58px}
.cpe-papel header p:first-child{font-weight:700;letter-spacing:.18em;font-size:14px}
.cpe-papel header p:last-child{font-size:12px;color:#6b5a72}
.cpe-papel h2{font-size:clamp(22px,4vw,28px)!important;line-height:1.25!important;text-align:center;margin:0 0 20px;letter-spacing:.02em}
.cpe-papel>p{margin:0 0 14px}
.cpe-papel-resultado{text-align:center;font-weight:700;font-size:17px;padding:14px;border-radius:6px;margin:20px 0!important}
.cpe-papel-resultado.ok{background:#e9f6ee;color:#1d5e34}.cpe-papel-resultado.mal{background:#fdecef;color:#8a2a47}
.cpe-papel footer{display:flex;gap:16px;align-items:center;margin-top:28px;padding-top:16px;border-top:1px solid #ddd2e2;font-size:12px}
.cpe-papel footer img{width:110px;height:110px}
.cpe-papel-nota{color:#8a7b90;font-style:italic}
@media print{body *{visibility:hidden!important}#cpe-papel,#cpe-papel *{visibility:visible!important}#cpe-papel{position:absolute;left:0;top:0;width:100%;box-shadow:none}}
@media(max-width:620px){.cpe-item{flex-wrap:wrap}.cpe-item-accion{width:100%;justify-content:flex-end}.cpe-item-accion .cp-btn{width:auto;flex:1}.cpe-pasos{flex-direction:column}.cpe-resumen{gap:6px}.cpe-pastilla{font-size:11.5px;padding:7px 11px}.cpe-form-botones .cp-btn{width:100%}}
/* Temas */
.cp-page[data-themed=true] :is(.cpe-item,.cpe-tramite>summary,.cpe-form,.cpe-qr,.cpe-pastilla,.cpe-icono-btn){background:var(--t-surface-2);border-color:var(--t-edge);color:var(--t-ink)}
.cp-page[data-themed=true] .cpe-pastilla[data-alerta=true]{background:var(--t-accent);border-color:var(--t-accent);color:var(--t-on-accent)}
.cp-page[data-themed=true] .cpe-item[data-urgente]{border-color:var(--t-accent);box-shadow:inset 3px 0 0 var(--t-accent)}
.cp-page[data-themed=true] :is(.cpe-item-icono,.cpe-mov-icono,.cpe-linea-icono){background:color-mix(in srgb,var(--t-accent) 14%,transparent);color:var(--t-accent-text)}
.cp-page[data-themed=true] .cpe-linea li:not(:last-child)::before{background:color-mix(in srgb,var(--t-accent) 22%,transparent)}
.cp-page[data-themed=true] :is(.cpe-movimientos li,.cpe-cert-cabecera){border-color:var(--t-edge)}
.cp-page[data-themed=true] .cpe-mas{color:color-mix(in srgb,#2fa35e 75%,var(--t-ink))!important}
.cp-page[data-themed=true] .cpe-menos{color:color-mix(in srgb,#d9475f 75%,var(--t-ink))!important}
.cp-page[data-themed=true] .cpe-veredicto{background:color-mix(in srgb,#d9475f 14%,transparent);color:color-mix(in srgb,#d9475f 65%,var(--t-ink))}
.cp-page[data-themed=true] .cpe-veredicto[data-limpio=true]{background:color-mix(in srgb,#2fa35e 14%,transparent);color:color-mix(in srgb,#2fa35e 60%,var(--t-ink))}
.cp-page[data-themed=true] .cpe-estado{background:color-mix(in srgb,var(--t-ink) 8%,transparent);color:var(--t-ink)}
.cp-page[data-themed=true] .cpe-estado.cpe-ok{background:color-mix(in srgb,#2fa35e 18%,transparent)}
.cp-page[data-themed=true] .cpe-estado.cpe-mal{background:color-mix(in srgb,#d9475f 18%,transparent)}
.cp-page[data-themed=true] .cpe-estado.cpe-aviso{background:color-mix(in srgb,#e3a21a 20%,transparent)}
.cp-page[data-themed=true] .cpe-estado.cpe-info{background:color-mix(in srgb,#4a7be0 18%,transparent)}
.cp-page[data-themed=true] .cpe-pasos li[data-hecho=true]{background:color-mix(in srgb,#2fa35e 12%,transparent)}
.cp-page[data-themed=true] .cpe-pasos li[data-mal]{background:color-mix(in srgb,#d9475f 12%,transparent)}
`;
