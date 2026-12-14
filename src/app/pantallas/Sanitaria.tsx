import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { HeartPulse, RefreshCw, UserRound, Copy } from "lucide-react";
import { type Yo, api, fecha, refrescar } from "../datos";
import { Pantalla, Fila, Qr, avisar, muelle } from "../componentes";
import { useFotos, avatarDe } from "../fase3";
import { type Sanitaria as TSanitaria, COLOR_SALUD, useSanitaria } from "../fase5";

/** Tarjeta sanitaria individual: el logo depende del sistema de salud de tu región. */
export function TarjetaSanitaria({ t, foto, onClick }: { t: TSanitaria; foto: string | null; onClick?: () => void }) {
  const [fotoMal, setFotoMal] = useState(false);
  useEffect(() => setFotoMal(false), [foto]);
  const c = COLOR_SALUD[t.sistema];
  return (
    <motion.div whileTap={onClick ? { scale: .97 } : undefined} onClick={onClick} role={onClick ? "button" : undefined}
      style={{ borderRadius: 22, aspectRatio: "1.586", position: "relative", overflow: "hidden", padding: "12px 14px", color: "#1b2530", cursor: onClick ? "pointer" : "default",
        background: c.fondo, boxShadow: `0 16px 36px rgba(20,40,60,.22), inset 0 0 0 1px rgba(255,255,255,.8)`, display: "grid", gridTemplateRows: "auto 1fr auto", gap: 6 }}>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "22%", background: c.tinta, opacity: .92 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 0 }}>
        <img src={t.logo} alt={t.sistemaNombre} style={{ height: 34, maxWidth: "46%", objectFit: "contain", objectPosition: "left center" }} />
        <div style={{ marginLeft: "auto", textAlign: "right", lineHeight: 1.1 }}>
          <div style={{ fontSize: 11, fontWeight: 850, letterSpacing: ".05em", color: c.tinta }}>TARJETA SANITARIA</div>
          <div style={{ fontSize: 9, opacity: .7, fontWeight: 600 }}>{t.sistemaLargo}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "24% minmax(0,1fr)", gap: 12, minHeight: 0 }}>
        <div style={{ borderRadius: 8, overflow: "hidden", background: "#d7e0e8" }}>
          {foto && !fotoMal ? <img src={foto} alt="" onError={() => setFotoMal(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <div style={{ height: "100%", display: "grid", placeItems: "center" }}><UserRound style={{ width: "50%", height: "50%", opacity: .3 }} /></div>}
        </div>
        <div style={{ display: "grid", gap: 1, alignContent: "start", minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 780, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textTransform: "uppercase" }}>{t.titular}</div>
          <div style={{ fontSize: 9, opacity: .6, textTransform: "uppercase", letterSpacing: ".05em", marginTop: 4 }}>Código de identificación (CIP)</div>
          <div className="ap-mono" style={{ fontSize: 14, fontWeight: 760, color: c.tinta, letterSpacing: ".05em" }}>{t.cip}</div>
          <div style={{ fontSize: 9, opacity: .6, textTransform: "uppercase", letterSpacing: ".05em", marginTop: 3 }}>Nº Seguridad Social</div>
          <div className="ap-mono" style={{ fontSize: 13, fontWeight: 700 }}>{t.nssFormato}</div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, fontWeight: 700, color: "#fff", position: "relative", alignItems: "center", padding: "0 2px" }}>
        <span>Nac. {fecha(t.nacimiento)}</span><span>Caduca {fecha(t.caduca)}</span>
      </div>
    </motion.div>
  );
}

export default function Sanitaria({ yo }: { yo: Yo }) {
  const d = useSanitaria();
  const fotos = useFotos().datos;
  const [ocupado, setOcupado] = useState(false);
  const t = d.datos?.tarjeta;
  if (!t) return <Pantalla titulo="Tarjeta sanitaria" volver="/cartera"><div className="g ap-vacio">{d.error || "Preparando tu tarjeta…"}</div></Pantalla>;
  const renovable = new Date(t.caduca).getTime() - Date.now() < 365 * 864e5;
  const copiar = (v: string, q: string) => { void navigator.clipboard?.writeText(v); avisar(`${q} copiado`); };
  return (
    <Pantalla titulo="Tarjeta sanitaria" sub={t.sistemaLargo} volver="/cartera">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle}>
        <TarjetaSanitaria t={t} foto={avatarDe(yo, fotos, "documentos", 512)} />
      </motion.div>
      <div className="g ap-tarjeta" style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 14 }}>
        <div style={{ background: "#fff", borderRadius: 12, padding: 6 }}><Qr texto={`CIP:${t.cip};NSS:${t.nss}`} tam={92} /></div>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--tinta-2)", lineHeight: 1.5 }}>Enséñalo en el centro de salud o en la farmacia para que lean tu tarjeta.</p>
      </div>
      <div className="ap-seccion">Datos</div>
      <div className="g ap-lista">
        <Fila icono={<HeartPulse size={18} />} color={COLOR_SALUD[t.sistema].tinta} titulo="Sistema de salud" sub={t.region ? `Por vivir en ${t.region.toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase())}` : undefined} derecha={t.sistemaNombre} flecha={false} />
        <Fila titulo="Nº de la Seguridad Social" derecha={<span className="ap-mono">{t.nssFormato}</span>} onClick={() => copiar(t.nss, "NSS")} flecha={false} />
        <Fila titulo="CIP" derecha={<span className="ap-mono">{t.cip}</span>} onClick={() => copiar(t.cip, "CIP")} flecha={false} />
        <Fila titulo="Expedida" derecha={fecha(t.expedida)} flecha={false} />
        <Fila titulo="Caduca" derecha={fecha(t.caduca)} flecha={false} />
      </div>
      <p className="ap-sub" style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}><Copy size={13} />Toca un número para copiarlo. Si te mudas de región, cambias de sistema de salud pero conservas el NSS.</p>
      {renovable && <button className="ap-btn" style={{ width: "100%", marginTop: 8 }} disabled={ocupado} onClick={async () => {
        setOcupado(true);
        try { await api("/api/citizen/aire/sanitaria/renovar", { method: "POST", body: "{}" }); avisar("Tarjeta renovada 5 años"); refrescar("/api/citizen/aire/sanitaria"); }
        catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
      }}><RefreshCw size={18} />Renovar la tarjeta</button>}
    </Pantalla>
  );
}
