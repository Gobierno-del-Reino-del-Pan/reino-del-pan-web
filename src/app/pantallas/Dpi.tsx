import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { QrCode, RefreshCw, ShieldCheck, UserRound, IdCard, Cake, WifiOff, Camera, PenLine } from "lucide-react";
import { type Yo, type DPI, api, aFecha, fecha, vigente, sinPrefijo } from "../datos";
import { useFotos, avatarDe } from "../fase3";
import { EditarFoto } from "../fase3ui";
import { Renovar } from "../fase4ui";
import { HojaFirma } from "../fase5ui";
import { Hoja, Pantalla, Qr, Fila, usePantallaEncendida } from "../componentes";

type Modo = "edad" | "simple" | "completo";
const MODOS: { v: Modo; t: string; d: string; I: typeof Cake }[] = [
  { v: "edad", t: "Solo mayoría de edad", d: "Nombre y si eres mayor de edad. Nada más.", I: Cake },
  { v: "simple", t: "DPI simple", d: "Número, nombre, apellidos, nacimiento, sexo y validez.", I: UserRound },
  { v: "completo", t: "DPI completo", d: "Todo lo anterior más región y fecha de emisión.", I: IdCard },
];
const genero = (g?: string | null) => !g ? "—" : /^m(asc|$)|^h/i.test(g) ? "M" : /^f|^muj/i.test(g) ? "F" : g;
const cara = { position: "absolute", inset: 0, backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", borderRadius: "4.5cqw", overflow: "hidden",
  padding: "3.8cqw 4.2cqw", color: "#2a1735", boxShadow: "0 16px 40px rgba(74,33,112,.28), inset 0 0 0 1px rgba(255,255,255,.7)" } as const;

function Campo({ k, v, ancho }: { k: string; v: string; ancho?: boolean }) {
  return <div style={{ gridColumn: ancho ? "1 / -1" : undefined, minWidth: 0 }}>
    <div style={{ opacity: .6, fontWeight: 650, textTransform: "uppercase", letterSpacing: ".05em", fontSize: "2.2cqw" }}>{k}</div>
    <div style={{ fontSize: ancho ? "4cqw" : "3.6cqw", fontWeight: 720, lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v}</div>
  </div>;
}

/** Zona de lectura mecánica (3 líneas de 30, como un documento TD1). */
function mrz(dpi: DPI) {
  const limpio = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "<");
  const aaMMdd = (d?: string | null) => { const f = aFecha(d); return f ? `${String(f.getFullYear()).slice(-2)}${String(f.getMonth() + 1).padStart(2, "0")}${String(f.getDate()).padStart(2, "0")}` : "<<<<<<"; };
  const g = genero(dpi.genero);
  return [
    `IDPAN${limpio(sinPrefijo(dpi.dpi_number))}`.padEnd(30, "<").slice(0, 30),
    `${aaMMdd(dpi.fecha_nac)}<${g === "M" || g === "F" ? g : "<"}${aaMMdd(dpi.valid_until)}<PAN`.padEnd(30, "<").slice(0, 30),
    `${limpio(dpi.apellidos)}<<${limpio(dpi.nombre)}`.padEnd(30, "<").slice(0, 30),
  ];
}

export default function Dpi({ yo, recargar }: { yo: Yo; recargar?: () => void }) {
  const dpi = yo.dpi;
  const [vuelta, setVuelta] = useState(false);
  const [elegir, setElegir] = useState(false);
  const [modo, setModo] = useState<Modo | null>(null);
  const [qr, setQr] = useState<{ url: string; fin: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now());
  const fotos = useFotos();
  const [editarFoto, setEditarFoto] = useState(false);
  const [firmar, setFirmar] = useState(false);
  const foto = avatarDe(yo, fotos.datos, "documentos", 512);
  const [fotoMal, setFotoMal] = useState(false);
  useEffect(() => setFotoMal(false), [foto]);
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
          style={{ position: "relative", aspectRatio: "1.586", transformStyle: "preserve-3d", cursor: "pointer", containerType: "inline-size" }} aria-label="Girar el documento" role="button">
          {/* Anverso */}
          <div style={{ ...cara, background: "linear-gradient(140deg,#f6eefc 0%,#eadcf6 45%,#f6dbe8 100%)", display: "grid", gridTemplateRows: "auto 1fr auto", gap: "3.5cqw" }}>
            <img src="/logo.png" alt="" style={{ position: "absolute", right: "-4cqw", top: "18cqw", width: "42cqw", opacity: .07 }} />
            <div style={{ display: "flex", alignItems: "center", gap: "2cqw", color: "#5b2a86" }}>
              <img src="/logo.png" alt="" style={{ width: "7cqw", height: "7cqw" }} />
              <div style={{ lineHeight: 1.15, minWidth: 0 }}>
                <div style={{ fontSize: "3.3cqw", fontWeight: 800, letterSpacing: ".05em" }}>ESTADO PANIENSE</div>
                <div style={{ fontSize: "2.4cqw", fontWeight: 600, opacity: .8, letterSpacing: ".03em" }}>DOCUMENTO PANIENSE DE IDENTIDAD</div>
              </div>
              <b style={{ marginLeft: "auto", fontSize: "5.5cqw", letterSpacing: ".06em" }}>DPI</b>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "30% minmax(0,1fr)", gap: "3.5cqw", minHeight: 0 }}>
              <div style={{ borderRadius: "2.2cqw", overflow: "hidden", background: "#d9c7e6", boxShadow: "inset 0 0 0 1px rgba(91,42,134,.15)" }}>
                {foto && !fotoMal ? <img src={foto} alt="" onError={() => setFotoMal(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <div style={{ height: "100%", display: "grid", placeItems: "center" }}><UserRound style={{ width: "50%", height: "50%", opacity: .35 }} /></div>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "2.2cqw 3cqw", alignContent: "start", minWidth: 0 }}>
                <Campo k="Apellidos" v={dpi.apellidos} ancho />
                <Campo k="Nombre" v={dpi.nombre} ancho />
                <Campo k="Sexo" v={genero(dpi.genero)} />
                <Campo k="Nacionalidad" v="PAN" />
                <Campo k="Nacimiento" v={fecha(dpi.fecha_nac)} />
                <Campo k="Validez" v={fecha(dpi.valid_until)} />
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
              <div className="ap-mono" style={{ fontSize: "5cqw", fontWeight: 750, color: "#5b2a86", lineHeight: 1 }}>{sinPrefijo(dpi.dpi_number)}</div>
              <div style={{ textAlign: "right", lineHeight: 1 }}>
                {fotos.datos?.firma
                  ? <img src={fotos.datos.firma} alt="Firma" style={{ height: "7cqw", maxWidth: "34cqw", objectFit: "contain", display: "block", marginLeft: "auto" }} />
                  : <div style={{ fontSize: "3cqw", fontWeight: 700, color: "#b42318" }}>Sin firmar</div>}
                <div style={{ fontSize: "2cqw", opacity: .5, textTransform: "uppercase", letterSpacing: ".05em", marginTop: 2 }}>Firma del titular</div>
              </div>
            </div>
          </div>

          {/* Reverso */}
          <div style={{ ...cara, transform: "rotateY(180deg)", background: "linear-gradient(140deg,#efe4f7,#f6dbe8)", display: "grid", gridTemplateRows: "1fr auto", gap: "3cqw" }}>
            <img src="/logo.png" alt="" style={{ position: "absolute", left: "34%", top: "8%", width: "30cqw", opacity: .06 }} />
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 27%", gap: "3cqw", minHeight: 0 }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "2.2cqw 3cqw", alignContent: "start" }}>
                <Campo k="Región" v={dpi.region || "—"} ancho />
                <Campo k="Expedición" v={fecha(dpi.issued_at)} />
                <Campo k="Caducidad" v={fecha(dpi.valid_until)} />
                <Campo k="Titular en Discord" v={`@${yo.username}`} ancho />
                <Campo k="Autoridad" v="CPNP · Estado Paniense" ancho />
              </div>
              <div style={{ display: "grid", alignContent: "start", justifyItems: "center", gap: "1.5cqw" }}>
                <div style={{ background: "#fff", borderRadius: "2cqw", padding: "1.2cqw", width: "100%" }}><Qr texto={estatico} tam={90} /></div>
                <span style={{ fontSize: "2cqw", opacity: .6, textAlign: "center", lineHeight: 1.2 }}>Verificar documento</span>
              </div>
            </div>
            <div className="ap-mono" style={{ fontSize: "3.25cqw", lineHeight: 1.35, letterSpacing: ".11em", background: "rgba(255,255,255,.6)", borderRadius: "2cqw", padding: "1.6cqw 2.4cqw", whiteSpace: "pre", overflow: "hidden", color: "#2a1735" }}>
              {mrz(dpi).join("\n")}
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
      <Renovar que="dpi" caduca={dpi.valid_until} hecho={() => recargar?.()} />
      <div className="g ap-lista" style={{ marginTop: 12 }}>
        <Fila icono={<PenLine size={18} />} color={fotos.datos?.firma ? undefined : "var(--aviso)"} titulo={fotos.datos?.firma ? "Cambiar la firma" : "Firmar el DPI"}
          sub={fotos.datos?.firma ? "Dibujada en Aiяǝ" : "Obligatorio: tu DPI aún no tiene firma"} onClick={() => setFirmar(true)} />
        <Fila icono={<Camera size={18} />} titulo="Cambiar la foto" sub={fotos.datos?.documentos ? "Usas una foto subida en Aiяǝ" : "Usas tu foto de Discord"} onClick={() => setEditarFoto(true)} />
      </div>
      <HojaFirma abierta={firmar} cerrar={() => setFirmar(false)} />
      <EditarFoto abierta={editarFoto} cerrar={() => setEditarFoto(false)} fotos={fotos.datos} cambiada={fotos.recargar} />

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
