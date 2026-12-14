import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Car, Check, X, RotateCcw, ShieldCheck, GraduationCap, Loader2, PartyPopper, UserRound } from "lucide-react";
import { type Yo, api, fecha } from "../datos";
import { Pantalla, Fila, avisar, muelle } from "../componentes";
import { type Carnet as TCarnet, useCarnet, useFotos, avatarDe } from "../fase3";
import { Renovar } from "../fase4ui";

type Examen = { id: string; aprobar: number; preguntas: { texto: string; opciones: string[] }[] };
type Nota = { aciertos: number; total: number; aprobado: boolean; correctas: number[]; carnet: TCarnet | null };

/** Tarjeta del permiso de conducir (también se usa en la Cartera). */
export function TarjetaCarnet({ yo, carnet, foto, onClick }: { yo: Yo; carnet: TCarnet; foto: string | null; onClick?: () => void }) {
  const dpi = yo.dpi;
  const [fotoMal, setFotoMal] = useState(false);
  useEffect(() => setFotoMal(false), [foto]);
  return (
    <motion.div whileTap={onClick ? { scale: .97 } : undefined} onClick={onClick} role={onClick ? "button" : undefined}
      style={{ borderRadius: 22, aspectRatio: "1.586", position: "relative", overflow: "hidden", padding: "12px 14px", color: "#123047", cursor: onClick ? "pointer" : "default",
        background: "linear-gradient(135deg,#dff1fb 0%,#c9e6f5 50%,#f3e7c9 100%)", boxShadow: "0 16px 36px rgba(18,48,71,.28), inset 0 0 0 1px rgba(255,255,255,.7)",
        display: "grid", gridTemplateRows: "auto 1fr auto", gap: 8 }}>
      <img src="/logo.png" alt="" style={{ position: "absolute", right: -16, bottom: -24, width: 150, opacity: .07 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 30, height: 22, borderRadius: 5, background: "#1d4f91", color: "#ffd66b", fontSize: 10, fontWeight: 800, display: "grid", placeItems: "center", letterSpacing: ".05em" }}>PN</span>
        <div style={{ lineHeight: 1.1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: ".03em" }}>PERMISO DE CONDUCCIÓN</div>
          <div style={{ fontSize: 9.5, opacity: .7, fontWeight: 600 }}>Estado Paniense · Tráfico</div>
        </div>
        <span style={{ marginLeft: "auto", fontSize: 26, fontWeight: 850, color: "#1d4f91" }}>B</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "30% minmax(0,1fr)", gap: 12, minHeight: 0 }}>
        <div style={{ borderRadius: 8, overflow: "hidden", background: "#b8d4e6", alignSelf: "stretch" }}>
          {foto && !fotoMal ? <img src={foto} alt="" onError={() => setFotoMal(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <div style={{ height: "100%", display: "grid", placeItems: "center" }}><UserRound style={{ width: "50%", height: "50%", opacity: .3 }} /></div>}
        </div>
        <div style={{ display: "grid", gap: 2, fontSize: 10.5, alignContent: "start", minWidth: 0 }}>
          {[["1.", dpi?.apellidos ?? "—"], ["2.", dpi?.nombre ?? "—"], ["3.", fecha(dpi?.fecha_nac)], ["4a.", fecha(carnet.expedido)], ["4b.", fecha(carnet.caduca)], ["5.", carnet.numero.replace(/^DPI - /, "")]].map(([k, v]) =>
            <div key={k} style={{ display: "flex", gap: 6, whiteSpace: "nowrap", overflow: "hidden" }}><span style={{ opacity: .55, width: 22, flexShrink: 0 }}>{k}</span><b style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis" }}>{v}</b></div>)}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, fontWeight: 650, opacity: .8 }}><span>9. B · Turismos</span><span>Válido en el Estado Paniense</span></div>
    </motion.div>
  );
}

export default function Carnet({ yo }: { yo: Yo }) {
  const estado = useCarnet();
  const fotos = useFotos().datos;
  const [examen, setExamen] = useState<Examen | null>(null);
  const [i, setI] = useState(0);
  const [resp, setResp] = useState<number[]>([]);
  const [nota, setNota] = useState<Nota | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const c = estado.datos?.carnet;
  const enVigor = c && new Date(c.caduca) > new Date();

  async function empezar() {
    setOcupado(true);
    try { setExamen(await api<Examen>("/api/citizen/aire/carnet/examen", { method: "POST", body: "{}" })); setI(0); setResp([]); setNota(null); }
    catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }
  async function responder(o: number) {
    if (!examen || ocupado) return;
    const r = [...resp, o];
    setResp(r);
    if (r.length < examen.preguntas.length) { window.setTimeout(() => setI(r.length), 180); return; }
    setOcupado(true);
    try {
      const n = await api<Nota>(`/api/citizen/aire/carnet/examen/${examen.id}`, { method: "POST", body: JSON.stringify({ respuestas: r }) });
      setNota(n); if (n.aprobado) { navigator.vibrate?.([30, 50, 30]); estado.recargar(); }
    } catch (e) { avisar((e as Error).message); setExamen(null); }
    finally { setOcupado(false); }
  }

  // ── Examen en curso ──
  if (examen && !nota) {
    const p = examen.preguntas[i];
    return (
      <Pantalla titulo="Examen teórico" sub={`Pregunta ${i + 1} de ${examen.preguntas.length} · apruebas con ${examen.aprobar}`} volver="/cartera">
        <div className="ap-barra" style={{ marginBottom: 18 }}><i style={{ width: `${(resp.length / examen.preguntas.length) * 100}%`, transition: "width .3s" }} /></div>
        <AnimatePresence mode="wait">
          <motion.div key={i} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={muelle}>
            <div className="g ap-tarjeta" style={{ fontSize: 19, fontWeight: 680, lineHeight: 1.35, display: "flex", gap: 12 }}><Car size={24} style={{ flexShrink: 0, color: "var(--acento-txt)", marginTop: 2 }} />{p.texto}</div>
            <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
              {p.opciones.map((o, k) => <motion.button key={k} whileTap={{ scale: .97 }} className="g" disabled={ocupado} onClick={() => void responder(k)}
                style={{ padding: "16px 16px", borderRadius: 18, textAlign: "left", fontSize: 16, fontWeight: 560, display: "flex", gap: 12, alignItems: "center",
                  outline: resp[i] === k ? "2px solid var(--acento)" : undefined }}>
                <span style={{ width: 28, height: 28, borderRadius: 99, display: "grid", placeItems: "center", background: "var(--vidrio-fuerte)", fontWeight: 700, flexShrink: 0 }}>{"ABCD"[k]}</span>{o}</motion.button>)}
            </div>
          </motion.div>
        </AnimatePresence>
        {ocupado && <p style={{ textAlign: "center", marginTop: 18, display: "flex", gap: 8, justifyContent: "center" }}><Loader2 size={18} className="ap-gira" />Corrigiendo…</p>}
      </Pantalla>
    );
  }

  // ── Resultado ──
  if (examen && nota) {
    return (
      <Pantalla titulo={nota.aprobado ? "¡Aprobado!" : "Suspenso"} sub={`${nota.aciertos} de ${nota.total} aciertos`} volver="/cartera">
        <motion.div initial={{ scale: .8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={muelle} style={{ textAlign: "center", margin: "4px 0 18px" }}>
          {nota.aprobado ? <PartyPopper size={56} style={{ color: "var(--ok)" }} /> : <GraduationCap size={56} style={{ color: "var(--tinta-3)" }} />}
          <p style={{ fontSize: 15, color: "var(--tinta-2)", lineHeight: 1.5 }}>{nota.aprobado ? "Ya tienes el permiso B. Lo encontrarás en tu Cartera." : "No pasa nada: puedes repetirlo ahora mismo."}</p>
        </motion.div>
        {nota.aprobado && nota.carnet && <TarjetaCarnet yo={yo} carnet={nota.carnet} foto={avatarDe(yo, fotos, "documentos", 512)} />}
        <div className="ap-seccion">Tus respuestas</div>
        <div className="g ap-lista">
          {examen.preguntas.map((p, k) => {
            const bien = resp[k] === nota.correctas[k];
            return <Fila key={k} icono={bien ? <Check size={18} /> : <X size={18} />} color={bien ? "#34c759" : "#ff3b30"} titulo={p.texto}
              sub={bien ? p.opciones[resp[k]] : `Correcta: ${p.opciones[nota.correctas[k]]}`} flecha={false} />;
          })}
        </div>
        {!nota.aprobado && <button className="ap-btn" style={{ width: "100%", marginTop: 18 }} onClick={() => void empezar()} disabled={ocupado}><RotateCcw size={18} />Repetir examen</button>}
        {nota.aprobado && <button className="ap-btn ap-btn-2" style={{ width: "100%", marginTop: 18 }} onClick={() => { setExamen(null); setNota(null); }}>Ver mi carnet</button>}
      </Pantalla>
    );
  }

  // ── Con carnet ──
  if (c) return (
    <Pantalla titulo="Carnet de conducir" volver="/cartera"
      sub={c.sinPuntos ? <span style={{ color: "var(--mal)", fontWeight: 600 }}>Sin puntos · no puedes conducir</span> : enVigor ? <span style={{ color: "var(--ok)", display: "inline-flex", gap: 5, alignItems: "center", fontWeight: 600 }}><ShieldCheck size={15} />Permiso B en vigor</span> : <span style={{ color: "var(--mal)", fontWeight: 600 }}>Caducado</span>}>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle}>
        <TarjetaCarnet yo={yo} carnet={c} foto={avatarDe(yo, fotos, "documentos", 512)} />
      </motion.div>
      <div className="ap-seccion">Datos</div>
      <div className="g ap-lista">
        <Fila titulo="Clase" derecha="B · turismos" flecha={false} />
        <Fila titulo="Número" derecha={<span className="ap-mono">{c.numero.replace(/^DPI - /, "")}</span>} flecha={false} />
        <Fila titulo="Expedición" derecha={fecha(c.expedido)} flecha={false} />
        <Fila titulo="Caducidad" derecha={fecha(c.caduca)} flecha={false} />
      </div>
      <div className="ap-seccion">Puntos</div>
      <div className="g" style={{ padding: 16, borderRadius: 20 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
          <b style={{ fontSize: 30, color: (c.puntos ?? 12) <= 4 ? "var(--mal)" : "var(--tinta)" }}>{c.puntos ?? 12}</b><span className="ap-sub" style={{ margin: 0 }}>de 12 puntos</span></div>
        <div role="meter" aria-valuenow={c.puntos ?? 12} aria-valuemin={0} aria-valuemax={12} aria-label="Puntos del carnet" style={{ display: "flex", gap: 4, marginTop: 10 }}>
          {Array.from({ length: 12 }, (_, k) => <span key={k} style={{ flex: 1, height: 8, borderRadius: 4,
            background: k < (c.puntos ?? 12) ? ((c.puntos ?? 12) <= 4 ? "var(--mal)" : "var(--ok)") : "rgba(127,127,127,.2)" }} />)}
        </div>
        <p className="ap-sub" style={{ fontSize: 13, margin: "10px 0 0" }}>Las multas de tráfico firmadas restan puntos. Con 0 puntos el carnet pierde su validez hasta que vuelvas a aprobar el examen.</p>
      </div>
      <div className="g ap-lista" style={{ marginTop: 10 }}>
        <Fila icono={<ShieldCheck size={18} />} color="#ff3b30" titulo="Multas y puntos" sub="Historial y pago de multas" href="/multas" />
      </div>
      {c.sinPuntos && <div className="g ap-tarjeta" style={{ textAlign: "center", padding: "20px 18px", marginTop: 14 }}>
        <h3 style={{ margin: "0 0 6px" }}>Recupera tu carnet</h3>
        <p className="ap-sub" style={{ margin: 0, fontSize: 14 }}>Aprueba otra vez el examen teórico y tendrás de nuevo 12 puntos.</p>
        <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} onClick={() => void empezar()} disabled={ocupado}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <GraduationCap size={19} />}Volver a examinarme</button>
      </div>}
      {!c.sinPuntos && <Renovar que="carnet" caduca={c.caduca} hecho={estado.recargar} />}
    </Pantalla>
  );

  // ── Sin carnet ──
  const e = estado.datos?.examen ?? { preguntas: 5, aprobar: 3, banco: 20 };
  return (
    <Pantalla titulo="Carnet de conducir" sub="Permiso B · turismos" volver="/cartera">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ textAlign: "center", padding: "26px 20px" }}>
        <Car size={46} style={{ color: "var(--acento-txt)" }} />
        <h2 style={{ margin: "10px 0 6px", fontSize: 21 }}>Sácate el carnet B</h2>
        <p style={{ margin: 0, color: "var(--tinta-2)", lineHeight: 1.5, fontSize: 14.5 }}>Examen teórico de {e.preguntas} preguntas muy fáciles. Apruebas con {e.aprobar} aciertos y puedes repetirlo al momento. Es gratis y el carnet vale 10 años.</p>
        {estado.datos?.ultimoExamen && !estado.datos.ultimoExamen.aprobado && <p className="ap-aviso" style={{ justifyContent: "center", margin: "14px 0 0" }}>Último intento: {estado.datos.ultimoExamen.aciertos} de {e.preguntas}</p>}
        <button className="ap-btn" style={{ width: "100%", marginTop: 18 }} onClick={() => void empezar()} disabled={ocupado || !yo.dpi}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <GraduationCap size={19} />}Empezar el examen</button>
        {!yo.dpi && <p className="ap-sub" style={{ fontSize: 13 }}>Necesitas un DPI para examinarte.</p>}
      </motion.div>
    </Pantalla>
  );
}
