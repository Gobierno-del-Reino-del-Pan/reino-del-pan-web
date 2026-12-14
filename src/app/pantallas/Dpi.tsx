import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { QrCode, RefreshCw, ShieldCheck, UserRound, IdCard, Cake, WifiOff, RotateCw } from "lucide-react";
import { type Yo, api, fecha, vigente, sinPrefijo } from "../datos";
import { Avatar, Hoja, Pantalla, Qr, Fila, muelle, usePantallaEncendida } from "../componentes";

type Modo = "edad" | "simple" | "completo";
const MODOS: { v: Modo; t: string; d: string; I: typeof Cake }[] = [
  { v: "edad", t: "Solo mayoría de edad", d: "Nombre y si eres mayor de edad. Nada más.", I: Cake },
  { v: "simple", t: "DPI simple", d: "Número, nombre, apellidos, nacimiento, sexo y validez.", I: UserRound },
  { v: "completo", t: "DPI completo", d: "Todo lo anterior más región y fecha de emisión.", I: IdCard },
];
const genero = (g?: string | null) => !g ? "—" : /^m(asc|$)|^h/i.test(g) ? "M" : /^f|^muj/i.test(g) ? "F" : g;

export default function Dpi({ yo }: { yo: Yo }) {
  const dpi = yo.dpi;
  const [vuelta, setVuelta] = useState(false);
  const [elegir, setElegir] = useState(false);
  const [modo, setModo] = useState<Modo | null>(null);
  const [qr, setQr] = useState<{ url: string; fin: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  usePantallaEncendida(!!modo);

  const pedir = useCallback(async (m: Modo) => {
    setError(null); setQr(null);
    if (!navigator.onLine) { setError("sin-red"); return; }
    try {
      const r = await api<{ url: string; expira: number }>("/api/citizen/dpi/qr", { method: "POST", body: JSON.stringify({ modo: m }) });
      setQr({ url: r.url, fin: Date.now() + 59_000 });
    } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    if (!modo) return;
    const t = window.setInterval(() => setAhora(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [modo]);

  if (!dpi) return <Pantalla titulo="DPI" volver="/cartera"><div className="g ap-vacio">Aún no tienes DPI. <a href="/dpi/create" style={{ color: "var(--acento-txt)", fontWeight: 600 }}>Solicitarlo</a></div></Pantalla>;

  const restante = qr ? Math.max(0, Math.ceil((qr.fin - ahora) / 1000)) : 0;
  const caducado = !!qr && restante === 0;
  const enVigor = vigente(dpi.valid_until);
  const estatico = `${location.origin}/api/dpi/verify/${encodeURIComponent(sinPrefijo(dpi.dpi_number))}`;

  return (
    <Pantalla titulo="DPI" volver="/cartera" sub={enVigor ? <span style={{ color: "var(--ok)", display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 600 }}><ShieldCheck size={15} />Documento en vigor</span> : <span style={{ color: "var(--mal)", fontWeight: 600 }}>Documento caducado</span>}>
      {/* Tarjeta que se gira al tocarla */}
      <div style={{ perspective: 1200 }}>
        <motion.div onClick={() => setVuelta(v => !v)} animate={{ rotateY: vuelta ? 180 : 0 }} transition={{ type: "spring", stiffness: 160, damping: 22 }}
          style={{ position: "relative", aspectRatio: "1.586", transformStyle: "preserve-3d", cursor: "pointer" }} aria-label="Girar el documento" role="button">
          <div style={{ position: "absolute", inset: 0, backfaceVisibility: "hidden", borderRadius: 20, overflow: "hidden", padding: 14, color: "#2a1735",
            background: "linear-gradient(140deg,#f6eefc 0%,#eadcf6 45%,#f6dbe8 100%)", boxShadow: "0 16px 40px rgba(74,33,112,.28), inset 0 0 0 1px rgba(255,255,255,.7)" }}>
            <img src="/logo.png" alt="" style={{ position: "absolute", right: 10, top: 34, width: 130, opacity: .08 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 10.5, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "#5b2a86" }}>
              <img src="/logo.png" alt="" width={22} height={22} />Estado Paniense · Documento Paniense de Identidad</div>
            <div style={{ display: "grid", gridTemplateColumns: "31% 1fr", gap: 12, marginTop: 10 }}>
              <div style={{ aspectRatio: ".78", borderRadius: 10, overflow: "hidden", background: "#d9c7e6", display: "grid", placeItems: "center" }}>
                <Avatar id={yo.id} avatar={yo.avatar} tam={88} />
              </div>
              <div style={{ display: "grid", gap: 5, fontSize: 10, alignContent: "start" }}>
                {[["Apellidos", dpi.apellidos], ["Nombre", dpi.nombre], ["Sexo · Nacimiento", `${genero(dpi.genero)} · ${fecha(dpi.fecha_nac)}`], ["Validez", fecha(dpi.valid_until)]].map(([k, v]) =>
                  <div key={k}><div style={{ opacity: .6, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em", fontSize: 8.5 }}>{k}</div><div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.15 }}>{v}</div></div>)}
              </div>
            </div>
            <div className="ap-mono" style={{ position: "absolute", left: 14, bottom: 11, fontSize: 14, fontWeight: 700, color: "#5b2a86" }}>{sinPrefijo(dpi.dpi_number)}</div>
            <RotateCw size={14} style={{ position: "absolute", right: 12, bottom: 12, opacity: .45 }} />
          </div>
          <div style={{ position: "absolute", inset: 0, backfaceVisibility: "hidden", transform: "rotateY(180deg)", borderRadius: 20, overflow: "hidden", padding: 14, color: "#2a1735",
            background: "linear-gradient(140deg,#efe4f7,#f6dbe8)", boxShadow: "0 16px 40px rgba(74,33,112,.28)", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div style={{ fontSize: 11, display: "grid", gap: 4 }}>
              <div><b>Región:</b> {dpi.region || "—"}</div>
              <div><b>Expedido:</b> {fecha(dpi.issued_at)}</div>
              <div><b>Titular en Discord:</b> @{yo.username}</div>
            </div>
            <div className="ap-mono" style={{ fontSize: 10.5, lineHeight: 1.5, background: "rgba(255,255,255,.55)", borderRadius: 8, padding: "6px 8px", wordBreak: "break-all" }}>
              {`IDPAN<<${sinPrefijo(dpi.dpi_number).replace(/\W/g, "")}`.padEnd(30, "<")}<br />{`${dpi.apellidos.toUpperCase().replace(/\s+/g, "<")}<<${dpi.nombre.toUpperCase().replace(/\s+/g, "<")}`.padEnd(30, "<").slice(0, 30)}
            </div>
          </div>
        </motion.div>
      </div>

      <button className="ap-btn" style={{ marginTop: 18 }} onClick={() => setElegir(true)}><QrCode size={20} />Mostrar tu DPI</button>
      <p style={{ textAlign: "center", fontSize: 12.5, color: "var(--tinta-3)", margin: "8px 0 0" }}>Toca el documento para darle la vuelta</p>

      <div className="ap-seccion">Datos</div>
      <div className="g ap-lista">
        <Fila titulo="Número" derecha={<span className="ap-mono">{sinPrefijo(dpi.dpi_number)}</span>} flecha={false} />
        <Fila titulo="Nacimiento" derecha={fecha(dpi.fecha_nac)} flecha={false} />
        <Fila titulo="Región" derecha={dpi.region || "—"} flecha={false} />
        <Fila titulo="Expedición" derecha={fecha(dpi.issued_at)} flecha={false} />
        <Fila titulo="Validez" derecha={fecha(dpi.valid_until)} flecha={false} />
      </div>

      {/* Elegir qué enseñar */}
      <Hoja abierta={elegir} cerrar={() => setElegir(false)} titulo="¿Qué quieres enseñar?">
        <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14 }}>Quien escanee el QR solo verá lo que elijas. El código caduca a los 60 segundos.</p>
        <div className="g ap-lista">
          {MODOS.map(({ v, t, d, I }) => <Fila key={v} icono={<I size={18} />} titulo={t} sub={d} onClick={() => { setElegir(false); setModo(v); void pedir(v); }} />)}
        </div>
      </Hoja>

      {/* QR temporal */}
      <Hoja abierta={!!modo} cerrar={() => { setModo(null); setQr(null); setError(null); }} titulo={MODOS.find(m => m.v === modo)?.t ?? ""}>
        <div style={{ textAlign: "center" }}>
          {error === "sin-red" ? <>
            <p className="ap-aviso" style={{ justifyContent: "center" }}><WifiOff size={16} />Sin conexión: se muestra el QR fijo del documento.</p>
            <Qr texto={estatico} tam={250} />
          </> : error ? <p className="ap-aviso" style={{ justifyContent: "center", color: "var(--mal)" }}>{error}</p> : <>
            <Qr texto={qr?.url ?? null} tam={250} apagado={caducado || !qr} />
            <div style={{ margin: "16px auto 0", width: 250, height: 6, borderRadius: 3, background: "rgba(127,127,127,.2)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${(restante / 59) * 100}%`, background: restante > 10 ? "var(--acento)" : "var(--mal)", transition: "width .25s linear" }} />
            </div>
            <AnimatePresence mode="wait">
              <motion.p key={caducado ? "c" : "v"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ fontWeight: 650, margin: "10px 0 0" }}>
                {!qr ? "Generando…" : caducado ? "El código ha caducado" : `Caduca en ${restante} s`}</motion.p>
            </AnimatePresence>
          </>}
          <button className="ap-btn ap-btn-2" style={{ marginTop: 16 }} onClick={() => modo && void pedir(modo)}><RefreshCw size={18} />Generar otro código</button>
          <p style={{ fontSize: 12, color: "var(--tinta-3)", marginTop: 12, lineHeight: 1.5 }}>Documento del Estado Paniense (comunidad de Discord). Sin validez fuera de ella.</p>
        </div>
      </Hoja>
    </Pantalla>
  );
}
