// Sede de Tramitación: registrar un expediente en nombre de alguien y
// gestionar los tipos de expediente (procedimientos).
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, FilePlus2, ListChecks, Pencil, Plus, Save, Search, Send, Trash2, UserCheck } from "lucide-react";
import { Adjuntos, api, post, type Campo, type Procedimiento } from "./comun";
import { BASE, type Yo } from "./firmas";

type Interesado = { id: string; usuario: string | null; nombre: string; dpi: string; region: string | null; abiertos: number };

const agrupar = <P extends Procedimiento>(procs: P[]) => {
  const m = new Map<string, P[]>();
  for (const p of procs) m.set(p.categoria, [...(m.get(p.categoria) || []), p]);
  return Array.from(m.entries());
};

/** Registrar un expediente en nombre de un ciudadano con DPI verificado. */
export function NuevoRegistro({ yo, procs, onHecho }: { yo: Yo; procs: Procedimiento[]; onHecho: (id: number, numero: string) => void }) {
  const [idDiscord, setIdDiscord] = useState("");
  const [interesado, setInteresado] = useState<Interesado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [errorInt, setErrorInt] = useState("");
  const activos = procs.filter(p => p.activo !== false);
  const [codigo, setCodigo] = useState("");
  const proc = activos.find(p => p.codigo === codigo) || null;
  const [asunto, setAsunto] = useState("");
  const [expone, setExpone] = useState("");
  const [solicita, setSolicita] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<string[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [asignarme, setAsignarme] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function comprobar() {
    setBuscando(true); setErrorInt(""); setInteresado(null);
    try { setInteresado((await api<{ interesado: Interesado }>(`${BASE}/interesados/${encodeURIComponent(idDiscord.trim())}`)).interesado); }
    catch (e) { setErrorInt(e instanceof Error ? e.message : "Error"); }
    finally { setBuscando(false); }
  }
  function elegir(c: string) {
    setCodigo(c); setCampos({});
    const p = activos.find(x => x.codigo === c);
    if (p && (!asunto || activos.some(x => x.nombre.slice(0, 120) === asunto))) setAsunto(p.codigo === "INSGE" ? "" : p.nombre.slice(0, 120));
  }

  return <div className="rg-card">
    <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><FilePlus2 size={18} /> Nuevo registro</h2>
    <p className="rg-muted" style={{ marginTop: 0 }}>Registra un escrito en nombre de un ciudadano (por ejemplo, si lo pide por Discord). Recibe su número, su justificante y su canal, y se le avisa en su Carpeta. Quedará constancia de que lo registraste tú.</p>

    <h3>1. Interesado</h3>
    <form className="rg-form" onSubmit={e => { e.preventDefault(); void comprobar(); }}>
      <div className="gs-fila-btn">
        <label style={{ flex: 1 }}>ID de Discord<input value={idDiscord} inputMode="numeric" pattern="\d{15,22}" required onChange={e => { setIdDiscord(e.target.value.trim()); setInteresado(null); }} placeholder="Ej. 222222222222222222" /></label>
        <button className="rg-btn rg-btn-ghost" disabled={buscando || !idDiscord}><Search size={15} /> {buscando ? "Comprobando…" : "Comprobar"}</button>
      </div>
    </form>
    {errorInt && <p className="rg-msg mal">{errorInt}</p>}
    {interesado && <p className="rg-msg ok gs-interesado"><UserCheck size={17} style={{ flex: "none" }} /><span><b>{interesado.nombre}</b> · {interesado.dpi}{interesado.region ? ` · ${interesado.region}` : ""}{interesado.usuario ? ` · @${interesado.usuario}` : ""}<br /><small>{interesado.abiertos === 0 ? "No tiene expedientes abiertos." : interesado.abiertos === 1 ? "Tiene 1 expediente abierto." : `Tiene ${interesado.abiertos} expedientes abiertos.`}</small></span></p>}

    {interesado && <form className="rg-form" style={{ marginTop: 6 }} onSubmit={async e => {
      e.preventDefault(); if (!proc) return;
      setEnviando(true); setError("");
      try {
        const r = await post<{ expediente: { id: number; numero: string } }>(`${BASE}/expedientes`, { discord_id: interesado.id, procedimiento: proc.codigo, asunto, expone, solicita, campos, documentos: docs, asignarme });
        onHecho(r.expediente.id, r.expediente.numero);
      } catch (err) { setError(err instanceof Error ? err.message : "No se pudo registrar."); }
      finally { setEnviando(false); }
    }}>
      <h3 style={{ margin: "10px 0 0" }}>2. Escrito</h3>
      <label>Procedimiento<select value={codigo} required onChange={e => elegir(e.target.value)}>
        <option value="">Elige…</option>
        {agrupar(activos).map(([cat, ps]) => <optgroup key={cat} label={cat}>{ps.map(p => <option key={p.codigo} value={p.codigo}>{p.emoji} {p.nombre} ({p.codigo})</option>)}</optgroup>)}
      </select>{proc?.descripcion && <small>{proc.descripcion}</small>}</label>
      {proc && <>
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
        <label>Expone<small>Lo que cuenta el interesado.</small><textarea value={expone} maxLength={4000} required minLength={10} onChange={e => setExpone(e.target.value)} /></label>
        <label>Solicita{proc.codigo !== "INSGE" && <small> (opcional)</small>}<textarea value={solicita} maxLength={2000} required={proc.codigo === "INSGE"} minLength={proc.codigo === "INSGE" ? 5 : undefined} style={{ minHeight: 80 }} onChange={e => setSolicita(e.target.value)} /></label>
        <div><p className="gs-subtitulo">Documentación adjunta <small>(capturas, PDF…)</small></p>
          <Adjuntos base={BASE} limites={yo.limites} value={docs} onChange={setDocs} onOcupado={setSubiendo} /></div>
        <label className="gs-check"><input type="checkbox" checked={asignarme} onChange={e => setAsignarme(e.target.checked)} /> Asignármelo y dejarlo «en tramitación»</label>
        {error && <p className="rg-msg mal">{error}</p>}
        <div className="rg-acciones" style={{ marginTop: 0 }}><button className="rg-btn" disabled={enviando || subiendo}><Send size={15} /> {enviando ? "Registrando…" : subiendo ? "Esperando adjuntos…" : `Registrar a nombre de ${interesado.nombre.split(" ")[0]}`}</button></div>
      </>}
    </form>}
  </div>;
}

// ─────────────────────────────── Procedimientos ───────────────────────────────
type ProcGestion = Procedimiento & { orden: number; activo: boolean; expedientes?: number };
type CampoEd = { clave: string; etiqueta: string; tipo: Campo["tipo"]; obligatorio: boolean; opciones: string; ayuda: string; nuevo?: boolean };
const VACIO: ProcGestion = { codigo: "", nombre: "", descripcion: "", categoria: "", emoji: "📄", campos: [], orden: 100, activo: true };

function Editor({ inicial, categorias, nuevo, onGuardado, onCancelar }: { inicial: ProcGestion; categorias: string[]; nuevo: boolean; onGuardado: (p: ProcGestion) => void; onCancelar: () => void }) {
  const [p, setP] = useState<ProcGestion>(inicial);
  const [campos, setCampos] = useState<CampoEd[]>(() => inicial.campos.map(c => ({ clave: c.clave, etiqueta: c.etiqueta, tipo: c.tipo, obligatorio: !!c.obligatorio, opciones: (c.opciones || []).join("\n"), ayuda: c.ayuda || "" })));
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const cambiar = (i: number, v: Partial<CampoEd>) => setCampos(cs => cs.map((c, j) => (j === i ? { ...c, ...v } : c)));
  const mover = (i: number, d: number) => setCampos(cs => { const n = [...cs]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });

  return <form className="rg-form rg-card rg-aportar" onSubmit={async e => {
    e.preventDefault(); setGuardando(true); setError("");
    const cuerpo = { ...p, campos: campos.map(c => ({ clave: c.nuevo ? "" : c.clave, etiqueta: c.etiqueta, tipo: c.tipo, obligatorio: c.obligatorio, ayuda: c.ayuda, ...(c.tipo === "select" ? { opciones: c.opciones.split("\n") } : {}) })) };
    try {
      const r = nuevo ? await post<{ procedimiento: ProcGestion }>(`${BASE}/gestion/procedimientos`, cuerpo) : await post<{ procedimiento: ProcGestion }>(`${BASE}/gestion/procedimientos/${p.codigo}`, cuerpo);
      onGuardado(r.procedimiento);
    } catch (err) { setError(err instanceof Error ? err.message : "Error"); }
    finally { setGuardando(false); }
  }}>
    <h3 style={{ margin: 0 }}>{nuevo ? "Nuevo tipo de expediente" : `Editar ${p.codigo}`}</h3>
    <div className="gs-cab">
      <label className="gs-emoji">Icono<input value={p.emoji} maxLength={16} required onChange={e => setP({ ...p, emoji: e.target.value })} /></label>
      <label style={{ flex: "1 1 220px" }}>Nombre<input value={p.nombre} minLength={3} maxLength={80} required onChange={e => setP({ ...p, nombre: e.target.value })} placeholder="Solicitud de licencia de comercio" /></label>
      {nuevo ? <label className="gs-codigo">Código<input value={p.codigo} pattern="[A-Za-z]{3,6}" minLength={3} maxLength={6} required onChange={e => setP({ ...p, codigo: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} placeholder="LICEN" /><small>3–6 letras. No se puede cambiar.</small></label>
        : <div className="gs-codigo"><span className="gs-lbl">Código</span><code className="rg-proc-cod" style={{ fontSize: 14 }}>{p.codigo}</code><small className="rg-muted">Fijo: forma parte de la numeración.</small></div>}
    </div>
    <label>Descripción<small> (la ve el ciudadano al elegir)</small><textarea value={p.descripcion} maxLength={300} style={{ minHeight: 64 }} onChange={e => setP({ ...p, descripcion: e.target.value })} /></label>
    <div className="rg-fila">
      <label>Categoría<input value={p.categoria} list="gs-categorias" minLength={2} maxLength={40} required onChange={e => setP({ ...p, categoria: e.target.value })} placeholder="General, DPI…" />
        <datalist id="gs-categorias">{categorias.map(c => <option key={c} value={c} />)}</datalist></label>
      <label>Orden<input type="number" min={0} max={9999} value={p.orden} onChange={e => setP({ ...p, orden: Number(e.target.value) })} /><small>Los más bajos salen primero.</small></label>
    </div>
    <label className="gs-check"><input type="checkbox" checked={p.activo} disabled={p.codigo === "INSGE"} onChange={e => setP({ ...p, activo: e.target.checked })} /> Activo (se puede elegir al presentar un escrito)</label>

    <div>
      <p className="gs-subtitulo">Campos propios <small>(además de asunto, expone, solicita y adjuntos)</small></p>
      {campos.length === 0 && <p className="rg-muted" style={{ margin: "0 0 8px" }}>Sin campos propios.</p>}
      <ol className="gs-campos">
        {campos.map((c, i) => <li key={i} className="gs-campo">
          <div className="gs-campo-cab">
            <strong>Campo {i + 1}</strong>
            <span>
              <button type="button" className="gs-mini" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp size={14} /></button>
              <button type="button" className="gs-mini" aria-label="Bajar" disabled={i === campos.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={14} /></button>
              <button type="button" className="gs-mini" aria-label="Quitar campo" onClick={() => setCampos(cs => cs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </span>
          </div>
          <div className="rg-fila">
            <label>Etiqueta<input value={c.etiqueta} minLength={2} maxLength={60} required onChange={e => cambiar(i, { etiqueta: e.target.value })} placeholder="Nombre del comercio" /></label>
            <label>Tipo<select value={c.tipo} onChange={e => cambiar(i, { tipo: e.target.value as Campo["tipo"] })}><option value="texto">Texto</option><option value="select">Desplegable</option><option value="url">Enlace (URL)</option></select></label>
          </div>
          {c.tipo === "select" && <label>Opciones<small> (una por línea, de 2 a 30)</small><textarea value={c.opciones} style={{ minHeight: 80 }} required onChange={e => cambiar(i, { opciones: e.target.value })} /></label>}
          <label>Ayuda<small> (opcional)</small><input value={c.ayuda} maxLength={150} onChange={e => cambiar(i, { ayuda: e.target.value })} /></label>
          <label className="gs-check"><input type="checkbox" checked={c.obligatorio} onChange={e => cambiar(i, { obligatorio: e.target.checked })} /> Obligatorio</label>
          {!c.nuevo && <small className="rg-muted">Clave interna: {c.clave}</small>}
        </li>)}
      </ol>
      {campos.length < 12 && <button type="button" className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => setCampos(cs => [...cs, { clave: "", etiqueta: "", tipo: "texto", obligatorio: false, opciones: "", ayuda: "", nuevo: true }])}><Plus size={14} /> Añadir campo</button>}
    </div>
    {!nuevo && (inicial.expedientes || 0) > 0 && <p className="rg-muted" style={{ margin: 0 }}>Hay {inicial.expedientes} expediente(s) de este tipo: los cambios valen para los nuevos; los ya presentados conservan sus datos.</p>}
    {error && <p className="rg-msg mal">{error}</p>}
    <div className="rg-acciones" style={{ marginTop: 0 }}><button className="rg-btn" disabled={guardando}><Save size={15} /> {guardando ? "Guardando…" : nuevo ? "Crear tipo" : "Guardar cambios"}</button><button type="button" className="rg-btn rg-btn-ghost" onClick={onCancelar}>Cancelar</button></div>
  </form>;
}

/** Lista y edición de los tipos de expediente. */
export function Procedimientos({ onCambio }: { onCambio: () => void }) {
  const [lista, setLista] = useState<ProcGestion[] | null>(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState<ProcGestion | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [msg, setMsg] = useState("");
  const cargar = () => api<{ procedimientos: ProcGestion[] }>(`${BASE}/gestion/procedimientos`).then(r => setLista(r.procedimientos)).catch(e => setError(e.message));
  useEffect(() => { void cargar(); }, []);
  const categorias = useMemo(() => Array.from(new Set((lista || []).map(p => p.categoria))), [lista]);

  if (editando) return <div>
    <button type="button" className="rg-volver" onClick={() => setEditando(null)}><ChevronLeft size={15} /> Tipos de expediente</button>
    <Editor inicial={editando} categorias={categorias} nuevo={nuevo} onCancelar={() => setEditando(null)}
      onGuardado={p => { setEditando(null); setMsg(nuevo ? `Tipo ${p.codigo} creado. Ya se puede elegir en el Registro General.` : `Cambios en ${p.codigo} guardados.`); void cargar(); onCambio(); }} />
  </div>;

  return <div className="rg-card">
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div>
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><ListChecks size={18} /> Tipos de expediente</h2>
        <p className="rg-muted" style={{ margin: 0 }}>Los procedimientos que se pueden elegir al presentar un escrito. Puedes crear nuevos y cambiar los existentes. Para retirar uno, desactívalo: los expedientes que ya tiene se conservan.</p>
      </div>
      <button className="rg-btn rg-btn-sm" onClick={() => { setNuevo(true); setMsg(""); setEditando({ ...VACIO, categoria: categorias[0] || "" }); }}><Plus size={14} /> Nuevo tipo</button>
    </div>
    {msg && <p className="rg-msg ok">{msg}</p>}
    {error ? <p className="rg-msg mal">{error}</p> : !lista ? <p className="rg-vacio">Cargando…</p> : agrupar(lista).map(([cat, ps]) => <div key={cat}>
      <h3>{cat}</h3>
      <ul className="rg-lista">{ps.map(p => <li key={p.codigo} className={`gs-proc${p.activo ? "" : " is-inactivo"}`}>
        <span className="gs-proc-emoji" aria-hidden="true">{p.emoji}</span>
        <div className="gs-proc-txt"><strong>{p.nombre}</strong>
          <small><code className="rg-proc-cod">{p.codigo}</code> · {p.campos.length === 0 ? "sin campos propios" : p.campos.length === 1 ? "1 campo propio" : `${p.campos.length} campos propios`} · {p.expedientes === 1 ? "1 expediente" : `${p.expedientes || 0} expedientes`}{!p.activo && <> · <b>desactivado</b></>}</small></div>
        <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => { setNuevo(false); setMsg(""); setEditando(p); }}><Pencil size={14} /> Editar</button>
      </li>)}</ul>
    </div>)}
  </div>;
}

export const estilosGestion = `
.gs-fila-btn{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
.gs-interesado{display:flex;gap:10px;align-items:flex-start}
.gs-interesado small{font-weight:500;opacity:.85}
.gs-subtitulo{font-size:13px;font-weight:700;color:var(--tm-ink,#4b3554);margin:0 0 6px}
.gs-subtitulo small{font-weight:500;color:var(--tm-muted,#86728d)}
.rg-form label.gs-check{display:flex;gap:10px;align-items:center;font-weight:600}
.gs-check input{width:18px!important;height:18px;flex:none}
.gs-cab{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
.gs-emoji{flex:0 0 76px}.gs-emoji input{text-align:center;font-size:20px!important;padding:7px 6px!important}
.gs-codigo{flex:0 1 150px;display:grid;gap:5px}
.gs-codigo input{font-family:ui-monospace,Menlo,monospace;letter-spacing:.08em}
.gs-lbl{font-size:13px;font-weight:700;color:var(--tm-ink,#4b3554)}
.gs-campos{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:10px}
.gs-campo{display:grid;gap:10px;padding:12px;border-radius:14px;border:1px dashed var(--tm-line,rgba(132,103,149,.35));background:var(--tm-surface,rgba(255,255,255,.6))}
.gs-campo-cab{display:flex;justify-content:space-between;align-items:center;font-size:13px}
.gs-mini{border:0;background:none;color:inherit;cursor:pointer;padding:5px;border-radius:8px;display:inline-grid;place-items:center}
.gs-mini:hover:not(:disabled){background:rgba(100,64,111,.1)}.gs-mini:disabled{opacity:.3;cursor:default}
.gs-proc{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px;border-radius:14px;border:1px solid var(--tm-line,rgba(132,103,149,.16));background:var(--tm-surface,rgba(255,255,255,.75))}
.gs-proc.is-inactivo{opacity:.6}
.gs-proc-emoji{font-size:22px}
.gs-proc-txt{display:grid;gap:3px;min-width:0}
.gs-proc-txt strong{font-size:14px;color:var(--tm-ink,#2c1d34)}
.gs-proc-txt small{font-size:12px;color:var(--tm-muted,#7a6782)}
`;
