import { Component, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, FormEvent, ReactNode } from "react";
import { ChevronLeft, Download, History, Play, RefreshCw, Search, ShieldAlert, Terminal, X } from "lucide-react";

type Opcion = { nombre: string; valor: string | number };
type Param = {
  nombre: string; descripcion: string; tipo: string; obligatorio: boolean;
  opciones?: Opcion[]; min?: number; max?: number; autocompletar?: boolean; tipos_canal?: string[];
};
type Comando = { comando: string; descripcion: string; parametros: Param[] };
type Bot = { id: string; nombre: string; actualizado: string; conectado: boolean; comandos: Comando[] };
type Estado = { bots: Bot[]; esperados: { id: string; nombre: string }[] };
type Servidor = { roles: { id: string; nombre: string }[]; canales: { id: string; nombre: string; tipo: string }[] };
type Embed = { titulo?: string | null; descripcion?: string | null; campos?: { nombre: string; valor: string }[]; pie?: string | null; color?: number | null };
type Entrada = { tipo: string; contenido?: string; embeds?: Embed[]; componentes?: string[] };
type Ejecucion = {
  id: number; creado_en: string; terminado_en: string | null; bot: string; comando: string; argumentos: Record<string, unknown>;
  admin_id: string; estado: string; respuesta: Entrada[] | null; archivos: { indice: number; nombre: string; omitido: string | null }[] | null;
  requiere_discord: boolean; error: string | null; final?: boolean;
};

const ID_RE = /^\d{15,22}$/;
const ESTADO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: "En cola", clase: "esp" }, ejecutando: { texto: "Ejecutando", clase: "esp" },
  en_curso: { texto: "En marcha", clase: "esp" }, hecho: { texto: "Hecho", clase: "ok" },
  error: { texto: "Error", clase: "err" }, cancelado: { texto: "Cancelado", clase: "neu" },
};
const estadoDe = (s: string) => ESTADO[s] || { texto: s, clase: "neu" };
const CANAL_DISCORD: Record<string, string> = { text: "texto", voice: "voz", category: "categoria", news: "anuncios", forum: "foro", stage_voice: "escenario", media: "media" };

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body !== undefined
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || `Error ${r.status}`);
  return d as T;
}
const fecha = (s: string) => new Date(s).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const hace = (s: string) => {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  return min < 1 ? "ahora" : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `hace ${Math.round(min / 1440)} d`;
};

/* Texto de Discord legible: **negrita**, `código`, menciones y marcas de tiempo. */
function textoDiscord(t: string) {
  return t.replace(/<t:(\d+)(?::\w)?>/g, (_, s) => new Date(Number(s) * 1000).toLocaleString("es-ES"))
    .replace(/<@!?(\d+)>/g, "@$1").replace(/<@&(\d+)>/g, "@rol:$1").replace(/<#(\d+)>/g, "#$1");
}
function Rich({ t }: { t: string }) {
  const partes = textoDiscord(String(t)).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return <>{partes.map((p, i) => p.length > 4 && p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
    : p.length > 2 && p.startsWith("`") && p.endsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>)}</>;
}

function Resultado({ e }: { e: Ejecucion }) {
  const est = estadoDe(e.estado);
  const respuesta = Array.isArray(e.respuesta) ? e.respuesta : [];
  const archivos = Array.isArray(e.archivos) ? e.archivos : [];
  return <div className="gst-res">
    <div className="gst-res-head"><span className={`gst-chip gst-${est.clase}`}>{est.texto}</span><code>/{e.comando}</code><small>{fecha(e.creado_en)}</small></div>
    {!e.final && <p className="gst-sub">{e.estado === "pendiente" ? "Esperando a que el bot lo recoja…"
      : e.estado === "en_curso" ? "El bot sigue trabajando (envíos por tandas, confirmaciones…). Esto es lo que ha respondido de momento:"
      : "El bot lo está ejecutando…"}</p>}
    {e.error && <p className="gst-aviso gst-error" role="alert">{e.error}</p>}
    {e.requiere_discord && <p className="gst-aviso gst-warn">Este comando espera que se pulse un botón o se rellene un formulario: termínalo en Discord.</p>}
    {respuesta.map((r, i) => <div key={i} className="gst-msg">
      {r.tipo === "edicion" && <small className="gst-sub">Respuesta actualizada</small>}
      {r.contenido && <p className="gst-msg-text"><Rich t={r.contenido} /></p>}
      {(r.embeds || []).map((em, j) => <div key={j} className="gst-embed" style={em.color ? { borderLeftColor: `#${em.color.toString(16).padStart(6, "0")}` } : undefined}>
        {em.titulo && <p className="gst-embed-t"><Rich t={em.titulo} /></p>}
        {em.descripcion && <p className="gst-msg-text"><Rich t={em.descripcion} /></p>}
        {!!em.campos?.length && <dl>{em.campos.map((c, k) => <div key={k}><dt><Rich t={c.nombre} /></dt><dd><Rich t={c.valor} /></dd></div>)}</dl>}
        {em.pie && <small className="gst-sub"><Rich t={em.pie} /></small>}
      </div>)}
      {!!r.componentes?.length && <p className="gst-sub">Incluye botones ({r.componentes.join(", ")}). Para pulsarlos, abre Discord.</p>}
    </div>)}
    {!!archivos.length && <div className="gst-files">{archivos.map(a => a.omitido
      ? <span key={a.indice} className="gst-sub">{a.nombre}: {a.omitido}</span>
      : <a key={a.indice} className="cp-btn cp-btn-light" href={`/api/admin/comandos/${e.id}/archivo/${a.indice}`}><Download size={14} />{a.nombre}</a>)}</div>}
    {e.final && e.estado === "hecho" && !respuesta.length && !archivos.length && <p className="gst-sub">El comando terminó sin respuesta.</p>}
  </div>;
}

type Miembro = { nombre: string | null; username: string | null; enServidor: boolean; nivel: number; dpi: string | null };

function CampoParam({ p, valor, onChange, servidor }: { p: Param; valor: string; onChange: (v: string) => void; servidor: Servidor | null }) {
  const [ficha, setFicha] = useState("");
  const esPersona = p.tipo === "usuario" || p.tipo === "mencionable";
  useEffect(() => {
    if (!esPersona || !ID_RE.test(valor)) { setFicha(""); return; }
    let vivo = true;
    const t = setTimeout(() => api<Miembro>(`/api/admin/miembro/${valor}`)
      .then(m => { if (vivo) setFicha(m.enServidor ? `${m.nombre || m.username} · nivel ${m.nivel}${m.dpi ? ` · DPI ${m.dpi}` : ""}` : "No está en el servidor"); })
      .catch(() => { if (vivo) setFicha(""); }), 350);
    return () => { vivo = false; clearTimeout(t); };
  }, [esPersona, valor]);

  const id = `gst-p-${p.nombre}`;
  const vacio = p.obligatorio ? "Elige…" : "— (sin indicar)";
  let control: ReactNode;
  if (p.opciones?.length) {
    control = <select id={id} className="cp-input" value={valor} onChange={e => onChange(e.target.value)} required={p.obligatorio}>
      <option value="">{vacio}</option>
      {p.opciones.map(o => <option key={String(o.valor)} value={String(o.valor)}>{o.nombre}</option>)}
    </select>;
  } else if (p.tipo === "booleano") {
    control = <select id={id} className="cp-input" value={valor} onChange={e => onChange(e.target.value)} required={p.obligatorio}>
      <option value="">{vacio}</option><option value="true">Sí</option><option value="false">No</option>
    </select>;
  } else if (p.tipo === "rol" && servidor) {
    control = <select id={id} className="cp-input" value={valor} onChange={e => onChange(e.target.value)} required={p.obligatorio}>
      <option value="">{vacio}</option>
      {servidor.roles.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
    </select>;
  } else if (p.tipo === "canal" && servidor) {
    const tipos = (p.tipos_canal || []).map(t => CANAL_DISCORD[t]).filter(Boolean);
    control = <select id={id} className="cp-input" value={valor} onChange={e => onChange(e.target.value)} required={p.obligatorio}>
      <option value="">{vacio}</option>
      {servidor.canales.filter(c => !tipos.length || tipos.includes(c.tipo)).map(c => <option key={c.id} value={c.id}>{c.tipo === "categoria" ? "▸ " : "#"}{c.nombre}</option>)}
    </select>;
  } else if (p.tipo === "adjunto") {
    control = <p className="gst-sub">Hay que adjuntar un archivo: este parámetro solo se puede usar desde Discord.</p>;
  } else {
    const num = p.tipo === "entero" || p.tipo === "decimal";
    const idDiscord = ["usuario", "mencionable", "rol", "canal"].includes(p.tipo);
    control = <input id={id} className="cp-input" value={valor} required={p.obligatorio}
      inputMode={idDiscord ? "numeric" : undefined} type={num ? "number" : "text"} step={p.tipo === "decimal" ? "any" : p.tipo === "entero" ? 1 : undefined}
      min={num ? p.min : undefined} max={num ? p.max : undefined} maxLength={!num && p.max ? p.max : undefined}
      placeholder={idDiscord ? "ID de Discord" : p.autocompletar ? "Escribe el valor exacto (en Discord se autocompleta)" : ""}
      onChange={e => onChange(idDiscord ? e.target.value.replace(/\D/g, "") : e.target.value)} />;
  }
  return <div className="gst-field">
    <label htmlFor={id} className="gst-label">{p.nombre}{p.obligatorio && <span aria-hidden="true"> *</span>}{p.descripcion && <small>{p.descripcion}</small>}</label>
    {control}
    {ficha && <small className="gst-ficha">{ficha}</small>}
  </div>;
}

function Formulario({ bot, cmd, servidor, onVolver, onEncolado }: {
  bot: Bot; cmd: Comando; servidor: Servidor | null; onVolver: () => void; onEncolado: (id: number) => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [canal, setCanal] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const parametros = Array.isArray(cmd.parametros) ? cmd.parametros : [];
  const soloDiscord = parametros.some(p => p.tipo === "adjunto" && p.obligatorio);

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setError("");
    const argumentos: Record<string, string> = {};
    for (const p of parametros) if (vals[p.nombre]) argumentos[p.nombre] = vals[p.nombre];
    const resumen = Object.entries(argumentos).map(([k, v]) => `${k}: ${v}`).join("\n");
    if (!window.confirm(`Ejecutar /${cmd.comando} con ${bot.nombre}${resumen ? `\n\n${resumen}` : ""}\n\n¿Confirmas?`)) return;
    setEnviando(true);
    try {
      const r = await api<{ id: number }>("/api/admin/comandos", { bot: bot.id, comando: cmd.comando, argumentos, canal_id: canal || null });
      onEncolado(r.id);
    } catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }

  return <form className="gst-block" onSubmit={enviar}>
    <button type="button" className="gst-back" onClick={onVolver}><ChevronLeft size={15} />Todos los comandos</button>
    <div className="gst-h" role="heading" aria-level={3}><Terminal size={16} /> /{cmd.comando}<small className="gst-sub">· {bot.nombre}</small></div>
    {cmd.descripcion && <p className="gst-sub">{cmd.descripcion}</p>}
    {!bot.conectado && <p className="gst-aviso gst-warn">Este bot no ha dado señales recientemente. El comando se quedará en cola hasta que vuelva.</p>}
    <div className="gst-fields">
      {parametros.map(p => <CampoParam key={p.nombre} p={p} servidor={servidor} valor={vals[p.nombre] ?? ""} onChange={v => setVals(s => ({ ...s, [p.nombre]: v }))} />)}
      <div className="gst-field">
        <label htmlFor="gst-canal" className="gst-label">Canal donde se ejecuta<small>Como si escribieras el comando en ese canal. Por defecto, el canal del sistema.</small></label>
        {servidor
          ? <select id="gst-canal" className="cp-input" value={canal} onChange={e => setCanal(e.target.value)}>
            <option value="">Por defecto</option>
            {servidor.canales.filter(c => ["texto", "anuncios", "foro"].includes(c.tipo)).map(c => <option key={c.id} value={c.id}>#{c.nombre}</option>)}
          </select>
          : <input id="gst-canal" className="cp-input" inputMode="numeric" placeholder="ID del canal (opcional)" value={canal} onChange={e => setCanal(e.target.value.replace(/\D/g, ""))} />}
      </div>
    </div>
    {!parametros.length && <p className="gst-sub" style={{ marginTop: 10 }}>Este comando no tiene opciones.</p>}
    {error && <p className="gst-aviso gst-error" role="alert">{error}</p>}
    <button className="cp-btn" type="submit" disabled={enviando || soloDiscord} style={{ marginTop: 14 }}>
      <Play size={15} />{enviando ? "Enviando…" : `Ejecutar /${cmd.comando}`}
    </button>
  </form>;
}

function Panel() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [servidor, setServidor] = useState<Servidor | null>(null);
  const [filtro, setFiltro] = useState("");
  const [sel, setSel] = useState<{ bot: Bot; cmd: Comando } | null>(null);
  const [activa, setActiva] = useState<Ejecucion | null>(null);
  const [historial, setHistorial] = useState<Ejecucion[]>([]);
  const [abierta, setAbierta] = useState<number | null>(null);
  const sondeo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const montado = useRef(true);

  const cargarHistorial = () => api<{ comandos: Ejecucion[] }>("/api/admin/comandos")
    .then(d => { if (montado.current) setHistorial(Array.isArray(d.comandos) ? d.comandos : []); }).catch(() => undefined);
  const cargar = () => {
    setErrorCarga("");
    api<Estado>("/api/admin/estado")
      .then(d => { if (montado.current) setEstado({ bots: Array.isArray(d.bots) ? d.bots : [], esperados: Array.isArray(d.esperados) ? d.esperados : [] }); })
      .catch(e => { if (montado.current) setErrorCarga((e as Error).message); });
    cargarHistorial();
  };
  useEffect(() => {
    montado.current = true;
    cargar();
    api<Servidor>("/api/admin/servidor").then(d => { if (montado.current) setServidor(d); }).catch(() => undefined);
    return () => { montado.current = false; if (sondeo.current) clearTimeout(sondeo.current); };
  }, []);

  function seguir(id: number, intento = 0) {
    if (sondeo.current) clearTimeout(sondeo.current);
    api<Ejecucion>(`/api/admin/comandos/${id}`).then(e => {
      if (!montado.current) return;
      setActiva(e);
      if (!e.final && intento < 200) sondeo.current = setTimeout(() => seguir(id, intento + 1), intento < 20 ? 2000 : 5000);
      else cargarHistorial();
    }).catch(() => { if (montado.current && intento < 200) sondeo.current = setTimeout(() => seguir(id, intento + 1), 5000); });
  }
  async function cancelar(id: number) {
    try { await api(`/api/admin/comandos/${id}/cancelar`, {}); seguir(id); }
    catch (e) { window.alert((e as Error).message); }
  }

  const grupos = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    return (estado?.bots || []).map(b => ({
      bot: b, comandos: (b.comandos || []).filter(c => !q || `${c.comando} ${c.descripcion}`.toLowerCase().includes(q)),
    })).filter(g => g.comandos.length);
  }, [estado, filtro]);
  const nombreBot = (id: string) => estado?.bots.find(b => b.id === id)?.nombre || id;

  return <div className="gst-wrap">
    <p className="cp-notice gst-notice"><ShieldAlert size={15} aria-hidden="true" />
      <span>Solo ves esta sección porque tienes el rol de administrador en Discord. Los comandos los ejecuta el propio bot, con el mismo código que en Discord, y quedan registrados.</span></p>

    {errorCarga && <div className="gst-aviso gst-error gst-row" role="alert"><span>No se pudo cargar el panel: {errorCarga}</span>
      <button type="button" className="gst-copy" onClick={cargar}><RefreshCw size={13} />Reintentar</button></div>}

    {estado && <section className="gst-bots" aria-label="Estado de los bots">
      {estado.bots.map(b => <div key={b.id} className="gst-bot"><span className={`gst-dot ${b.conectado ? "on" : "off"}`} aria-hidden="true" />
        <div><strong>{b.nombre}</strong><small>{b.conectado ? "Conectado" : "Sin señal"} · {(b.comandos || []).length} comandos · {hace(b.actualizado)}</small></div></div>)}
      {estado.esperados.map(b => <div key={b.id} className="gst-bot"><span className="gst-dot off" aria-hidden="true" />
        <div><strong>{b.nombre}</strong><small>Puente aún no instalado</small></div></div>)}
    </section>}

    {activa && <section className="gst-block" aria-live="polite">
      <div className="gst-res-top"><div className="gst-h" role="heading" aria-level={3}><Play size={16} /> Última ejecución · {nombreBot(activa.bot)}</div>
        <div className="gst-row">
          {activa.estado === "pendiente" && <button type="button" className="gst-copy" onClick={() => cancelar(activa.id)}><X size={13} />Cancelar</button>}
          <button type="button" className="gst-copy" onClick={() => { if (sondeo.current) clearTimeout(sondeo.current); setActiva(null); }} aria-label="Cerrar resultado"><X size={13} /></button>
        </div></div>
      <Resultado e={activa} />
    </section>}

    {sel
      ? <Formulario bot={sel.bot} cmd={sel.cmd} servidor={servidor} onVolver={() => setSel(null)}
        onEncolado={id => { setActiva(null); seguir(id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      : <section className="gst-block">
        <div className="gst-h" role="heading" aria-level={3}><Terminal size={16} /> Comandos de administración</div>
        <p className="gst-sub">Elige un comando para rellenar sus opciones y ejecutarlo.</p>
        <div className="gst-search"><Search size={15} aria-hidden="true" />
          <input className="cp-input" placeholder="Buscar comando…" value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Buscar comando" /></div>
        {!estado && !errorCarga && <p className="gst-sub">Cargando comandos…</p>}
        {estado && !estado.bots.length && <p className="gst-aviso gst-warn">Ningún bot ha publicado todavía sus comandos. Instala el puente en los bots (bot/PUENTE_WEB_ADMIN.md) y reinícialos.</p>}
        {estado && !!estado.bots.length && !grupos.length && <p className="gst-sub" style={{ marginTop: 10 }}>Ningún comando coincide con «{filtro}».</p>}
        {grupos.map(g => <div key={g.bot.id} className="gst-cmd-group">
          <p className="gst-cmd-title">{g.bot.nombre}</p>
          <ul>{g.comandos.map(c => <li key={c.comando}>
            <button type="button" className="gst-cmd" onClick={() => setSel({ bot: g.bot, cmd: c })}>
              <code>/{c.comando}</code><span>{c.descripcion}</span>
              <small>{(c.parametros || []).length ? `${c.parametros.length} ${c.parametros.length > 1 ? "opciones" : "opción"}` : "sin opciones"}</small>
            </button>
          </li>)}</ul>
        </div>)}
      </section>}

    <section className="gst-block">
      <div className="gst-res-top"><div className="gst-h" role="heading" aria-level={3}><History size={16} /> Historial</div>
        <button type="button" className="gst-copy" onClick={cargar}><RefreshCw size={13} />Actualizar</button></div>
      {!historial.length ? <p className="gst-sub">Todavía no se ha ejecutado ningún comando desde la web.</p> :
        <ul className="gst-log">{historial.map(h => <li key={h.id}>
          <button type="button" className="gst-log-row" aria-expanded={abierta === h.id} onClick={() => setAbierta(abierta === h.id ? null : h.id)}>
            <span className={`gst-chip gst-${estadoDe(h.estado).clase}`}>{estadoDe(h.estado).texto}</span>
            <code>/{h.comando}</code><span className="gst-sub">{nombreBot(h.bot)} · admin {h.admin_id} · {fecha(h.creado_en)}</span>
          </button>
          {abierta === h.id && <Resultado e={{ ...h, final: true }} />}
        </li>)}</ul>}
    </section>
  </div>;
}

class Protector extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("[admin]", error, info.componentStack); }
  render() {
    if (this.state.error) return <p className="gst-aviso gst-error" role="alert">El panel de administración ha fallado: {this.state.error.message}. Recarga la página; si se repite, avisa con este mensaje.</p>;
    return this.props.children;
  }
}

export default function AdminPanel() {
  return <><style>{ADMIN_CSS}</style><Protector><Panel /></Protector></>;
}

const ADMIN_CSS = `
.gst-wrap{display:grid;gap:16px}
.gst-notice{display:flex;gap:8px;align-items:flex-start}
.gst-notice svg{flex:none;margin-top:2px}
.gst-block{border-radius:18px;padding:16px;background:rgba(255,255,255,.45);border:1px solid rgba(131,102,147,.16);min-width:0}
.gst-h{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;letter-spacing:0;margin:0 0 6px;color:var(--cp-ink)}
.gst-h small{font-weight:600}
.gst-sub{font-size:12px;line-height:1.55;color:#6b5a72;margin:0}
.gst-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.gst-aviso{margin:10px 0 0;font-size:12.5px;line-height:1.5;border-radius:12px;padding:10px 12px}
.gst-error{background:rgba(220,38,38,.1);color:#991b1b}
.gst-warn{background:rgba(217,119,6,.12);color:#92400e}
.gst-bots{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
.gst-bot{display:flex;gap:10px;align-items:center;border-radius:14px;padding:10px 12px;background:rgba(255,255,255,.4);border:1px solid rgba(131,102,147,.14)}
.gst-bot strong{display:block;font-size:13px}
.gst-bot small{display:block;font-size:11px;color:#6b5a72}
.gst-dot{width:10px;height:10px;border-radius:50%;flex:none}
.gst-dot.on{background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.18)}
.gst-dot.off{background:#9ca3af}
.gst-search{position:relative;margin:10px 0 4px}
.gst-search svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);opacity:.6;pointer-events:none}
.gst-search .cp-input{padding-left:40px}
.gst-cmd-group{margin-top:12px}
.gst-cmd-title{font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#7b5c86;margin:0 0 6px}
.gst-cmd-group ul,.gst-log{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.gst-cmd{all:unset;box-sizing:border-box;width:100%;display:grid;grid-template-columns:minmax(160px,auto) 1fr auto;gap:10px;align-items:center;font-size:12.5px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.45);cursor:pointer;color:inherit}
.gst-cmd:hover,.gst-cmd:focus-visible{background:rgba(255,255,255,.8);outline:2px solid rgba(136,96,160,.3)}
.gst-cmd small{font-size:11px;color:#7b6a82;white-space:nowrap}
.gst-wrap code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace!important;font-weight:700;color:#5b2a67;overflow-wrap:anywhere}
.gst-back{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:#6b5a72;margin-bottom:8px}
.gst-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:12px}
.gst-field{display:grid;gap:5px;align-content:start}
.gst-label{font-size:12.5px;font-weight:800}
.gst-label small{display:block;font-weight:500;font-size:11.5px;color:#6b5a72;margin-top:2px}
.gst-ficha{font-size:11.5px;color:#166534}
.gst-copy{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;border-radius:9px;padding:5px 9px;border:1px solid rgba(131,102,147,.25);background:transparent;color:#665073;cursor:pointer}
.gst-wrap .cp-btn:disabled{opacity:.45;cursor:not-allowed}
.gst-res-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.gst-res{display:grid;gap:8px;margin-top:8px}
.gst-res-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.gst-res-head small{font-size:11px;color:#7b6a82}
.gst-chip{font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:99px;white-space:nowrap}
.gst-ok{background:rgba(22,163,74,.14);color:#166534}
.gst-err{background:rgba(220,38,38,.12);color:#991b1b}
.gst-esp{background:rgba(217,119,6,.14);color:#92400e}
.gst-neu{background:rgba(107,114,128,.14);color:#374151}
.gst-msg{display:grid;gap:6px}
.gst-msg-text{font-size:13px;line-height:1.55;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.gst-embed{border-left:4px solid #8660a0;border-radius:8px;padding:10px 12px;background:rgba(255,255,255,.5);display:grid;gap:6px}
.gst-embed-t{font-weight:800;font-size:13.5px;margin:0}
.gst-embed dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:0}
.gst-embed dt{font-size:11.5px;font-weight:800}
.gst-embed dd{margin:2px 0 0;font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere}
.gst-files{display:flex;flex-wrap:wrap;gap:8px}
.gst-log-row{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:7px 8px;border-radius:10px}
.gst-log-row:hover,.gst-log-row:focus-visible{background:rgba(255,255,255,.5)}
.gst-log li>.gst-res{padding:0 8px 10px}
@media(max-width:620px){.gst-cmd{grid-template-columns:1fr auto}.gst-cmd span{grid-column:1/-1;order:3}}
.cp-page[data-themed=true] :is(.gst-block,.gst-bot){background:var(--t-surface,rgba(255,255,255,.06));border-color:var(--t-edge,rgba(255,255,255,.12))}
.cp-page[data-themed=true] :is(.gst-sub,.gst-label small,.gst-bot small,.gst-cmd small,.gst-res-head small,.gst-back){color:var(--t-muted)}
.cp-page[data-themed=true] :is(.gst-cmd,.gst-embed){background:color-mix(in srgb,var(--t-ink) 6%,transparent)}
.cp-page[data-themed=true] :is(.gst-cmd:hover,.gst-cmd:focus-visible,.gst-log-row:hover,.gst-log-row:focus-visible){background:color-mix(in srgb,var(--t-ink) 11%,transparent)}
.cp-page[data-themed=true] :is(.gst-wrap code,.gst-cmd-title){color:var(--t-accent-text)}
.cp-page[data-themed=true] :is(.gst-copy,.gst-h,.gst-label,.gst-bot strong,.gst-msg-text,.gst-embed){color:var(--t-ink)}
.cp-page[data-themed=true] .gst-copy{border-color:var(--t-edge)}
.cp-page[data-themed=true] :is(.gst-ok,.gst-ficha){color:color-mix(in srgb,#16a34a 55%,var(--t-ink))}
.cp-page[data-themed=true] .gst-ok{background:color-mix(in srgb,#16a34a 16%,transparent)}
.cp-page[data-themed=true] :is(.gst-err,.gst-error){color:color-mix(in srgb,#dc2626 55%,var(--t-ink));background:color-mix(in srgb,#dc2626 14%,transparent)}
.cp-page[data-themed=true] :is(.gst-esp,.gst-warn){color:color-mix(in srgb,#d97706 55%,var(--t-ink));background:color-mix(in srgb,#d97706 15%,transparent)}
.cp-page[data-themed=true] :is(.gst-block,.gst-bot,.cp-input){border-color:color-mix(in srgb,var(--t-ink) 14%,transparent)}
.cp-page[data-themed=true] .gst-neu{color:var(--t-muted)}
`;
