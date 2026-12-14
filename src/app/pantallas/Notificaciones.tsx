// Notificaciones: avisos de la Carpeta y notificaciones oficiales (con acuse de recibo al abrirlas).
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BellOff, ChevronRight, FileText, Clock } from "lucide-react";
import { api, useBandeja, useDatos, fechaCorta } from "../datos";
import { Pantalla, Segmentado, muelle } from "../componentes";

type Oficial = { csv: string; tipo: string; expediente: string | null; tramite_id: number | null; titulo: string; emitida_at: string; abierta_at: string | null; plazo_hasta: string | null;
  firmante: { nombre: string; cargo: string | null } | null };
const cuando = (f: string) => new Date(f).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Avisos() {
  const bandeja = useBandeja();
  const lista = bandeja.datos ?? [];
  const sinLeer = lista.filter(n => !n.leida).map(n => n.id);
  useEffect(() => {
    if (!sinLeer.length || !navigator.onLine) return;
    const t = window.setTimeout(() => {
      api("/api/citizen/bandeja/leer", { method: "POST", body: JSON.stringify({ ids: sinLeer }) }).then(() => bandeja.recargar()).catch(() => { });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [sinLeer.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lista.length) return <div className="g ap-vacio"><BellOff size={30} style={{ opacity: .5 }} /><p>{bandeja.cargando ? "Cargando…" : "No tienes avisos."}</p></div>;
  return <div className="ap-stack" style={{ gap: 10 }}>
    {lista.map((n, i) => {
      const dentro = <>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {!n.leida && <span style={{ width: 9, height: 9, borderRadius: 5, background: "var(--acento)", flexShrink: 0 }} aria-label="Sin leer" />}
          <strong style={{ flex: 1, fontSize: 15.5, minWidth: 0 }}>{n.titulo}</strong>
          <small style={{ color: "var(--tinta-3)", whiteSpace: "nowrap" }}>{cuando(n.fecha)}</small>
        </div>
        <p style={{ margin: "5px 0 0", fontSize: 14, color: "var(--tinta-2)", lineHeight: 1.45, overflowWrap: "anywhere" }}>{n.cuerpo}</p>
        {n.enlace && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, marginTop: 8, color: "var(--acento-txt)", fontSize: 13.5, fontWeight: 600 }}>Abrir<ChevronRight size={15} /></span>}
      </>;
      // Los enlaces a trámites se abren dentro de la app.
      const enlace = n.enlace && /^\/carpeta\?tab=tramites/.test(n.enlace) ? "/app/tramites" : n.enlace;
      return <motion.div key={n.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: Math.min(i, 8) * .03 }}>
        {enlace ? <a href={enlace} className="g ap-tarjeta" style={{ display: "block", padding: 14 }}>{dentro}</a> : <div className="g ap-tarjeta" style={{ padding: 14 }}>{dentro}</div>}
      </motion.div>;
    })}
  </div>;
}

function Oficiales() {
  const datos = useDatos<Oficial[]>("/api/citizen/notificaciones-oficiales", { transformar: j => (j as { notificaciones: Oficial[] }).notificaciones || [] });
  const lista = datos.datos ?? [];
  if (!lista.length) return <div className="g ap-vacio"><FileText size={30} style={{ opacity: .5 }} /><p>{datos.cargando ? "Cargando…" : "No tienes notificaciones oficiales."}</p></div>;
  return <>
    <p style={{ fontSize: 12.5, color: "var(--tinta-3)", margin: "0 4px 10px", lineHeight: 1.5 }}>Documentos firmados por la administración. Al abrir uno por primera vez queda registrado el acuse de recibo.</p>
    <div className="g ap-lista">
      {lista.map(n => (
        <a key={n.csv} className="ap-fila" href={`/api/citizen/notificaciones-oficiales/${n.csv}/pdf`} onClick={() => window.setTimeout(datos.recargar, 1500)}>
          <span className="ap-fila-ico" style={{ background: n.abierta_at ? "#8e8e93" : "var(--mal)" }}><FileText size={17} /></span>
          <span className="ap-fila-txt"><strong>{n.titulo}</strong>
            <small>{[n.expediente, fechaCorta(n.emitida_at), n.firmante ? `${n.firmante.nombre}${n.firmante.cargo ? `, ${n.firmante.cargo}` : ""}` : null].filter(Boolean).join(" · ")}</small>
            {n.plazo_hasta && <small style={{ color: "var(--aviso)", display: "flex", gap: 4, alignItems: "center" }}><Clock size={12} />Plazo hasta {fechaCorta(n.plazo_hasta)}</small>}</span>
          <span className="ap-fila-der">{!n.abierta_at && <span className="ap-estado" style={{ background: "var(--mal)", color: "#fff" }}>Nueva</span>}<ChevronRight size={18} /></span>
        </a>
      ))}
    </div>
  </>;
}

export default function Notificaciones() {
  const [vista, setVista] = useState<"avisos" | "oficiales">("avisos");
  return (
    <Pantalla titulo="Notificaciones" volver="/">
      <div style={{ marginBottom: 14 }}><Segmentado id="notis" valor={vista} cambiar={setVista} opciones={[{ v: "avisos", t: "Avisos" }, { v: "oficiales", t: "Oficiales" }]} /></div>
      {vista === "avisos" ? <Avisos /> : <Oficiales />}
    </Pantalla>
  );
}
