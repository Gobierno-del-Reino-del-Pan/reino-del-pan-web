import { motion } from "framer-motion";
import { Vote, CheckCircle2, Clock, ExternalLink } from "lucide-react";
import { useResumen } from "../datos";
import { Pantalla, muelle } from "../componentes";

const queda = (f: string | null) => {
  if (!f) return "Sin fecha de cierre";
  const h = Math.round((new Date(f).getTime() - Date.now()) / 3600000);
  return h <= 0 ? "Cierra ya" : h < 48 ? `Cierra en ${h} h` : `Cierra en ${Math.round(h / 24)} días`;
};

export default function Electa() {
  const r = useResumen();
  const lista = r.datos?.votaciones ?? [];
  return (
    <Pantalla titulo="Electa" sub="Votaciones abiertas">
      {lista.length === 0 ? <div className="g ap-vacio"><Vote size={32} style={{ opacity: .45 }} /><p>{r.cargando ? "Cargando…" : "No hay votaciones abiertas ahora mismo."}</p></div> : (
        <div className="ap-stack">
          {lista.map((v, i) => (
            <motion.a key={v.id} href="/electa" className="g ap-tarjeta" style={{ display: "block" }}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: i * .04 }} whileTap={{ scale: .98 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                <span className="ap-chip" style={{ padding: "4px 9px", fontSize: 12, background: "color-mix(in srgb,var(--acento) 14%,transparent)", color: "var(--acento-txt)", textTransform: "capitalize" }}>{v.tipo}{v.region ? ` · ${v.region}` : ""}</span>
                {v.votado ? <span style={{ color: "var(--ok)", fontSize: 13, fontWeight: 650, display: "flex", gap: 4, alignItems: "center" }}><CheckCircle2 size={15} />Votado</span>
                  : <span style={{ color: "var(--aviso)", fontSize: 13, fontWeight: 650, display: "flex", gap: 4, alignItems: "center" }}><Clock size={15} />{queda(v.fecha_fin)}</span>}
              </div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10, lineHeight: 1.3 }}>{v.titulo}</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10, color: "var(--acento-txt)", fontWeight: 600, fontSize: 14 }}>{v.votado ? "Ver votación" : "Votar ahora"}<ExternalLink size={14} /></div>
            </motion.a>
          ))}
        </div>
      )}
      <a href="/electa" className="ap-btn ap-btn-2" style={{ marginTop: 16 }}>Abrir Electa</a>
      <p style={{ textAlign: "center", fontSize: 12.5, color: "var(--tinta-3)", marginTop: 10 }}>El voto se emite en Electa. Pronto podrás votar sin salir de la app.</p>
    </Pantalla>
  );
}
