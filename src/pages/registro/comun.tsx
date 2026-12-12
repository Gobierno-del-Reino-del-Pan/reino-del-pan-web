// Piezas compartidas por el Registro General (ciudadano) y la Sede de Tramitación.
import { useRef, useState } from "react";
import { Download, FileText, Paperclip, Trash2, X } from "lucide-react";

export type Documento = { id: string; nombre: string; mime: string; bytes: number; sha256: string | null };
export type Actuacion = {
  id: number; tipo: string; texto: string; autor_tipo: "ciudadano" | "tramitador" | "sistema"; created_at: string;
  visible?: boolean; autor?: { id: string; nombre: string | null } | null;
  notificacion: { csv: string; tipo: string; titulo: string; abierta_at: string | null; plazo_hasta: string | null; dm_estado?: string } | null;
  documentos: Documento[];
};
export type Expediente = {
  id: number; numero: string; procedimiento: string | null; asunto: string; expone: string; solicita: string;
  datos: Record<string, string>; estado: string; estado_texto: string; respuesta: string | null;
  justificante_csv: string | null; plazo_hasta: string | null; created_at: string; ultima_actividad_at: string;
  en_administracion: boolean; actuaciones: Actuacion[];
};
export type Resumen = {
  id: number; numero: string; procedimiento: string | null; procedimiento_nombre: string | null; emoji: string | null;
  asunto: string; estado: string; estado_texto: string; plazo_hasta: string | null; created_at: string;
  ultima_actividad_at: string; en_administracion: boolean;
  discord_id?: string; usuario?: string | null; asignado?: { id: string; nombre: string | null } | null;
};
export type Campo = { clave: string; etiqueta: string; tipo: "texto" | "select" | "url"; opciones?: string[]; obligatorio?: boolean; ayuda?: string };
export type Procedimiento = { codigo: string; nombre: string; descripcion: string; categoria: string; emoji: string; campos: Campo[]; activo?: boolean; orden?: number };
export type Limites = { archivos: number; bytes: number; tipos: string[] };

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...options, credentials: "same-origin", cache: "no-store",
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers } });
  const j = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(typeof j?.error === "string" ? j.error : `Error HTTP ${r.status}`) as Error & { status?: number }; e.status = r.status; throw e; }
  return j as T;
}
export const post = <T,>(url: string, body: unknown = {}) => api<T>(url, { method: "POST", body: JSON.stringify(body) });

export const fecha = (s?: string | null) => (s ? new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(s)) : "—");
export const fechaHora = (s?: string | null) => (s ? new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s)) : "—");
export const tam = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export function plazoRestante(s?: string | null) {
  if (!s) return null;
  const dias = Math.ceil((new Date(s).getTime() - Date.now()) / 864e5);
  return dias < 0 ? "Plazo vencido" : dias === 0 ? "Vence hoy" : dias === 1 ? "Queda 1 día" : `Quedan ${dias} días`;
}

export function EstadoChip({ estado, texto }: { estado: string; texto: string }) {
  return <span className={`rg-chip rg-e-${estado}`}>{texto}</span>;
}

export const TITULO_ACTUACION: Record<string, string> = {
  presentacion: "Presentación del escrito", aportacion: "Aportación del interesado", nota_interna: "Nota interna",
  mensaje: "Mensaje de la Administración", notificacion: "Notificación firmada", requerimiento: "Requerimiento de subsanación",
  resolucion: "Resolución", cambio_estado: "Cambio de estado", asignacion: "Asignación", derivacion: "Remisión", devolucion: "Devolución a tramitación",
};

/** Abre un documento pidiendo una URL temporal al servidor. */
export async function abrirDocumento(base: string, id: string) {
  const ventana = window.open("", "_blank");
  try {
    const r = await api<{ url: string }>(`${base}/documentos/${id}`);
    if (ventana) ventana.location.href = r.url; else window.location.href = r.url;
  } catch (e) { ventana?.close(); alert(e instanceof Error ? e.message : "No se pudo abrir el documento."); }
}

export function ListaDocumentos({ docs, base }: { docs: Documento[]; base: string }) {
  if (!docs.length) return null;
  return <ul className="rg-docs">
    {docs.map(d => <li key={d.id}>
      <button type="button" className="rg-doc" onClick={() => void abrirDocumento(base, d.id)} title={d.sha256 ? `SHA-256 ${d.sha256}` : undefined}>
        <FileText size={15} aria-hidden="true" /><span className="rg-doc-n">{d.nombre}</span><small>{tam(d.bytes)}</small><Download size={14} aria-hidden="true" />
      </button>
    </li>)}
  </ul>;
}

type Subida = { clave: string; nombre: string; bytes: number; estado: "subiendo" | "listo" | "error"; id?: string; error?: string };

/**
 * Selector de adjuntos: sube cada archivo directamente al almacenamiento con una URL
 * firmada y devuelve los IDs listos para presentar.
 */
export function Adjuntos({ base, limites, value, onChange, onOcupado }: {
  base: string; limites: Limites | null; value: string[]; onChange: (ids: string[]) => void; onOcupado?: (ocupado: boolean) => void;
}) {
  const [lista, setLista] = useState<Subida[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const max = limites?.archivos ?? 5, maxBytes = limites?.bytes ?? 10 * 1024 * 1024;

  function actualizar(fn: (l: Subida[]) => Subida[]) {
    setLista(prev => {
      const nueva = fn(prev);
      onChange(nueva.filter(s => s.estado === "listo" && s.id).map(s => s.id!));
      onOcupado?.(nueva.some(s => s.estado === "subiendo"));
      return nueva;
    });
  }

  async function subir(f: File) {
    const clave = `${f.name}-${f.size}-${Math.random()}`;
    if (f.size > maxBytes) { actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "error", error: "Ocupa más de 10 MB" }]); return; }
    if (limites && !limites.tipos.includes(f.type)) { actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "error", error: "Tipo no admitido" }]); return; }
    actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "subiendo" }]);
    try {
      const { subida } = await post<{ subida: { id: string; url: string } }>(`${base}/subidas`, { nombre: f.name, mime: f.type, bytes: f.size });
      const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", f);
      const r = await fetch(subida.url, { method: "PUT", body: fd, headers: { "x-upsert": "false" } });
      if (!r.ok) throw new Error(`El almacenamiento respondió ${r.status}`);
      actualizar(l => l.map(s => s.clave === clave ? { ...s, estado: "listo", id: subida.id } : s));
    } catch (e) {
      actualizar(l => l.map(s => s.clave === clave ? { ...s, estado: "error", error: e instanceof Error ? e.message : "Error al subir" } : s));
    }
  }

  const listos = lista.filter(s => s.estado !== "error").length;
  return <div className="rg-adj">
    {lista.length > 0 && <ul className="rg-adj-lista">
      {lista.map(s => <li key={s.clave} className={`rg-adj-item is-${s.estado}`}>
        <Paperclip size={14} aria-hidden="true" />
        <span className="rg-doc-n">{s.nombre}</span>
        <small>{s.estado === "subiendo" ? "Subiendo…" : s.estado === "error" ? s.error : tam(s.bytes)}</small>
        <button type="button" aria-label={`Quitar ${s.nombre}`} onClick={() => actualizar(l => l.filter(x => x.clave !== s.clave))} disabled={s.estado === "subiendo"}>
          {s.estado === "error" ? <X size={14} /> : <Trash2 size={14} />}
        </button>
      </li>)}
    </ul>}
    {listos < max && <button type="button" className="rg-btn rg-btn-ghost" onClick={() => input.current?.click()}>
      <Paperclip size={15} /> Adjuntar documento <small>({value.length}/{max} · máx. 10 MB)</small>
    </button>}
    <input ref={input} type="file" hidden multiple accept={(limites?.tipos || []).join(",") || undefined}
      onChange={e => { const fs = Array.from(e.currentTarget.files || []).slice(0, Math.max(0, max - listos)); e.currentTarget.value = ""; fs.forEach(f => void subir(f)); }} />
  </div>;
}

/** Línea de tiempo del expediente. */
export function Historia({ acts, base, pdfBase, interno = false }: { acts: Actuacion[]; base: string; pdfBase: string; interno?: boolean }) {
  return <ol className="rg-hist">
    {acts.map(a => <li key={a.id} className={`rg-hist-item t-${a.tipo} a-${a.autor_tipo}${a.visible === false ? " is-interna" : ""}`}>
      <div className="rg-hist-cab">
        <strong>{a.notificacion ? `${TITULO_ACTUACION[a.notificacion.tipo] || "Notificación"}` : TITULO_ACTUACION[a.tipo] || a.tipo}</strong>
        <time dateTime={a.created_at}>{fechaHora(a.created_at)}</time>
      </div>
      <p className="rg-hist-meta">
        {a.autor_tipo === "ciudadano" ? "Interesado" : a.autor_tipo === "sistema" ? "Registro" : interno ? (a.autor?.nombre || "Tramitador") : "Administración"}
        {interno && a.visible === false && <span className="rg-chip rg-chip-int">Solo tramitadores</span>}
      </p>
      {a.texto && <p className="rg-hist-texto">{a.texto}</p>}
      {a.notificacion && <div className="rg-hist-noti">
        <a className="rg-btn rg-btn-sm" href={`${pdfBase}/${a.notificacion.csv}/pdf`} target="_blank" rel="noreferrer"><FileText size={14} /> Abrir documento firmado</a>
        <small>CSV {a.notificacion.csv}{a.notificacion.plazo_hasta ? ` · plazo hasta ${fechaHora(a.notificacion.plazo_hasta)}` : ""}{interno ? ` · ${a.notificacion.abierta_at ? `leída ${fechaHora(a.notificacion.abierta_at)}` : "sin abrir"}` : ""}</small>
      </div>}
      <ListaDocumentos docs={a.documentos} base={base} />
    </li>)}
  </ol>;
}

export const estilosRegistro = `
.rg-page{min-height:100vh;background:radial-gradient(ellipse 800px 520px at 92% -5%,rgba(178,140,200,.28),transparent 70%),radial-gradient(ellipse 600px 400px at -10% 30%,rgba(230,200,225,.35),transparent 70%),#f7f2fa;color:#33263b}
.rg-page h1,.rg-page h2,.rg-page h3{font-size-adjust:none;letter-spacing:normal;font-weight:800}
.rg-page h2,.rg-page h3{font-family:var(--body-font,system-ui,sans-serif)}
.rg-main{max-width:1180px;margin:0 auto;padding:22px clamp(12px,3vw,26px) 70px}
.rg-hero{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px;margin:8px 0 18px}
.rg-eyebrow{font-size:11px;letter-spacing:.16em;font-weight:760;color:#86638b;text-transform:uppercase;display:flex;align-items:center;gap:7px;margin:0}
.rg-page .rg-hero h1{font-family:"Playfair Display",Georgia,serif;font-weight:700;font-size:clamp(28px,5vw,42px);line-height:1.08;margin:6px 0 6px;color:#2c1d34}
.rg-sub{margin:0;color:#6d5876;font-size:14px;line-height:1.6;max-width:640px}
.rg-card{background:rgba(255,255,255,.82);border:1px solid rgba(132,103,149,.18);border-radius:24px;padding:clamp(16px,3vw,24px);box-shadow:0 14px 40px rgba(100,64,111,.08);min-width:0}
.rg-card h2{font-size:17px;margin:0 0 4px;color:#2c1d34}
.rg-card h3{font-size:14px;margin:16px 0 6px;color:#4b3554}
.rg-muted{color:#7a6782;font-size:13px;line-height:1.5}
.rg-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.rg-tab{font:inherit;font-size:13px;font-weight:700;padding:9px 14px;border-radius:999px;border:1px solid rgba(132,103,149,.22);background:rgba(255,255,255,.7);color:#5b4466;cursor:pointer;display:inline-flex;gap:7px;align-items:center}
.rg-tab[aria-pressed=true]{background:#64406f;color:#fff;border-color:#64406f}
.rg-tab .rg-badge{background:rgba(255,255,255,.25)}
.rg-badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:rgba(100,64,111,.12);font-size:11px;font-weight:800}
.rg-btn{font:inherit;font-size:13px;font-weight:760;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:13px;padding:10px 16px;background:#64406f;color:#fff;cursor:pointer;text-decoration:none;line-height:1.2}
.rg-btn:disabled{opacity:.55;cursor:not-allowed}
.rg-btn-ghost{background:rgba(100,64,111,.08);color:#5b3f66}
.rg-btn-ghost small{font-weight:600;opacity:.75}
.rg-btn-sm{padding:7px 11px;font-size:12px;border-radius:10px}
.rg-btn-danger{background:#a33a55}
.rg-btn-ok{background:#2e7d4f}
.rg-btn-warn{background:#b7791f}
.rg-acciones{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:flex-start}
.rg-acciones>.rg-aportar{flex:1 1 100%;order:9}
.rg-form{display:grid;gap:12px}
.rg-form label{display:grid;gap:5px;font-size:13px;font-weight:700;color:#4b3554}
.rg-form label small{font-weight:500;color:#86728d}
.rg-form input,.rg-form textarea,.rg-form select{font:inherit;font-size:15px;padding:10px 12px;border-radius:12px;border:1px solid rgba(131,102,147,.3);background:#fff;color:#2c1d34;min-width:0;width:100%;box-sizing:border-box}
.rg-form textarea{min-height:110px;resize:vertical;line-height:1.5}
.rg-fila{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.rg-msg{padding:11px 14px;border-radius:14px;font-size:13px;font-weight:650;margin:10px 0 0}
.rg-msg.ok{background:#e6f5ea;color:#1d5e34}.rg-msg.mal{background:#fdecef;color:#8a2a47}.rg-msg.info{background:#f1e9f6;color:#5b3f66}
.rg-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:99px;white-space:nowrap;background:#eee5f2;color:#5b3f66}
.rg-e-recibido{background:#e8eefc;color:#2f4b8a}.rg-e-en_revision{background:#efe6f6;color:#5b3f66}.rg-e-requerido{background:#fff1d6;color:#8a5a00}
.rg-e-resuelto{background:#e2f4e8;color:#1d5e34}.rg-e-rechazado{background:#fbe3e8;color:#8a2a47}.rg-e-cancelado,.rg-e-archivado{background:#eceaee;color:#5f5866}
.rg-chip-int{background:#33263b;color:#fff;margin-left:6px}
.rg-chip-adm{background:#3d2a5c;color:#fff}
.rg-lista{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.rg-item{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:center;width:100%;text-align:left;font:inherit;padding:12px 14px;border-radius:16px;border:1px solid rgba(132,103,149,.16);background:rgba(255,255,255,.75);cursor:pointer;color:inherit}
.rg-item:hover,.rg-item[aria-current=true]{border-color:#9b77a8;background:#fff}
.rg-item-emoji{font-size:22px;grid-row:span 2}
.rg-item-num{font-family:ui-monospace,Menlo,monospace;font-size:12px;font-weight:800;color:#64406f}
.rg-item-asunto{font-weight:700;font-size:14px;color:#2c1d34;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;grid-column:2/4}
.rg-item-meta{grid-column:2/4;font-size:12px;color:#7a6782;display:flex;flex-wrap:wrap;gap:4px 10px}
.rg-vacio{text-align:center;padding:30px 10px;color:#7a6782;font-size:14px}
.rg-docs{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px}
.rg-doc{display:flex;align-items:center;gap:8px;width:100%;font:inherit;font-size:13px;text-align:left;padding:8px 10px;border-radius:11px;border:1px solid rgba(132,103,149,.18);background:#fff;color:#3a2d42;cursor:pointer;min-width:0}
.rg-doc small{color:#8a7b90;white-space:nowrap}
.rg-doc-n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
.rg-adj{display:grid;gap:8px}
.rg-adj-lista{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.rg-adj-item{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:11px;background:#fff;border:1px solid rgba(132,103,149,.18);font-size:13px;min-width:0}
.rg-adj-item small{color:#8a7b90;white-space:nowrap}
.rg-adj-item.is-error{background:#fdecef;color:#8a2a47}.rg-adj-item.is-error small{color:#8a2a47}
.rg-adj-item button{border:0;background:none;cursor:pointer;color:inherit;padding:4px;display:grid}
.rg-hist{list-style:none;margin:0;padding:0 0 0 18px;border-left:2px solid rgba(132,103,149,.22);display:grid;gap:14px}
.rg-hist-item{position:relative;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.78);border:1px solid rgba(132,103,149,.14);min-width:0}
.rg-hist-item::before{content:"";position:absolute;left:-26px;top:16px;width:12px;height:12px;border-radius:50%;background:#b79bc2;border:2px solid #f7f2fa}
.rg-hist-item.a-ciudadano::before{background:#5876c4}.rg-hist-item.t-requerimiento::before{background:#d98e04}.rg-hist-item.t-resolucion::before{background:#2e7d4f}
.rg-hist-item.is-interna{background:#f6f2e7;border-style:dashed}
.rg-hist-cab{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:14px;color:#2c1d34}
.rg-hist-cab time{font-size:12px;color:#8a7b90}
.rg-hist-meta{margin:2px 0 0;font-size:12px;color:#86728d}
.rg-hist-texto{margin:8px 0 0;font-size:14px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;color:#3a2d42}
.rg-hist-noti{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
.rg-hist-noti small{font-size:11px;color:#7a6782;overflow-wrap:anywhere}
.rg-dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 14px;font-size:14px;margin:10px 0 0}
.rg-dl dt{color:#7a6782}.rg-dl dd{margin:0;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}
@media(max-width:560px){.rg-dl{grid-template-columns:minmax(0,1fr);gap:2px}.rg-dl dt{margin-top:8px;font-size:12px}}
.rg-aviso{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:16px;background:#fff4dc;color:#7a5200;font-size:13px;line-height:1.5;margin-top:12px}
.rg-aviso.adm{background:#ece6f7;color:#3d2a5c}
.rg-volver{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:13px;font-weight:700;color:#64406f;background:none;border:0;cursor:pointer;padding:4px 0;margin-bottom:8px}
.rg-modal-fondo{position:fixed;inset:0;z-index:200;background:rgba(31,10,28,.35);display:grid;place-items:center;padding:14px}
.rg-modal{width:min(560px,100%);max-height:calc(100dvh - 28px);overflow:auto;background:#fff;border-radius:22px;padding:20px;box-shadow:0 30px 80px rgba(40,10,40,.3)}
.rg-modal h2{margin:0 0 4px;font-size:18px}
@media (prefers-reduced-motion:reduce){.rg-page *{transition:none!important;animation:none!important}}
`;
