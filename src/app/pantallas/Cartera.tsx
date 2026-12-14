import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ChevronRight, TrainFront, Sun, CreditCard, Car, Copy, ScanLine, QrCode, KeyRound } from "lucide-react";
import { type Yo, useTarjeta, useAjustes, fecha, vigente, sinPrefijo } from "../datos";
import { Hoja, Pantalla, Qr, Fila, avisar, muelle, usePantallaEncendida } from "../componentes";
import { useBanco, useCarnet, useFotos, avatarDe, formatoTarjeta, formatoIban, caducidadTarjeta, pielDe } from "../fase3";
import { TarjetaCarnet } from "./Carnet";
import { TarjetaSanitaria } from "./Sanitaria";
import { TarjetaEntrenador } from "./Entrenador";
import { useSanitaria, useEntrenador } from "../fase5";

/** Tarjetas apiladas como en una cartera: DPI, transporte, débito, carnet, sanitaria, Entrenador y certificado. */
export default function Cartera({ yo }: { yo: Yo }) {
  const [, ir] = useLocation();
  const tarjeta = useTarjeta();
  const t = tarjeta.datos;
  const [pase, setPase] = useState(false);
  const [debito, setDebito] = useState(false);
  const [ver, setVer] = useState(false);
  const banco = useBanco().datos;
  const piel = pielDe(useAjustes()[0].estiloBanco);
  const cuenta = banco?.cuenta;
  const carnet = useCarnet();
  const sanitaria = useSanitaria();
  const entrenador = useEntrenador();
  const fotos = useFotos().datos;
  usePantallaEncendida(pase);
  const dpi = yo.dpi;
  const tVigente = t ? t.activa && vigente(t.caduca_at) : false;

  const base = { borderRadius: 22, padding: 18, color: "#fff", position: "relative" as const, overflow: "hidden" as const, aspectRatio: "1.586", display: "flex", flexDirection: "column" as const, justifyContent: "space-between", cursor: "pointer" };
  return (
    <Pantalla titulo="Cartera" sub="Tus documentos, también sin conexión">
      <div className="ap-stack" style={{ gap: 16 }}>
        {dpi && <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={muelle} whileTap={{ scale: .97 }} onClick={() => ir("/dpi")}
          style={{ ...base, background: "linear-gradient(135deg,#4a2170,#8e4fb3 55%,#c45f97)", boxShadow: "0 16px 36px rgba(74,33,112,.38), inset 0 1px 0 rgba(255,255,255,.35)" }}>
          <img src="/logo.png" alt="" className="ap-escudo-blanco" style={{ position: "absolute", right: -30, bottom: -40, width: 180, opacity: .12 }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 650 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}><img src="/logo.png" alt="" className="ap-escudo-blanco" width={26} height={26} />Estado Paniense</span><b style={{ letterSpacing: ".1em" }}>DPI</b>
          </div>
          <div>
            <div style={{ fontSize: 21, fontWeight: 720 }}>{dpi.nombre} {dpi.apellidos}</div>
            <div className="ap-mono" style={{ fontSize: 15, opacity: .9, marginTop: 4 }}>{sinPrefijo(dpi.dpi_number)}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, opacity: .92 }}>
            <span>Válido hasta {fecha(dpi.valid_until)}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 2, fontWeight: 700 }}>{vigente(dpi.valid_until) ? "Mostrar" : "Caducado"}<ChevronRight size={16} /></span>
          </div>
        </motion.div>}

        {t ? <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .06 }} whileTap={{ scale: .97 }} onClick={() => setPase(true)}
          style={{ ...base, background: "linear-gradient(135deg,#0d5c63,#118a7e 55%,#3cc29b)", boxShadow: "0 16px 36px rgba(13,92,99,.35), inset 0 1px 0 rgba(255,255,255,.35)" }}>
          <img src="/CONSORCIO/consorcio-128.png" alt="" style={{ position: "absolute", right: -18, bottom: -22, width: 150, opacity: .14 }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 650 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}><TrainFront size={20} />Consorcio de Transportes</span>
            <span style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 99, background: tVigente ? "rgba(255,255,255,.22)" : "rgba(255,60,80,.5)" }}>{tVigente ? "Activa" : "No válida"}</span>
          </div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 700 }}>{t.nombre} {t.apellidos}</div>
            <div className="ap-mono" style={{ fontSize: 15, opacity: .9, marginTop: 4 }}>{t.numero_tarjeta}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, opacity: .92 }}>
            <span>Caduca {fecha(t.caduca_at)}</span><span style={{ display: "flex", alignItems: "center", gap: 2, fontWeight: 700 }}>Pase<ChevronRight size={16} /></span>
          </div>
        </motion.div> : !tarjeta.cargando && <a href="/app/consorcio" onClick={e => { e.preventDefault(); ir("/consorcio"); }} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <TrainFront size={26} style={{ color: "var(--acento-txt)" }} /><span style={{ flex: 1 }}><strong>Sin tarjeta de transporte</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Solicítala en el Consorcio</small></span><ChevronRight size={18} />
        </a>}

        {cuenta ? <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .12 }} whileTap={{ scale: .97 }} onClick={() => setDebito(true)}
          style={{ ...base, background: piel.debito, boxShadow: `0 16px 36px ${piel.sombra}, inset 0 1px 0 rgba(255,255,255,.3)`, opacity: cuenta.tarjetaActiva ? 1 : .6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 650 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}><img src={piel.logo} alt="" width={26} height={26} style={{ borderRadius: 7, background: piel.fondoLogo }} />{piel.nombre}</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".08em" }}>{cuenta.tarjetaActiva ? "DÉBITO" : "DESACTIVADA"}</span>
          </div>
          <div>
            <span style={{ display: "block", width: 40, height: 30, borderRadius: 7, background: piel.chip, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.15)", marginBottom: 10 }} />
            <div className="ap-mono" style={{ fontSize: 17, letterSpacing: ".12em" }}>{formatoTarjeta(cuenta.tarjeta)}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 12.5 }}>
            <span style={{ textTransform: "uppercase", letterSpacing: ".04em", fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "65%" }}>{banco?.titular || `@${yo.username}`}</span>
            <span><small style={{ opacity: .7, fontSize: 9, display: "block" }}>CADUCA</small><b className="ap-mono">{caducidadTarjeta(cuenta.tarjetaCaduca)}</b></span>
          </div>
        </motion.div> : <button onClick={() => ir("/banco")} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
          <CreditCard size={26} style={{ color: "var(--acento-txt)" }} /><span style={{ flex: 1 }}><strong>Tarjeta de débito</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Abre tu cuenta Aiяǝ en Banco para tenerla</small></span><ChevronRight size={18} />
        </button>}

        {carnet.datos?.carnet ? <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .18 }}>
          <TarjetaCarnet yo={yo} carnet={carnet.datos.carnet} foto={avatarDe(yo, fotos, "documentos", 512)} onClick={() => ir("/carnet")} />
        </motion.div> : <button onClick={() => ir("/carnet")} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
          <Car size={26} style={{ color: "var(--acento-txt)" }} /><span style={{ flex: 1 }}><strong>Carnet de conducir B</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Examen de 5 preguntas, gratis</small></span><ChevronRight size={18} />
        </button>}

        {sanitaria.datos?.tarjeta && <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .22 }}>
          <TarjetaSanitaria t={sanitaria.datos.tarjeta} foto={avatarDe(yo, fotos, "documentos", 512)} onClick={() => ir("/sanitaria")} />
        </motion.div>}

        {entrenador.datos?.tarjeta ? <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .26 }}>
          <TarjetaEntrenador yo={yo} tarjeta={entrenador.datos.tarjeta} foto={avatarDe(yo, fotos, "documentos", 512)} onClick={() => ir("/entrenador")} />
        </motion.div> : <button onClick={() => ir("/entrenador")} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
          <img src="/app/entrenador.png" alt="" width={28} height={28} /><span style={{ flex: 1 }}><strong>Entrenador Pokémon</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Examen de 5 preguntas, gratis</small></span><ChevronRight size={18} />
        </button>}

        <button onClick={() => ir("/certificado")} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left" }}>
          <KeyRound size={26} style={{ color: "var(--acento-txt)" }} /><span style={{ flex: 1 }}><strong>Certificado digital</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Identifícate y firma documentos</small></span><ChevronRight size={18} />
        </button>
      </div>

      <Hoja abierta={debito} cerrar={() => { setDebito(false); setVer(false); }} titulo="Tarjeta de débito">
        {cuenta && <div style={{ display: "grid", gap: 12 }}>
          <div className="g ap-lista">
            <Fila titulo="Número" derecha={<span className="ap-mono">{formatoTarjeta(cuenta.tarjeta, ver)}</span>} onClick={() => setVer(v => !v)} flecha={false} />
            <Fila titulo="Caduca" derecha={<span className="ap-mono">{caducidadTarjeta(cuenta.tarjetaCaduca)}</span>} flecha={false} />
            <Fila titulo="Titular" derecha={banco?.titular || `@${yo.username}`} flecha={false} />
            <Fila titulo="IBAN" sub={<span className="ap-mono">{formatoIban(cuenta.iban)}</span>} onClick={() => { void navigator.clipboard?.writeText(cuenta.iban); avisar("IBAN copiado"); }} derecha={<Copy size={16} />} flecha={false} />
          </div>
          {cuenta.tarjetaActiva ? <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
            <button className="ap-btn" onClick={() => ir("/banco?accion=pagar")}><ScanLine size={19} />Pagar con QR</button>
            <button className="ap-btn ap-btn-2" onClick={() => ir("/banco?accion=cobrar")}><QrCode size={19} />Cobrar</button>
          </div> : <p className="ap-aviso" style={{ margin: 0 }}>La tarjeta está desactivada. Actívala en Banco › Seguridad.</p>}
        </div>}
      </Hoja>

      <Hoja abierta={pase} cerrar={() => setPase(false)} titulo="Pase de transporte">
        {t && <div style={{ textAlign: "center" }}>
          <Qr texto={`${location.origin}/api/transporte/verificar/${encodeURIComponent(t.numero_tarjeta)}`} tam={250} apagado={!tVigente} />
          <div style={{ fontSize: 19, fontWeight: 700, marginTop: 14 }}>{t.nombre} {t.apellidos}</div>
          <div className="ap-mono" style={{ color: "var(--tinta-2)", marginTop: 4 }}>{t.numero_tarjeta}</div>
          <p className="ap-sub" style={{ fontSize: 13, display: "flex", gap: 6, justifyContent: "center", alignItems: "center", marginTop: 12 }}><Sun size={14} />Sube el brillo para que lo lean mejor</p>
        </div>}
      </Hoja>
    </Pantalla>
  );
}
