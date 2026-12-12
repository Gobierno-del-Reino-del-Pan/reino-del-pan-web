// Registro General: el ciudadano presenta escritos (instancia general y procedimientos),
// consulta sus expedientes, aporta documentación y descarga el justificante.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { CircleAlert, ChevronLeft, FilePlus2, FileText, FolderOpen, Hourglass, Landmark, LogIn, RefreshCw, Send, Stamp, Undo2 } from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import {
  Adjuntos, api, EstadoChip, estilosRegistro, fecha, fechaHora, Historia, plazoRestante, post,
  type Expediente, type Limites, type Procedimiento, type Resumen,
} from "./registro/comun";

const BASE = "/api/registro";
type Vista = { tipo: "inicio" } | { tipo: "nuevo"; codigo: string } | { tipo: "exp"; id: number };

function leerVista(): Vista {
  const p = new URLSearchParams(window.location.search);
  const exp = Number(p.get("exp"));
  if (Number.isSafeInteger(exp) && exp > 0) return { tipo: "exp", id: exp };
  const nuevo = p.get("nuevo");
  if (nuevo && /^[A-Z]{3,6}$/.test(nuevo)) return { tipo: "nuevo", codigo: nuevo };
  return { tipo: "inicio" };
}
function urlDe(v: Vista) {
  return v.tipo === "exp" ? `/registro?exp=${v.id}` : v.tipo === "nuevo" ? `/registro?nuevo=${v.codigo}` : "/registro";
}

function Acceso({ error, estado }: { error: string; estado?: number }) {
  return <div className="rg-card" style={{ maxWidth: 620 }}>
    <p className="rg-eyebrow"><Landmark size={14} /> Registro General</p>
    {estado === 401 ? <>
      <h2 style={{ fontSize: 24, margin: "8px 0" }}>Inicia sesión para presentar escritos</h2>
      <p className="rg-muted">El Registro General identifica a cada interesado con su cuenta de Discord y su DPI. Si abriste la web desde TikTok o Instagram, ábrela en tu navegador (Chrome o Safari) para que la sesión se mantenga.</p>
      <div className="rg-acciones">
        <a className="rg-btn" href="/auth/discord?next=/registro"><LogIn size={15} /> Entrar con Discord</a>
        <a className="rg-btn rg-btn-ghost" href="/auth/logout?relogin=/registro">Cerrar sesión y volver a entrar</a>
      </div>
    </> : estado === 403 ? <>
      <h2 style={{ fontSize: 24, margin: "8px 0" }}>Necesitas un DPI verificado</h2>
      <p className="rg-muted">{error}</p>
      <div className="rg-acciones"><Link className="rg-btn" href="/dpi">Ir al DPI</Link></div>
    </> : <>
      <h2 style={{ fontSize: 24, margin: "8px 0" }}>No se pudo abrir el Registro</h2>
      <p className="rg-msg mal">{error}</p>
      <div className="rg-acciones"><button className="rg-btn" onClick={() => window.location.reload()}><RefreshCw size={15} /> Reintentar</button></div>
    </>}
  </div>;
}

function Catalogo({ procs, onElegir }: { procs: Procedimiento[]; onElegir: (c: string) => void }) {
  const grupos = useMemo(() => {
    const m = new Map<string, Procedimiento[]>();
    for (const p of procs) m.set(p.categoria, [...(m.get(p.categoria) || []), p]);
    return Array.from(m.entries());
  }, [procs]);
  return <div className="rg-card">
    <h2><FilePlus2 size={17} style={{ verticalAlign: -3 }} /> Presentar un escrito</h2>
    <p className="rg-muted">Elige el procedimiento. Si no encaja ninguno, usa la <b>instancia general</b>: sirve para cualquier solicitud dirigida a la Administración.</p>
    {grupos.map(([cat, lista]) => <section key={cat}>
      <h3>{cat}</h3>
      <div className="rg-procs">
        {lista.map(p => <button key={p.codigo} type="button" className={`rg-proc${p.codigo === "INSGE" ? " is-general" : ""}`} onClick={() => onElegir(p.codigo)}>
          <span className="rg-proc-emoji" aria-hidden="true">{p.emoji}</span>
          <span className="rg-proc-txt"><strong>{p.nombre}</strong><small>{p.descripcion}</small></span>
          <span className="rg-proc-cod">{p.codigo}</span>
        </button>)}
      </div>
    </section>)}
  </div>;
}

function Formulario({ proc, limites, onVolver, onHecho }: { proc: Procedimiento; limites: Limites | null; onVolver: () => void; onHecho: (e: Expediente) => void }) {
  const [asunto, setAsunto] = useState(proc.codigo === "INSGE" ? "" : proc.nombre.slice(0, 120));
  const [expone, setExpone] = useState("");
  const [solicita, setSolicita] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [declaro, setDeclaro] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true); setError("");
    try {
      const r = await post<{ expediente: Expediente }>(`${BASE}/expedientes`, { procedimiento: proc.codigo, asunto, expone, solicita, campos, documentos: docs });
      onHecho(r.expediente);
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo presentar."); }
    finally { setEnviando(false); }
  }
  return <div className="rg-card">
    <button type="button" className="rg-volver" onClick={onVolver}><ChevronLeft size={15} /> Elegir otro procedimiento</button>
    <p className="rg-eyebrow">{proc.codigo} · {proc.categoria}</p>
    <h2 style={{ fontSize: 22, margin: "6px 0" }}>{proc.emoji} {proc.nombre}</h2>
    <p className="rg-muted">{proc.descripcion}</p>
    <form className="rg-form" onSubmit={enviar} style={{ marginTop: 14 }}>
      <label>Asunto<input value={asunto} maxLength={120} required minLength={3} onChange={e => setAsunto(e.target.value)} placeholder="Resumen en una línea" /></label>
      {proc.campos.length > 0 && <div className="rg-fila">
        {proc.campos.map(c => <label key={c.clave}>{c.etiqueta}{!c.obligatorio && <small> (opcional)</small>}
          {c.tipo === "select"
            ? <select value={campos[c.clave] || ""} required={c.obligatorio} onChange={e => setCampos(v => ({ ...v, [c.clave]: e.target.value }))}>
              <option value="">Elige…</option>{c.opciones?.map(o => <option key={o}>{o}</option>)}</select>
            : <input type={c.tipo === "url" ? "url" : "text"} maxLength={300} required={c.obligatorio} value={campos[c.clave] || ""}
              placeholder={c.tipo === "url" ? "https://…" : undefined} onChange={e => setCampos(v => ({ ...v, [c.clave]: e.target.value }))} />}
          {c.ayuda && <small>{c.ayuda}</small>}
        </label>)}
      </div>}
      <label>Expone<small>Los hechos y razones de tu escrito.</small>
        <textarea value={expone} maxLength={4000} required minLength={10} onChange={e => setExpone(e.target.value)} /></label>
      <label>Solicita{proc.codigo !== "INSGE" && <small> (opcional)</small>}<small>Qué pides exactamente a la Administración.</small>
        <textarea value={solicita} maxLength={2000} required={proc.codigo === "INSGE"} minLength={proc.codigo === "INSGE" ? 5 : undefined} style={{ minHeight: 80 }} onChange={e => setSolicita(e.target.value)} /></label>
      <div><p style={{ fontSize: 13, fontWeight: 700, color: "var(--tm-ink, #4b3554)", margin: "0 0 6px" }}>Documentación adjunta <small style={{ fontWeight: 500, color: "var(--tm-muted, #86728d)" }}>(capturas, PDF…)</small></p>
        <Adjuntos base={BASE} limites={limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} /></div>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontWeight: 600 }}>
        <input type="checkbox" checked={declaro} onChange={e => setDeclaro(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2, flex: "none" }} />
        Declaro que los datos y documentos que presento son ciertos.
      </label>
      {error && <p className="rg-msg mal">{error}</p>}
      <div className="rg-acciones">
        <button className="rg-btn" disabled={!declaro || enviando || subiendo}><Send size={15} /> {enviando ? "Registrando…" : subiendo ? "Esperando adjuntos…" : "Presentar y registrar"}</button>
      </div>
      <p className="rg-muted" style={{ margin: 0 }}>Al presentar recibirás un número de registro (por ejemplo 0001/2026/{proc.codigo}), un justificante descargable y un canal privado en Discord para tu expediente.</p>
    </form>
  </div>;
}

function Aportar({ exp, limites, onHecho }: { exp: Expediente; limites: Limites | null; onHecho: (e: Expediente) => void }) {
  const [abierto, setAbierto] = useState(exp.estado === "requerido");
  const [texto, setTexto] = useState("");
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  if (!abierto) return <button className="rg-btn rg-btn-ghost" onClick={() => setAbierto(true)}><FilePlus2 size={15} /> Aportar documentación</button>;
  return <form className="rg-form rg-card rg-aportar" style={{ background: "var(--rg-acc-bg, #fbf8fd)", marginTop: 4 }} onSubmit={async e => {
    e.preventDefault(); setEnviando(true); setError("");
    try { const r = await post<{ expediente: Expediente }>(`${BASE}/expedientes/${exp.id}/aportar`, { texto, documentos: docs }); setTexto(""); setDocs([]); setAbierto(false); onHecho(r.expediente); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo enviar."); }
    finally { setEnviando(false); }
  }}>
    <h2>{exp.estado === "requerido" ? "Contestar al requerimiento" : "Aportar documentación o información"}</h2>
    <label>Escrito<textarea value={texto} maxLength={4000} minLength={3} required onChange={e => setTexto(e.target.value)} placeholder="Explica lo que aportas" /></label>
    <Adjuntos base={BASE} limites={limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} />
    {error && <p className="rg-msg mal">{error}</p>}
    <div className="rg-acciones">
      <button className="rg-btn" disabled={enviando || subiendo}><Send size={15} /> {enviando ? "Enviando…" : "Enviar al expediente"}</button>
      <button type="button" className="rg-btn rg-btn-ghost" onClick={() => setAbierto(false)}>Cancelar</button>
    </div>
  </form>;
}

function Detalle({ id, procs, limites, onVolver }: { id: number; procs: Procedimiento[]; limites: Limites | null; onVolver: () => void }) {
  const [exp, setExp] = useState<Expediente | null>(null);
  const [error, setError] = useState("");
  const [desistir, setDesistir] = useState(false);
  const [motivo, setMotivo] = useState("");
  const cargar = useCallback(() => api<{ expediente: Expediente }>(`${BASE}/expedientes/${id}`).then(r => setExp(r.expediente)).catch(e => setError(e.message)), [id]);
  useEffect(() => { void cargar(); }, [cargar]);
  if (error) return <div className="rg-card"><button type="button" className="rg-volver" onClick={onVolver}><ChevronLeft size={15} /> Mis expedientes</button><p className="rg-msg mal">{error}</p></div>;
  if (!exp) return <div className="rg-card rg-vacio">Cargando expediente…</div>;
  const proc = procs.find(p => p.codigo === exp.procedimiento);
  const abierto = ["recibido", "en_revision", "requerido"].includes(exp.estado);
  return <div className="rg-detalle">
    <div className="rg-card">
      <button type="button" className="rg-volver" onClick={onVolver}><ChevronLeft size={15} /> Mis expedientes</button>
      <p className="rg-eyebrow">{proc ? `${proc.emoji} ${proc.nombre}` : "Expediente"}</p>
      <h2 style={{ fontSize: "clamp(22px,4vw,28px)", margin: "6px 0", fontFamily: "ui-monospace,Menlo,monospace" }}>{exp.numero}</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <EstadoChip estado={exp.estado} texto={exp.estado_texto} />
        {exp.en_administracion && <span className="rg-chip rg-chip-adm">En Administración</span>}
        <span className="rg-muted">Presentado el {fechaHora(exp.created_at)}</span>
      </div>
      {exp.estado === "requerido" && <div className="rg-aviso"><Hourglass size={18} style={{ flex: "none" }} />
        <span><b>Tienes que subsanar tu solicitud. {plazoRestante(exp.plazo_hasta)}</b> (hasta el {fechaHora(exp.plazo_hasta)}). Lee el requerimiento y contesta con «Aportar documentación». Si no lo haces, se te podrá tener por desistido.</span></div>}
      {exp.respuesta && !abierto && <p className="rg-msg info">{exp.respuesta}</p>}
      <div className="rg-acciones">
        {exp.justificante_csv && <a className="rg-btn rg-btn-ghost" href={`${BASE}/expedientes/${exp.id}/justificante`} target="_blank" rel="noreferrer"><Stamp size={15} /> Justificante de registro</a>}
        {abierto && <Aportar exp={exp} limites={limites} onHecho={setExp} />}
        {abierto && <button className="rg-btn rg-btn-ghost" onClick={() => setDesistir(true)}><Undo2 size={15} /> Desistir</button>}
      </div>
      <dl className="rg-dl">
        <dt>Asunto</dt><dd>{exp.asunto}</dd>
        {Object.entries(exp.datos).map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{proc?.campos.find(c => c.clave === k)?.etiqueta || k}</dt><dd>{v}</dd></div>)}
        <dt>Expone</dt><dd>{exp.expone || "—"}</dd>
        {exp.solicita && <><dt>Solicita</dt><dd>{exp.solicita}</dd></>}
        {exp.justificante_csv && <><dt>CSV</dt><dd><Link href={`/verificar/${exp.justificante_csv}`}>{exp.justificante_csv}</Link></dd></>}
      </dl>
    </div>
    <div className="rg-card">
      <h2>Historia del expediente</h2>
      <p className="rg-muted">Todo lo que ha pasado en tu expediente, en orden. Al abrir un documento firmado queda constancia de que lo has recibido.</p>
      <div style={{ marginTop: 14 }}><Historia acts={exp.actuaciones} base={BASE} pdfBase="/api/citizen/notificaciones-oficiales" /></div>
    </div>
    {desistir && <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="rg-des-t" onClick={e => { if (e.target === e.currentTarget) setDesistir(false); }}>
      <form className="rg-modal rg-form" onSubmit={async e => {
        e.preventDefault();
        try { await post(`${BASE}/expedientes/${exp.id}/desistir`, { motivo }); setDesistir(false); void cargar(); }
        catch (err) { alert(err instanceof Error ? err.message : "No se pudo."); }
      }}>
        <h2 id="rg-des-t">¿Desistir de {exp.numero}?</h2>
        <p className="rg-muted">Retiras tu solicitud y el expediente se cierra. No se puede deshacer: si lo necesitas otra vez, tendrás que presentar un escrito nuevo.</p>
        <label>Motivo <small>(opcional)</small><textarea value={motivo} maxLength={500} onChange={e => setMotivo(e.target.value)} style={{ minHeight: 70 }} /></label>
        <div className="rg-acciones"><button className="rg-btn rg-btn-danger">Desistir</button><button type="button" className="rg-btn rg-btn-ghost" onClick={() => setDesistir(false)}>Cancelar</button></div>
      </form>
    </div>}
  </div>;
}

export default function Registro() {
  const [vista, setVista] = useState<Vista>(leerVista);
  const [procs, setProcs] = useState<Procedimiento[] | null>(null);
  const [limites, setLimites] = useState<Limites | null>(null);
  const [exps, setExps] = useState<Resumen[]>([]);
  const [error, setError] = useState<{ t: string; s?: number } | null>(null);
  const [hecho, setHecho] = useState<Expediente | null>(null);

  const ir = useCallback((v: Vista) => { window.history.pushState(null, "", urlDe(v)); setVista(v); window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  useEffect(() => { const f = () => setVista(leerVista()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const cargarLista = useCallback(() => api<{ expedientes: Resumen[] }>(`${BASE}/expedientes`).then(r => setExps(r.expedientes)), []);
  useEffect(() => {
    Promise.all([api<{ procedimientos: Procedimiento[]; limites: Limites }>(`${BASE}/procedimientos`), cargarLista()])
      .then(([p]) => { setProcs(p.procedimientos); setLimites(p.limites); })
      .catch((e: Error & { status?: number }) => setError({ t: e.message, s: e.status }));
  }, [cargarLista]);
  useEffect(() => { if (vista.tipo === "inicio" && procs) void cargarLista().catch(() => {}); }, [vista, procs, cargarLista]);

  const proc = vista.tipo === "nuevo" ? procs?.find(p => p.codigo === vista.codigo) : null;
  const abiertos = exps.filter(e => ["recibido", "en_revision", "requerido"].includes(e.estado));
  const pendientes = exps.filter(e => e.estado === "requerido");

  return <div className="rg-page">
    <style>{estilosRegistro + estilosPagina}</style>
    <Header />
    <main className="rg-main">
      <div className="rg-hero">
        <div>
          <p className="rg-eyebrow"><Landmark size={14} /> Estado Paniense · Sede electrónica</p>
          <h1>Registro General</h1>
          <p className="rg-sub">Presenta escritos, solicitudes, quejas y reportes a la Administración. Cada escrito recibe un número de registro y un justificante, y puedes seguirlo aquí y en su canal de Discord.</p>
        </div>
        {procs && vista.tipo !== "nuevo" && <button className="rg-btn" onClick={() => ir({ tipo: "nuevo", codigo: "" })}><FilePlus2 size={16} /> Nuevo escrito</button>}
      </div>

      {error ? <Acceso error={error.t} estado={error.s} /> : !procs ? <div className="rg-card rg-vacio">Abriendo el Registro…</div>
        : vista.tipo === "exp" ? <Detalle key={vista.id} id={vista.id} procs={procs} limites={limites} onVolver={() => ir({ tipo: "inicio" })} />
        : vista.tipo === "nuevo" ? (proc ? <Formulario key={proc.codigo} proc={proc} limites={limites} onVolver={() => ir({ tipo: "nuevo", codigo: "" })}
          onHecho={e => { setHecho(e); ir({ tipo: "exp", id: e.id }); }} />
          : <Catalogo procs={procs} onElegir={c => ir({ tipo: "nuevo", codigo: c })} />)
        : <div className="rg-grid">
          <div className="rg-card">
            <h2><FolderOpen size={17} style={{ verticalAlign: -3 }} /> Mis expedientes</h2>
            <p className="rg-muted">{abiertos.length} abiertos · {exps.length} en total</p>
            {pendientes.length > 0 && <div className="rg-aviso"><CircleAlert size={18} style={{ flex: "none" }} /><span>Tienes {pendientes.length === 1 ? "un expediente pendiente" : `${pendientes.length} expedientes pendientes`} de subsanar. Ábrelo y contesta antes de que venza el plazo.</span></div>}
            {exps.length === 0 ? <p className="rg-vacio">Todavía no has presentado ningún escrito.</p>
              : <ul className="rg-lista" style={{ marginTop: 12 }}>
                {exps.map(e => <li key={e.id}><button type="button" className="rg-item" onClick={() => ir({ tipo: "exp", id: e.id })}>
                  <span className="rg-item-emoji" aria-hidden="true">{e.emoji || "📄"}</span>
                  <span className="rg-item-num">{e.numero}</span>
                  <EstadoChip estado={e.estado} texto={e.estado_texto} />
                  <span className="rg-item-asunto">{e.asunto}</span>
                  <span className="rg-item-meta"><span>{e.procedimiento_nombre || "Trámite anterior"}</span><span>Última actividad {fecha(e.ultima_actividad_at)}</span>
                    {e.estado === "requerido" && <b style={{ color: "var(--rg-warn, #8a5a00)" }}>{plazoRestante(e.plazo_hasta)}</b>}</span>
                </button></li>)}
              </ul>}
          </div>
          <Catalogo procs={procs} onElegir={c => ir({ tipo: "nuevo", codigo: c })} />
        </div>}
      {hecho && vista.tipo === "exp" && vista.id === hecho.id && <div className="rg-toast" role="status">
        <FileText size={16} /> Registrado con el número <b>{hecho.numero}</b>. Descarga el justificante cuando quieras.
        <button onClick={() => setHecho(null)} aria-label="Cerrar">×</button>
      </div>}
    </main>
    <Footer />
  </div>;
}

const estilosPagina = `
.rg-grid{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
@media(min-width:980px){.rg-grid{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);align-items:start}}
.rg-detalle{display:grid;gap:16px}
@media(min-width:980px){.rg-detalle{grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);align-items:start}}
.rg-procs{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.rg-proc{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:start;text-align:left;font:inherit;padding:12px;border-radius:16px;border:1px solid rgba(132,103,149,.16);background:rgba(255,255,255,.75);cursor:pointer;color:inherit;transition:border-color .15s,transform .15s}
.rg-proc:hover{border-color:#9b77a8;transform:translateY(-1px);background:#fff}
.rg-proc.is-general{background:linear-gradient(135deg,#f3eaf8,#fff);border-color:#c7add2}
.rg-proc-emoji{font-size:22px;line-height:1}
.rg-proc-txt{display:grid;gap:3px;min-width:0}.rg-proc-txt strong{font-size:14px;color:#2c1d34}.rg-proc-txt small{font-size:12px;color:#7a6782;line-height:1.4}
.rg-proc-cod{font-family:ui-monospace,Menlo,monospace;font-size:10px;font-weight:800;color:#86638b;background:rgba(100,64,111,.08);padding:2px 6px;border-radius:6px}
.rg-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:150;display:flex;gap:8px;align-items:center;background:#2c1d34;color:#fff;padding:12px 14px;border-radius:16px;font-size:13px;box-shadow:0 14px 40px rgba(0,0,0,.25);width:max-content;max-width:calc(100vw - 24px)}
.rg-toast button{background:none;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1}
`;
