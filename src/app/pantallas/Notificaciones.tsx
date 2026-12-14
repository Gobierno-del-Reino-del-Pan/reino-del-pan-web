import { useEffect } from "react";
import { motion } from "framer-motion";
import { BellOff, ChevronRight } from "lucide-react";
import { api, useBandeja } from "../datos";
import { Hoja, muelle } from "../componentes";

const cuando = (f: string) => new Date(f).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Bandeja de notificaciones. Al abrirla se marcan como leídas. */
export default function Notificaciones({ abierta, cerrar, alLeer }: { abierta: boolean; cerrar: () => void; alLeer?: () => void }) {
  const bandeja = useBandeja();
  const lista = bandeja.datos ?? [];
  const sinLeer = lista.filter(n => !n.leida).map(n => n.id);

  useEffect(() => {
    if (!abierta || !sinLeer.length || !navigator.onLine) return;
    const t = window.setTimeout(() => {
      api("/api/citizen/bandeja/leer", { method: "POST", body: JSON.stringify({ ids: sinLeer }) }).then(() => { bandeja.recargar(); alLeer?.(); }).catch(() => { });
    }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, sinLeer.join(",")]);

  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Notificaciones">
      {lista.length === 0 ? <div className="ap-vacio"><BellOff size={30} style={{ opacity: .5 }} /><p>No tienes notificaciones.</p></div> : (
        <div className="ap-stack" style={{ gap: 10 }}>
          {lista.map((n, i) => {
            const dentro = <>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {!n.leida && <span style={{ width: 9, height: 9, borderRadius: 5, background: "var(--acento)", flexShrink: 0 }} aria-label="Sin leer" />}
                <strong style={{ flex: 1, fontSize: 15.5 }}>{n.titulo}</strong>
                <small style={{ color: "var(--tinta-3)", whiteSpace: "nowrap" }}>{cuando(n.fecha)}</small>
              </div>
              <p style={{ margin: "5px 0 0", fontSize: 14, color: "var(--tinta-2)", lineHeight: 1.45 }}>{n.cuerpo}</p>
              {n.enlace && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, marginTop: 8, color: "var(--acento-txt)", fontSize: 13.5, fontWeight: 600 }}>Abrir<ChevronRight size={15} /></span>}
            </>;
            return (
              <motion.div key={n.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: Math.min(i, 8) * .03 }}>
                {n.enlace ? <a href={n.enlace} className="g ap-tarjeta" style={{ display: "block", padding: 14 }}>{dentro}</a>
                  : <div className="g ap-tarjeta" style={{ padding: 14 }}>{dentro}</div>}
              </motion.div>
            );
          })}
        </div>
      )}
    </Hoja>
  );
}
