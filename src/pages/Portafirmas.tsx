// Portafirmas: firmas electrónicas de los tramitadores, documentos firmados y,
// para la Presidencia, la administración de todas las firmas.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Inbox, KeyRound, Landmark, LockOpen, LogIn, RefreshCw, Search, ShieldAlert, ShieldCheck, Stamp, Trash2, UserPlus } from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { api, estilosRegistro, fecha, fechaHora, post } from "./registro/comun";
import BuscadorPersona from "../components/BuscadorPersona";
import { BASE, Enviadas, Firmas, useFirmas, type Yo } from "./registro/firmas";

type FirmaAdmin = {
  id: number; nombre: string; cargo: string; huella: string; creada_at: string;
  revocada_at: string | null; revocada_motivo: string | null; revocada_por: { id: string; usuario: string | null } | null;
  bloqueada_hasta: string | null; intentos_fallidos: number; presidencial: boolean; pin_temporal?: boolean; creada_por?: { id: string; usuario: string | null } | null; usos: number; ultimo_uso: string | null;
  titular: { id: string; usuario: string | null; avatar: string | null; rol?: "admin" | "staff" | "funcionario" | null };
};
type Seccion = "firmas" | "enviadas" | "admin";
type Creada = { firma: { id: number; nombre: string; cargo: string }; pin_temporal: string; titular: string };
const ROL: Record<string, string> = { admin: "Administración", staff: "Staff", funcionario: "Funcionario" };

function leerSeccion(): Seccion {
  const t = new URLSearchParams(window.location.search).get("tab");
  return t === "enviadas" || t === "admin" ? t : "firmas";
}

function Administracion({ yo }: { yo: Yo }) {
  const [estado, setEstado] = useState<"activas" | "revocadas" | "todas">("activas");
  const [lista, setLista] = useState<FirmaAdmin[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [revocar, setRevocar] = useState<FirmaAdmin | null>(null);
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [nueva, setNueva] = useState(false);
  const [nf, setNf] = useState({ titular_id: "", nombre: "", cargo: "" });
  const [creando, setCreando] = useState(false);
  const [creada, setCreada] = useState<Creada | null>(null);
  const [copiado, setCopiado] = useState(false);
  const cargar = useCallback(() => {
    setError("");
    return api<{ firmas: FirmaAdmin[] }>(`${BASE}/portafirmas/firmas?estado=${estado}`).then(r => setLista(r.firmas)).catch(e => setError(e.message));
  }, [estado]);
  useEffect(() => { setLista(null); void cargar(); }, [cargar]);
  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (lista || []).filter(f => !t || [f.nombre, f.cargo, f.titular.usuario, f.titular.id].some(v => String(v || "").toLowerCase().includes(t)));
  }, [lista, q]);
  const activas = (lista || []).filter(f => !f.revocada_at);
  // Firmas que ya no corresponden: el titular perdió su rol o un funcionario con más de una.
  const sinRol = activas.filter(f => f.titular.rol === null);
  const porTitular = new Map<string, number>();
  activas.forEach(f => porTitular.set(f.titular.id, (porTitular.get(f.titular.id) || 0) + 1));
  const funcionarioDeMas = activas.filter(f => f.titular.rol === "funcionario" && (porTitular.get(f.titular.id) || 0) > 1);

  return <div className="rg-card">
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div>
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><ShieldCheck size={18} /> Administración de firmas</h2>
        <p className="rg-muted" style={{ margin: 0 }}>Todas las firmas electrónicas de la Administración. Puedes revocar cualquiera (lo ya firmado sigue siendo válido) y desbloquear las bloqueadas por intentos fallidos de PIN.</p>
      </div>
      <div className="rg-acciones" style={{ marginTop: 0 }}>
        <button className="rg-btn rg-btn-sm" onClick={() => { setNueva(v => !v); setMsg(null); }}><UserPlus size={14} /> Crear firma a otra persona</button>
        <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => void cargar()}><RefreshCw size={14} /> Actualizar</button>
      </div>
    </div>
    {nueva && <form className="rg-form rg-card rg-aportar" style={{ marginTop: 14 }} onSubmit={async e => {
      e.preventDefault(); setMsg(null); setCreando(true);
      try {
        const r = await post<{ firma: Creada["firma"]; pin_temporal: string }>(`${BASE}/portafirmas/firmas`, nf);
        setCreada({ ...r, titular: nf.titular_id }); setCopiado(false); setNf({ titular_id: "", nombre: "", cargo: "" }); setNueva(false);
        if (estado !== "revocadas") void cargar();
      } catch (err) { setMsg({ ok: false, t: err instanceof Error ? err.message : "Error" }); }
      finally { setCreando(false); }
    }}>
      <h3 style={{ margin: 0 }}>Nueva firma para otra persona</h3>
      <p className="rg-muted" style={{ margin: 0 }}>Se crea con un PIN temporal que verás una sola vez: dáselo al titular. No podrá firmar hasta que lo cambie en su Portafirmas. Tiene que ser staff, funcionario o administración, y se respetan sus límites (los funcionarios, una firma).</p>
      <label>Titular<BuscadorPersona url={`${BASE}/personas`} valor={nf.titular_id} required onCambio={(id, p) => setNf(f => ({ ...f, titular_id: id, nombre: f.nombre || p?.nombre || "" }))} /></label>
      <div className="rg-fila">
        <label>Nombre que aparecerá<input value={nf.nombre} minLength={3} maxLength={80} required onChange={e => setNf({ ...nf, nombre: e.target.value })} /></label>
        <label>Cargo<input value={nf.cargo} minLength={2} maxLength={80} required onChange={e => setNf({ ...nf, cargo: e.target.value })} placeholder="Ministra de Interior" /></label>
      </div>
      <div className="rg-acciones" style={{ marginTop: 0 }}><button className="rg-btn" disabled={creando}><KeyRound size={15} /> {creando ? "Creando…" : "Crear firma"}</button>
        <button type="button" className="rg-btn rg-btn-ghost" onClick={() => setNueva(false)}>Cancelar</button></div>
    </form>}
    {lista && (sinRol.length > 0 || funcionarioDeMas.length > 0) && <div className="rg-aviso" style={{ marginTop: 12 }}>
      <ShieldAlert size={18} style={{ flex: "none" }} />
      <span>{sinRol.length > 0 && <>{sinRol.length === 1 ? "Hay 1 firma activa" : `Hay ${sinRol.length} firmas activas`} de personas que ya no son staff, funcionarios ni administración. </>}
        {funcionarioDeMas.length > 0 && <>Hay funcionarios con más de una firma (de antes del límite). </>}Revísalas abajo.</span>
    </div>}
    <div className="pf-filtros">
      <div className="rg-tabs" style={{ margin: 0 }} role="group" aria-label="Estado">
        {(["activas", "revocadas", "todas"] as const).map(e => <button key={e} className="rg-tab" aria-pressed={estado === e} onClick={() => setEstado(e)}>
          {e === "activas" ? "Activas" : e === "revocadas" ? "Revocadas" : "Todas"}{e === "activas" && lista && estado === "activas" && <span className="rg-badge">{activas.length}</span>}</button>)}
      </div>
      <label className="tr-buscar"><Search size={15} aria-hidden="true" /><input placeholder="Nombre, cargo o usuario" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar firma" /></label>
    </div>
    {msg && <p className={`rg-msg ${msg.ok ? "ok" : "mal"}`}>{msg.t}</p>}
    {error ? <p className="rg-msg mal">{error}</p> : !lista ? <p className="rg-vacio">Cargando firmas…</p> : filtradas.length === 0 ? <p className="rg-vacio">No hay firmas con estos filtros.</p>
      : <ul className="rg-lista" style={{ marginTop: 12 }}>
        {filtradas.map(f => {
          const deMas = funcionarioDeMas.includes(f), sin = f.titular.rol === null && !f.revocada_at;
          return <li key={f.id} className={`pf-firma${f.revocada_at ? " is-revocada" : ""}${deMas || sin ? " is-aviso" : ""}`}>
            <div className="pf-firma-main">
              <div className="pf-firma-cab">
                <strong>{f.nombre}</strong>
                <span className="pf-cargo">{f.cargo}</span>
                {f.presidencial && <span className="rg-chip rg-chip-adm">Presidencia</span>}
                {f.pin_temporal && !f.revocada_at && <span className="rg-chip rg-e-requerido">PIN temporal sin cambiar</span>}
                {f.revocada_at ? <span className="rg-chip rg-e-cancelado">Revocada</span> : f.bloqueada_hasta ? <span className="rg-chip rg-e-rechazado">Bloqueada</span> : <span className="rg-chip rg-e-resuelto">Activa</span>}
              </div>
              <small>Titular: @{f.titular.usuario || "?"} · {f.titular.id}{f.titular.id === yo.id ? " (tú)" : ""}
                {f.titular.rol !== undefined && <> · {f.titular.rol ? ROL[f.titular.rol] : <b style={{ color: "var(--rg-bad, #8a2a47)" }}>sin rol de tramitador</b>}</>}
                {deMas && <b style={{ color: "var(--rg-warn, #8a5a00)" }}> · funcionario con más de una firma</b>}</small>
              <small>Creada el {fecha(f.creada_at)}{f.creada_por && f.creada_por.id !== f.titular.id ? ` por @${f.creada_por.usuario || f.creada_por.id}` : ""} · {f.usos === 1 ? "1 documento firmado" : `${f.usos} documentos firmados`}{f.ultimo_uso ? ` · último el ${fechaHora(f.ultimo_uso)}` : ""}</small>
              {f.revocada_at && <small>Revocada el {fechaHora(f.revocada_at)}{f.revocada_por ? ` por @${f.revocada_por.usuario || f.revocada_por.id}` : ""}{f.revocada_motivo ? ` · «${f.revocada_motivo}»` : ""}</small>}
              <code>{f.huella.match(/.{1,16}/g)?.join(" ")}</code>
            </div>
            {!f.revocada_at && <div className="rg-acciones" style={{ marginTop: 0 }}>
              {f.bloqueada_hasta && <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={async () => {
                try { await post(`${BASE}/portafirmas/firmas/${f.id}/desbloquear`); setMsg({ ok: true, t: `Firma «${f.cargo}» desbloqueada.` }); void cargar(); }
                catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : "Error" }); }
              }}><LockOpen size={14} /> Desbloquear</button>}
              <button className="rg-btn rg-btn-ghost rg-btn-sm" onClick={() => { setRevocar(f); setMotivo(""); }}><Trash2 size={14} /> Revocar</button>
            </div>}
          </li>;
        })}
      </ul>}
    {creada && <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="pf-pin-t">
      <div className="rg-modal rg-form">
        <h2 id="pf-pin-t">Firma creada</h2>
        <p className="rg-muted" style={{ margin: 0 }}>«{creada.firma.cargo}» de {creada.firma.nombre} (Discord {creada.titular}). Este es su <b>PIN temporal</b>: dáselo por privado. Solo se muestra ahora.</p>
        <div className="pf-pin" aria-label="PIN temporal">{creada.pin_temporal}</div>
        <p className="rg-muted" style={{ margin: 0 }}>Le ha llegado un aviso. Tendrá que entrar en el Portafirmas y cambiar el PIN (Mis firmas → Cambiar PIN) antes de poder firmar.</p>
        <div className="rg-acciones">
          <button type="button" className="rg-btn" onClick={() => { void navigator.clipboard?.writeText(creada.pin_temporal).then(() => setCopiado(true)).catch(() => {}); }}><Copy size={15} /> {copiado ? "Copiado" : "Copiar PIN"}</button>
          <button type="button" className="rg-btn rg-btn-ghost" onClick={() => { if (copiado || confirm("¿Has apuntado el PIN? No se podrá volver a ver.")) setCreada(null); }}>Hecho</button>
        </div>
      </div>
    </div>}
    {revocar && <div className="rg-modal-fondo" role="dialog" aria-modal="true" aria-labelledby="pf-rev-t" onClick={e => { if (e.target === e.currentTarget) setRevocar(null); }}>
      <form className="rg-modal rg-form" onSubmit={async e => {
        e.preventDefault();
        try { await post(`${BASE}/portafirmas/firmas/${revocar.id}/revocar`, { motivo }); setMsg({ ok: true, t: `Firma «${revocar.cargo}» de @${revocar.titular.usuario || revocar.titular.id} revocada.` }); setRevocar(null); void cargar(); }
        catch (err) { setMsg({ ok: false, t: err instanceof Error ? err.message : "Error" }); setRevocar(null); }
      }}>
        <h2 id="pf-rev-t">Revocar la firma de {revocar.nombre}</h2>
        <p className="rg-muted" style={{ margin: 0 }}>«{revocar.cargo}» de @{revocar.titular.usuario || revocar.titular.id}. No podrá volver a firmar con ella; los {revocar.usos} documentos que ya firmó siguen siendo válidos. Se le avisará con el motivo.</p>
        <label>Motivo<textarea value={motivo} minLength={5} maxLength={500} required onChange={e => setMotivo(e.target.value)} style={{ minHeight: 80 }} placeholder="Por ejemplo: cese en el cargo" /></label>
        <div className="rg-acciones"><button className="rg-btn rg-btn-danger">Revocar firma</button><button type="button" className="rg-btn rg-btn-ghost" onClick={() => setRevocar(null)}>Cancelar</button></div>
      </form>
    </div>}
  </div>;
}

export default function Portafirmas() {
  const [yo, setYo] = useState<Yo | null>(null);
  const [error, setError] = useState<{ t: string; s?: number } | null>(null);
  const [seccion, setSeccion] = useState<Seccion>(leerSeccion);
  const { firmas, disponible, maximo, presidente, cargar } = useFirmas();
  useEffect(() => { api<Yo>(`${BASE}/yo`).then(setYo).catch((e: Error & { status?: number }) => setError({ t: e.message, s: e.status })); }, []);
  useEffect(() => { window.history.replaceState(null, "", seccion === "firmas" ? "/portafirmas" : `/portafirmas?tab=${seccion}`); }, [seccion]);
  const ir = (s: Seccion) => setSeccion(s);

  return <div className="rg-page">
    <style>{estilosRegistro + estilosPf}</style>
    <Header />
    <main className="rg-main">
      <div className="rg-hero">
        <div>
          <p className="rg-eyebrow"><Landmark size={14} /> Estado Paniense · Administración</p>
          <h1>Portafirmas</h1>
          <p className="rg-sub">Firma electrónica de la Administración: tus firmas, los documentos firmados{yo?.presidencia ? " y la administración de todas las firmas" : ""}.</p>
        </div>
        {yo && <a className="rg-btn rg-btn-ghost" href="/tramitacion"><Inbox size={15} /> Sede de Tramitación</a>}
      </div>
      {error ? <div className="rg-card" style={{ maxWidth: 620 }}>
        <h2 style={{ fontSize: 22 }}>{error.s === 401 ? "Inicia sesión" : error.s === 403 ? "Acceso restringido" : "No se pudo abrir el Portafirmas"}</h2>
        <p className="rg-muted">{error.t}</p>
        <div className="rg-acciones">{error.s === 401 ? <a className="rg-btn" href="/auth/discord?next=/portafirmas"><LogIn size={15} /> Entrar con Discord</a>
          : <button className="rg-btn" onClick={() => window.location.reload()}><RefreshCw size={15} /> Reintentar</button>}</div>
      </div> : !yo ? <div className="rg-card rg-vacio">Comprobando tu rol en Discord…</div> : <>
        <div className="rg-tabs" role="tablist">
          <button className="rg-tab" role="tab" aria-pressed={seccion === "firmas"} onClick={() => ir("firmas")}><KeyRound size={14} /> {maximo === 1 ? "Mi firma" : "Mis firmas"} <span className="rg-badge">{firmas.length}/{maximo}</span></button>
          <button className="rg-tab" role="tab" aria-pressed={seccion === "enviadas"} onClick={() => ir("enviadas")}><Stamp size={14} /> Documentos firmados</button>
          {yo.presidencia && <button className="rg-tab" role="tab" aria-pressed={seccion === "admin"} onClick={() => ir("admin")}><ShieldCheck size={14} /> Administración de firmas</button>}
        </div>
        {seccion === "admin" && yo.presidencia ? <Administracion yo={yo} />
          : seccion === "enviadas" ? <Enviadas yo={yo} firmas={firmas} irFirmas={() => ir("firmas")} />
          : <Firmas firmas={firmas} disponible={disponible} maximo={maximo} presidente={presidente} cargar={cargar} />}
      </>}
    </main>
    <Footer />
  </div>;
}

const estilosPf = `
.pf-filtros{display:grid;gap:8px;margin-top:14px}
@media(min-width:760px){.pf-filtros{grid-template-columns:auto minmax(0,1fr);align-items:center}}
.tr-buscar{display:flex;align-items:center;gap:8px;padding:0 12px;border-radius:12px;border:1px solid rgba(131,102,147,.3);background:#fff;color:#86728d}
.tr-buscar input{border:0;outline:0;font:inherit;font-size:15px;padding:10px 0;flex:1;min-width:0;background:none;color:#2c1d34}
.pf-firma{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;border-radius:16px;border:1px solid rgba(132,103,149,.16);background:rgba(255,255,255,.78)}
.pf-firma.is-revocada{opacity:.72;background:#f6f4f7}
.pf-firma.is-aviso{border-color:#e2b552;background:#fffaf0}
.pf-firma-main{display:grid;gap:3px;min-width:0;flex:1 1 280px}
.pf-firma-cab{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
.pf-firma-cab strong{font-size:15px;color:#2c1d34}
.pf-cargo{font-size:13px;color:#5b4466;font-weight:650}
.pf-firma small{font-size:12px;color:#7a6782;overflow-wrap:anywhere}
.pf-firma code{font-size:10.5px;color:#9a8aa0;overflow-wrap:anywhere}
.tr-firma,.tr-env{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;border-radius:16px;border:1px solid rgba(132,103,149,.16);background:rgba(255,255,255,.75)}
.tr-firma>div:first-child,.tr-env>div:first-child{display:grid;gap:3px;min-width:0;flex:1 1 240px}
.tr-firma>div:first-child>strong{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.pf-cambiar-pin{flex:1 1 100%;padding-top:10px;border-top:1px dashed rgba(132,103,149,.25)}
.pf-pin{font-family:ui-monospace,Menlo,monospace;font-size:clamp(26px,8vw,34px);font-weight:800;letter-spacing:.18em;text-align:center;padding:14px;border-radius:16px;background:rgba(100,64,111,.08);color:#2c1d34;user-select:all}
.tr-firma>div:first-child>span{font-size:13px;color:#5b4466}.tr-firma code{font-size:11px;color:#86728d;overflow-wrap:anywhere}
.tr-firma small,.tr-env small{font-size:12px;color:#7a6782;overflow-wrap:anywhere}
.rg-grid-2{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.rg-grid-2{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}}
`;
