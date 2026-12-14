// Multas del ciudadano (con pago desde el banco) y panel de staff en el móvil:
// proponer multas, firmarlas con la firma electrónica y revisar denuncias de WhatUP.
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Receipt, ShieldCheck, Siren, Shield, Landmark, PenLine, X, Check, Search, Flag, Loader2, Plus, Gavel, Car } from "lucide-react";
import { api, useDatos, pd, num, hace, fecha } from "../datos";
import { Pantalla, Fila, Hoja, Segmentado, Avatar, avisar, muelle } from "../componentes";
import { type Firma, type Persona, useBanco, leerImporte } from "../fase3";
import { Autorizar } from "../fase3ui";

type Estado = "propuesta" | "firmada" | "rechazada" | "pagada" | "anulada";
type Multa = {
  id: string; numero: string; importe: number; puntos: number; motivo: string; lugar: string | null; cuerpo: "policia" | "guardia" | "tramitacion";
  cuerpoNombre: string; estado: Estado; fecha: string; vence: string | null; pagada: string | null; firmada: string | null;
  firmante: { nombre: string; cargo: string; huella: string } | null;
  multado?: Persona; propone?: Persona; revisa?: Persona | null; rechazo?: string | null; mia?: boolean;
};
type DatosMultas = {
  multas: Multa[];
  carnet: { numero: string; puntos: number; sinPuntos: boolean; caduca: string } | null;
  historial: { id: number; delta: number; puntos: number; motivo: string; fecha: string }[];
};
type FirmaPublica = { id: string; nombre: string; cargo: string; huella: string; bloqueada_hasta: string | null; pin_temporal: boolean };
export type Staff = {
  rol: "admin" | "staff" | "funcionario" | null; cuerpos: ("policia" | "guardia" | "tramitacion")[];
  proponer: boolean; firmar: boolean; denuncias: boolean; firmas?: FirmaPublica[];
  pendientes: { multas: number; denuncias: number } | null;
};
type Denuncia = {
  id: number; motivo: string; texto: string | null; estado: "pendiente" | "revisada" | "descartada"; fecha: string; conMensaje: boolean;
  denunciante: Persona; denunciado: Persona; revisa: Persona | null; revisada: string | null;
};

const ESTADO: Record<Estado, { t: string; c: string }> = {
  propuesta: { t: "Por firmar", c: "#ff9500" }, firmada: { t: "Pendiente de pago", c: "var(--mal)" }, rechazada: { t: "Rechazada", c: "#8e8e93" },
  pagada: { t: "Pagada", c: "var(--ok)" }, anulada: { t: "Anulada", c: "#8e8e93" },
};
const CUERPO = { policia: { I: Siren, c: "#1d4ed8", t: "Policía" }, guardia: { I: Shield, c: "#15803d", t: "Guardia Panadera" }, tramitacion: { I: Landmark, c: "#7c3aed", t: "Administración" } };
const URL_STAFF = "/api/citizen/aire/staff";
const quien = (p?: Persona | null) => (p as Persona & { nombre?: string })?.nombre || (p?.usuario ? `@${p.usuario}` : "Ciudadano");
const Insignia = ({ e }: { e: Estado }) => <span className="ap-estado" style={{ background: `color-mix(in srgb,${ESTADO[e].c} 14%,transparent)`, color: ESTADO[e].c }}>{ESTADO[e].t}</span>;

// ═══ Ciudadano ════════════════════════════════════════════════════════════════
export default function Multas() {
  const d = useDatos<DatosMultas>("/api/citizen/aire/multas");
  const banco = useBanco();
  const [ver, setVer] = useState<Multa | null>(null);
  const [pagar, setPagar] = useState<Multa | null>(null);
  const multas = d.datos?.multas ?? [];
  const pendientes = multas.filter(m => m.estado === "firmada");
  const deuda = pendientes.reduce((s, m) => s + m.importe, 0);
  const c = d.datos?.carnet;

  return (
    <Pantalla titulo="Multas" volver="/mas">
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g" style={{ padding: 18, borderRadius: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 650, color: "var(--tinta-2)" }}><Receipt size={18} />Por pagar</div>
        <div style={{ fontSize: 32, fontWeight: 780, marginTop: 4, color: deuda ? "var(--mal)" : "var(--tinta)" }}>{d.datos ? pd(deuda) : "—"}</div>
        <div className="ap-sub" style={{ margin: "2px 0 0", fontSize: 13.5 }}>
          {pendientes.length ? `${pendientes.length} multa${pendientes.length === 1 ? "" : "s"} pendiente${pendientes.length === 1 ? "" : "s"}` : "No tienes multas pendientes"}</div>
        {c && <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10 }}>
          <Car size={18} style={{ color: "var(--tinta-2)" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>Carnet B · {c.puntos} de 12 puntos{c.sinPuntos ? " · sin validez" : ""}</div>
            <div role="meter" aria-valuenow={c.puntos} aria-valuemin={0} aria-valuemax={12} aria-label="Puntos del carnet" style={{ display: "flex", gap: 3, marginTop: 6 }}>
              {Array.from({ length: 12 }, (_, k) => <span key={k} style={{ flex: 1, height: 6, borderRadius: 3, background: k < c.puntos ? (c.puntos <= 4 ? "var(--mal)" : "var(--ok)") : "rgba(127,127,127,.2)" }} />)}
            </div>
          </div>
        </div>}
      </motion.section>

      {d.error && !d.datos && <div className="g ap-vacio" style={{ marginTop: 14 }}>{d.error}</div>}
      {d.datos && !multas.length && <div className="g ap-vacio" style={{ marginTop: 14 }}>No tienes ninguna multa. ¡Sigue así!</div>}
      {!!multas.length && <>
        <div className="ap-seccion">Tus multas</div>
        <div className="g ap-lista">
          {multas.map(m => { const C = CUERPO[m.cuerpo]; return <Fila key={m.id} icono={<C.I size={17} />} color={C.c}
            titulo={<>{pd(m.importe)}{m.puntos ? <span style={{ color: "var(--mal)", fontWeight: 600 }}> · −{m.puntos} pts</span> : null}</>}
            sub={`${m.motivo} · ${fecha(m.fecha)}`} derecha={<Insignia e={m.estado} />} onClick={() => setVer(m)} />; })}
        </div>
      </>}
      {!!d.datos?.historial.length && <>
        <div className="ap-seccion">Puntos del carnet</div>
        <div className="g ap-lista">
          {d.datos.historial.map(h => <Fila key={h.id} titulo={h.motivo} sub={hace(new Date(h.fecha).getTime())} flecha={false}
            derecha={<b style={{ color: h.delta < 0 ? "var(--mal)" : "var(--ok)" }}>{h.delta > 0 ? "+" : ""}{h.delta} → {h.puntos}</b>} />)}
        </div>
      </>}

      <Hoja abierta={!!ver} cerrar={() => setVer(null)} titulo={ver ? `Multa ${ver.numero}` : ""}>
        {ver && <>
          <div style={{ textAlign: "center", marginBottom: 12 }}>
            <div style={{ fontSize: 32, fontWeight: 780 }}>{pd(ver.importe)}</div>
            <Insignia e={ver.estado} />
          </div>
          <div className="g ap-lista">
            <Fila titulo="Motivo" sub={ver.motivo} flecha={false} />
            {ver.lugar && <Fila titulo="Lugar" derecha={ver.lugar} flecha={false} />}
            <Fila titulo="Puntos del carnet" derecha={ver.puntos ? `−${ver.puntos}` : "No resta"} flecha={false} />
            <Fila titulo="Cuerpo" derecha={ver.cuerpoNombre} flecha={false} />
            <Fila titulo="Fecha" derecha={fecha(ver.fecha)} flecha={false} />
            {ver.vence && ver.estado === "firmada" && <Fila titulo="Pagar antes del" derecha={fecha(ver.vence)} flecha={false} />}
            {ver.pagada && <Fila titulo="Pagada" derecha={fecha(ver.pagada)} flecha={false} />}
            {ver.firmante && <Fila icono={<PenLine size={16} />} color="#5856d6" titulo={`Firmada por ${ver.firmante.nombre}`} sub={`${ver.firmante.cargo} · huella ${ver.firmante.huella.slice(0, 16)}…`} flecha={false} />}
          </div>
          {ver.estado === "firmada" && <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} onClick={() => { setPagar(ver); setVer(null); }}>
            <Receipt size={18} />Pagar {pd(ver.importe)}</button>}
          {ver.estado === "firmada" && <p className="ap-sub" style={{ fontSize: 12.5, textAlign: "center" }}>Se paga desde tu cuenta del banco. El dinero va a la cuenta del Gobierno.</p>}
        </>}
      </Hoja>
      <Autorizar abierta={!!pagar} cerrar={() => setPagar(null)} conPasskey={!!banco.datos?.cuenta?.passkeys.length}
        resumen={pagar && <div style={{ textAlign: "center" }}><div style={{ fontSize: 26, fontWeight: 760 }}>{pd(pagar.importe)}</div>
          <div className="ap-sub" style={{ fontSize: 14 }}>Multa {pagar.numero} · {pagar.cuerpoNombre}</div></div>}
        firmar={async (f: Firma) => {
          await api(`/api/citizen/aire/multas/${pagar!.id}/pagar`, { method: "POST", body: JSON.stringify(f) });
          avisar("Multa pagada"); setPagar(null); d.recargar(); banco.recargar();
        }} />
    </Pantalla>
  );
}

// ═══ Staff ════════════════════════════════════════════════════════════════════
export function useStaff() { return useDatos<Staff>(URL_STAFF); }

export function PanelStaff() {
  const s = useStaff();
  const [pestana, setPestana] = useState<"multas" | "denuncias">("multas");
  const p = s.datos;
  if (p && !p.proponer && !p.firmar) return <Pantalla titulo="Staff" volver="/mas"><div className="g ap-vacio">Esta sección es solo para el staff y los cuerpos de seguridad.</div></Pantalla>;
  const rol = p?.rol === "admin" ? "Administración" : p?.rol === "staff" ? "Staff" : p?.rol === "funcionario" ? "Funcionario" : null;
  const cuerpos = (p?.cuerpos ?? []).filter(c => c !== "tramitacion").map(c => CUERPO[c].t);
  return (
    <Pantalla titulo="Staff" sub={[rol, ...cuerpos].filter(Boolean).join(" · ") || undefined} volver="/mas">
      {p?.denuncias && <div style={{ marginBottom: 12 }}><Segmentado id="staff" valor={pestana} cambiar={setPestana}
        opciones={[{ v: "multas", t: `Multas${p.pendientes?.multas ? ` (${p.pendientes.multas})` : ""}` }, { v: "denuncias", t: `Denuncias${p.pendientes?.denuncias ? ` (${p.pendientes.denuncias})` : ""}` }]} /></div>}
      {!p ? <div className="g ap-vacio">{s.error || "Comprobando tu rol…"}</div>
        : pestana === "multas" ? <MultasStaff p={p} recargarPanel={s.recargar} /> : <Denuncias recargarPanel={s.recargar} />}
      {p?.firmar && !p.firmas?.length && <div className="g" style={{ marginTop: 14, padding: 14, borderRadius: 18, fontSize: 13.5, color: "var(--tinta-2)" }}>
        Para firmar multas necesitas tu firma electrónica. Créala en la Sede de Tramitación de la web.
        <button className="ap-btn ap-btn-2" style={{ width: "100%", marginTop: 10 }} onClick={() => { window.location.href = "/tramitacion"; }}>Ir a la Sede de Tramitación</button></div>}
    </Pantalla>
  );
}

function MultasStaff({ p, recargarPanel }: { p: Staff; recargarPanel: () => void }) {
  const [vista, setVista] = useState<"pendientes" | "todas">("pendientes");
  const d = useDatos<{ multas: Multa[] }>(`${URL_STAFF}/multas?vista=${vista}`);
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<Multa | null>(null);
  const recargar = () => { d.recargar(); recargarPanel(); };
  const lista = d.datos?.multas ?? [];
  return <>
    {p.proponer && <button className="ap-btn" style={{ width: "100%", marginBottom: 12 }} onClick={() => setNueva(true)}><Plus size={18} />Poner una multa</button>}
    <div style={{ marginBottom: 10 }}><Segmentado id="staff-vista" valor={vista} cambiar={setVista}
      opciones={[{ v: "pendientes", t: p.firmar ? "Por firmar" : "Pendientes" }, { v: "todas", t: p.firmar ? "Todas" : "Mis multas" }]} /></div>
    {d.error && !d.datos && <div className="g ap-vacio">{d.error}</div>}
    {d.datos && !lista.length && <div className="g ap-vacio">{vista === "pendientes" ? "No hay multas esperando firma." : "Aún no hay multas."}</div>}
    {!!lista.length && <div className="g ap-lista">
      {lista.map(m => { const C = CUERPO[m.cuerpo]; return <Fila key={m.id} icono={<Avatar id={m.multado?.id} avatar={m.multado?.avatar ?? null} tam={30} />} color="transparent"
        titulo={<>{quien(m.multado)} · {pd(m.importe)}{m.puntos ? ` · −${m.puntos}` : ""}</>}
        sub={<><C.I size={12} style={{ verticalAlign: -1, color: C.c }} /> {m.motivo} · {m.mia ? "propuesta por ti" : `por ${quien(m.propone)}`}</>}
        derecha={<Insignia e={m.estado} />} onClick={() => setVer(m)} />; })}
    </div>}
    {nueva && <HojaNuevaMulta p={p} cerrar={() => setNueva(false)} hecho={() => { setNueva(false); setVista("todas"); recargar(); }} />}
    <HojaMultaStaff m={ver} p={p} cerrar={() => setVer(null)} hecho={() => { setVer(null); recargar(); }} />
  </>;
}

function HojaNuevaMulta({ p, cerrar, hecho }: { p: Staff; cerrar: () => void; hecho: () => void }) {
  const [persona, setPersona] = useState<Persona & { nombre?: string } | null>(null);
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<(Persona & { nombre?: string })[]>([]);
  const [cuerpo, setCuerpo] = useState(p.cuerpos[0]);
  const [importe, setImporte] = useState("");
  const [puntos, setPuntos] = useState(0);
  const [motivo, setMotivo] = useState("");
  const [lugar, setLugar] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setLista([]); return; }
    const t = window.setTimeout(() => {
      api<{ personas: (Persona & { nombre?: string })[] }>(`/api/citizen/aire/civil/personas?q=${encodeURIComponent(q.trim())}`).then(r => setLista(r.personas)).catch(() => setLista([]));
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);
  const valor = leerImporte(importe);
  const listo = persona && valor >= 1 && valor <= 1000000 && motivo.trim().length >= 5;
  return (
    <Hoja abierta cerrar={cerrar} titulo="Poner una multa">
      {!persona ? <>
        <label className="ap-campo"><span>¿A quién?</span>
          <div style={{ position: "relative" }}><Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
            <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, @usuario o DPI" autoFocus /></div></label>
        {!!lista.length && <div className="g ap-lista">
          {lista.map(x => <Fila key={x.id} icono={<Avatar id={x.id} avatar={x.avatar} tam={30} />} color="transparent" titulo={x.nombre || `@${x.usuario}`}
            sub={x.usuario ? `@${x.usuario}` : undefined} onClick={() => setPersona(x)} />)}</div>}
      </> : <>
        <button onClick={() => setPersona(null)} className="g" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 16, margin: "0 auto 12px" }}>
          <Avatar id={persona.id} avatar={persona.avatar} tam={28} /><b>{persona.nombre || `@${persona.usuario}`}</b><X size={15} style={{ color: "var(--tinta-3)" }} /></button>
        {p.cuerpos.length > 1 && <div style={{ marginBottom: 12 }}><Segmentado id="cuerpo" valor={cuerpo} cambiar={setCuerpo}
          opciones={p.cuerpos.map(c => ({ v: c, t: CUERPO[c].t }))} /></div>}
        <label className="ap-campo"><span>Importe</span>
          <div style={{ position: "relative" }}>
            <input className="ap-input" inputMode="numeric" placeholder="0" value={importe} aria-label="Importe de la multa" style={{ paddingRight: 40 }}
              onChange={e => { const v = leerImporte(e.target.value); setImporte(e.target.value === "" ? "" : Number.isFinite(v) ? num(v) : importe); }} />
            <span style={{ position: "absolute", right: 14, top: 13, fontWeight: 700, color: "var(--tinta-2)" }}>Ᵽ</span></div></label>
        <div className="ap-campo"><span>Puntos del carnet</span>
          <div role="radiogroup" aria-label="Puntos del carnet" style={{ display: "flex", gap: 6 }}>
            {[0, 1, 2, 3, 4, 6].map(n => <button key={n} role="radio" aria-checked={puntos === n} onClick={() => setPuntos(n)}
              style={{ flex: 1, height: 40, borderRadius: 12, fontWeight: 700, background: puntos === n ? "var(--acento)" : "rgba(127,127,127,.12)", color: puntos === n ? "#fff" : "var(--tinta)" }}>{n ? `−${n}` : "0"}</button>)}
          </div></div>
        <label className="ap-campo"><span>Motivo</span>
          <textarea className="ap-input" rows={3} maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Qué ha hecho, con detalle" style={{ resize: "none" }} /></label>
        <label className="ap-campo"><span>Lugar (opcional)</span>
          <input className="ap-input" maxLength={100} value={lugar} onChange={e => setLugar(e.target.value)} placeholder="Calle, pueblo, canal…" /></label>
        <p className="ap-sub" style={{ fontSize: 12.5 }}>La multa no tendrá efecto hasta que la firme alguien del staff o de la administración{p.firmar ? " distinto de ti" : ""}.</p>
        <button className="ap-btn" style={{ width: "100%" }} disabled={!listo || ocupado} onClick={async () => {
          setOcupado(true);
          try {
            const r = await api<{ numero: string }>(`${URL_STAFF}/multas`, { method: "POST", body: JSON.stringify({ destino: persona.id, importe: valor, puntos, motivo: motivo.trim(), lugar: lugar.trim() || null, cuerpo }) });
            avisar(`Multa ${r.numero} propuesta`); hecho();
          } catch (e) { avisar((e as Error).message); }
          finally { setOcupado(false); }
        }}><Gavel size={18} />Proponer multa</button>
      </>}
    </Hoja>
  );
}

function HojaMultaStaff({ m, p, cerrar, hecho }: { m: Multa | null; p: Staff; cerrar: () => void; hecho: () => void }) {
  const [paso, setPaso] = useState<"ver" | "firmar" | "rechazar">("ver");
  const [firma, setFirma] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const firmas = (p.firmas ?? []).filter(f => !f.pin_temporal);
  useEffect(() => { if (m) { setPaso("ver"); setPin(""); setMotivo(""); setFirma(firmas[0]?.id ?? null); } }, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  const puede = m && p.firmar && m.estado === "propuesta" && !m.mia && m.multado?.id !== undefined;
  async function accion(url: string, cuerpo: object, ok: string) {
    setOcupado(true);
    try { await api(url, { method: "POST", body: JSON.stringify(cuerpo) }); avisar(ok); hecho(); }
    catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }
  return (
    <Hoja abierta={!!m} cerrar={cerrar} titulo={m ? `Multa ${m.numero}` : ""}>
      {m && paso === "ver" && <>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <Avatar id={m.multado?.id} avatar={m.multado?.avatar ?? null} tam={44} />
          <div style={{ flex: 1 }}><b>{quien(m.multado)}</b><div className="ap-sub" style={{ margin: 0, fontSize: 13 }}>{m.multado?.usuario ? `@${m.multado.usuario}` : ""}</div></div>
          <div style={{ textAlign: "right" }}><div style={{ fontSize: 22, fontWeight: 760 }}>{pd(m.importe)}</div><Insignia e={m.estado} /></div>
        </div>
        <div className="g ap-lista">
          <Fila titulo="Motivo" sub={m.motivo} flecha={false} />
          {m.lugar && <Fila titulo="Lugar" derecha={m.lugar} flecha={false} />}
          <Fila titulo="Puntos" derecha={m.puntos ? `−${m.puntos}` : "No resta"} flecha={false} />
          <Fila titulo="Cuerpo" derecha={m.cuerpoNombre} flecha={false} />
          <Fila titulo="Propuesta por" derecha={m.mia ? "Ti" : quien(m.propone)} sub={hace(new Date(m.fecha).getTime())} flecha={false} />
          {m.revisa && <Fila titulo={m.estado === "rechazada" ? "Rechazada por" : "Firmada por"} derecha={quien(m.revisa)} sub={m.firmante ? `${m.firmante.nombre} · ${m.firmante.cargo}` : m.rechazo || undefined} flecha={false} />}
        </div>
        {puede && <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button className="ap-btn ap-btn-2" style={{ flex: 1 }} onClick={() => setPaso("rechazar")}><X size={18} />Rechazar</button>
          <button className="ap-btn" style={{ flex: 1 }} onClick={() => setPaso("firmar")} disabled={!firmas.length}><PenLine size={18} />Firmar</button>
        </div>}
        {puede && !firmas.length && <p className="ap-sub" style={{ fontSize: 12.5, textAlign: "center" }}>Necesitas una firma electrónica activa (sin PIN temporal) para firmar.</p>}
        {m.estado === "propuesta" && m.mia && p.firmar && <p className="ap-sub" style={{ fontSize: 12.5, textAlign: "center", marginTop: 12 }}>La tiene que firmar otra persona del staff o de la administración.</p>}
      </>}
      {m && paso === "firmar" && <>
        <p className="ap-sub" style={{ marginTop: 0, fontSize: 14 }}>Vas a firmar la multa de <b>{pd(m.importe)}</b>{m.puntos ? ` y −${m.puntos} puntos` : ""} a {quien(m.multado)}. Al firmarla, se le notifica y tiene 15 días para pagarla.</p>
        {firmas.length > 1 && <div className="g ap-lista" style={{ marginBottom: 12 }} role="radiogroup" aria-label="Firma">
          {firmas.map(f => <Fila key={f.id} titulo={f.nombre} sub={f.cargo} onClick={() => setFirma(f.id)}
            derecha={firma === f.id ? <Check size={18} style={{ color: "var(--acento-txt)" }} /> : undefined} flecha={false} />)}</div>}
        {firmas.length === 1 && <div className="g ap-lista" style={{ marginBottom: 12 }}><Fila icono={<PenLine size={16} />} color="#5856d6" titulo={firmas[0].nombre} sub={firmas[0].cargo} flecha={false} /></div>}
        <label className="ap-campo"><span>PIN de tu firma electrónica</span>
          <input className="ap-input" type="password" autoComplete="off" value={pin} onChange={e => setPin(e.target.value)} autoFocus /></label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ap-btn ap-btn-2" style={{ flex: 1 }} onClick={() => setPaso("ver")} disabled={ocupado}>Atrás</button>
          <button className="ap-btn" style={{ flex: 1 }} disabled={pin.length < 6 || !firma || ocupado}
            onClick={() => void accion(`${URL_STAFF}/multas/${m.id}/firmar`, { pin, firma_id: firma }, `Multa ${m.numero} firmada`)}>
            {ocupado ? <Loader2 size={18} className="ap-gira" /> : <PenLine size={18} />}Firmar</button>
        </div>
      </>}
      {m && paso === "rechazar" && <>
        <label className="ap-campo"><span>Motivo del rechazo (opcional)</span>
          <textarea className="ap-input" rows={3} maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Faltan pruebas, importe excesivo…" style={{ resize: "none" }} autoFocus /></label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ap-btn ap-btn-2" style={{ flex: 1 }} onClick={() => setPaso("ver")} disabled={ocupado}>Atrás</button>
          <button className="ap-btn" style={{ flex: 1, background: "var(--mal)" }} disabled={ocupado}
            onClick={() => void accion(`${URL_STAFF}/multas/${m.id}/rechazar`, { motivo: motivo.trim() || null }, "Multa rechazada")}><X size={18} />Rechazar</button>
        </div>
      </>}
    </Hoja>
  );
}

function Denuncias({ recargarPanel }: { recargarPanel: () => void }) {
  const [vista, setVista] = useState<"pendientes" | "todas">("pendientes");
  const d = useDatos<{ denuncias: Denuncia[] }>(`${URL_STAFF}/denuncias?vista=${vista}`);
  const [ver, setVer] = useState<Denuncia | null>(null);
  const lista = d.datos?.denuncias ?? [];
  async function resolver(estado: "revisada" | "descartada") {
    try {
      await api(`${URL_STAFF}/denuncias/${ver!.id}`, { method: "POST", body: JSON.stringify({ estado }) });
      avisar(estado === "revisada" ? "Marcada como revisada" : "Denuncia descartada"); setVer(null); d.recargar(); recargarPanel();
    } catch (e) { avisar((e as Error).message); }
  }
  return <>
    <div style={{ marginBottom: 10 }}><Segmentado id="den-vista" valor={vista} cambiar={setVista} opciones={[{ v: "pendientes", t: "Pendientes" }, { v: "todas", t: "Todas" }]} /></div>
    {d.error && !d.datos && <div className="g ap-vacio">{d.error}</div>}
    {d.datos && !lista.length && <div className="g ap-vacio">No hay denuncias {vista === "pendientes" ? "pendientes" : ""}.</div>}
    {!!lista.length && <div className="g ap-lista">
      {lista.map(x => <Fila key={x.id} icono={<Flag size={16} />} color={x.estado === "pendiente" ? "#ff3b30" : "#8e8e93"}
        titulo={<>{quien(x.denunciado)}</>} sub={`${x.motivo} · ${hace(new Date(x.fecha).getTime())}`}
        derecha={x.estado === "pendiente" ? undefined : <span className="ap-estado" style={{ background: "rgba(127,127,127,.14)" }}>{x.estado === "revisada" ? "Revisada" : "Descartada"}</span>}
        onClick={() => setVer(x)} />)}
    </div>}
    <Hoja abierta={!!ver} cerrar={() => setVer(null)} titulo="Denuncia de WhatUP">
      {ver && <>
        <div className="g ap-lista">
          <Fila icono={<Avatar id={ver.denunciado.id} avatar={ver.denunciado.avatar} tam={30} />} color="transparent" titulo={quien(ver.denunciado)} sub="Denunciado" flecha={false} />
          <Fila icono={<Avatar id={ver.denunciante.id} avatar={ver.denunciante.avatar} tam={30} />} color="transparent" titulo={quien(ver.denunciante)} sub="Denuncia" flecha={false} />
          <Fila titulo="Motivo" sub={ver.motivo} flecha={false} />
        </div>
        {ver.texto && <div className="g" style={{ marginTop: 12, padding: 14, borderRadius: 16 }}>
          <div className="ap-sub" style={{ margin: "0 0 6px", fontSize: 12.5 }}>Mensaje denunciado (copia)</div>
          <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 15 }}>{ver.texto}</div></div>}
        {ver.estado === "pendiente" ? <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button className="ap-btn ap-btn-2" style={{ flex: 1 }} onClick={() => void resolver("descartada")}><X size={18} />Descartar</button>
          <button className="ap-btn" style={{ flex: 1 }} onClick={() => void resolver("revisada")}><ShieldCheck size={18} />Revisada</button>
        </div> : <p className="ap-sub" style={{ textAlign: "center", fontSize: 13 }}>{ver.estado === "revisada" ? "Revisada" : "Descartada"} por {quien(ver.revisa)}{ver.revisada ? ` · ${hace(new Date(ver.revisada).getTime())}` : ""}</p>}
      </>}
    </Hoja>
  </>;
}

/** Fila de «Más» para el staff (solo aparece si tiene algún permiso). */
export function FilaStaff() {
  const s = useStaff();
  const p = s.datos;
  if (!p || (!p.proponer && !p.firmar)) return null;
  const n = (p.pendientes?.multas ?? 0) + (p.pendientes?.denuncias ?? 0);
  return <div className="g ap-lista" style={{ marginTop: 12 }}>
    <Fila icono={<Gavel size={18} />} color="#1d4ed8" titulo="Panel de staff" sub={p.firmar ? "Firmar multas y revisar denuncias" : "Poner multas"} href="/staff"
      derecha={n ? <span style={{ minWidth: 22, height: 22, padding: "0 7px", borderRadius: 99, fontSize: 12.5, fontWeight: 700, display: "grid", placeItems: "center", color: "#fff", background: "#ff3b30" }}>{n > 99 ? "99+" : n}</span> : undefined} />
  </div>;
}
