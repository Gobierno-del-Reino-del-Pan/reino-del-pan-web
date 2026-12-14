// Banco+: huchas con interés, transferencias programadas, alertas y extracto mensual.
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { PiggyBank, Plus, ArrowDownToLine, ArrowUpFromLine, Trash2, Pencil, CalendarClock, Search, X, Repeat, Bell, FileDown, Percent, CircleAlert } from "lucide-react";
import { api, useAjustes, useDatos, pd, num, hace } from "../datos";
import { Pantalla, Fila, Hoja, Segmentado, Avatar, Interruptor, avisar } from "../componentes";
import { type Firma, type Persona, useBanco, leerImporte } from "../fase3";
import { Autorizar } from "../fase3ui";

// ── Tipos ───────────────────────────────────────────────────────────────────
export type Hucha = { id: string; nombre: string; emoji: string | null; objetivo: number | null; saldo: number; intereses: number; minimoMes: number; alta: string };
type DatosHuchas = {
  huchas: Hucha[];
  movimientos: { id: number; hucha: string; tipo: "deposito" | "retirada" | "interes"; importe: number; saldo: number; fecha: string }[];
  interes: { tasa: number; baseMax: number; estimado: number };
};
type Programada = {
  id: string; importe: number; concepto: string | null; frecuencia: "una" | "semanal" | "mensual"; proxima: string; hasta: string | null;
  activa: boolean; ejecuciones: number; fallos: number; ultima: string | null; error: string | null; alta: string; a: Persona;
};
const EMOJIS = ["🐷", "✈️", "🚗", "🏠", "🎁", "🎮", "📱", "🎓", "💍", "🏖️", "🛟", "🍞"];
const ROSA = "#e2558b";

/** Campo de importe con puntos de miles. */
function CampoImporte({ valor, cambiar, etiqueta, autoFocus }: { valor: string; cambiar: (v: string) => void; etiqueta: string; autoFocus?: boolean }) {
  return <label className="ap-campo"><span>{etiqueta}</span>
    <div style={{ position: "relative" }}>
      <input className="ap-input" inputMode="numeric" autoFocus={autoFocus} placeholder="0" value={valor} aria-label={etiqueta}
        onChange={e => { const v = leerImporte(e.target.value); cambiar(e.target.value === "" ? "" : Number.isFinite(v) ? num(v) : valor); }}
        style={{ paddingRight: 40 }} />
      <span style={{ position: "absolute", right: 14, top: 13, fontWeight: 700, color: "var(--tinta-2)" }}>Ᵽ</span>
    </div>
  </label>;
}

const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
function hoyMas(dias: number) {
  const d = new Date(); d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ═══ Huchas ═══════════════════════════════════════════════════════════════════
export function Huchas() {
  const d = useDatos<DatosHuchas>("/api/citizen/aire/huchas");
  const banco = useBanco();
  const [{ ocultarSaldos }] = useAjustes();
  const oc = ocultarSaldos ? "ap-oculto" : "";
  const [nueva, setNueva] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const huchas = d.datos?.huchas ?? [];
  const total = huchas.reduce((s, h) => s + h.saldo, 0);
  const recargar = () => { d.recargar(); banco.recargar(); };
  const hucha = huchas.find(h => h.id === abierta) ?? null;

  return (
    <Pantalla titulo="Huchas" volver="/banco"
      derecha={banco.datos?.cuenta && <button className="ap-boton-redondo g" aria-label="Nueva hucha" onClick={() => setNueva(true)}><Plus size={20} /></button>}>
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
        style={{ background: `linear-gradient(140deg, ${ROSA}, #b03a78)`, color: "#fff", padding: 20, borderRadius: 26 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 650 }}><PiggyBank size={20} />Ahorrado en huchas</div>
        <div className={oc} style={{ fontSize: 34, fontWeight: 780, letterSpacing: "-.02em", marginTop: 8 }}>{d.datos ? pd(total) : "—"}</div>
        {d.datos && <div style={{ fontSize: 13.5, opacity: .92, marginTop: 6, display: "flex", gap: 6, alignItems: "center" }}>
          <Percent size={14} />{d.datos.interes.estimado > 0
            ? <>El día 1 el Estado te abonará unos <b className={oc}>{pd(d.datos.interes.estimado)}</b></>
            : "El Estado paga un 0,5 % al mes de lo que ahorras"}</div>}
      </motion.section>

      {!banco.datos?.cuenta && banco.datos && <div className="g ap-vacio" style={{ marginTop: 14 }}>Primero abre tu cuenta en el Banco.</div>}

      {d.error && !d.datos && <div className="g ap-vacio" style={{ marginTop: 14 }}>{d.error}</div>}
      {d.datos && !huchas.length && banco.datos?.cuenta && <div className="g ap-vacio" style={{ marginTop: 14 }}>
        <p style={{ margin: "0 0 12px" }}>Separa dinero para lo que quieras y gana intereses cada mes.</p>
        <button className="ap-btn" onClick={() => setNueva(true)}><Plus size={18} />Crear mi primera hucha</button></div>}

      {!!huchas.length && <>
        <div className="ap-seccion">Tus huchas</div>
        <div style={{ display: "grid", gap: 10 }}>
          {huchas.map(h => {
            const pct = h.objetivo ? Math.min(100, Math.round(h.saldo / h.objetivo * 100)) : null;
            return <motion.button key={h.id} whileTap={{ scale: .98 }} className="g" onClick={() => setAbierta(h.id)}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, borderRadius: 20, textAlign: "left", width: "100%" }}>
              <span aria-hidden style={{ fontSize: 28, width: 46, height: 46, borderRadius: 14, display: "grid", placeItems: "center", background: `color-mix(in srgb,${ROSA} 14%,transparent)` }}>{h.emoji || "🐷"}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.nombre}</b>
                <span className={oc} style={{ fontSize: 13.5, color: "var(--tinta-2)" }}>{pd(h.saldo)}{h.objetivo ? ` de ${pd(h.objetivo)}` : ""}</span>
                {pct != null && <span role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct} % del objetivo`}
                  style={{ display: "block", height: 6, borderRadius: 9, background: "rgba(127,127,127,.18)", marginTop: 7, overflow: "hidden" }}>
                  <span style={{ display: "block", height: "100%", width: `${pct}%`, background: pct >= 100 ? "var(--ok)" : ROSA, borderRadius: 9 }} /></span>}
              </span>
              {h.intereses > 0 && <span className={oc} style={{ fontSize: 12, color: "var(--ok)", fontWeight: 650 }}>+{pd(h.intereses)}</span>}
            </motion.button>;
          })}
        </div>
      </>}

      {!!d.datos?.movimientos.length && <>
        <div className="ap-seccion">Últimos movimientos</div>
        <div className="g ap-lista">
          {d.datos.movimientos.slice(0, 15).map(m => {
            const h = huchas.find(x => x.id === m.hucha);
            const sale = m.tipo === "retirada";
            return <Fila key={m.id} color="transparent"
              icono={<span aria-hidden style={{ fontSize: 20 }}>{m.tipo === "interes" ? "✨" : h?.emoji || "🐷"}</span>}
              titulo={m.tipo === "interes" ? "Intereses del Estado" : sale ? "Sacado al banco" : "Metido desde el banco"}
              sub={`${h?.nombre ?? "Hucha cerrada"} · ${hace(new Date(m.fecha).getTime())}`}
              derecha={<b className={oc} style={{ color: sale ? "var(--tinta)" : "var(--ok)" }}>{sale ? "−" : "+"}{pd(m.importe)}</b>} flecha={false} />;
          })}
        </div>
      </>}

      <div className="g" style={{ marginTop: 16, padding: 14, borderRadius: 18, fontSize: 13, color: "var(--tinta-2)", lineHeight: 1.45 }}>
        <b style={{ color: "var(--tinta)" }}>¿Cómo funcionan los intereses?</b><br />
        Cada día 1, el Estado Paniense abona un 0,5 % del saldo más bajo que tuvo cada hucha durante el mes anterior,
        sobre un máximo de {pd(d.datos?.interes.baseMax ?? 100000)} por persona. El dinero de las huchas no se puede enviar: primero hay que sacarlo al banco.
      </div>

      <HojaHucha abierta={nueva} cerrar={() => setNueva(false)} listo={() => { setNueva(false); recargar(); }} />
      {hucha && <HojaDetalleHucha hucha={hucha} saldoBanco={banco.datos?.saldo ?? 0} cerrar={() => setAbierta(null)} recargar={recargar} oc={oc} />}
    </Pantalla>
  );
}

function HojaHucha({ abierta, cerrar, listo, hucha }: { abierta: boolean; cerrar: () => void; listo: () => void; hucha?: Hucha }) {
  const [nombre, setNombre] = useState("");
  const [emoji, setEmoji] = useState("🐷");
  const [objetivo, setObjetivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!abierta) return;
    setNombre(hucha?.nombre ?? ""); setEmoji(hucha?.emoji ?? "🐷"); setObjetivo(hucha?.objetivo ? num(hucha.objetivo) : "");
  }, [abierta, hucha]);
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo={hucha ? "Editar hucha" : "Nueva hucha"}>
      <div role="radiogroup" aria-label="Icono" style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginBottom: 14 }}>
        {EMOJIS.map(e => <button key={e} role="radio" aria-checked={emoji === e} aria-label={e} onClick={() => setEmoji(e)}
          style={{ fontSize: 24, width: 44, height: 44, borderRadius: 14, background: emoji === e ? `color-mix(in srgb,${ROSA} 22%,transparent)` : "rgba(127,127,127,.1)", outline: emoji === e ? `2px solid ${ROSA}` : "none" }}>{e}</button>)}
      </div>
      <label className="ap-campo"><span>Nombre</span>
        <input className="ap-input" maxLength={40} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Viaje, coche nuevo, imprevistos…" /></label>
      <CampoImporte etiqueta="Objetivo (opcional)" valor={objetivo} cambiar={setObjetivo} />
      <button className="ap-btn" style={{ width: "100%" }} disabled={!nombre.trim() || ocupado} onClick={async () => {
        setOcupado(true);
        try {
          const cuerpo = JSON.stringify({ nombre: nombre.trim(), emoji, objetivo: objetivo ? leerImporte(objetivo) : null });
          await api(hucha ? `/api/citizen/aire/huchas/${hucha.id}` : "/api/citizen/aire/huchas", { method: hucha ? "PATCH" : "POST", body: cuerpo });
          avisar(hucha ? "Hucha guardada" : "Hucha creada"); listo();
        } catch (e) { avisar((e as Error).message); }
        finally { setOcupado(false); }
      }}>{hucha ? "Guardar" : <><Plus size={18} />Crear hucha</>}</button>
    </Hoja>
  );
}

function HojaDetalleHucha({ hucha, saldoBanco, cerrar, recargar, oc }: { hucha: Hucha; saldoBanco: number; cerrar: () => void; recargar: () => void; oc: string }) {
  const [modo, setModo] = useState<"meter" | "sacar">("meter");
  const [importe, setImporte] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [editar, setEditar] = useState(false);
  const [cerrarla, setCerrarla] = useState(false);
  const valor = leerImporte(importe);
  const max = modo === "meter" ? saldoBanco : hucha.saldo;
  const fallo = !importe ? null : !(valor >= 1) ? "Escribe una cantidad" : valor > max ? (modo === "meter" ? "No tienes tanto en el banco" : "No hay tanto en la hucha") : null;

  async function mover() {
    setOcupado(true);
    try {
      await api(`/api/citizen/aire/huchas/${hucha.id}/mover`, { method: "POST", body: JSON.stringify({ importe: modo === "meter" ? valor : -valor }) });
      avisar(modo === "meter" ? `Has metido ${pd(valor)}` : `Has sacado ${pd(valor)} al banco`); setImporte(""); recargar();
    } catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }

  return <>
    <Hoja abierta={!editar && !cerrarla} cerrar={cerrar} titulo={<>{hucha.emoji || "🐷"} {hucha.nombre}</>}>
      <div style={{ textAlign: "center", marginBottom: 14 }}>
        <div className={oc} style={{ fontSize: 32, fontWeight: 780 }}>{pd(hucha.saldo)}</div>
        <div className="ap-sub" style={{ fontSize: 13 }}>
          {hucha.objetivo ? `Objetivo ${pd(hucha.objetivo)} · ` : ""}{hucha.intereses ? `${pd(hucha.intereses)} ganados en intereses` : "Aún sin intereses"}</div>
      </div>
      <div style={{ marginBottom: 12 }}><Segmentado id="hucha" valor={modo} cambiar={v => { setModo(v); setImporte(""); }}
        opciones={[{ v: "meter", t: "Meter" }, { v: "sacar", t: "Sacar" }]} /></div>
      <CampoImporte etiqueta={modo === "meter" ? `Desde el banco (tienes ${pd(saldoBanco)})` : "Al banco"} valor={importe} cambiar={setImporte} />
      {fallo && <p className="ap-aviso" style={{ color: "var(--mal)", marginTop: -4 }}>{fallo}</p>}
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        {(modo === "meter" ? [500, 1000, 5000] : [hucha.saldo]).filter(v => v >= 1 && v <= max).map(v =>
          <button key={v} className="ap-btn ap-btn-2" style={{ flex: 1, padding: "8px 0", fontSize: 14 }} onClick={() => setImporte(num(v))}>
            {modo === "sacar" ? "Todo" : pd(v)}</button>)}
      </div>
      <button className="ap-btn" style={{ width: "100%" }} disabled={!!fallo || !(valor >= 1) || ocupado} onClick={mover}>
        {modo === "meter" ? <><ArrowDownToLine size={18} />Meter {valor >= 1 ? pd(valor) : ""}</> : <><ArrowUpFromLine size={18} />Sacar {valor >= 1 ? pd(valor) : ""}</>}</button>
      <div className="g ap-lista" style={{ marginTop: 14 }}>
        <Fila icono={<Pencil size={17} />} color="#5856d6" titulo="Editar nombre y objetivo" onClick={() => setEditar(true)} />
        <Fila icono={<Trash2 size={17} />} color="var(--mal)" titulo="Cerrar hucha" sub={hucha.saldo ? "El dinero vuelve al banco" : undefined} onClick={() => setCerrarla(true)} />
      </div>
    </Hoja>
    <HojaHucha abierta={editar} hucha={hucha} cerrar={() => setEditar(false)} listo={() => { setEditar(false); recargar(); }} />
    <Hoja abierta={cerrarla} cerrar={() => setCerrarla(false)} titulo="¿Cerrar la hucha?">
      <p className="ap-sub" style={{ textAlign: "center" }}>
        {hucha.saldo ? <>Los <b className={oc}>{pd(hucha.saldo)}</b> vuelven a tu cuenta del banco. </> : null}Este mes ya no generará intereses.</p>
      <button className="ap-btn" style={{ width: "100%", background: "var(--mal)" }} disabled={ocupado} onClick={async () => {
        setOcupado(true);
        try { await api(`/api/citizen/aire/huchas/${hucha.id}`, { method: "DELETE" }); avisar("Hucha cerrada"); cerrar(); recargar(); }
        catch (e) { avisar((e as Error).message); }
        finally { setOcupado(false); }
      }}><Trash2 size={18} />Cerrar hucha</button>
    </Hoja>
  </>;
}

// ═══ Transferencias programadas ═══════════════════════════════════════════════
const FRECUENCIA = { una: "Una vez", semanal: "Cada semana", mensual: "Cada mes" } as const;
const ERROR_PROG: Record<string, string> = { SALDO_INSUFICIENTE: "Sin saldo", LIMITE_DIA: "Límite diario", LIMITE_MES: "Límite mensual" };

export function Programadas() {
  const d = useDatos<{ programadas: Programada[] }>("/api/citizen/aire/banco/programadas");
  const banco = useBanco();
  const [{ ocultarSaldos }] = useAjustes();
  const oc = ocultarSaldos ? "ap-oculto" : "";
  const [nueva, setNueva] = useState(false);
  const [quitar, setQuitar] = useState<Programada | null>(null);
  const lista = d.datos?.programadas ?? [];
  const activas = lista.filter(p => p.activa), pasadas = lista.filter(p => !p.activa);

  const fila = (p: Programada) => <Fila key={p.id} icono={<Avatar id={p.a.id} avatar={p.a.avatar} tam={30} />} color="transparent"
    titulo={<>@{p.a.usuario ?? "usuario"} · <span className={oc}>{pd(p.importe)}</span></>}
    sub={[FRECUENCIA[p.frecuencia], p.activa ? `próxima ${fechaLarga(p.proxima)}` : p.ejecuciones ? `${p.ejecuciones} hecha${p.ejecuciones === 1 ? "" : "s"}` : "Cancelada",
      p.concepto, p.fallos && p.error ? `⚠ ${ERROR_PROG[p.error] ?? "Falló"}` : null].filter(Boolean).join(" · ")}
    derecha={p.activa ? <button aria-label="Cancelar" onClick={() => setQuitar(p)}><Trash2 size={18} style={{ color: "var(--mal)" }} /></button> : undefined} flecha={false} />;

  return (
    <Pantalla titulo="Programadas" volver="/banco"
      derecha={banco.datos?.cuenta && <button className="ap-boton-redondo g" aria-label="Nueva transferencia programada" onClick={() => setNueva(true)}><Plus size={20} /></button>}>
      <p className="ap-sub" style={{ fontSize: 14 }}>Envía dinero automáticamente: una vez en una fecha, cada semana o cada mes. Se hacen por la mañana; si no tienes saldo se reintenta al día siguiente y, tras 3 fallos, se para.</p>
      {d.error && !d.datos && <div className="g ap-vacio">{d.error}</div>}
      {d.datos && !lista.length && <div className="g ap-vacio">
        <p style={{ margin: "0 0 12px" }}>No tienes transferencias programadas.</p>
        {banco.datos?.cuenta && <button className="ap-btn" onClick={() => setNueva(true)}><CalendarClock size={18} />Programar una</button>}</div>}
      {!!activas.length && <><div className="ap-seccion">Activas</div><div className="g ap-lista">{activas.map(fila)}</div></>}
      {!!pasadas.length && <><div className="ap-seccion">Terminadas</div><div className="g ap-lista">{pasadas.slice(0, 15).map(fila)}</div></>}

      {nueva && <HojaProgramar cerrar={() => setNueva(false)} listo={() => { setNueva(false); d.recargar(); }}
        conPasskey={!!banco.datos?.cuenta?.passkeys.length} maximo={banco.datos?.limites.envio ?? 200000} />}
      <Hoja abierta={!!quitar} cerrar={() => setQuitar(null)} titulo="¿Cancelar la transferencia?">
        {quitar && <p className="ap-sub" style={{ textAlign: "center" }}>Ya no se enviarán {pd(quitar.importe)} a @{quitar.a.usuario} {FRECUENCIA[quitar.frecuencia].toLowerCase()}.</p>}
        <button className="ap-btn" style={{ width: "100%", background: "var(--mal)" }} onClick={async () => {
          try { await api(`/api/citizen/aire/banco/programadas/${quitar!.id}`, { method: "DELETE" }); avisar("Transferencia cancelada"); setQuitar(null); d.recargar(); }
          catch (e) { avisar((e as Error).message); }
        }}><Trash2 size={18} />Cancelar transferencia</button>
      </Hoja>
    </Pantalla>
  );
}

function HojaProgramar({ cerrar, listo, conPasskey, maximo }: { cerrar: () => void; listo: () => void; conPasskey: boolean; maximo: number }) {
  const [persona, setPersona] = useState<Persona | null>(null);
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Persona[]>([]);
  const [importe, setImporte] = useState("");
  const [concepto, setConcepto] = useState("");
  const [frecuencia, setFrecuencia] = useState<"una" | "semanal" | "mensual">("mensual");
  const [inicio, setInicio] = useState(hoyMas(1));
  const [conFin, setConFin] = useState(false);
  const [hasta, setHasta] = useState(hoyMas(366));
  const [firmar, setFirmar] = useState(false);

  useEffect(() => {
    const t = q.trim().replace(/^@/, "");
    if (t.length < 2) { setLista([]); return; }
    const id = window.setTimeout(async () => {
      try { setLista((await api<{ personas: Persona[] }>(`/api/citizen/aire/banco/destinatarios?q=${encodeURIComponent(q.trim())}`)).personas); }
      catch { setLista([]); }
    }, 300);
    return () => window.clearTimeout(id);
  }, [q]);

  const valor = leerImporte(importe);
  const fallo = !importe ? null : !(valor >= 1) ? "Escribe una cantidad" : valor > maximo ? `Máximo ${pd(maximo)} por envío` : null;
  const listoParaFirmar = persona && valor >= 1 && !fallo && inicio >= hoyMas(1) && (!conFin || frecuencia === "una" || hasta >= inicio);

  return <>
    <Hoja abierta={!firmar} cerrar={cerrar} titulo="Programar transferencia">
      {!persona ? <>
        <label className="ap-campo"><span>¿A quién?</span>
          <div style={{ position: "relative" }}>
            <input className="ap-input" autoFocus value={q} onChange={e => setQ(e.target.value)} inputMode="search" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              placeholder="Nombre, @usuario o DPI" style={{ paddingLeft: 40 }} />
            <Search size={18} style={{ position: "absolute", left: 13, top: 15, color: "var(--tinta-3)" }} />
          </div></label>
        {!!lista.length && <div className="g ap-lista">
          {lista.map(p => <Fila key={p.id} icono={<Avatar id={p.id} avatar={p.avatar} tam={30} />} color="transparent" titulo={p.nombre || `@${p.usuario}`}
            sub={p.nombre ? `@${p.usuario}` : undefined} onClick={() => setPersona(p)} />)}</div>}
      </> : <>
        <button onClick={() => setPersona(null)} className="g" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 16, margin: "0 auto 12px" }}>
          <Avatar id={persona.id} avatar={persona.avatar} tam={28} /><b>@{persona.usuario}</b><X size={15} style={{ color: "var(--tinta-3)" }} /></button>
        <CampoImporte etiqueta="Importe" valor={importe} cambiar={setImporte} autoFocus />
        {fallo && <p className="ap-aviso" style={{ color: "var(--mal)", marginTop: -4 }}>{fallo}</p>}
        <label className="ap-campo"><span>Concepto (opcional)</span>
          <input className="ap-input" maxLength={80} value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Alquiler, paga, cuota…" /></label>
        <div style={{ marginBottom: 12 }}><Segmentado id="frecuencia" valor={frecuencia} cambiar={setFrecuencia}
          opciones={[{ v: "una", t: "Una vez" }, { v: "semanal", t: "Semanal" }, { v: "mensual", t: "Mensual" }]} /></div>
        <label className="ap-campo"><span>{frecuencia === "una" ? "Fecha" : "Primera vez"}</span>
          <input className="ap-input" type="date" min={hoyMas(1)} max={hoyMas(366)} value={inicio} onChange={e => setInicio(e.target.value)} /></label>
        {frecuencia !== "una" && <>
          <div className="g ap-lista" style={{ marginBottom: 12 }}>
            <Fila icono={<Repeat size={17} />} color="#30b0c7" titulo="Fecha de fin" sub={conFin ? undefined : "Sin fin: hasta que la canceles"}
              derecha={<Interruptor etiqueta="Fecha de fin" valor={conFin} cambiar={setConFin} />} flecha={false} />
          </div>
          {conFin && <label className="ap-campo"><span>Última vez</span>
            <input className="ap-input" type="date" min={inicio} value={hasta} onChange={e => setHasta(e.target.value)} /></label>}
        </>}
        <button className="ap-btn" style={{ width: "100%" }} disabled={!listoParaFirmar} onClick={() => setFirmar(true)}><CalendarClock size={18} />Continuar</button>
      </>}
    </Hoja>
    <Autorizar abierta={firmar} cerrar={() => setFirmar(false)} conPasskey={conPasskey}
      resumen={persona && <div style={{ textAlign: "center" }}>
        <Avatar id={persona.id} avatar={persona.avatar} tam={44} />
        <div style={{ fontSize: 26, fontWeight: 760, marginTop: 6 }}>{pd(valor || 0)}</div>
        <div className="ap-sub" style={{ fontSize: 14 }}>a @{persona.usuario} · {FRECUENCIA[frecuencia].toLowerCase()} desde el {fechaLarga(inicio)}
          {frecuencia !== "una" && conFin ? ` hasta el ${fechaLarga(hasta)}` : ""}</div>
      </div>}
      firmar={async (f: Firma) => {
        await api("/api/citizen/aire/banco/programadas", { method: "POST", body: JSON.stringify({
          destino: persona!.id, importe: valor, concepto: concepto.trim() || null, frecuencia, inicio, hasta: frecuencia !== "una" && conFin ? hasta : null, ...f,
        }) });
        avisar("Transferencia programada"); listo();
      }} />
  </>;
}

// ═══ Alertas ══════════════════════════════════════════════════════════════════
export function HojaAlertas({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) {
  const [saldo, setSaldo] = useState<string | null>(null);
  const [mov, setMov] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!abierta) return;
    api<{ saldoMinimo: number | null; movimientoMayor: number | null }>("/api/citizen/aire/banco/alertas")
      .then(a => { setSaldo(a.saldoMinimo != null ? num(a.saldoMinimo) : null); setMov(a.movimientoMayor != null ? num(a.movimientoMayor) : null); })
      .catch(e => avisar((e as Error).message));
  }, [abierta]);
  const leer = (v: string | null) => (v == null || v === "" ? null : leerImporte(v));
  const mal = [saldo, mov].some(v => v != null && !(leerImporte(v) >= 1));
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Alertas del banco">
      <p className="ap-sub" style={{ fontSize: 14, marginTop: 0 }}>Te avisamos en la Bandeja y con una notificación.</p>
      <div className="g ap-lista" style={{ marginBottom: 10 }}>
        <Fila icono={<CircleAlert size={17} />} color="#ff9500" titulo="Saldo bajo" sub="Cuando tu saldo baje de un importe"
          derecha={<Interruptor etiqueta="Saldo bajo" valor={saldo != null} cambiar={v => setSaldo(v ? "1.000" : null)} />} flecha={false} />
        <Fila icono={<Bell size={17} />} color="#5856d6" titulo="Movimientos grandes" sub="Cada ingreso o cargo de este importe o más"
          derecha={<Interruptor etiqueta="Movimientos grandes" valor={mov != null} cambiar={v => setMov(v ? "10.000" : null)} />} flecha={false} />
      </div>
      {saldo != null && <CampoImporte etiqueta="Avisarme si baja de" valor={saldo} cambiar={setSaldo} />}
      {mov != null && <CampoImporte etiqueta="Avisarme de movimientos desde" valor={mov} cambiar={setMov} />}
      <button className="ap-btn" style={{ width: "100%" }} disabled={mal || ocupado} onClick={async () => {
        setOcupado(true);
        try {
          await api("/api/citizen/aire/banco/alertas", { method: "PUT", body: JSON.stringify({ saldoMinimo: leer(saldo), movimientoMayor: leer(mov) }) });
          avisar("Alertas guardadas"); cerrar();
        } catch (e) { avisar((e as Error).message); }
        finally { setOcupado(false); }
      }}>Guardar</button>
    </Hoja>
  );
}

// ═══ Extracto mensual ═════════════════════════════════════════════════════════
export function mesesExtracto(alta: string, ahora = new Date()) {
  const desde = new Date(alta);
  const lista: { v: string; t: string }[] = [];
  const d = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const tope = new Date(desde.getFullYear(), desde.getMonth(), 1);
  while (d >= tope && lista.length < 12) {
    lista.push({ v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, t: d.toLocaleDateString("es-ES", { month: "long", year: "numeric" }) });
    d.setMonth(d.getMonth() - 1);
  }
  return lista;
}

export function HojaExtracto({ abierta, cerrar, alta }: { abierta: boolean; cerrar: () => void; alta: string }) {
  const meses = useMemo(() => mesesExtracto(alta), [alta]);
  const [bajando, setBajando] = useState<string | null>(null);
  async function bajar(mes: string) {
    setBajando(mes);
    try {
      const r = await fetch(`/api/citizen/aire/banco/extracto?mes=${mes}`, { credentials: "same-origin", cache: "no-store", headers: { "x-app-mode": "standalone" } });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Error ${r.status}`);
      const blob = await r.blob();
      const nombre = `extracto-${mes}.pdf`;
      const archivo = new File([blob], nombre, { type: "application/pdf" });
      // En el móvil, compartir deja guardarlo en Archivos o abrirlo; si no, se descarga.
      if (navigator.canShare?.({ files: [archivo] })) {
        try { await navigator.share({ files: [archivo], title: nombre }); return; }
        catch (e) { if ((e as Error).name === "AbortError") return; }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { avisar((e as Error).message); }
    finally { setBajando(null); }
  }
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Extracto mensual">
      <p className="ap-sub" style={{ fontSize: 14, marginTop: 0 }}>Un PDF con todos los movimientos de tu cuenta en el mes, con el saldo después de cada uno.</p>
      <div className="g ap-lista">
        {meses.map((m, i) => <Fila key={m.v} icono={<FileDown size={17} />} color="#7c3aed"
          titulo={m.t.charAt(0).toUpperCase() + m.t.slice(1)} sub={i === 0 ? "Hasta hoy" : undefined}
          derecha={bajando === m.v ? <span className="ap-sub" style={{ fontSize: 13 }}>Generando…</span> : undefined}
          onClick={bajando ? undefined : () => void bajar(m.v)} />)}
      </div>
    </Hoja>
  );
}
