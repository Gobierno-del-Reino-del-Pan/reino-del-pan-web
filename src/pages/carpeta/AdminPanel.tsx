import { Component, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, FormEvent, ReactNode } from "react";
import { ChevronLeft, Download, FileSignature, FileText, History, Megaphone, Play, RefreshCw, Search, ShieldAlert, Terminal, Vote, X } from "lucide-react";
import { AvisosAdmin, FotosAireAdmin, CSS_ADMIN_CIUDADANIA } from "./AdminCiudadania";
import { CSS_ADMIN_FIRMA, NotificacionesAdmin } from "./AdminFirma";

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
type Control = {
  clave: string; tipo: "boton" | "menu" | "enlace" | "otro"; etiqueta: string; deshabilitado?: boolean; estilo?: string; emoji?: string | null; url?: string;
  minimo?: number; maximo?: number; opciones?: { etiqueta: string; valor: string; descripcion?: string | null; emoji?: string | null }[];
};
type Entrada = { tipo: string; contenido?: string; embeds?: Embed[]; componentes?: (Control | string)[]; caduca?: string };
type Accion = (padre: number, clave: string, valores?: string[]) => void;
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
const nombreComando = (e: Pick<Ejecucion, "comando" | "argumentos">) =>
  e.comando === "__componente__" ? `↳ ${String(e.argumentos?.etiqueta || "acción")}` : `/${e.comando}`;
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

function MenuControl({ c, onElegir }: { c: Control; onElegir: (v: string[]) => void }) {
  const [v, setV] = useState("");
  return <div className="gst-row">
    <select className="cp-input gst-menu" value={v} onChange={ev => setV(ev.target.value)} aria-label={c.etiqueta} disabled={c.deshabilitado}>
      <option value="">{c.etiqueta}</option>
      {(c.opciones || []).map(o => <option key={o.valor} value={o.valor}>{o.emoji ? `${o.emoji} ` : ""}{o.etiqueta}{o.descripcion ? ` — ${o.descripcion}` : ""}</option>)}
    </select>
    <button type="button" className="cp-btn gst-btn-sm" disabled={!v || c.deshabilitado} onClick={() => onElegir([v])}>Elegir</button>
  </div>;
}

function Controles({ entrada, onPulsar }: { entrada: Entrada; onPulsar?: (clave: string, valores?: string[]) => void }) {
  const lista = (entrada.componentes || []).filter((c): c is Control => typeof c === "object" && c !== null);
  const antiguos = (entrada.componentes || []).filter(c => typeof c === "string") as string[];
  const caducado = !!entrada.caduca && new Date(entrada.caduca) < new Date();
  if (antiguos.length) return <p className="gst-sub">Incluye botones ({antiguos.join(", ")}). Para pulsarlos, abre Discord.</p>;
  if (!lista.length) return null;
  const activo = !!onPulsar && !caducado;
  return <div className="gst-controles">
    {lista.map(c => c.tipo === "enlace"
      ? <a key={c.clave} className="cp-btn cp-btn-light gst-btn-sm" href={c.url} target="_blank" rel="noreferrer">{c.etiqueta}</a>
      : c.tipo === "menu"
        ? <MenuControl key={c.clave} c={{ ...c, deshabilitado: c.deshabilitado || !activo }} onElegir={v => onPulsar?.(c.clave, v)} />
        : c.tipo === "boton"
          ? <button key={c.clave} type="button" className={`cp-btn gst-btn-sm gst-estilo-${c.estilo || "secondary"}`} disabled={c.deshabilitado || !activo}
            onClick={() => onPulsar?.(c.clave)}>{c.emoji ? `${c.emoji} ` : ""}{c.etiqueta}</button>
          : <span key={c.clave} className="gst-sub">({c.etiqueta}: solo en Discord)</span>)}
    {caducado ? <small className="gst-sub">Estos botones han caducado.</small>
      : !onPulsar ? <small className="gst-sub">Abre el resultado para pulsarlos.</small> : null}
  </div>;
}

function Resultado({ e, onAccion }: { e: Ejecucion; onAccion?: Accion }) {
  const est = estadoDe(e.estado);
  const respuesta = Array.isArray(e.respuesta) ? e.respuesta : [];
  const archivos = Array.isArray(e.archivos) ? e.archivos : [];
  return <div className="gst-res">
    <div className="gst-res-head"><span className={`gst-chip gst-${est.clase}`}>{est.texto}</span><code>{nombreComando(e)}</code><small>{fecha(e.creado_en)}</small></div>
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
      {!!r.componentes?.length && <Controles entrada={r} onPulsar={onAccion && (e.final || e.estado === "en_curso") ? (clave, v) => onAccion(e.id, clave, v) : undefined} />}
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

type ProcesoElecto = {
  id: string; titulo: string; descripcion: string | null; tipo: string; estado: string; region_id: string | null;
  fecha_inicio: string | null; fecha_fin: string | null; resultado: Record<string, unknown> | null;
};
type TipoProceso = "referendum" | "generales" | "regionales";
const TIPOS_PROCESO: { id: TipoProceso; nombre: string; texto: string; comando: string }[] = [
  { id: "referendum", nombre: "Referéndum", texto: "Pregunta de sí, no o abstención.", comando: "crear-referendum" },
  { id: "generales", nombre: "Elecciones generales", texto: "Inscribe a todos los partidos en todas las regiones.", comando: "crear-elecciones-generales" },
  { id: "regionales", nombre: "Elecciones regionales", texto: "Inscribe a los partidos en una región.", comando: "crear-elecciones-regionales" },
];
const NOMBRE_TIPO: Record<string, string> = { referendum: "Referéndum", generales: "Generales", regionales: "Regionales" };
const ESTADO_PROCESO: Record<string, { texto: string; clase: string }> = {
  abierto: { texto: "Votación abierta", clase: "ok" }, contando: { texto: "En recuento", clase: "esp" },
  finalizado: { texto: "Finalizado", clase: "neu" }, cerrado: { texto: "Cerrado", clase: "neu" },
};

function Elecciones({ bot, cargando, lanzar, version }: {
  bot: Bot | null; cargando: boolean; version: number;
  lanzar: (bot: string, comando: string, argumentos: Record<string, string>, elegir?: string) => Promise<void>;
}) {
  const [procesos, setProcesos] = useState<ProcesoElecto[] | null>(null);
  const [errorLista, setErrorLista] = useState("");
  const [tipo, setTipo] = useState<TipoProceso>("referendum");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [region, setRegion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    api<{ procesos: ProcesoElecto[] }>("/api/admin/electa")
      .then(d => { if (vivo) { setProcesos(Array.isArray(d.procesos) ? d.procesos : []); setErrorLista(""); } })
      .catch(e => { if (vivo) setErrorLista((e as Error).message); });
    return () => { vivo = false; };
  }, [version]);

  const comandos = new Map((bot?.comandos || []).map(c => [c.comando, c]));
  const puede = (c: string) => comandos.has(c);
  const regiones = comandos.get("crear-elecciones-regionales")?.parametros.find(p => p.nombre === "region")?.opciones || [];
  const nombreRegion = (id: string | null) => regiones.find(r => String(r.valor) === id)?.nombre || id || "";
  const def = TIPOS_PROCESO.find(t => t.id === tipo)!;
  const tituloLimpio = titulo.trim();
  const valido = tituloLimpio.length >= 5 && (tipo !== "regionales" || !!region);

  async function crear(ev: FormEvent) {
    ev.preventDefault(); setError("");
    if (!valido) { setError(tipo === "regionales" && !region ? "Elige la región." : "El título necesita al menos 5 caracteres."); return; }
    const args: Record<string, string> = { titulo: tituloLimpio };
    if (tipo === "referendum" && descripcion.trim()) args.descripcion = descripcion.trim();
    if (tipo === "regionales") args.region = region;
    if (!window.confirm(`Se creará y abrirá «${tituloLimpio}» (${def.nombre}${tipo === "regionales" ? ` · ${nombreRegion(region)}` : ""}).\n\nEl bot lo anunciará en Discord. ¿Continuar?`)) return;
    setEnviando(true);
    try { await lanzar("estado", def.comando, args); setTitulo(""); setDescripcion(""); }
    catch (e) { setError((e as Error).message); }
    finally { setEnviando(false); }
  }
  async function accion(texto: string, comando: string, args: Record<string, string>, elegir?: string) {
    if (texto && !window.confirm(texto)) return;
    try { await lanzar("estado", comando, args, elegir); } catch (e) { window.alert((e as Error).message); }
  }

  if (cargando) return <section className="gst-block"><p className="gst-sub">Cargando…</p></section>;
  const activos = (procesos || []).filter(p => p.estado === "abierto" || p.estado === "contando");
  const cerrados = (procesos || []).filter(p => !(p.estado === "abierto" || p.estado === "contando")).slice(0, 8);

  return <>
    {!bot && <p className="gst-aviso gst-warn">El Bot del Estado todavía no está conectado a la web (falta instalar el puente). Puedes preparar el formulario, pero no se ejecutará hasta que se conecte.</p>}
    <form className="gst-block" onSubmit={crear}>
      <div className="gst-h" role="heading" aria-level={3}><Vote size={16} /> Convocar</div>
      <p className="gst-sub">El Bot del Estado crea el proceso con su lógica de siempre (inscripción de partidos, censo y anuncio en Discord). Hace falta también el rol de Notificador en Discord.</p>
      <div className="gst-tipos" role="radiogroup" aria-label="Tipo de proceso">
        {TIPOS_PROCESO.map(t => <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id}
          className="gst-tipo" onClick={() => setTipo(t.id)} disabled={!!bot && !puede(t.comando)}>
          <strong>{t.nombre}</strong><small>{bot && !puede(t.comando) ? "Este bot no lo ofrece" : t.texto}</small>
        </button>)}
      </div>
      <div className="gst-fields">
        <div className="gst-field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="gst-el-titulo" className="gst-label">{tipo === "referendum" ? "Pregunta del referéndum" : "Nombre de las elecciones"}<span aria-hidden="true"> *</span></label>
          <input id="gst-el-titulo" className="cp-input" value={titulo} maxLength={200} onChange={e => setTitulo(e.target.value)}
            placeholder={tipo === "referendum" ? "¿Debe el Estado Paniense…?" : `Elecciones ${tipo} ${new Date().getFullYear()}`} />
        </div>
        {tipo === "referendum" && <div className="gst-field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="gst-el-desc" className="gst-label">Descripción<small>Opcional: contexto que verán los votantes.</small></label>
          <textarea id="gst-el-desc" className="cp-input gst-textarea" rows={3} maxLength={1500} value={descripcion} onChange={e => setDescripcion(e.target.value)} />
        </div>}
        {tipo === "regionales" && <div className="gst-field">
          <label htmlFor="gst-el-region" className="gst-label">Región<span aria-hidden="true"> *</span></label>
          {regiones.length
            ? <select id="gst-el-region" className="cp-input" value={region} onChange={e => setRegion(e.target.value)}>
              <option value="">Elige…</option>{regiones.map(r => <option key={String(r.valor)} value={String(r.valor)}>{r.nombre}</option>)}
            </select>
            : <input id="gst-el-region" className="cp-input" value={region} onChange={e => setRegion(e.target.value)} placeholder="Clave de la región" />}
        </div>}
      </div>
      {error && <p className="gst-aviso gst-error" role="alert">{error}</p>}
      <button className="cp-btn" type="submit" disabled={enviando || !valido || !bot} style={{ marginTop: 14 }}>
        <Play size={15} />{enviando ? "Enviando…" : `Convocar ${def.nombre.toLowerCase()}`}
      </button>
    </form>

    <section className="gst-block">
      <div className="gst-h" role="heading" aria-level={3}><Vote size={16} /> Procesos en marcha</div>
      {errorLista && <p className="gst-aviso gst-error">No se pudieron cargar los procesos: {errorLista}</p>}
      {!procesos && !errorLista && <p className="gst-sub">Cargando procesos…</p>}
      {procesos && !activos.length && <p className="gst-sub">No hay ninguna votación abierta ni en recuento.</p>}
      <ul className="gst-procesos">{activos.map(p => {
        const est = ESTADO_PROCESO[p.estado] || { texto: p.estado, clase: "neu" };
        return <li key={p.id} className="gst-proceso">
          <div className="gst-proceso-info">
            <div className="gst-row"><span className={`gst-chip gst-${est.clase}`}>{est.texto}</span>
              <small className="gst-sub">{NOMBRE_TIPO[p.tipo] || p.tipo}{p.region_id ? ` · ${nombreRegion(p.region_id)}` : ""}{p.fecha_inicio ? ` · desde ${fecha(p.fecha_inicio)}` : ""}</small></div>
            <strong>{p.titulo}</strong>
          </div>
          <div className="gst-row">
            {p.estado === "abierto" && <>
              <button type="button" className="gst-copy" disabled={!puede("abrir-votacion")} onClick={() => accion("", "abrir-votacion", {}, p.id)}>Publicar papeleta en Discord</button>
              <button type="button" className="gst-copy gst-peligro" disabled={!puede("cerrar-proceso")}
                onClick={() => accion(`¿Cerrar «${p.titulo}» y hacer el escrutinio?\n\nNadie más podrá votar y se publicarán los resultados oficiales.`, "cerrar-proceso", {}, p.id)}>Cerrar y escrutar</button>
            </>}
            {p.estado === "contando" && <button type="button" className="gst-copy" disabled={!puede("recontar-proceso")}
              onClick={() => accion(`¿Completar el recuento de «${p.titulo}»?`, "recontar-proceso", { proceso_id: p.id })}>Completar recuento</button>}
            <button type="button" className="gst-copy" disabled={!puede("auditar-proceso")} onClick={() => accion("", "auditar-proceso", { proceso_id: p.id })}>Auditar</button>
          </div>
        </li>;
      })}</ul>
      {!!cerrados.length && <>
        <p className="gst-cmd-title" style={{ marginTop: 16 }}>Últimos cerrados</p>
        <ul className="gst-procesos">{cerrados.map(p => <li key={p.id} className="gst-proceso">
          <div className="gst-proceso-info">
            <small className="gst-sub">{NOMBRE_TIPO[p.tipo] || p.tipo}{p.region_id ? ` · ${nombreRegion(p.region_id)}` : ""}{p.fecha_fin ? ` · ${fecha(p.fecha_fin)}` : ""}</small>
            <strong>{p.titulo}</strong>
            {typeof p.resultado?.resultado === "string" && <small className="gst-sub">Resultado: {p.resultado.resultado}</small>}
          </div>
          <button type="button" className="gst-copy" disabled={!puede("auditar-proceso")} onClick={() => accion("", "auditar-proceso", { proceso_id: p.id })}>Auditar</button>
        </li>)}</ul>
      </>}
    </section>
  </>;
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
  const [vista, setVista] = useState<"elecciones" | "tramites" | "notificaciones" | "avisos" | "comandos">("elecciones");
  const [terminadas, setTerminadas] = useState(0);
  const sondeo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const montado = useRef(true);
  // Para acciones de un clic: elegir solo en el menú que devuelva el bot la opción indicada.
  const auto = useRef<{ valor: string } | null>(null);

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
      if (auto.current && (e.estado === "hecho" || e.estado === "en_curso")) {
        const objetivo = auto.current.valor;
        for (const r of e.respuesta || []) for (const c of r.componentes || []) {
          if (typeof c === "object" && c.tipo === "menu" && c.opciones?.some(o => o.valor === objetivo)) {
            auto.current = null;
            pulsar(e.id, c.clave, [objetivo]);
            return;
          }
        }
      }
      if (!e.final && intento < 200) sondeo.current = setTimeout(() => seguir(id, intento + 1), intento < 20 ? 2000 : 5000);
      else { auto.current = null; cargarHistorial(); setTerminadas(n => n + 1); }
    }).catch(() => { if (montado.current && intento < 200) sondeo.current = setTimeout(() => seguir(id, intento + 1), 5000); });
  }
  async function pulsar(padre: number, clave: string, valores?: string[]) {
    try {
      const r = await api<{ id: number }>(`/api/admin/comandos/${padre}/componente`, { clave, valores: valores || [] });
      seguir(r.id);
    } catch (e) { window.alert((e as Error).message); }
  }
  /** Ejecuta un comando del bot; con `elegir`, escoge esa opción en el menú que conteste el bot. */
  async function lanzar(bot: string, comando: string, argumentos: Record<string, string>, elegir?: string) {
    const r = await api<{ id: number }>("/api/admin/comandos", { bot, comando, argumentos, canal_id: null });
    auto.current = elegir ? { valor: elegir } : null;
    setActiva(null); seguir(r.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
      <Resultado e={activa} onAccion={pulsar} />
    </section>}

    <div className="gst-seg" role="tablist" aria-label="Secciones de administración">
      <button type="button" role="tab" aria-selected={vista === "elecciones"} onClick={() => setVista("elecciones")}><Vote size={15} />Elecciones y referéndums</button>
      <button type="button" role="tab" aria-selected={vista === "tramites"} onClick={() => setVista("tramites")}><FileText size={15} />Trámites</button>
      <button type="button" role="tab" aria-selected={vista === "notificaciones"} onClick={() => setVista("notificaciones")}><FileSignature size={15} />Notificaciones</button>
      <button type="button" role="tab" aria-selected={vista === "avisos"} onClick={() => setVista("avisos")}><Megaphone size={15} />Avisos</button>
      <button type="button" role="tab" aria-selected={vista === "comandos"} onClick={() => setVista("comandos")}><Terminal size={15} />Todos los comandos</button>
    </div>

    {vista === "tramites" ? <div><p className="gst-sub" style={{ marginTop: 0 }}>Los trámites, las notificaciones firmadas, los requerimientos y las resoluciones se gestionan ahora en la <b>Sede de Tramitación</b>, junto con staff y funcionarios. Allí tienes la bandeja, la derivación a administración y tus 3 firmas.</p><a className="cp-btn" href="/tramitacion">Abrir la Sede de Tramitación</a></div> : vista === "notificaciones" ? <NotificacionesAdmin /> : vista === "avisos" ? <><AvisosAdmin /><FotosAireAdmin /></> : vista === "elecciones"
      ? <Elecciones bot={estado?.bots.find(b => b.id === "estado") ?? null} cargando={!estado && !errorCarga} lanzar={lanzar} version={terminadas} />
      : sel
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
            <code>{nombreComando(h)}</code><span className="gst-sub">{nombreBot(h.bot)} · admin {h.admin_id} · {fecha(h.creado_en)}</span>
          </button>
          {abierta === h.id && <Resultado e={{ ...h, final: true }} onAccion={pulsar} />}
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
  return <><style>{ADMIN_CSS + CSS_ADMIN_CIUDADANIA + CSS_ADMIN_FIRMA}</style><Protector><Panel /></Protector></>;
}

const ADMIN_CSS = `
.gst-wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;min-width:0}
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
.gst-res-head code,.gst-log-row code{font-size:13px!important}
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
.gst-seg{display:flex;gap:4px;padding:4px;border-radius:16px;background:rgba(112,81,128,.08);width:max-content;max-width:100%;overflow-x:auto}
.gst-seg button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:12px;font-size:12.5px;font-weight:700;color:#6b5a72;white-space:nowrap}
.gst-seg button[aria-selected=true]{background:#fff;color:var(--cp-ink,#2a2030);box-shadow:0 2px 10px rgba(60,30,80,.1)}
.gst-seg button:focus-visible{outline:2px solid rgba(136,96,160,.45)}
.gst-tipos{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-top:12px}
.gst-tipo{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:3px;padding:12px 14px;border-radius:14px;border:1.5px solid rgba(131,102,147,.18);background:rgba(255,255,255,.4)}
.gst-tipo strong{font-size:13px}.gst-tipo small{font-size:11.5px;color:#6b5a72;line-height:1.4}
.gst-tipo[aria-checked=true]{border-color:#7b4a8c;background:rgba(123,74,140,.08)}
.gst-tipo:disabled{opacity:.5;cursor:not-allowed}
.gst-tipo:focus-visible{outline:2px solid rgba(136,96,160,.45)}
.gst-textarea{resize:vertical;min-height:80px;font-family:inherit}
.gst-procesos{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}
.gst-proceso{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;border-radius:14px;background:rgba(255,255,255,.45)}
.gst-proceso-info{display:grid;gap:4px;min-width:0;flex:1 1 260px}
.gst-proceso-info strong{font-size:13.5px;overflow-wrap:anywhere}
.gst-copy:disabled{opacity:.45;cursor:not-allowed}
.gst-peligro{color:#991b1b;border-color:rgba(220,38,38,.35)}
.gst-controles{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.gst-btn-sm{padding:7px 12px!important;font-size:12px!important;min-height:0!important}
.gst-menu{min-width:220px;flex:1 1 220px;width:auto}
.cp-btn.gst-estilo-danger{background:#b42318;border-color:#b42318;color:#fff}
.cp-btn.gst-estilo-success{background:#15803d;border-color:#15803d;color:#fff}
.cp-btn.gst-estilo-secondary,.cp-btn.gst-estilo-grey{background:transparent;color:inherit;border:1px solid rgba(131,102,147,.3)}
.cp-page[data-themed=true] .gst-seg{background:color-mix(in srgb,var(--t-ink) 7%,transparent)}
.cp-page[data-themed=true] .gst-seg button{color:var(--t-muted)}
.cp-page[data-themed=true] .gst-seg button[aria-selected=true]{background:var(--t-accent);color:var(--t-on-accent)}
.cp-page[data-themed=true] :is(.gst-tipo,.gst-proceso){background:color-mix(in srgb,var(--t-ink) 6%,transparent);border-color:color-mix(in srgb,var(--t-ink) 14%,transparent);color:var(--t-ink)}
.cp-page[data-themed=true] .gst-tipo small{color:var(--t-muted)}
.cp-page[data-themed=true] .gst-tipo[aria-checked=true]{border-color:var(--t-accent);background:color-mix(in srgb,var(--t-accent) 14%,transparent)}
.cp-page[data-themed=true] .gst-peligro{color:color-mix(in srgb,#dc2626 55%,var(--t-ink));border-color:color-mix(in srgb,#dc2626 45%,transparent)}
.cp-page[data-themed=true] .cp-btn:is(.gst-estilo-secondary,.gst-estilo-grey){color:var(--t-ink);border-color:var(--t-edge)}
`;
