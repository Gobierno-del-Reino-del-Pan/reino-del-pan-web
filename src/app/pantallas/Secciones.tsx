/** Aiяǝ · fase V (d): secciones que antes abrían la web (Roles, Familia y Nivel). */
import { useMemo, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Trophy, MessageSquare, Crown, FileText, Search, TrainFront, RefreshCw, Loader2, Newspaper } from "lucide-react";
import { useLocation } from "wouter";
import { type Yo, type Rol, api, useDatos, useProgreso, useTarjeta, num, fecha, refrescar } from "../datos";
import { ULTIMO_BOLETIN_ID, DECRETOS_RECIENTES, pdfBoletin } from "../../lib/borp";
import { Pantalla, Fila, Avatar, Segmentado, Qr, avisar, muelle } from "../componentes";
import { HojaCivil } from "./RegistroCivil";

// ── Roles ───────────────────────────────────────────────────────────────────
const CATEGORIAS: Record<string, string> = {
  equipos: "🏟️ Equipos", especiales: "✨ Roles especiales", profesiones: "💼 Profesiones", regiones: "🗺️ Regiones",
  estado_ciudadano: "🪪 Estado ciudadano", servicios: "🛎️ Servicios", mafia: "🕶️ Familias", otros: "🏅 Otros roles",
};
const ORDEN = Object.keys(CATEGORIAS);

function IconoRol({ r }: { r: Rol }) {
  const [mal, setMal] = useState(false);
  useEffect(() => setMal(false), [r.emoji, r.imagen]);
  const discord = r.emoji?.match(/^<a?:\w+:(\d+)>$/);
  const url = mal ? null : discord ? `https://cdn.discordapp.com/emojis/${discord[1]}.png` : r.imagen && /^https:\/\//.test(r.imagen) ? r.imagen : null;
  if (url) return <img src={url} alt="" loading="lazy" onError={() => setMal(true)} style={{ width: 22, height: 22, objectFit: "contain" }} />;
  return <span aria-hidden style={{ fontSize: 18 }}>{r.emoji && !discord ? r.emoji : r.categoria === "equipos" ? "⚽" : r.categoria === "especiales" ? "✨" : "🎖️"}</span>;
}

export function Roles({ yo }: { yo: Yo }) {
  const grupos = useMemo(() => {
    const g: Record<string, Rol[]> = {};
    for (const r of yo.roles) (g[r.categoria && CATEGORIAS[r.categoria] ? r.categoria : "otros"] ??= []).push(r);
    return Object.entries(g).sort(([a], [b]) => ORDEN.indexOf(a) - ORDEN.indexOf(b));
  }, [yo.roles]);
  return (
    <Pantalla titulo="Roles" sub={`${yo.roles.length} distintivos del Estado`} volver="/mas">
      {!yo.roles.length ? <div className="g ap-vacio">Todavía no tienes roles registrados.</div> : grupos.map(([cat, lista], k) =>
        <motion.div key={cat} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...muelle, delay: k * .04 }}>
          <div className="ap-seccion">{CATEGORIAS[cat]}</div>
          <div className="g ap-lista">{lista.map(r => <Fila key={r.discord_role_id} icono={<IconoRol r={r} />} color="var(--vidrio-fuerte)" titulo={r.nombre} flecha={false} />)}</div>
        </motion.div>)}
      <p className="ap-sub" style={{ fontSize: 12.5 }}>Son los mismos roles que tienes en el Discord del Estado.</p>
    </Pantalla>
  );
}

// ── Familia ─────────────────────────────────────────────────────────────────
export function Familia() {
  const [, ir] = useLocation();
  return <Pantalla titulo="Familia" sub="Registro Civil del Estado" volver="/mas"><HojaCivil ir={ir} /></Pantalla>;
}

// ── Nivel y clasificación ───────────────────────────────────────────────────
type Puesto = { posicion: number; id: string; username: string; level: number; xp: number; xp_siguiente: number; total_xp: number; messages: number; avatar: string };
type Clasif = { temporada: { numero: number; nombre: string }; rankingCompleto: Puesto[] };

function Anillo({ pct, nivel }: { pct: number; nivel: number }) {
  const r = 54, c = 2 * Math.PI * r;
  return <svg viewBox="0 0 128 128" width="138" height="138" role="img" aria-label={`Nivel ${nivel}, ${Math.round(pct)} %`}>
    <circle cx="64" cy="64" r={r} fill="none" stroke="var(--vidrio-fuerte)" strokeWidth="11" />
    <motion.circle cx="64" cy="64" r={r} fill="none" stroke="url(#ap-nivel)" strokeWidth="11" strokeLinecap="round" transform="rotate(-90 64 64)"
      strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(100, pct) / 100) }} transition={{ duration: 1.1, ease: "easeOut" }} />
    <defs><linearGradient id="ap-nivel" x1="0" x2="1"><stop offset="0" stopColor="#ffcc00" /><stop offset="1" stopColor="#ff9500" /></linearGradient></defs>
    <text x="64" y="60" textAnchor="middle" fontSize="38" fontWeight="800" fill="currentColor">{nivel}</text>
    <text x="64" y="83" textAnchor="middle" fontSize="12" fill="currentColor" opacity=".6">NIVEL</text>
  </svg>;
}

export function Nivel({ yo }: { yo: Yo }) {
  const p = useProgreso().datos;
  const c = useDatos<Clasif>("/api/leaderboard");
  const [vista, setVista] = useState<"top" | "cerca">("top");
  const lista = c.datos?.rankingCompleto ?? [];
  const yoPuesto = lista.find(u => u.id === yo.id);
  const mostrar = vista === "top" ? lista.slice(0, 25)
    : yoPuesto ? lista.slice(Math.max(0, yoPuesto.posicion - 6), yoPuesto.posicion + 5) : [];
  return (
    <Pantalla titulo="Nivel" sub={c.datos?.temporada.nombre ?? "Clasificación"} volver="/mas">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 18px" }}>
        <Anillo pct={p?.percent ?? 0} nivel={p?.level ?? yo.level ?? 0} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, color: "var(--tinta-2)", fontWeight: 600 }}>Puesto</div>
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-.02em" }}>{yoPuesto ? `#${yoPuesto.posicion}` : "—"}</div>
          <div style={{ fontSize: 13.5, color: "var(--tinta-2)", marginTop: 4 }}>{p ? <>{num(p.xp)} / {num(p.target)} XP<br />Faltan {num(p.remaining)} XP para el {p.level + 1}</> : "Cargando…"}</div>
          {yoPuesto && <div style={{ fontSize: 12.5, color: "var(--tinta-3)", marginTop: 4, display: "flex", gap: 5, alignItems: "center" }}><MessageSquare size={13} />{num(yoPuesto.messages)} mensajes</div>}
        </div>
      </motion.div>
      <div style={{ margin: "16px 0 12px" }}><Segmentado id="nivel" valor={vista} cambiar={setVista} opciones={[{ v: "top", t: "Los mejores" }, { v: "cerca", t: "Cerca de ti" }]} /></div>
      {!c.datos ? <div className="g ap-vacio">{c.error || "Cargando…"}</div> : !mostrar.length ? <div className="g ap-vacio">{vista === "cerca" ? "Aún no apareces en la clasificación." : "Nadie ha sumado XP esta temporada."}</div> :
        <div className="g ap-lista">{mostrar.map(u => <Fila key={u.id}
          icono={<span style={{ position: "relative" }}><Avatar id={u.id} avatar={u.avatar} tam={34} />{u.posicion <= 3 && <Crown size={14} style={{ position: "absolute", top: -7, right: -5, color: ["#ffcc00", "#c0c0c0", "#cd7f32"][u.posicion - 1] }} fill="currentColor" />}</span>}
          color="transparent" titulo={<>{u.posicion}. {u.id === yo.id ? <b>Tú</b> : `@${u.username}`}</>} sub={`${num(u.total_xp)} XP`}
          derecha={<span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}><Trophy size={14} />{u.level}</span>} flecha={false} />)}</div>}
    </Pantalla>
  );
}

// ── BORP ────────────────────────────────────────────────────────────────────
export function Borp() {
  const [n, setN] = useState("");
  const boletines = Array.from({ length: ULTIMO_BOLETIN_ID }, (_, i) => ULTIMO_BOLETIN_ID - i);
  const abrir = (x: number) => window.open(pdfBoletin(x), "_blank", "noopener");
  return (
    <Pantalla titulo="BORP" sub="Boletín Oficial del Estado Paniense" volver="/mas">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ padding: "16px" }}>
        <img src="/borp/borp.jpg" alt="BORP" style={{ height: 40, maxWidth: "100%", borderRadius: 8, background: "#fff", padding: 5, objectFit: "contain" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>Último boletín: n.º {ULTIMO_BOLETIN_ID}</div>
            <div className="ap-sub" style={{ margin: 0, fontSize: 13 }}>Diario oficial del Estado</div>
          </div>
          <button className="ap-btn" style={{ padding: "9px 14px", width: "auto", flex: "none" }} onClick={() => abrir(ULTIMO_BOLETIN_ID)}><FileText size={16} />Leer</button>
        </div>
      </motion.div>

      <form onSubmit={e => { e.preventDefault(); const x = Number(n); if (Number.isInteger(x) && x >= 1 && x <= ULTIMO_BOLETIN_ID) abrir(x); else avisar(`Hay boletines del 1 al ${ULTIMO_BOLETIN_ID}.`); }}
        style={{ display: "flex", gap: 8, margin: "14px 0 4px" }}>
        <div style={{ position: "relative", flex: 1 }}><Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
          <input className="ap-input" style={{ paddingLeft: 40 }} inputMode="numeric" value={n} onChange={e => setN(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Número de boletín" aria-label="Número de boletín" /></div>
        <button className="ap-btn" type="submit" disabled={!n} style={{ width: "auto", flex: "none", padding: "0 18px" }}>Abrir</button>
      </form>

      <div className="ap-seccion">Disposiciones recientes</div>
      <div className="g ap-lista">{DECRETOS_RECIENTES.map(d => <Fila key={d.id} icono={<Newspaper size={17} />} color="#8e8e93" titulo={d.titulo} sub={`${d.organo} · ${d.fecha}`} flecha={false} />)}</div>

      <div className="ap-seccion">Boletines</div>
      <div className="g ap-lista">{boletines.map(x => <Fila key={x} icono={<FileText size={17} />} color="#5856d6" titulo={`BORP n.º ${x}`} sub={x === ULTIMO_BOLETIN_ID ? "El más reciente" : undefined} href={pdfBoletin(x)} externo />)}</div>
    </Pantalla>
  );
}

// ── Consorcio de Transportes ────────────────────────────────────────────────
export function Consorcio() {
  const d = useTarjeta();
  const t = d.datos;
  const [ocupado, setOcupado] = useState(false);
  const vigente = !!t && t.activa && (!t.caduca_at || new Date(t.caduca_at) > new Date());
  async function hacer(ruta: "solicitar" | "renovar") {
    setOcupado(true);
    try {
      await api(`/api/transporte/tarjeta/${ruta}`, { method: "POST", body: "{}" });
      navigator.vibrate?.(20);
      avisar(ruta === "solicitar" ? "Tarjeta de transporte emitida" : "Tarjeta renovada 1 año");
      refrescar("/api/transporte/tarjeta");
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  const qr = t ? `${location.origin}/api/transporte/verificar/${encodeURIComponent(t.numero_tarjeta)}` : null;
  return (
    <Pantalla titulo="Consorcio" sub="Consorcio de Transportes" volver="/mas">
      {d.cargando && !t ? <div className="g ap-vacio">Cargando…</div> : t ? <>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle}
          style={{ position: "relative", overflow: "hidden", borderRadius: 22, padding: 18, color: "#fff", aspectRatio: "1.586", display: "flex", flexDirection: "column", justifyContent: "space-between",
            background: "linear-gradient(135deg,#0d5c63,#118a7e 55%,#3cc29b)", boxShadow: "0 16px 36px rgba(13,92,99,.35), inset 0 1px 0 rgba(255,255,255,.35)" }}>
          <img src="/CONSORCIO/consorcio-128.png" alt="" style={{ position: "absolute", right: -18, bottom: -22, width: 150, opacity: .14 }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 650 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}><TrainFront size={20} />Consorcio de Transportes</span>
            <span style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 99, background: vigente ? "rgba(255,255,255,.22)" : "rgba(255,60,80,.5)" }}>{vigente ? "Activa" : "No válida"}</span>
          </div>
          <div><div style={{ fontSize: 19, fontWeight: 700 }}>{t.nombre} {t.apellidos}</div><div className="ap-mono" style={{ fontSize: 15, opacity: .9, marginTop: 4 }}>{t.numero_tarjeta}</div></div>
          <div style={{ fontSize: 12.5, opacity: .92 }}>Caduca {fecha(t.caduca_at)}</div>
        </motion.div>
        <div className="g ap-tarjeta" style={{ display: "grid", placeItems: "center", marginTop: 14, padding: 16 }}>
          <Qr texto={qr} tam={200} apagado={!vigente} />
          <p className="ap-sub" style={{ fontSize: 13, textAlign: "center", margin: "10px 0 0" }}>Enséñalo al revisor para validar tu tarjeta.</p>
        </div>
        <div className="g ap-lista" style={{ marginTop: 14 }}>
          {t.region && <Fila titulo="Región" derecha={t.region} flecha={false} />}
          {t.emitida_at && <Fila titulo="Emitida" derecha={fecha(t.emitida_at)} flecha={false} />}
          <Fila titulo="Válida hasta" derecha={fecha(t.caduca_at)} flecha={false} />
        </div>
        <button className="ap-btn" style={{ width: "100%", marginTop: 16 }} disabled={ocupado} onClick={() => void hacer("renovar")}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <RefreshCw size={18} />}Renovar 1 año</button>
      </> : <>
        <div className="g ap-tarjeta" style={{ textAlign: "center", padding: "26px 20px" }}>
          <TrainFront size={46} style={{ color: "var(--acento-txt)" }} />
          <h2 style={{ margin: "10px 0 6px", fontSize: 21 }}>Tarjeta de transporte</h2>
          <p style={{ margin: 0, color: "var(--tinta-2)", lineHeight: 1.5, fontSize: 14.5 }}>Gratis con tu DPI. Válida 1 año y se renueva al momento.</p>
        </div>
        <button className="ap-btn" style={{ width: "100%", marginTop: 16 }} disabled={ocupado} onClick={() => void hacer("solicitar")}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <TrainFront size={18} />}Solicitar mi tarjeta</button>
      </>}
    </Pantalla>
  );
}
