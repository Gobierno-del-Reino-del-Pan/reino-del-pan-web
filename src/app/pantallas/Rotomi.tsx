import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Search, Sparkles, ArrowLeftRight, Loader2, Copy, GraduationCap, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useLocation } from "wouter";
import { api, useDatos, refrescar, fecha } from "../datos";
import { Pantalla, Fila, Hoja, Avatar, avisar, muelle } from "../componentes";
import { useEntrenador } from "../fase5";

const URL = "/api/citizen/pokemon";
type Captura = { id: number | null; pokemon_id: number; pokemon_name: string; level: number; is_shiny: boolean; ball_used: string; created_at: string | null };
type Persona = { id: string; usuario: string | null; nombre: string | null; avatar?: string | null };
const POR_CAJA = 30;
const arte = (id: number, shiny: boolean) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? "shiny/" : ""}${id}.png`;
const sprite = (id: number, shiny: boolean) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${shiny ? "shiny/" : ""}${id}.png`;
const BALLS: Record<string, string> = { pokeball: "Poké Ball", superball: "Super Ball", ultraball: "Ultra Ball", masterball: "Master Ball", greatball: "Super Ball" };
const nombreBall = (b: string) => BALLS[b.toLowerCase().replace(/[\s_-]/g, "")] ?? b;

function Arte({ c, grande = false }: { c: Captura; grande?: boolean }) {
  const [mal, setMal] = useState(false);
  useEffect(() => setMal(false), [c.pokemon_id, c.is_shiny]);
  if (mal) return <span aria-hidden style={{ fontSize: grande ? 64 : 34 }}>❔</span>;
  return <img src={grande ? arte(c.pokemon_id, c.is_shiny) : sprite(c.pokemon_id, c.is_shiny)} alt="" loading="lazy" onError={() => setMal(true)}
    style={{ width: grande ? 190 : "100%", aspectRatio: "1", objectFit: "contain", imageRendering: grande ? "auto" : "pixelated" }} />;
}

/** Tarjeta de Rotomi: tu número de entrenador y el resumen del PC. */
function Cabecera({ capturas }: { capturas: Captura[] }) {
  const [, ir] = useLocation();
  const e = useEntrenador();
  const t = e.datos?.tarjeta;
  const shiny = capturas.filter(c => c.is_shiny).length;
  const especies = new Set(capturas.map(c => c.pokemon_id)).size;
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={muelle} style={{ position: "relative", overflow: "hidden", borderRadius: 24, padding: "18px 18px 16px", color: "#fff",
      background: "radial-gradient(circle at 85% 20%,rgba(255,140,60,.55),transparent 55%),linear-gradient(140deg,#7a1fa2 0%,#c2185b 60%,#ff7043 130%)", boxShadow: "0 16px 36px rgba(122,31,162,.35)" }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <img src="/rotomi.png" alt="" style={{ width: 58, height: 58, objectFit: "contain", filter: "drop-shadow(0 4px 10px rgba(0,0,0,.25))" }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, opacity: .85, letterSpacing: ".04em", textTransform: "uppercase" }}>Rotomi · PC Pokémon</div>
          {t ? <button onClick={() => { void navigator.clipboard?.writeText(t.numero); avisar("Número de entrenador copiado"); }}
            style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, marginTop: 2 }} aria-label={`Número de entrenador ${t.numero}, copiar`}>
            <span style={{ fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace", fontWeight: 800, fontSize: 20, letterSpacing: 1, color: "#F5FB1A" }}>{t.numero}</span><Copy size={14} style={{ opacity: .8 }} />
          </button> : <div style={{ fontWeight: 700, fontSize: 17, marginTop: 2 }}>Aún no eres Entrenador</div>}
          <div style={{ fontSize: 12.5, opacity: .85 }}>{t ? "Número de entrenador" : "Haz el examen para tener tu número"}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        {[[`${capturas.length}`, "Pokémon"], [`${especies}`, "especies"], [`${shiny}`, "shiny"]].map(([n, t]) =>
          <span key={t} style={{ background: "rgba(255,255,255,.18)", borderRadius: 99, padding: "5px 11px", fontSize: 13, fontWeight: 600 }}><b>{n}</b> {t}</span>)}
        {!t && <button onClick={() => ir("/entrenador")} style={{ all: "unset", cursor: "pointer", background: "#F5FB1A", color: "#111", borderRadius: 99, padding: "5px 11px", fontSize: 13, fontWeight: 700, display: "inline-flex", gap: 5, alignItems: "center" }}><GraduationCap size={14} />Hacer el examen</button>}
      </div>
    </motion.div>
  );
}

export default function Rotomi() {
  const d = useDatos<{ captures: Captura[]; canTransfer: boolean }>(URL);
  const [q, setQ] = useState("");
  const [soloShiny, setSoloShiny] = useState(false);
  const [caja, setCaja] = useState(0);
  const [ver, setVer] = useState<Captura | null>(null);
  const [enviar, setEnviar] = useState<Captura | null>(null);
  const capturas = d.datos?.captures ?? [];

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^#/, "");
    return capturas.filter(c => (!soloShiny || c.is_shiny) && (!t || c.pokemon_name.toLowerCase().includes(t) || String(c.pokemon_id) === t));
  }, [capturas, q, soloShiny]);
  const cajas = Math.max(1, Math.ceil(filtradas.length / POR_CAJA));
  useEffect(() => { if (caja >= cajas) setCaja(0); }, [cajas, caja]);
  const visibles = filtradas.slice(caja * POR_CAJA, caja * POR_CAJA + POR_CAJA);

  return (
    <Pantalla titulo="Rotomi" sub="Tu PC Pokémon" volver="/mas">
      <Cabecera capturas={capturas} />

      <div style={{ display: "flex", gap: 8, margin: "16px 0 12px" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
          <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => { setQ(e.target.value); setCaja(0); }} placeholder="Nombre o número" aria-label="Buscar Pokémon" />
        </div>
        <button className="g ap-chip" aria-pressed={soloShiny} onClick={() => { setSoloShiny(v => !v); setCaja(0); }}
          style={soloShiny ? { background: "#d97706", color: "#fff" } : undefined}><Sparkles size={15} />Shiny</button>
      </div>

      {!d.datos ? <div className="g ap-vacio">{d.error || "Rotomi está sincronizando tus cajas…"}</div>
        : !filtradas.length ? <div className="g ap-vacio">{capturas.length ? "Ningún Pokémon coincide." : "Tu PC está vacío. ¡Captura Pokémon con el bot para llenar las cajas!"}</div>
        : <>
          <div className="g ap-tarjeta" style={{ padding: 10, display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(88px,1fr))", gap: 8 }}>
            {visibles.map((c, i) => <motion.button key={`${c.id ?? "x"}-${c.pokemon_id}-${i}`} whileTap={{ scale: .94 }} onClick={() => setVer(c)}
              style={{ all: "unset", cursor: "pointer", borderRadius: 16, padding: "6px 4px 8px", textAlign: "center", position: "relative",
                background: c.is_shiny ? "linear-gradient(160deg,color-mix(in srgb,#f59e0b 22%,transparent),transparent)" : "var(--vidrio)", boxShadow: c.is_shiny ? "inset 0 0 0 1.5px #f59e0b" : "inset 0 0 0 1px var(--vidrio-borde)" }}
              aria-label={`${c.pokemon_name}, nivel ${c.level}${c.is_shiny ? ", shiny" : ""}`}>
              {c.is_shiny && <Sparkles size={13} style={{ position: "absolute", top: 6, right: 6, color: "#f59e0b" }} />}
              <Arte c={c} />
              <div style={{ fontSize: 12, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textTransform: "capitalize" }}>{c.pokemon_name}</div>
              <div style={{ fontSize: 11, color: "var(--tinta-2)" }}>Nv. {c.level}</div>
            </motion.button>)}
          </div>
          {cajas > 1 && <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 12 }}>
            <button className="g ap-chip" disabled={caja === 0} onClick={() => setCaja(c => c - 1)} aria-label="Caja anterior"><ChevronLeft size={17} /></button>
            <span className="ap-sub" style={{ margin: 0 }}>Caja {caja + 1} de {cajas}</span>
            <button className="g ap-chip" disabled={caja >= cajas - 1} onClick={() => setCaja(c => c + 1)} aria-label="Caja siguiente"><ChevronRight size={17} /></button>
          </div>}
        </>}

      <Hoja abierta={!!ver} cerrar={() => setVer(null)} titulo={ver ? <span style={{ textTransform: "capitalize" }}>{ver.pokemon_name}</span> : ""}>
        {ver && <>
          <div style={{ display: "grid", placeItems: "center", margin: "0 0 12px", borderRadius: 22, padding: 10,
            background: ver.is_shiny ? "radial-gradient(circle,color-mix(in srgb,#f59e0b 30%,transparent),transparent 70%)" : "radial-gradient(circle,color-mix(in srgb,var(--acento) 22%,transparent),transparent 70%)" }}>
            <Arte c={ver} grande />
          </div>
          <div className="g ap-lista">
            <Fila titulo="Pokédex" derecha={`#${ver.pokemon_id}`} flecha={false} />
            <Fila titulo="Nivel" derecha={String(ver.level)} flecha={false} />
            {ver.is_shiny && <Fila icono={<Sparkles size={17} />} color="#d97706" titulo="Shiny" derecha="Sí" flecha={false} />}
            <Fila titulo="Capturado con" derecha={nombreBall(ver.ball_used)} flecha={false} />
            {ver.created_at && <Fila titulo="Capturado" derecha={fecha(ver.created_at)} flecha={false} />}
          </div>
          <button className="ap-btn" style={{ width: "100%", marginTop: 16 }} disabled={!ver.id} onClick={() => { setEnviar(ver); setVer(null); }}><ArrowLeftRight size={18} />Transferir</button>
          {!ver.id && <p className="ap-sub" style={{ fontSize: 12.5, textAlign: "center" }}>Esta captura no se puede transferir.</p>}
        </>}
      </Hoja>

      <HojaTransferir c={enviar} cerrar={() => setEnviar(null)} />
    </Pantalla>
  );
}

function HojaTransferir({ c, cerrar }: { c: Captura | null; cerrar: () => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Persona[]>([]);
  const [elegido, setElegido] = useState<Persona | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (c) { setQ(""); setLista([]); setElegido(null); } }, [c]);
  useEffect(() => {
    if (q.trim().length < 2) { setLista([]); return; }
    const t = window.setTimeout(() => {
      api<{ personas: Persona[] }>(`/api/citizen/aire/civil/personas?q=${encodeURIComponent(q.trim())}`).then(r => setLista(r.personas)).catch(() => setLista([]));
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);
  async function transferir() {
    if (!c?.id || !elegido) return;
    setOcupado(true);
    try {
      await api("/api/citizen/pokemon/transfer", { method: "POST", body: JSON.stringify({ captureId: c.id, recipientId: elegido.id }) });
      navigator.vibrate?.([20, 40, 20]);
      avisar(`${c.pokemon_name} enviado a ${elegido.nombre || "@" + elegido.usuario}`);
      refrescar(URL); cerrar();
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  return (
    <Hoja abierta={!!c} cerrar={cerrar} titulo={c ? <span style={{ textTransform: "capitalize" }}>Transferir {c.pokemon_name}</span> : ""}>
      {c && (elegido ? <>
        <div className="g ap-lista" style={{ marginBottom: 14 }}>
          <Fila icono={<Avatar id={elegido.id} avatar={elegido.avatar} tam={32} />} color="transparent" titulo={elegido.nombre || `@${elegido.usuario}`}
            sub={elegido.usuario ? `@${elegido.usuario}` : undefined} derecha={<button className="g ap-chip" onClick={() => setElegido(null)} aria-label="Cambiar"><X size={15} /></button>} flecha={false} />
        </div>
        <p className="ap-sub" style={{ fontSize: 13.5, lineHeight: 1.5 }}>El Pokémon pasará a su PC y desaparecerá del tuyo. No se puede deshacer.</p>
        <button className="ap-btn" style={{ width: "100%" }} disabled={ocupado} onClick={() => void transferir()}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <ArrowLeftRight size={18} />}Enviar a {elegido.nombre?.split(" ")[0] || "@" + elegido.usuario}</button>
      </> : <>
        <label className="ap-campo"><span>¿A quién?</span>
          <div style={{ position: "relative" }}><Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
            <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, @usuario o DPI" autoFocus /></div></label>
        {lista.length > 0 && <div className="g ap-lista">
          {lista.map(p => <Fila key={p.id} icono={<Avatar id={p.id} avatar={p.avatar} tam={32} />} color="transparent" titulo={p.nombre || `@${p.usuario}`}
            sub={p.usuario ? `@${p.usuario}` : undefined} onClick={() => setElegido(p)} />)}
        </div>}
      </>)}
    </Hoja>
  );
}
