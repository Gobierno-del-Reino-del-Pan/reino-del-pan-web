import { motion } from "framer-motion";
import { Eye, EyeOff, Send, QrCode, HandCoins, Banknote, Landmark, AtSign } from "lucide-react";
import { type Yo, useEconomia, useAjustes, num } from "../datos";
import { Pantalla, Fila, muelle } from "../componentes";

export default function Banco({ yo }: { yo: Yo }) {
  const e = useEconomia().datos;
  const [{ ocultarSaldos }, cambiar] = useAjustes();
  const cash = e?.economy?.cash ?? 0, bank = e?.economy?.bank ?? 0;
  const oc = ocultarSaldos ? "ap-oculto" : "";
  return (
    <Pantalla titulo="Banco" sub="Laboral Panian Bank"
      derecha={<button className="ap-boton-redondo g" onClick={() => cambiar({ ocultarSaldos: !ocultarSaldos })} aria-label={ocultarSaldos ? "Mostrar saldos" : "Ocultar saldos"}>{ocultarSaldos ? <EyeOff size={19} /> : <Eye size={19} />}</button>}>
      <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={muelle}
        style={{ borderRadius: 24, padding: 20, color: "#fff", position: "relative", overflow: "hidden",
          background: "linear-gradient(135deg,#7a0d5c 0%,#b3127f 55%,#1f9d6b 140%)", boxShadow: "0 16px 38px rgba(122,13,92,.35), inset 0 1px 0 rgba(255,255,255,.3)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/app/lpb.png" alt="" width={38} height={38} style={{ borderRadius: 10, background: "#fff" }} />
          <div><div style={{ fontWeight: 700 }}>Laboral Panian Bank</div><div style={{ fontSize: 12.5, opacity: .85 }}>@{yo.username}</div></div>
        </div>
        <div style={{ fontSize: 13, opacity: .85, marginTop: 22 }}>Saldo total</div>
        <div className={oc} style={{ fontSize: 38, fontWeight: 780, letterSpacing: "-.02em" }}>{e?.economy ? num(cash + bank) : "—"} <span style={{ fontSize: 18, fontWeight: 600 }}>panes</span></div>
        <div style={{ display: "flex", gap: 18, marginTop: 10, fontSize: 13.5 }}>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><Landmark size={15} />Banco <b className={oc}>{num(bank)}</b></span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><Banknote size={15} />Efectivo <b className={oc}>{num(cash)}</b></span>
        </div>
      </motion.section>

      <div className="ap-seccion" style={{ display: "flex", alignItems: "center", gap: 8 }}><img src="/app/buckme.png" alt="" width={20} height={20} style={{ borderRadius: 5 }} />BuckMe</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
        {[{ t: "Enviar", I: Send }, { t: "Pedir", I: HandCoins }, { t: "Cobrar con QR", I: QrCode }].map(({ t, I }) => (
          <div key={t} className="g" style={{ padding: "14px 6px", textAlign: "center", borderRadius: 18, opacity: .6 }}>
            <I size={24} style={{ color: "var(--acento-txt)" }} /><div style={{ fontSize: 13, fontWeight: 600, marginTop: 6 }}>{t}</div>
          </div>
        ))}
      </div>
      <div className="g ap-tarjeta" style={{ marginTop: 12, display: "flex", gap: 12, alignItems: "flex-start" }}>
        <AtSign size={22} style={{ color: "var(--acento-txt)", flexShrink: 0, marginTop: 2 }} />
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--tinta-2)" }}><strong style={{ color: "var(--tinta)" }}>Muy pronto: envía panes con el @ de Discord.</strong> Escribe @usuario, la cantidad y listo. Llegará con las cuentas con IBAN paniense y la tarjeta de débito.</p>
      </div>

      <div className="ap-seccion">Más</div>
      <div className="g ap-lista">
        <Fila titulo="Web del Laboral Panian Bank" href="/lpb" externo />
      </div>
    </Pantalla>
  );
}
