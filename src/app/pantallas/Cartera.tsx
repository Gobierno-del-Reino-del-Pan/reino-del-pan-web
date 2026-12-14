import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ChevronRight, Lock, TrainFront, Sun } from "lucide-react";
import { type Yo, useTarjeta, fecha, vigente, sinPrefijo } from "../datos";
import { Hoja, Pantalla, Qr, muelle, usePantallaEncendida } from "../componentes";

/** Tarjetas apiladas como en una cartera: DPI, transporte y (pronto) débito. */
export default function Cartera({ yo }: { yo: Yo }) {
  const [, ir] = useLocation();
  const tarjeta = useTarjeta();
  const t = tarjeta.datos;
  const [pase, setPase] = useState(false);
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
        </motion.div> : !tarjeta.cargando && <a href="/consorcio" className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <TrainFront size={26} style={{ color: "var(--acento-txt)" }} /><span style={{ flex: 1 }}><strong>Sin tarjeta de transporte</strong><small style={{ display: "block", color: "var(--tinta-2)" }}>Solicítala en el Consorcio</small></span><ChevronRight size={18} />
        </a>}

        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: .12 }}
          style={{ ...base, cursor: "default", background: "repeating-linear-gradient(135deg,rgba(127,127,127,.10) 0 12px,rgba(127,127,127,.04) 12px 24px)", color: "var(--tinta-2)", border: "1.5px dashed var(--linea)", boxShadow: "none" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 650 }}><span>Tarjeta de débito</span><Lock size={16} /></div>
          <div style={{ textAlign: "center", fontSize: 14.5, lineHeight: 1.5 }}><strong style={{ color: "var(--tinta)" }}>Próximamente</strong><br />Con tu cuenta del Laboral Panian Bank e IBAN paniense.</div>
          <div />
        </motion.div>
      </div>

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
