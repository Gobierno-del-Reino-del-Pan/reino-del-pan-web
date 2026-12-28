import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Eye, EyeOff, Send, QrCode, HandCoins, ScanLine, Copy, ShieldCheck, KeyRound, CreditCard, Trash2, Plus,
  ArrowDownLeft, ArrowUpRight, Search, Banknote, Lock, Check, X, Clock, Dices, ShoppingBag, Smartphone, Bot, Sparkles, Briefcase, VenetianMask, Landmark,
  PiggyBank, CalendarClock, BellRing, FileDown, Vote,
} from "lucide-react";
import { type Yo, api, useAjustes, useEconomia, useDatos, pd, num, hace } from "../datos";
import { Pantalla, Fila, Hoja, Qr, Segmentado, Avatar, Interruptor, avisar, muelle, usePantallaEncendida } from "../componentes";
import {
  type Banco as TBanco, type Movimiento, type Firma, type Persona, useBanco, formatoIban, leerImporte, darDeAltaPasskey,
  nombreDispositivo, passkeysDisponibles, pielDe,
} from "../fase3";
import { Autorizar, ElegirPin, Escaner, IconoBio, nombreBio } from "../fase3ui";
import { HojaAlertas, HojaExtracto } from "./BancoPlus";

type Paso =
  | { tipo: "enviar" | "pedir"; persona?: Persona; iban?: string }
  | { tipo: "pagarQr"; qr: string; para: Persona; importe: number | null; concepto: string | null }
  | { tipo: "solicitud"; id: string; persona: Persona | null; importe: number; concepto: string | null };

/** Ancho del campo de cantidad: cifras completas y puntos estrechos. */
const anchoImporte = (t: string) => `calc(${Math.max(1, t.replace(/\D/g, "").length)}ch + ${(t.match(/\./g) || []).length * .3}ch + 6px)`;

const leerQr = (texto: string) => {
  try { const u = new URL(texto); return u.pathname.startsWith("/app/banco/pagar") ? u.searchParams.get("qr") : null; }
  catch { return null; }
};

export default function Banco({ yo }: { yo: Yo }) {
  const banco = useBanco();
  const b = banco.datos;
  const eco = useEconomia().datos;
  const [{ ocultarSaldos, estiloBanco }, cambiar] = useAjustes();
  const [, ir] = useLocation();
  const busqueda = useSearch();
  const [paso, setPaso] = useState<Paso | null>(null);
  const [firmando, setFirmando] = useState<null | { resumen: React.ReactNode; enviar: (f: Firma) => Promise<void> }>(null);
  const [abrir, setAbrir] = useState(false);
  const [cobrar, setCobrar] = useState(false);
  const [escanear, setEscanear] = useState(false);
  const [cambiarPin, setCambiarPin] = useState<null | "actual" | "nuevo">(null);
  const [pinActual, setPinActual] = useState("");
  const [altaBio, setAltaBio] = useState(false);
  const recargar = banco.recargar;
  const oc = ocultarSaldos ? "ap-oculto" : "";
  const piel = pielDe(estiloBanco);
  const [verMovs, setVerMovs] = useState<"banco" | "efectivo">("banco");
  const [alertas, setAlertas] = useState(false);
  const [extracto, setExtracto] = useState(false);

  const abrirQr = useCallback(async (ficha: string) => {
    try {
      const r = await api<{ para: Persona; importe: number | null; concepto: string | null }>(`/api/citizen/aire/banco/cobro?qr=${encodeURIComponent(ficha)}`);
      setPaso({ tipo: "pagarQr", qr: ficha, ...r });
    } catch (e) { avisar((e as Error).message); }
  }, []);
  // Enlace /app/banco/pagar?qr=… (QR escaneado con la cámara del móvil)
  useEffect(() => {
    const q = new URLSearchParams(busqueda);
    const qr = q.get("qr"), accion = q.get("accion");
    if (!b?.cuenta || (!qr && !accion)) return;
    if (qr) void abrirQr(qr);
    if (accion === "pagar") setEscanear(true);
    if (accion === "cobrar") setCobrar(true);
    // Desde WhatUP: /banco?accion=enviar|pedir&a=<id>&u=<usuario>&n=<nombre>
    const a = q.get("a");
    if ((accion === "enviar" || accion === "pedir") && a && /^\d{15,22}$/.test(a)) {
      setPaso({ tipo: accion, persona: { id: a, usuario: q.get("u") || null, nombre: q.get("n") || null, avatar: null } });
    }
    ir("/banco", { replace: true });
  }, [busqueda, b?.cuenta, abrirQr, ir]);
  const alLeer = useCallback((texto: string) => {
    setEscanear(false);
    const ficha = leerQr(texto);
    if (!ficha) { avisar("Ese QR no es un cobro de BuckMe."); return; }
    void abrirQr(ficha);
  }, [abrirQr]);

  const tienePasskey = !!b?.cuenta?.passkeys.length;
  const enviarDinero = (cuerpo: Record<string, unknown>, resumen: React.ReactNode) => {
    // Una clave por operación: si se repite (p. ej. se perdió la respuesta), no se cobra dos veces.
    const clave = crypto.randomUUID();
    setFirmando({
    resumen,
    enviar: async f => {
      const r = await api<{ importe: number; destino: Persona | null }>("/api/citizen/aire/banco/enviar", { method: "POST", body: JSON.stringify({ ...cuerpo, ...f, clave }) });
      setFirmando(null); setPaso(null);
      navigator.vibrate?.([20, 40, 20]);
      avisar(`Enviado: ${pd(r.importe)} a @${r.destino?.usuario ?? "usuario"}`);
      recargar();
    },
    });
  };

  if (!b && banco.cargando) return <Pantalla titulo="Banco" sub={piel.nombre}><div className="g ap-vacio">Cargando…</div></Pantalla>;

  return (
    <Pantalla titulo="Banco" sub={piel.nombre}
      derecha={<button className="ap-boton-redondo g" onClick={() => cambiar({ ocultarSaldos: !ocultarSaldos })} aria-label={ocultarSaldos ? "Mostrar saldos" : "Ocultar saldos"}>{ocultarSaldos ? <EyeOff size={19} /> : <Eye size={19} />}</button>}>
      <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={muelle}
        style={{ borderRadius: 24, padding: 20, color: "#fff", position: "relative", overflow: "hidden",
          background: piel.saldo, boxShadow: `0 16px 38px ${piel.sombra}, inset 0 1px 0 rgba(255,255,255,.3)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src={piel.logo} alt="" width={38} height={38} style={{ borderRadius: 10, background: piel.fondoLogo }} />
          <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700 }}>{piel.nombre}</div><div style={{ fontSize: 12.5, opacity: .85, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b?.titular || `@${yo.username}`}</div></div>
        </div>
        <div style={{ fontSize: 13, opacity: .85, marginTop: 20 }}>Saldo en el banco</div>
        <div className={oc} style={{ fontSize: 36, fontWeight: 780, letterSpacing: "-.02em" }}>{b?.saldo != null ? pd(b.saldo) : "—"}</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 6, opacity: .9 }}>
          <Banknote size={15} />Efectivo <b className={oc}>{eco?.economy ? pd(eco.economy.cash) : "—"}</b><span style={{ opacity: .75 }}>· solo en el bot</span></div>
        {b?.cuenta && <button onClick={() => { void navigator.clipboard?.writeText(b.cuenta!.iban); avisar("IBAN copiado"); }}
          style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "8px 12px", borderRadius: 12, background: "rgba(255,255,255,.16)", width: "100%" }}>
          <span className="ap-mono" style={{ flex: 1, textAlign: "left", letterSpacing: ".04em" }}>{formatoIban(b.cuenta.iban)}</span><Copy size={15} /></button>}
      </motion.section>

      {!b?.cuenta ? <SinCuenta b={b} abrir={() => setAbrir(true)} /> : <>
        <div className="ap-seccion" style={{ display: "flex", alignItems: "center", gap: 8 }}><img src="/app/buckme.png" alt="" height={18} style={{ width: "auto" }} />BuckMe</div>
        <div className="ap-acciones">
          {[{ t: "Enviar", I: Send, f: () => setPaso({ tipo: "enviar" }) }, { t: "Pedir", I: HandCoins, f: () => setPaso({ tipo: "pedir" }) },
            { t: "Cobrar", I: QrCode, f: () => setCobrar(true) }, { t: "Pagar QR", I: ScanLine, f: () => setEscanear(true) }].map(({ t, I, f }) => (
            <motion.button key={t} whileTap={{ scale: .92 }} className="g ap-accion" onClick={f}><span><I size={22} /></span>{t}</motion.button>
          ))}
        </div>

        {!!b.solicitudes?.recibidas.length && <>
          <div className="ap-seccion">Te piden dinero</div>
          <div className="g ap-lista">
            {b.solicitudes.recibidas.map(s => <Fila key={s.id} icono={<Avatar id={s.de?.id} avatar={s.de?.avatar} tam={30} />} color="transparent"
              titulo={<>@{s.de?.usuario ?? "usuario"} · <span className={oc}>{pd(s.importe)}</span></>} sub={s.concepto || hace(new Date(s.fecha).getTime())}
              onClick={() => setPaso({ tipo: "solicitud", id: s.id, persona: s.de, importe: s.importe, concepto: s.concepto })} />)}
          </div>
        </>}

        <Limites b={b} />

        <div className="ap-seccion">Movimientos</div>
        <div style={{ marginBottom: 10 }}><Segmentado id="movs" valor={verMovs} cambiar={setVerMovs} opciones={[{ v: "banco", t: "Banco" }, { v: "efectivo", t: "Efectivo" }]} /></div>
        {verMovs === "banco" ? (b.movimientos?.length ? <div className="g ap-lista">
          {b.movimientos.slice(0, 30).map(m => <FilaMovimiento key={m.id} m={m} oc={oc} />)}
        </div> : <div className="g ap-vacio">Aún no hay movimientos en tu cuenta.</div>) : <MovimientosEfectivo oc={oc} />}

        {!!b.solicitudes?.enviadas.length && <>
          <div className="ap-seccion">Lo que has pedido</div>
          <div className="g ap-lista">
            {b.solicitudes.enviadas.slice(0, 8).map(s => <Fila key={s.id} icono={<Avatar id={s.a?.id} avatar={s.a?.avatar} tam={30} />} color="transparent"
              titulo={<>@{s.a?.usuario ?? "usuario"} · {pd(s.importe)}</>} sub={s.concepto || undefined}
              derecha={s.estado === "pendiente"
                ? <button className="ap-estado" style={{ background: "color-mix(in srgb,var(--mal) 12%,transparent)", color: "var(--mal)" }} onClick={async () => {
                    try { await api(`/api/citizen/aire/banco/solicitudes/${s.id}/cancelar`, { method: "POST", body: "{}" }); avisar("Solicitud cancelada"); recargar(); }
                    catch (e) { avisar((e as Error).message); }
                  }}><X size={13} />Cancelar</button>
                : <span className="ap-estado" style={{ background: "rgba(127,127,127,.14)" }}>{{ pagada: "Pagada", rechazada: "Rechazada", cancelada: "Cancelada" }[s.estado] ?? s.estado}</span>} flecha={false} />)}
          </div>
        </>}

        <div className="ap-seccion">Más del banco</div>
        <div className="g ap-lista">
          <Fila icono={<PiggyBank size={18} />} color="#e2558b" titulo="Huchas" sub="Ahorra y gana un 0,5 % al mes" onClick={() => ir("/huchas")} />
          <Fila icono={<CalendarClock size={18} />} color="#30b0c7" titulo="Transferencias programadas" sub="Una vez, cada semana o cada mes" onClick={() => ir("/banco/programadas")} />
          <Fila icono={<BellRing size={18} />} color="#ff9500" titulo="Alertas" sub="Saldo bajo y movimientos grandes" onClick={() => setAlertas(true)} />
          <Fila icono={<FileDown size={18} />} color="#7c3aed" titulo="Extracto mensual" sub="Descarga tus movimientos en PDF" onClick={() => setExtracto(true)} />
        </div>

        <div className="ap-seccion">Seguridad</div>
        <div className="g ap-lista">
          <Fila icono={<KeyRound size={18} />} color="#5856d6" titulo="Cambiar PIN" onClick={() => setCambiarPin("actual")} />
          {passkeysDisponibles() && <Fila icono={<IconoBio size={18} />} color="#34c759" titulo={`Añadir ${nombreBio()}`} sub="Para confirmar sin escribir el PIN" onClick={() => setAltaBio(true)} />}
          {b.cuenta.passkeys.map(k => <Fila key={k.id} icono={<ShieldCheck size={18} />} color="#30b0c7" titulo={k.nombre || "Dispositivo"}
            sub={k.uso ? `Usado ${hace(new Date(k.uso).getTime())}` : "Sin usar todavía"}
            derecha={<button aria-label="Quitar" onClick={async () => {
              try { await api(`/api/citizen/aire/banco/passkey/${encodeURIComponent(k.id)}`, { method: "DELETE" }); avisar("Dispositivo quitado"); recargar(); }
              catch (e) { avisar((e as Error).message); }
            }}><Trash2 size={18} style={{ color: "var(--mal)" }} /></button>} flecha={false} />)}
          <Fila icono={<CreditCard size={18} />} color="#ff9500" titulo="Tarjeta de débito" sub={b.cuenta.tarjetaActiva ? "Activa · pagos con QR" : "Desactivada"}
            derecha={<Interruptor etiqueta="Tarjeta activa" valor={b.cuenta.tarjetaActiva} cambiar={v => setFirmando({
              resumen: <b>{v ? "Activar" : "Desactivar"} la tarjeta</b>,
              enviar: async f => { await api("/api/citizen/aire/banco/tarjeta", { method: "POST", body: JSON.stringify({ activa: v, ...f }) }); setFirmando(null); avisar(v ? "Tarjeta activada" : "Tarjeta desactivada"); recargar(); },
            })} />} flecha={false} />
        </div>
      </>}

      {/* ── Hojas ── */}
      <ElegirPin abierta={abrir} cerrar={() => setAbrir(false)} titulo="Elige tu PIN" listo={async pin => {
        await api("/api/citizen/aire/banco/abrir", { method: "POST", body: JSON.stringify({ pin }) });
        setAbrir(false); avisar("¡Cuenta abierta! Ya tienes IBAN y tarjeta."); recargar();
      }} />
      <Autorizar abierta={cambiarPin === "actual"} cerrar={() => setCambiarPin(null)} titulo="Tu PIN actual" firmar={async f => {
        if (!("pin" in f)) return;
        setPinActual(f.pin); setCambiarPin("nuevo");
      }} />
      <ElegirPin abierta={cambiarPin === "nuevo"} cerrar={() => setCambiarPin(null)} titulo="PIN nuevo" listo={async nuevo => {
        try { await api("/api/citizen/aire/banco/pin", { method: "POST", body: JSON.stringify({ pin: pinActual, nuevo }) }); }
        finally { setPinActual(""); }
        setCambiarPin(null); avisar("PIN cambiado");
      }} />
      <Autorizar abierta={altaBio} cerrar={() => setAltaBio(false)} titulo={`Activar ${nombreBio()}`}
        resumen={<span className="ap-sub" style={{ fontSize: 14 }}>Confirma con tu PIN y después con {nombreBio()}.</span>}
        firmar={async f => {
          if (!("pin" in f)) return;
          await darDeAltaPasskey(f.pin, nombreDispositivo());
          setAltaBio(false); avisar(`${nombreBio()} activado`); recargar();
        }} />

      {paso && (paso.tipo === "enviar" || paso.tipo === "pedir") &&
        <HojaEnviar paso={paso} cerrar={() => setPaso(null)} b={b!} continuar={async (destino, importe, concepto) => {
          if (paso.tipo === "pedir") {
            await api("/api/citizen/aire/banco/pedir", { method: "POST", body: JSON.stringify({ destino: destino.persona?.id, importe, concepto }) });
            setPaso(null); avisar(`Has pedido ${pd(importe)} a @${destino.persona?.usuario}`); recargar(); return;
          }
          enviarDinero(destino.iban ? { iban: destino.iban, importe, concepto } : { destino: destino.persona?.id, importe, concepto },
            <Resumen persona={destino.persona} importe={importe} concepto={concepto} iban={destino.iban} />);
        }} />}

      <HojaPagar paso={paso && (paso.tipo === "pagarQr" || paso.tipo === "solicitud") ? paso : null} cerrar={() => setPaso(null)}
        rechazar={async id => { await api(`/api/citizen/aire/banco/solicitudes/${id}/rechazar`, { method: "POST", body: "{}" }); setPaso(null); avisar("Solicitud rechazada"); recargar(); }}
        pagar={(p, importe) => enviarDinero(p.tipo === "pagarQr" ? { qr: p.qr, importe } : { solicitud: p.id },
          <Resumen persona={p.tipo === "pagarQr" ? p.para : p.persona} importe={importe} concepto={p.concepto} />)} />

      <Autorizar abierta={!!firmando} cerrar={() => setFirmando(null)} conPasskey={tienePasskey} resumen={firmando?.resumen} firmar={f => firmando!.enviar(f)} />
      <HojaCobrar abierta={cobrar} cerrar={() => setCobrar(false)} />
      <HojaAlertas abierta={alertas} cerrar={() => setAlertas(false)} />
      {b?.cuenta && <HojaExtracto abierta={extracto} cerrar={() => setExtracto(false)} alta={b.cuenta.alta} />}
      <Escaner abierta={escanear} cerrar={() => setEscanear(false)} leido={alLeer} />
    </Pantalla>
  );
}

function SinCuenta({ b, abrir }: { b: TBanco | null; abrir: () => void }) {
  return <>
    <div className="g ap-tarjeta" style={{ marginTop: 16, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <img src="/app/buckme.png" alt="" height={26} style={{ width: "auto", marginTop: 2 }} />
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.5, color: "var(--tinta-2)" }}>
          <strong style={{ color: "var(--tinta)" }}>Abre tu cuenta Aiяǝ</strong> y tendrás IBAN paniense, tarjeta de débito en la Cartera y BuckMe: envía Panedas con el @ de Discord, pide dinero y cobra con QR.</p>
      </div>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, color: "var(--tinta-2)", lineHeight: 1.6 }}>
        <li>Usa tu saldo del banco del bot ({b?.saldo != null ? pd(b.saldo) : "—"}).</li>
        <li>Hasta {pd(b?.limites.envio ?? 200000)} por envío, {pd(b?.limites.dia ?? 1000000)} al día y {pd(b?.limites.mes ?? 2000000)} al mes.</li>
        <li>Cada pago se confirma con tu PIN o con {nombreBio()}.</li>
      </ul>
      {b?.saldo == null
        ? <p className="ap-aviso" style={{ margin: 0 }}><Lock size={15} />Primero usa el bot de economía para tener cartera.</p>
        : <button className="ap-btn" onClick={abrir}><Plus size={19} />Abrir mi cuenta</button>}
    </div>
  </>;
}

function Limites({ b }: { b: TBanco }) {
  const u = b.usado ?? { dia: 0, mes: 0 };
  return <>
    <div className="ap-seccion">Límites de envío</div>
    <div className="g ap-tarjeta" style={{ display: "grid", gap: 12, fontSize: 13.5 }}>
      {([["Hoy", u.dia, b.limites.dia], ["Este mes", u.mes, b.limites.mes]] as const).map(([t, usado, max]) => <div key={t}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}><span>{t}</span><span style={{ color: "var(--tinta-2)" }}>{num(usado)} / {pd(max)}</span></div>
        <div className="ap-barra"><i style={{ width: `${Math.min(100, (usado / max) * 100)}%` }} /></div>
      </div>)}
      <small style={{ color: "var(--tinta-3)" }}>Máximo {pd(b.limites.envio)} por envío.</small>
    </div>
  </>;
}

function Resumen({ persona, importe, concepto, iban }: { persona?: Persona | null; importe: number; concepto?: string | null; iban?: string }) {
  return <div style={{ display: "grid", justifyItems: "center", gap: 4 }}>
    {persona && <Avatar id={persona.id} avatar={persona.avatar} tam={46} />}
    <div style={{ fontSize: 30, fontWeight: 760 }}>{pd(importe)}</div>
    <div style={{ color: "var(--tinta-2)", fontSize: 14 }}>para {persona?.usuario ? `@${persona.usuario}` : "este IBAN"}{iban ? <span className="ap-mono" style={{ display: "block", fontSize: 12 }}>{formatoIban(iban)}</span> : null}</div>
    {concepto && <div style={{ fontSize: 13, color: "var(--tinta-3)" }}>«{concepto}»</div>}
  </div>;
}

function HojaEnviar({ paso, cerrar, b, continuar }: {
  paso: { tipo: "enviar" | "pedir"; persona?: Persona }; cerrar: () => void; b: TBanco;
  continuar: (d: { persona?: Persona; iban?: string }, importe: number, concepto: string | null) => Promise<void>;
}) {
  const [modo, setModo] = useState<"usuario" | "iban">("usuario");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Persona[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [destino, setDestino] = useState<{ persona?: Persona; iban?: string } | null>(() => paso.persona ? { persona: paso.persona } : null);
  const [importe, setImporte] = useState("");
  const [concepto, setConcepto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    const texto = q.trim();
    if (modo === "usuario" ? texto.replace(/^@/, "").length < 2 : texto.replace(/\s/g, "").length < 24) { setLista([]); return; }
    const t = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const url = modo === "usuario" ? `/api/citizen/aire/banco/destinatarios?q=${encodeURIComponent(texto)}` : `/api/citizen/aire/banco/destinatarios?iban=${encodeURIComponent(texto)}`;
        setLista((await api<{ personas: Persona[] }>(url)).personas);
      } catch (e) { setError((e as Error).message); setLista([]); }
      finally { setBuscando(false); }
    }, 300);
    return () => window.clearTimeout(t);
  }, [q, modo]);

  const valor = leerImporte(importe);
  const usado = b.usado ?? { dia: 0, mes: 0 };
  const queda = Math.min(b.limites.envio, b.limites.dia - usado.dia, b.limites.mes - usado.mes);
  const fallo = !importe ? null : !(valor >= 1) ? "Escribe una cantidad"
    : valor > b.limites.envio ? `Máximo ${pd(b.limites.envio)} por envío`
    : paso.tipo === "enviar" && valor > queda ? `Hoy puedes enviar ${pd(Math.max(0, queda))} como mucho`
    : paso.tipo === "enviar" && valor > (b.saldo ?? 0) ? "No tienes saldo suficiente" : null;

  return (
    <Hoja abierta cerrar={cerrar} titulo={paso.tipo === "enviar" ? "Enviar dinero" : "Pedir dinero"}>
      <AnimatePresence mode="wait" initial={false}>
        {!destino ? <motion.div key="quien" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
          {paso.tipo === "enviar" && <div style={{ marginBottom: 12 }}><Segmentado id="destino" valor={modo} cambiar={v => { setModo(v); setQ(""); }} opciones={[{ v: "usuario", t: "Persona" }, { v: "iban", t: "IBAN" }]} /></div>}
          <label className="ap-campo"><span>{modo === "usuario" ? "¿A quién?" : "IBAN paniense"}</span>
            <div style={{ position: "relative" }}>
              <input className="ap-input" autoFocus value={q} onChange={e => setQ(e.target.value)} inputMode={modo === "iban" ? "text" : "search"} autoCapitalize={modo === "iban" ? "characters" : "none"} autoCorrect="off" spellCheck={false}
                placeholder={modo === "usuario" ? "Nombre, @usuario o DPI" : "PN00 0000 0000 0000 0000 0000"} style={{ paddingLeft: 40 }} />
              <Search size={18} style={{ position: "absolute", left: 13, top: 15, color: "var(--tinta-3)" }} />
            </div>
          </label>
          {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
          {lista.length > 0 && <div className="g ap-lista">
            {lista.map(p => <Fila key={p.id} icono={<Avatar id={p.id} avatar={p.avatar} tam={30} />} color="transparent" titulo={p.nombre || `@${p.usuario}`} sub={p.nombre ? `@${p.usuario}` : undefined}
              onClick={() => setDestino(modo === "iban" ? { persona: p, iban: q.replace(/\s/g, "").toUpperCase() } : { persona: p })} />)}
          </div>}
          {!lista.length && !error && <p className="ap-sub" style={{ fontSize: 13.5, textAlign: "center", margin: "18px 0 6px" }}>{buscando ? "Buscando…" : modo === "usuario" ? "Solo aparecen ciudadanos con DPI verificado." : "Escribe el IBAN completo (24 caracteres)."}</p>}
        </motion.div> : <motion.div key="cuanto" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
          <button onClick={() => setDestino(null)} className="g" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 16, margin: "0 auto 8px" }}>
            <Avatar id={destino.persona?.id} avatar={destino.persona?.avatar} tam={28} /><b>@{destino.persona?.usuario}</b><X size={15} style={{ color: "var(--tinta-3)" }} /></button>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center" }}>
            <input className="ap-importe" autoFocus inputMode="numeric" placeholder="0" value={importe} aria-label="Cantidad"
              onChange={e => { const v = leerImporte(e.target.value); setImporte(e.target.value === "" ? "" : Number.isFinite(v) ? num(v) : importe); }}
              style={{ width: anchoImporte(importe), maxWidth: "80%" }} />
            <span style={{ fontSize: 34, fontWeight: 700, color: "var(--tinta-2)" }}>Ᵽ</span>
          </div>
          <p style={{ textAlign: "center", fontSize: 13, minHeight: 18, margin: "0 0 12px", color: fallo ? "var(--mal)" : "var(--tinta-3)" }}>
            {fallo || (paso.tipo === "enviar" ? `Saldo ${pd(b.saldo ?? 0)}` : "Le llegará un aviso para pagarte")}</p>
          <label className="ap-campo"><span>Concepto (opcional)</span>
            <input className="ap-input" maxLength={80} value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Cena, apuesta, regalo…" /></label>
          <button className="ap-btn" style={{ width: "100%" }} disabled={!!fallo || !(valor >= 1) || ocupado} onClick={async () => {
            setOcupado(true); setError(null);
            try { await continuar(destino, valor, concepto.trim() || null); }
            catch (e) { setError((e as Error).message); avisar((e as Error).message); }
            finally { setOcupado(false); }
          }}>{paso.tipo === "enviar" ? <><Send size={18} />Continuar</> : <><HandCoins size={18} />Pedir {valor >= 1 ? pd(valor) : ""}</>}</button>
        </motion.div>}
      </AnimatePresence>
    </Hoja>
  );
}

function HojaPagar({ paso, cerrar, pagar, rechazar }: {
  paso: Extract<Paso, { tipo: "pagarQr" | "solicitud" }> | null; cerrar: () => void;
  pagar: (p: Extract<Paso, { tipo: "pagarQr" | "solicitud" }>, importe: number) => void;
  rechazar: (id: string) => Promise<void>;
}) {
  const [importe, setImporte] = useState("");
  useEffect(() => { setImporte(""); }, [paso]);
  const persona = paso?.tipo === "pagarQr" ? paso.para : paso?.persona;
  const fijo = paso?.importe ?? null;
  const valor = fijo ?? leerImporte(importe);
  return (
    <Hoja abierta={!!paso} cerrar={cerrar} titulo={paso?.tipo === "solicitud" ? "Te piden dinero" : "Pagar con QR"}>
      {paso && <div style={{ display: "grid", justifyItems: "center", gap: 8, textAlign: "center" }}>
        <Avatar id={persona?.id} avatar={persona?.avatar} tam={60} />
        <div style={{ fontWeight: 650 }}>@{persona?.usuario ?? "usuario"}</div>
        {fijo != null ? <div style={{ fontSize: 38, fontWeight: 770 }}>{pd(fijo)}</div> :
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center" }}>
            <input className="ap-importe" autoFocus inputMode="numeric" placeholder="0" value={importe} aria-label="Cantidad"
              onChange={e => { const v = leerImporte(e.target.value); setImporte(e.target.value === "" ? "" : Number.isFinite(v) ? num(v) : importe); }}
              style={{ width: anchoImporte(importe), maxWidth: "80%" }} />
            <span style={{ fontSize: 34, fontWeight: 700, color: "var(--tinta-2)" }}>Ᵽ</span>
          </div>}
        {paso.concepto && <div style={{ color: "var(--tinta-2)" }}>«{paso.concepto}»</div>}
        <button className="ap-btn" style={{ width: "100%", marginTop: 8 }} disabled={!(valor >= 1)} onClick={() => pagar(paso, valor)}><Check size={19} />Pagar {valor >= 1 ? pd(valor) : ""}</button>
        {paso.tipo === "solicitud" && <button className="ap-btn ap-btn-2" style={{ width: "100%" }} onClick={() => void rechazar(paso.id).catch(e => avisar((e as Error).message))}><X size={18} />Rechazar</button>}
      </div>}
    </Hoja>
  );
}

function HojaCobrar({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) {
  const [importe, setImporte] = useState("");
  const [concepto, setConcepto] = useState("");
  const [qr, setQr] = useState<{ url: string; expira: number } | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  usePantallaEncendida(!!qr);
  useEffect(() => { if (!abierta) { setQr(null); setImporte(""); setConcepto(""); } }, [abierta]);
  useEffect(() => { if (!qr) return; const t = window.setInterval(() => setAhora(Date.now()), 1000); return () => window.clearInterval(t); }, [qr]);
  const valor = leerImporte(importe);
  const resta = qr ? Math.max(0, Math.round((qr.expira - ahora) / 1000)) : 0;
  const crear = useMemo(() => async () => {
    try {
      setQr(await api<{ url: string; expira: number }>("/api/citizen/aire/banco/cobro", { method: "POST", body: JSON.stringify({ importe: valor >= 1 ? valor : null, concepto: concepto.trim() || null }) }));
      setAhora(Date.now());
    } catch (e) { avisar((e as Error).message); }
  }, [valor, concepto]);
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Cobrar con QR">
      {!qr ? <>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center" }}>
          <input className="ap-importe" inputMode="numeric" placeholder="0" value={importe} aria-label="Cantidad"
            onChange={e => { const v = leerImporte(e.target.value); setImporte(e.target.value === "" ? "" : Number.isFinite(v) ? num(v) : importe); }}
            style={{ width: anchoImporte(importe), maxWidth: "80%" }} />
          <span style={{ fontSize: 34, fontWeight: 700, color: "var(--tinta-2)" }}>Ᵽ</span>
        </div>
        <p className="ap-sub" style={{ textAlign: "center", fontSize: 13, margin: "0 0 12px" }}>Déjalo en 0 para que quien pague elija la cantidad</p>
        <label className="ap-campo"><span>Concepto (opcional)</span>
          <input className="ap-input" maxLength={80} value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Ej.: dos cafés" /></label>
        <button className="ap-btn" style={{ width: "100%" }} disabled={importe !== "" && !(valor >= 1 && valor <= 200000)} onClick={() => void crear()}><QrCode size={19} />Crear QR de cobro</button>
      </> : <div style={{ textAlign: "center" }}>
        <Qr texto={qr.url} tam={240} apagado={!resta} />
        <div style={{ fontSize: 26, fontWeight: 750, marginTop: 12 }}>{valor >= 1 ? pd(valor) : "Importe libre"}</div>
        {concepto && <div style={{ color: "var(--tinta-2)" }}>«{concepto}»</div>}
        <p className="ap-sub" style={{ fontSize: 13, display: "flex", gap: 6, justifyContent: "center", alignItems: "center" }}><Clock size={14} />
          {resta ? `Válido ${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")} min` : "Ha caducado"}</p>
        <button className="ap-btn ap-btn-2" style={{ width: "100%", marginTop: 8 }} onClick={() => setQr(null)}>Cambiar cantidad</button>
      </div>}
    </Hoja>
  );
}

const ORIGENES: Record<string, { I: typeof Bot; color: string }> = {
  hucha: { I: PiggyBank, color: "#e2558b" },
  caixapan: { I: Smartphone, color: "#0e7c86" },
  betpan: { I: Dices, color: "#b4372f" },
  efectivo: { I: Banknote, color: "#3a8a3a" },
  tienda: { I: ShoppingBag, color: "#b06a00" },
  bot: { I: Bot, color: "#5b5bd6" },
  pokemon: { I: Sparkles, color: "#d97706" },
  trabajo: { I: Briefcase, color: "#2563eb" },
  robo: { I: VenetianMask, color: "#6b7280" },
  hacienda: { I: Landmark, color: "#7c3aed" },
  partido: { I: Vote, color: "#004C98" },
};

/** Lo que pasa por el efectivo del bot (trabajos, robos, BetPan, Pokémon…). */
function MovimientosEfectivo({ oc }: { oc: string }) {
  const d = useDatos<{ efectivo: number | null; movimientos: Movimiento[] }>("/api/citizen/aire/banco/efectivo");
  if (!d.datos) return <div className="g ap-vacio">{d.error || "Cargando…"}</div>;
  return <>
    <div className="g ap-lista" style={{ marginBottom: 10 }}>
      <Fila icono={<Banknote size={18} />} color="#3a8a3a" titulo="Efectivo ahora" derecha={<b className={oc}>{d.datos.efectivo != null ? pd(d.datos.efectivo) : "—"}</b>} flecha={false} />
    </div>
    {d.datos.movimientos.length ? <div className="g ap-lista">
      {d.datos.movimientos.slice(0, 40).map(m => <FilaMovimiento key={m.id} m={m} oc={oc} />)}
    </div> : <div className="g ap-vacio">Aún no hay movimientos de efectivo.</div>}
  </>;
}
const SUB_BUCKME: Record<string, string> = { envio: "BuckMe", solicitud: "Solicitud pagada", qr: "Pago con QR", iban: "Transferencia IBAN" };

function FilaMovimiento({ m, oc }: { m: Movimiento; oc: string }) {
  const dia = new Date(m.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  const flecha = m.importe < 0 ? <ArrowUpRight size={14} style={{ verticalAlign: -2 }} /> : <ArrowDownLeft size={14} style={{ verticalAlign: -2, color: "var(--ok)" }} />;
  const o = !m.con ? ORIGENES[m.origen ?? "bot"] ?? ORIGENES.bot : null;
  return <Fila
    icono={m.con ? <Avatar id={m.con.id} avatar={m.con.avatar} tam={30} /> : o && <span aria-hidden style={{ width: 30, height: 30, borderRadius: 99, display: "grid", placeItems: "center", background: `color-mix(in srgb,${o.color} 16%,transparent)`, color: o.color }}><o.I size={16} /></span>}
    color="transparent"
    titulo={<>{flecha} {m.con ? `@${m.con.usuario ?? "usuario"}` : m.etiqueta ?? "Movimiento"}</>}
    sub={[m.concepto, m.con ? SUB_BUCKME[m.tipo] : null, dia].filter(Boolean).join(" · ")}
    derecha={<b className={oc} style={{ color: m.importe > 0 ? "var(--ok)" : "var(--tinta)" }}>{m.importe > 0 ? "+" : "−"}{pd(Math.abs(m.importe))}</b>} flecha={false} />;
}
