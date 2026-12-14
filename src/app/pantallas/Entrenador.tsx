import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, RotateCcw, GraduationCap, Loader2, PartyPopper, UserRound, Flame, Copy } from "lucide-react";
import { type Yo, api, fecha } from "../datos";
import { Pantalla, Fila, avisar, muelle } from "../componentes";
import { useFotos, avatarDe } from "../fase3";
import { type Entrenador as TEntrenador, useEntrenador } from "../fase5";

type Examen = { id: string; aprobar: number; preguntas: { texto: string; opciones: string[]; dificil: boolean }[] };
type Nota = { aciertos: number; total: number; aprobado: boolean; correctas: number[]; tarjeta: TEntrenador | null };
const AMARILLO = "#F5FB1A", NEGRO = "#080809";

/** Tarjeta de Entrenador Pokémon (también en la Cartera). */
export function TarjetaEntrenador({ yo, tarjeta, foto, onClick }: { yo: Yo; tarjeta: TEntrenador; foto: string | null; onClick?: () => void }) {
  const [fotoMal, setFotoMal] = useState(false);
  useEffect(() => setFotoMal(false), [foto]);
  const dpi = yo.dpi;
  return (
    <motion.div whileTap={onClick ? { scale: .97 } : undefined} onClick={onClick} role={onClick ? "button" : undefined}
      style={{ borderRadius: 22, aspectRatio: "1.586", position: "relative", overflow: "hidden", padding: "12px 14px", color: "#fff", cursor: onClick ? "pointer" : "default",
        background: `radial-gradient(120% 90% at 100% 100%,rgba(200,25,0,.55) 0%,transparent 55%),linear-gradient(150deg,#1a1a1d 0%,${NEGRO} 60%)`,
        boxShadow: `0 16px 36px rgba(0,0,0,.4), inset 0 0 0 1.5px ${AMARILLO}55`, display: "grid", gridTemplateRows: "auto 1fr auto", gap: 8 }}>
      <img src="/app/entrenador.png" alt="" style={{ position: "absolute", right: -40, bottom: -46, width: 190, opacity: .22, filter: "brightness(1.4)" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        <img src="/app/mdp.svg" alt="" width={34} height={34} />
        <div style={{ lineHeight: 1.1, minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 850, letterSpacing: ".04em", color: AMARILLO }}>ENTRENADOR POKÉMON</div>
          <div style={{ fontSize: 9, opacity: .75, fontWeight: 600 }}>Ministerio de Desregulación y Pokémon</div>
        </div>
        <img src="/app/entrenador.png" alt="" width={28} height={28} style={{ marginLeft: "auto", background: "#fff", borderRadius: 99, padding: 2 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "28% minmax(0,1fr)", gap: 12, minHeight: 0, position: "relative" }}>
        <div style={{ borderRadius: 10, overflow: "hidden", background: "#2a2a2e", boxShadow: `0 0 0 2px ${AMARILLO}` }}>
          {foto && !fotoMal ? <img src={foto} alt="" onError={() => setFotoMal(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <div style={{ height: "100%", display: "grid", placeItems: "center" }}><UserRound style={{ width: "50%", height: "50%", opacity: .4 }} /></div>}
        </div>
        <div style={{ display: "grid", gap: 4, alignContent: "start", minWidth: 0 }}>
          <div style={{ fontSize: 9, opacity: .65, textTransform: "uppercase", letterSpacing: ".06em" }}>Entrenador</div>
          <div style={{ fontSize: 15, fontWeight: 760, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dpi ? `${dpi.nombre} ${dpi.apellidos}` : `@${yo.username}`}</div>
          <div style={{ fontSize: 9, opacity: .65, textTransform: "uppercase", letterSpacing: ".06em", marginTop: 2 }}>Nº de entrenador</div>
          <div className="ap-mono" style={{ fontSize: 16, fontWeight: 800, color: AMARILLO, letterSpacing: ".06em" }}>{tarjeta.numero}</div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, fontWeight: 650, opacity: .85, position: "relative" }}>
        <span>Expedida {fecha(tarjeta.expedido)}</span><span>{dpi?.region || "Estado Paniense"}</span>
      </div>
    </motion.div>
  );
}

export default function Entrenador({ yo }: { yo: Yo }) {
  const estado = useEntrenador();
  const fotos = useFotos().datos;
  const [examen, setExamen] = useState<Examen | null>(null);
  const [i, setI] = useState(0);
  const [resp, setResp] = useState<number[]>([]);
  const [nota, setNota] = useState<Nota | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const t = estado.datos?.tarjeta;
  const foto = avatarDe(yo, fotos, "documentos", 512);

  async function empezar() {
    setOcupado(true);
    try { setExamen(await api<Examen>("/api/citizen/aire/entrenador/examen", { method: "POST", body: "{}" })); setI(0); setResp([]); setNota(null); }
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
      const n = await api<Nota>(`/api/citizen/aire/entrenador/examen/${examen.id}`, { method: "POST", body: JSON.stringify({ respuestas: r }) });
      setNota(n); if (n.aprobado) { navigator.vibrate?.([30, 50, 30]); estado.recargar(); }
    } catch (e) { avisar((e as Error).message); setExamen(null); }
    finally { setOcupado(false); }
  }

  if (examen && !nota) {
    const p = examen.preguntas[i];
    return (
      <Pantalla titulo="Examen de Entrenador" sub={`Pregunta ${i + 1} de ${examen.preguntas.length} · apruebas con ${examen.aprobar}`} volver="/cartera">
        <div className="ap-barra" style={{ marginBottom: 18 }}><i style={{ width: `${(resp.length / examen.preguntas.length) * 100}%`, transition: "width .3s" }} /></div>
        <AnimatePresence mode="wait">
          <motion.div key={i} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={muelle}>
            {p.dificil && <div className="ap-chip" style={{ marginBottom: 10, background: "color-mix(in srgb,#ff3b30 14%,transparent)", color: "#ff3b30", fontWeight: 700 }}><Flame size={14} />Pregunta muy difícil</div>}
            <div className="g ap-tarjeta" style={{ fontSize: 19, fontWeight: 680, lineHeight: 1.35, display: "flex", gap: 12 }}>
              <img src="/app/entrenador.png" alt="" width={26} height={26} style={{ flexShrink: 0, marginTop: 1 }} />{p.texto}</div>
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

  if (examen && nota) {
    return (
      <Pantalla titulo={nota.aprobado ? "¡Ya eres Entrenador!" : "Suspenso"} sub={`${nota.aciertos} de ${nota.total} aciertos`} volver="/cartera">
        <motion.div initial={{ scale: .8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={muelle} style={{ textAlign: "center", margin: "4px 0 18px" }}>
          {nota.aprobado ? <PartyPopper size={56} style={{ color: "var(--ok)" }} /> : <GraduationCap size={56} style={{ color: "var(--tinta-3)" }} />}
          <p style={{ fontSize: 15, color: "var(--tinta-2)", lineHeight: 1.5 }}>{nota.aprobado ? "Tu tarjeta de Entrenador Pokémon ya está en la Cartera." : "Puedes repetirlo ahora mismo: salen otras preguntas."}</p>
        </motion.div>
        {nota.aprobado && nota.tarjeta && <TarjetaEntrenador yo={yo} tarjeta={nota.tarjeta} foto={foto} />}
        <div className="ap-seccion">Tus respuestas</div>
        <div className="g ap-lista">
          {examen.preguntas.map((p, k) => {
            const bien = resp[k] === nota.correctas[k];
            return <Fila key={k} icono={bien ? <Check size={18} /> : <X size={18} />} color={bien ? "#34c759" : "#ff3b30"} titulo={p.texto}
              sub={bien ? p.opciones[resp[k]] : `Correcta: ${p.opciones[nota.correctas[k]]}`} flecha={false} />;
          })}
        </div>
        {!nota.aprobado && <button className="ap-btn" style={{ width: "100%", marginTop: 18 }} onClick={() => void empezar()} disabled={ocupado}><RotateCcw size={18} />Repetir examen</button>}
        {nota.aprobado && <button className="ap-btn ap-btn-2" style={{ width: "100%", marginTop: 18 }} onClick={() => { setExamen(null); setNota(null); }}>Ver mi tarjeta</button>}
      </Pantalla>
    );
  }

  if (t) return (
    <Pantalla titulo="Entrenador Pokémon" sub="Ministerio de Desregulación y Pokémon" volver="/cartera">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle}>
        <TarjetaEntrenador yo={yo} tarjeta={t} foto={foto} />
      </motion.div>
      <div className="ap-seccion">Datos</div>
      <div className="g ap-lista">
        <Fila titulo="Nº de entrenador" derecha={<span className="ap-mono">{t.numero}</span>} flecha={false}
          onClick={() => { void navigator.clipboard?.writeText(t.numero); avisar("Número de entrenador copiado"); }} />
        <Fila titulo="Expedida" derecha={fecha(t.expedido)} flecha={false} />
        <Fila titulo="Validez" derecha="Permanente" flecha={false} />
      </div>
      <p className="ap-sub" style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}><Copy size={13} />Toca el número para copiarlo. También sale en Rotomi.</p>
    </Pantalla>
  );

  const e = estado.datos?.examen ?? { preguntas: 5, aprobar: 4, banco: 20 };
  return (
    <Pantalla titulo="Entrenador Pokémon" sub="Ministerio de Desregulación y Pokémon" volver="/cartera">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ textAlign: "center", padding: "26px 20px" }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 14, alignItems: "center" }}>
          <img src="/app/mdp.svg" alt="" width={64} height={64} /><img src="/app/entrenador.png" alt="" width={54} height={54} />
        </div>
        <h2 style={{ margin: "12px 0 6px", fontSize: 21 }}>Hazte Entrenador Pokémon</h2>
        <p style={{ margin: 0, color: "var(--tinta-2)", lineHeight: 1.5, fontSize: 14.5 }}>Examen de {e.preguntas} preguntas: 4 sencillas y 1 muy difícil. Apruebas con {e.aprobar} aciertos y puedes repetirlo al momento. La tarjeta es gratis y no caduca.</p>
        {estado.datos?.ultimoExamen && !estado.datos.ultimoExamen.aprobado && <p className="ap-aviso" style={{ justifyContent: "center", margin: "14px 0 0" }}>Último intento: {estado.datos.ultimoExamen.aciertos} de {e.preguntas}</p>}
        <button className="ap-btn" style={{ width: "100%", marginTop: 18 }} onClick={() => void empezar()} disabled={ocupado || !yo.dpi}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <GraduationCap size={19} />}Empezar el examen</button>
        {!yo.dpi && <p className="ap-sub" style={{ fontSize: 13 }}>Necesitas un DPI para examinarte.</p>}
      </motion.div>
    </Pantalla>
  );
}
