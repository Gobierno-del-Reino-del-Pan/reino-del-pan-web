// Aiяǝ · fase IV: partidos (alta y baja automáticas, con logo) y Registro Civil
// (proponer, «Sí, quiero», adopción y divorcio) dentro de Trámites.
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Download, Heart, HeartCrack, Loader2, LogOut, Search, Users, X, Baby } from "lucide-react";
import { api, useDatos, fechaCorta } from "../datos";
import { Hoja, Fila, avisar, muelle } from "../componentes";

// ── Partidos ───────────────────────────────────────────────────────────────
/** Texto legible sobre el color del partido (negro sobre colores claros). */
const tinta = (hex: string) => { const n = parseInt(hex.slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? "#111" : "#fff"; };
type Partido = { siglas: string; nombre: string; ideologia: string | null; descripcion: string | null; color: string; logo: string | null; lider: string | null; afiliados: number };
type Partidos = { partidos: Partido[]; mio: { siglas: string; lider: boolean } | null };

/** Logo del partido; si no carga, sus siglas sobre su color. */
export function LogoPartido({ p, tam = 44 }: { p: Pick<Partido, "siglas" | "color" | "logo">; tam?: number }) {
  const [fallo, setFallo] = useState(false);
  const caja = { width: tam, height: tam, borderRadius: tam * .26, flexShrink: 0, overflow: "hidden" as const, display: "grid", placeItems: "center" };
  // Como en Electa: fondo del color del partido y el logo entero y centrado, sea o no cuadrado.
  if (p.logo && !fallo) return <span style={{ ...caja, background: p.color, boxShadow: "0 0 0 .5px var(--linea)" }}>
    <img src={p.logo} alt="" loading="lazy" onError={() => setFallo(true)} style={{ width: "72%", height: "72%", objectFit: "contain", objectPosition: "center", display: "block" }} /></span>;
  return <span style={{ ...caja, background: p.color, color: tinta(p.color), fontWeight: 800, fontSize: Math.max(10, tam * (p.siglas.length > 4 ? .22 : .3)), letterSpacing: "-.02em" }}>{p.siglas}</span>;
}

export function HojaPartidos() {
  const d = useDatos<Partidos>("/api/citizen/aire/partidos");
  const [elegido, setElegido] = useState<Partido | null>(null);
  const [baja, setBaja] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mio = d.datos?.mio;
  const miPartido = d.datos?.partidos.find(p => p.siglas === mio?.siglas);
  async function hacer(ruta: string, cuerpo: object, ok: string) {
    setOcupado(true); setError(null);
    try { await api(ruta, { method: "POST", body: JSON.stringify(cuerpo) }); navigator.vibrate?.(25); avisar(ok); setElegido(null); setBaja(false); d.recargar(); }
    catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }
  if (!d.datos) return <div className="ap-vacio">{d.cargando ? "Cargando…" : d.error || "Sin datos."}</div>;
  return <>
    {miPartido && <>
      <div className="ap-seccion" style={{ marginTop: 0 }}>Tu partido</div>
      <div className="g ap-tarjeta" style={{ display: "flex", gap: 14, alignItems: "center", borderLeft: `4px solid ${miPartido.color}` }}>
        <LogoPartido p={miPartido} tam={54} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <b style={{ display: "block", fontSize: 17 }}>{miPartido.nombre}</b>
          <small style={{ color: "var(--tinta-2)" }}>{miPartido.siglas} · {miPartido.afiliados} afiliados{mio?.lider ? " · Lo lideras" : ""}</small>
        </div>
      </div>
      {!mio?.lider
        ? <button className="ap-btn ap-btn-2" style={{ marginTop: 10, color: "var(--mal)" }} onClick={() => setBaja(true)}><LogOut size={17} />Darme de baja</button>
        : <p style={{ fontSize: 12.5, color: "var(--tinta-3)", margin: "8px 4px" }}>Como líder no puedes salir: transfiere el liderazgo o disuelve el partido desde Discord.</p>}
    </>}
    <div className="ap-seccion" style={miPartido ? undefined : { marginTop: 0 }}>{miPartido ? "Otros partidos" : "Elige un partido"}</div>
    {d.datos.partidos.length === 0 && <div className="g ap-vacio">No hay partidos activos.</div>}
    <div className="g ap-lista">
      {d.datos.partidos.filter(p => p.siglas !== mio?.siglas).map(p => (
        <button key={p.siglas} className="ap-fila" onClick={() => { setError(null); setElegido(p); }}>
          <LogoPartido p={p} />
          <span className="ap-fila-txt"><strong>{p.nombre}</strong><small>{p.siglas} · {p.afiliados} afiliado{p.afiliados === 1 ? "" : "s"}{p.ideologia ? ` · ${p.ideologia}` : ""}</small></span>
        </button>
      ))}
    </div>
    <p style={{ fontSize: 12, color: "var(--tinta-3)", marginTop: 10, lineHeight: 1.5 }}>El alta y la baja son al momento. El rol del partido en Discord llega en unos minutos.</p>

    <Hoja abierta={!!elegido} cerrar={() => setElegido(null)} titulo={elegido?.siglas}>
      {elegido && <>
        <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14 }}>
          <LogoPartido p={elegido} tam={72} />
          <div style={{ minWidth: 0 }}><b style={{ fontSize: 19, display: "block", lineHeight: 1.2 }}>{elegido.nombre}</b>
            <small style={{ color: "var(--tinta-2)" }}>{elegido.afiliados} afiliados{elegido.lider ? ` · Líder: ${elegido.lider}` : ""}</small></div>
        </div>
        {elegido.ideologia && <p style={{ margin: "0 0 6px", fontWeight: 600 }}>{elegido.ideologia}</p>}
        {elegido.descripcion && <p className="ap-sub" style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.5 }}>{elegido.descripcion}</p>}
        {mio && <p className="ap-aviso">Ya estás en {mio.siglas}. Date de baja antes de afiliarte a otro partido.</p>}
        {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
        <button className="ap-btn" disabled={ocupado || !!mio} onClick={() => void hacer("/api/citizen/aire/partidos/afiliarme", { siglas: elegido.siglas }, `Ya eres de ${elegido.siglas}`)}
          style={{ background: elegido.color, color: tinta(elegido.color), boxShadow: "0 0 0 .5px var(--linea)" }}>{ocupado ? <Loader2 size={18} className="ap-gira" /> : <Users size={18} />}Afiliarme a {elegido.siglas}</button>
      </>}
    </Hoja>
    <Hoja abierta={baja} cerrar={() => setBaja(false)} titulo="¿Darte de baja?">
      <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14.5, lineHeight: 1.5 }}>Dejarás de ser afiliado de {miPartido?.nombre}. Puedes volver a afiliarte cuando quieras.</p>
      {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
      <button className="ap-btn" style={{ background: "var(--mal)", color: "#fff" }} disabled={ocupado} onClick={() => void hacer("/api/citizen/aire/partidos/baja", {}, "Te has dado de baja")}>Sí, darme de baja</button>
      <button className="ap-btn ap-btn-2" style={{ marginTop: 10 }} onClick={() => setBaja(false)}>No</button>
    </Hoja>
  </>;
}

// ── Registro Civil ─────────────────────────────────────────────────────────
type P = { id: string; usuario: string | null; avatar?: string | null };
type Propuesta = { id: string; tipo: "matrimonio" | "adopcion"; mensaje: string | null; fecha: string; expira: string };
type Civil = { matrimonio: { con: P; desde: string | null; acta: string | null; varios: boolean } | null;
  recibidas: (Propuesta & { de: P })[]; enviadas: (Propuesta & { para: P })[] };
type Registro = { hijos: { hijo_username: string; tipo: string }[]; actas: { numero: string; tipo: string; created_at: string; fecha: string | null }[] };
const ACTA: Record<string, string> = { nacimiento: "Nacimiento", adopcion: "Adopción", matrimonio: "Matrimonio", divorcio: "Divorcio" };
const nombreDe = (p: P) => p.usuario ? `@${p.usuario}` : "Ciudadano/a";
const cert = (n: string) => `/api/citizen/certificates/${encodeURIComponent(n)}`;

export function HojaCivil({ ir }: { ir: (r: string) => void }) {
  const civil = useDatos<Civil>("/api/citizen/aire/civil");
  const reg = useDatos<Registro>("/api/citizen/registry");
  const [proponer, setProponer] = useState<null | "matrimonio" | "adopcion">(null);
  const [divorcio, setDivorcio] = useState(false);
  const [hecho, setHecho] = useState<{ tipo: string; numero: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = civil.datos;
  function recargar() { civil.recargar(); reg.recargar(); }
  async function accion(id: string, que: "aceptar" | "rechazar" | "cancelar") {
    setOcupado(id + que); setError(null);
    try {
      const r = await api<{ numero?: string; tipo?: string }>(`/api/citizen/aire/civil/propuestas/${id}/${que}`, { method: "POST", body: "{}" });
      if (que === "aceptar" && r.numero) { navigator.vibrate?.([40, 60, 40, 60, 120]); setHecho({ tipo: r.tipo || "matrimonio", numero: r.numero }); }
      else avisar(que === "rechazar" ? "Propuesta rechazada" : "Propuesta cancelada");
      recargar();
    } catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }
  async function divorciarse() {
    setOcupado("div"); setError(null);
    try { const r = await api<{ numero: string }>("/api/citizen/aire/civil/divorcio", { method: "POST", body: JSON.stringify({ confirmar: true }) });
      setDivorcio(false); setHecho({ tipo: "divorcio", numero: r.numero }); recargar(); }
    catch (e) { setError((e as Error).message); } finally { setOcupado(null); }
  }

  if (hecho) return <motion.div initial={{ scale: .94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={muelle} style={{ textAlign: "center", padding: "6px 0" }}>
    <div style={{ fontSize: 56, lineHeight: 1 }}>{hecho.tipo === "matrimonio" ? "💍" : hecho.tipo === "adopcion" ? "👪" : "📄"}</div>
    <h3 style={{ margin: "12px 0 4px", fontSize: 22 }}>{hecho.tipo === "matrimonio" ? "¡Enhorabuena!" : hecho.tipo === "adopcion" ? "Adopción inscrita" : "Divorcio inscrito"}</h3>
    <p className="ap-sub" style={{ fontSize: 14.5, lineHeight: 1.5, margin: "0 0 6px" }}>{hecho.tipo === "matrimonio" ? "Ya constáis casados en el Registro Civil." : "Ya consta en el Registro Civil."} Os hemos enviado el certificado a los dos en Notificaciones.</p>
    <p className="ap-mono" style={{ fontWeight: 700, margin: "10px 0 16px" }}>{hecho.numero}</p>
    <a className="ap-btn" href={cert(hecho.numero)}><Download size={18} />Descargar certificado</a>
    <button className="ap-btn ap-btn-2" style={{ marginTop: 10 }} onClick={() => setHecho(null)}>Volver</button>
  </motion.div>;

  return <>
    {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
    {!!c?.recibidas.length && <>
      <div className="ap-seccion" style={{ marginTop: 0 }}>Te han propuesto</div>
      {c.recibidas.map(p => <motion.div key={p.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="g ap-tarjeta" style={{ marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ fontSize: 30 }}>{p.tipo === "matrimonio" ? "💍" : "👪"}</span>
          <div style={{ minWidth: 0 }}><b style={{ display: "block" }}>{nombreDe(p.de)} {p.tipo === "matrimonio" ? "te propone matrimonio" : "quiere adoptarte"}</b>
            <small style={{ color: "var(--tinta-2)" }}>Hasta el {fechaCorta(p.expira)}</small></div>
        </div>
        {p.mensaje && <p style={{ margin: "10px 0 0", fontStyle: "italic", lineHeight: 1.45, overflowWrap: "anywhere" }}>«{p.mensaje}»</p>}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8, marginTop: 12 }}>
          <button className="ap-btn ap-btn-2" style={{ minHeight: 46 }} disabled={!!ocupado} onClick={() => void accion(p.id, "rechazar")}><X size={17} />No</button>
          <button className="ap-btn" style={{ minHeight: 46, background: p.tipo === "matrimonio" ? "#ff2d55" : undefined, color: "#fff" }} disabled={!!ocupado} onClick={() => void accion(p.id, "aceptar")}>
            {ocupado === p.id + "aceptar" ? <Loader2 size={17} className="ap-gira" /> : p.tipo === "matrimonio" ? <Heart size={17} fill="currentColor" /> : <Check size={17} />}
            {p.tipo === "matrimonio" ? "Sí, quiero" : "Acepto"}</button>
        </div>
      </motion.div>)}
    </>}

    <div className="ap-seccion" style={c?.recibidas.length ? undefined : { marginTop: 0 }}>Estado civil</div>
    {!c ? <div className="ap-vacio">{civil.cargando ? "Cargando…" : civil.error || "Sin datos."}</div> : c.matrimonio
      ? <div className="g ap-lista">
        <Fila icono={<Heart size={17} fill="currentColor" />} color="#ff2d55" titulo={`Casado/a con ${nombreDe(c.matrimonio.con)}`} sub={c.matrimonio.desde ? `Desde el ${fechaCorta(c.matrimonio.desde)}` : undefined} flecha={false} />
        {c.matrimonio.acta && <Fila icono={<Download size={17} />} color="#ff2d55" titulo="Certificado de matrimonio" sub={c.matrimonio.acta} href={cert(c.matrimonio.acta)} externo />}
        <Fila icono={<HeartCrack size={17} />} color="#8e8e93" titulo="Divorciarme" onClick={() => setDivorcio(true)} />
      </div>
      : <div className="g ap-lista">
        <Fila titulo="Soltero/a" flecha={false} />
        <Fila icono={<Heart size={17} />} color="#ff2d55" titulo="Proponer matrimonio" sub="La otra persona dice «Sí, quiero» en su app" onClick={() => setProponer("matrimonio")} />
      </div>}

    {!!c?.enviadas.length && <>
      <div className="ap-seccion">Esperando respuesta</div>
      <div className="g ap-lista">{c.enviadas.map(p => <Fila key={p.id} icono={<span style={{ fontSize: 16 }}>{p.tipo === "matrimonio" ? "💍" : "👪"}</span>} color="rgba(127,127,127,.16)"
        titulo={`${p.tipo === "matrimonio" ? "Matrimonio" : "Adopción"} · ${nombreDe(p.para)}`} sub={`Caduca el ${fechaCorta(p.expira)}`}
        derecha={<button className="ap-btn ap-btn-2" style={{ minHeight: 34, padding: "0 12px", width: "auto", fontSize: 13.5 }} disabled={!!ocupado} onClick={() => void accion(p.id, "cancelar")}>Cancelar</button>} flecha={false} />)}</div>
    </>}

    <div className="ap-seccion">Familia</div>
    <div className="g ap-lista">
      {(reg.datos?.hijos ?? []).map(h => <Fila key={h.hijo_username} titulo={h.hijo_username} sub={h.tipo === "creado" ? "Hijo/a" : "Adopción"} flecha={false} />)}
      <Fila icono={<Baby size={17} />} color="#ff9500" titulo="Proponer una adopción" sub="La persona acepta en su app" onClick={() => setProponer("adopcion")} />
    </div>

    <div className="ap-seccion">Certificados de tus actas</div>
    {!reg.datos ? <div className="ap-vacio">{reg.cargando ? "Cargando…" : reg.error || "Sin datos."}</div> : reg.datos.actas.length === 0
      ? <div className="g ap-vacio">No figuras en ninguna acta del Registro Civil.</div>
      : <div className="g ap-lista">{reg.datos.actas.map(a => <Fila key={a.numero} icono={<Download size={17} />} color="#ff2d55" titulo={`Acta de ${ACTA[a.tipo] || a.tipo}`}
        sub={`${a.numero} · ${fechaCorta(a.fecha || a.created_at)}`} href={cert(a.numero)} externo />)}</div>}
    <button className="ap-btn ap-btn-2" style={{ marginTop: 14 }} onClick={() => ir("/tramites/nuevo")}>Otro trámite del Registro</button>

    <Hoja abierta={!!proponer} cerrar={() => setProponer(null)} titulo={proponer === "adopcion" ? "Proponer una adopción" : "Proponer matrimonio"}>
      {proponer && <Proponer tipo={proponer} hecho={() => { setProponer(null); recargar(); }} />}
    </Hoja>
    <Hoja abierta={divorcio} cerrar={() => setDivorcio(false)} titulo="¿Divorciarte?">
      <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14.5, lineHeight: 1.5 }}>Se inscribe el divorcio al momento y los dos recibís el certificado. No hace falta que {c?.matrimonio ? nombreDe(c.matrimonio.con) : "la otra persona"} acepte. No se puede deshacer.</p>
      {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
      <button className="ap-btn" style={{ background: "var(--mal)", color: "#fff" }} disabled={!!ocupado} onClick={() => void divorciarse()}>{ocupado === "div" ? <Loader2 size={18} className="ap-gira" /> : <HeartCrack size={18} />}Sí, divorciarme</button>
      <button className="ap-btn ap-btn-2" style={{ marginTop: 10 }} onClick={() => setDivorcio(false)}>No</button>
    </Hoja>
  </>;
}

function Proponer({ tipo, hecho }: { tipo: "matrimonio" | "adopcion"; hecho: () => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<{ id: string; usuario: string | null; nombre: string | null }[]>([]);
  const [elegido, setElegido] = useState<{ id: string; usuario: string | null; nombre: string | null } | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setLista([]); return; }
    const t = window.setTimeout(() => {
      api<{ personas: typeof lista }>(`/api/citizen/aire/civil/personas?q=${encodeURIComponent(q.trim())}`).then(r => setLista(r.personas)).catch(() => setLista([]));
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);
  async function enviar() {
    if (!elegido) return;
    setOcupado(true); setError(null);
    try { await api("/api/citizen/aire/civil/proponer", { method: "POST", body: JSON.stringify({ tipo, para: elegido.id, mensaje }) });
      avisar(tipo === "matrimonio" ? "Propuesta enviada 💍" : "Propuesta enviada"); hecho(); }
    catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }
  if (elegido) return <>
    <div className="g ap-lista" style={{ marginBottom: 12 }}>
      <Fila titulo={elegido.nombre || `@${elegido.usuario}`} sub={elegido.usuario ? `@${elegido.usuario}` : undefined} derecha={<button onClick={() => setElegido(null)} style={{ background: "none", border: 0, color: "var(--acento-txt)", fontWeight: 600, cursor: "pointer" }}>Cambiar</button>} flecha={false} />
    </div>
    <label className="ap-campo"><span>Mensaje (opcional)</span>
      <textarea className="ap-input" value={mensaje} maxLength={200} onChange={e => setMensaje(e.target.value)} placeholder={tipo === "matrimonio" ? "¿Quieres casarte conmigo?" : "Me encantaría que fueras de mi familia"} style={{ minHeight: 80 }} /></label>
    <p style={{ fontSize: 12.5, color: "var(--tinta-3)", margin: "0 4px 12px", lineHeight: 1.5 }}>Le llegará un aviso. Tiene 7 días para responder en su app. {tipo === "matrimonio" ? "Si dice «Sí, quiero», el matrimonio queda inscrito al momento." : "Si acepta, la adopción queda inscrita al momento."}</p>
    {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
    <button className="ap-btn" disabled={ocupado} onClick={() => void enviar()} style={tipo === "matrimonio" ? { background: "#ff2d55", color: "#fff" } : undefined}>
      {ocupado ? <Loader2 size={18} className="ap-gira" /> : tipo === "matrimonio" ? <Heart size={18} /> : <Baby size={18} />}Enviar propuesta</button>
  </>;
  return <>
    <label className="ap-campo"><span>¿A quién?</span>
      <div style={{ position: "relative" }}><Search size={17} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
        <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, @usuario o DPI" autoFocus /></div></label>
    {q.trim().length >= 2 && lista.length === 0 && <p className="ap-sub" style={{ fontSize: 14, margin: "4px 4px" }}>Nadie con DPI verificado coincide.</p>}
    {lista.length > 0 && <div className="g ap-lista">{lista.map(p => <Fila key={p.id} titulo={p.nombre || `@${p.usuario}`} sub={p.usuario ? `@${p.usuario}` : undefined} onClick={() => setElegido(p)} />)}</div>}
  </>;
}
