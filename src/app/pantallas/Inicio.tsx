import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Bell, Eye, EyeOff, Copy, Vote, ShieldCheck, ShieldAlert, Gavel, ChevronRight, Sparkles, Trophy, Coins, CreditCard, QrCode, FileText, Send } from "lucide-react";
import { type Yo, useResumen, useProgreso, useEconomia, usePerfil, useAjustes, num, pb, ocultarDpi, sinPrefijo, saludo, vigente, fecha } from "../datos";
import { Avatar, Pokemon, Pantalla, avisar, muelle } from "../componentes";
import { useFotos, avatarDe } from "../fase3";
import { TarjetaFirma, HojaFirma } from "../fase5ui";

const entrar = (i: number) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { ...muelle, delay: .03 * i } });

export default function Inicio({ yo, abrirBuscar }: { yo: Yo; abrirBuscar: () => void }) {
  const miFoto = avatarDe(yo, useFotos().datos, "perfil", 256);
  const [, ir] = useLocation();
  const resumen = useResumen();
  const progreso = useProgreso();
  const economia = useEconomia();
  const perfil = usePerfil();
  const [{ ocultarSaldos }, cambiar] = useAjustes();
  const [verDpi, setVerDpi] = useState(false);
  const [firmar, setFirmar] = useState(false);

  const r = resumen.datos;
  const p = progreso.datos;
  const e = economia.datos;
  const dpi = yo.dpi;
  const total = (e?.economy?.cash ?? 0) + (e?.economy?.bank ?? 0);
  const nombre = dpi?.nombre || yo.username;
  const pendientes = r?.votaciones.filter(v => !v.votado).length ?? 0;
  const destacados = yo.roles.filter(x => x.categoria === "equipos" || x.categoria === "especiales").slice(0, 6);

  const campana = (
    <button className="ap-boton-redondo g" style={{ position: "relative" }} onClick={() => ir("/notificaciones")} aria-label={`Notificaciones${r?.noLeidas ? `, ${r.noLeidas} sin leer` : ""}`}>
      <Bell size={20} />
      {!!r?.noLeidas && <span className="ap-insignia">{r.noLeidas > 99 ? "99+" : r.noLeidas}</span>}
    </button>
  );

  return (
    <Pantalla titulo="Inicio" derecha={campana} izquierda={<Avatar id={yo.id} avatar={miFoto} tam={36} />}
      sub={`${saludo()}, ${nombre}`}>
      <div className="ap-stack">
        {/* Identidad */}
        <motion.section {...entrar(0)} className="g ap-tarjeta" style={{ overflow: "hidden" }}>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar id={yo.id} avatar={miFoto} tam={62} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 20, fontWeight: 720, letterSpacing: "-.01em", lineHeight: 1.2 }}>{dpi ? `${dpi.nombre} ${dpi.apellidos}` : yo.username}</div>
              <div style={{ color: "var(--tinta-2)", fontSize: 14, marginTop: 2 }}>@{yo.username}{dpi?.region ? ` · ${dpi.region}` : ""}</div>
              <div style={{ display: "flex", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                {yo.verificado
                  ? <span className="ap-chip" style={{ padding: "4px 9px", fontSize: 12, background: "color-mix(in srgb,var(--ok) 14%,transparent)", color: "var(--ok)" }}><ShieldCheck size={13} />Ciudadanía verificada</span>
                  : <span className="ap-chip" style={{ padding: "4px 9px", fontSize: 12, background: "color-mix(in srgb,var(--aviso) 14%,transparent)", color: "var(--aviso)" }}><ShieldAlert size={13} />Sin verificar</span>}
              </div>
            </div>
          </div>
          {destacados.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
            {destacados.map(x => <span key={x.id} className="ap-chip" style={{ background: "rgba(127,127,127,.12)", fontWeight: 550, padding: "5px 10px" }}>
              {x.imagen ? <img src={x.imagen} alt="" width={16} height={16} /> : x.emoji ? <span>{x.emoji}</span> : null}{x.nombre}</span>)}
          </div>}
        </motion.section>

        <TarjetaFirma yo={yo} abrir={() => setFirmar(true)} />
        <HojaFirma abierta={firmar} cerrar={() => setFirmar(false)} />

        {/* DPI mini */}
        {dpi ? (
          <motion.section {...entrar(1)} onClick={() => ir("/dpi")} role="button" tabIndex={0}
            style={{ borderRadius: 22, padding: 18, color: "#fff", cursor: "pointer", position: "relative", overflow: "hidden",
              background: "linear-gradient(135deg,#5b2a86 0%,#8e4fb3 50%,#c45f97 100%)", boxShadow: "0 14px 34px rgba(91,42,134,.35), inset 0 1px 0 rgba(255,255,255,.35)" }}
            whileTap={{ scale: .98 }}>
            <img src="/logo.png" alt="" className="ap-escudo-blanco" style={{ position: "absolute", right: -26, bottom: -36, width: 150, opacity: .13 }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, fontWeight: 600, opacity: .9 }}>
              <span style={{ display: "flex", gap: 7, alignItems: "center" }}><img src="/logo.png" alt="" className="ap-escudo-blanco" width={22} height={22} />Documento Paniense de Identidad</span>
              <ChevronRight size={18} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18 }}>
              <span className="ap-mono" style={{ fontSize: 21, fontWeight: 700 }}>{verDpi ? sinPrefijo(dpi.dpi_number) : ocultarDpi(dpi.dpi_number)}</span>
              <button aria-label={verDpi ? "Ocultar número" : "Ver número"} onClick={ev => { ev.stopPropagation(); setVerDpi(v => !v); }}
                style={{ width: 32, height: 32, borderRadius: 16, display: "grid", placeItems: "center", background: "rgba(255,255,255,.18)" }}>{verDpi ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              <button aria-label="Copiar número" onClick={ev => { ev.stopPropagation(); void navigator.clipboard?.writeText(sinPrefijo(dpi.dpi_number)).then(() => avisar("Número copiado")); }}
                style={{ width: 32, height: 32, borderRadius: 16, display: "grid", placeItems: "center", background: "rgba(255,255,255,.18)" }}><Copy size={15} /></button>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 12.5, opacity: .92 }}>
              <span>Válido hasta <b>{fecha(dpi.valid_until)}</b></span>
              <span style={{ fontWeight: 700, color: vigente(dpi.valid_until) ? "#c9ffd9" : "#ffd0d6" }}>{vigente(dpi.valid_until) ? "En vigor" : "Caducado"}</span>
            </div>
          </motion.section>
        ) : (
          <motion.a {...entrar(1)} className="g ap-tarjeta" href="/dpi/create" style={{ display: "block" }}>
            <strong>Aún no tienes DPI</strong>
            <p className="ap-sub" style={{ fontSize: 14 }}>Solicita la ciudadanía para tener tu documento en la app.</p>
          </motion.a>
        )}

        {/* Avisos rápidos */}
        <motion.div {...entrar(2)} className="ap-chips">
          <button className="ap-chip g" onClick={() => ir("/electa")} style={{ color: pendientes ? "var(--acento-txt)" : undefined }}>
            <Vote size={15} />{pendientes ? `${pendientes} votación${pendientes > 1 ? "es" : ""} abierta${pendientes > 1 ? "s" : ""}` : "Sin votaciones pendientes"}</button>
          {r?.dpi && <span className="ap-chip g" style={{ color: r.dpi.dias !== null && r.dpi.dias < 30 ? "var(--aviso)" : undefined }}>
            <ShieldCheck size={15} />{r.dpi.dias === null ? "DPI sin caducidad" : r.dpi.dias < 0 ? "DPI caducado" : `DPI: ${r.dpi.dias} días`}</span>}
          {r && <span className="ap-chip g" style={{ color: r.sanciones.ultimoAno ? "var(--mal)" : undefined }}>
            <Gavel size={15} />{r.sanciones.total ? `${r.sanciones.total} sanción${r.sanciones.total > 1 ? "es" : ""}` : "Sin sanciones"}</span>}
        </motion.div>

        {/* Mosaico */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12 }}>
          <motion.a {...entrar(3)} href="/app/nivel" onClick={e => { e.preventDefault(); ir("/nivel"); }} className="g ap-tarjeta" style={{ gridColumn: "1 / -1" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ color: "var(--tinta-2)", fontSize: 13, fontWeight: 600, display: "flex", gap: 6, alignItems: "center" }}><Trophy size={15} />Nivel</span>
              <span style={{ fontSize: 12.5, color: "var(--tinta-2)" }}>{p ? `${num(p.remaining)} XP para el ${p.level + 1}` : ""}</span>
            </div>
            <div style={{ fontSize: 34, fontWeight: 760, letterSpacing: "-.02em", margin: "2px 0 10px" }}>{p?.level ?? yo.level ?? 0}</div>
            <div style={{ height: 8, borderRadius: 4, background: "rgba(127,127,127,.18)", overflow: "hidden" }}>
              <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, p?.percent ?? 0)}%` }} transition={{ duration: .9, ease: [.22, 1, .36, 1], delay: .15 }}
                style={{ height: "100%", borderRadius: 4, background: "linear-gradient(90deg,var(--acento),var(--acento-2))" }} />
            </div>
            <div style={{ fontSize: 12.5, color: "var(--tinta-2)", marginTop: 6 }}>{p ? `${num(p.xp)} / ${num(p.target)} XP · ${num(p.total_xp)} en total` : "Cargando…"}</div>
          </motion.a>

          <motion.div {...entrar(4)} className="g ap-tarjeta">
            <span style={{ color: "var(--tinta-2)", fontSize: 13, fontWeight: 600, display: "flex", gap: 6, alignItems: "center" }}><Sparkles size={15} />Puntos base</span>
            <div style={{ fontSize: 26, fontWeight: 740, marginTop: 6 }}>{e ? num(pb(e.puntos_elo)) : "—"}</div>
            <div style={{ fontSize: 12, color: "var(--tinta-3)" }}>PB</div>
          </motion.div>

          <motion.div {...entrar(5)} className="g ap-tarjeta" onClick={() => cambiar({ ocultarSaldos: !ocultarSaldos })} role="button" tabIndex={0} aria-label="Mostrar u ocultar saldo">
            <span style={{ color: "var(--tinta-2)", fontSize: 13, fontWeight: 600, display: "flex", gap: 6, alignItems: "center" }}><Coins size={15} />Dinero total {ocultarSaldos ? <EyeOff size={13} /> : <Eye size={13} />}</span>
            <div className={ocultarSaldos ? "ap-oculto" : ""} style={{ fontSize: 26, fontWeight: 740, marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e?.economy ? <>{num(total)} Ᵽ</> : "—"}</div>
            <div style={{ fontSize: 12, color: "var(--tinta-3)" }}>Panedas · efectivo + banco</div>
          </motion.div>

          {perfil.datos?.pokemon_favorito && <motion.div {...entrar(6)} className="g ap-tarjeta" style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 14 }}>
            <Pokemon nombre={perfil.datos.pokemon_favorito} tam={78} />
            <div><span style={{ color: "var(--tinta-2)", fontSize: 13, fontWeight: 600 }}>Tu compañero</span>
              <div style={{ fontSize: 20, fontWeight: 720, textTransform: "capitalize" }}>{perfil.datos.pokemon_favorito}</div></div>
          </motion.div>}
        </div>

        {/* Accesos rápidos */}
        <motion.div {...entrar(7)}>
          <div className="ap-seccion">Accesos rápidos</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 10 }}>
            {[
              { t: "Mostrar DPI", I: QrCode, f: () => ir("/dpi") },
              { t: "Transporte", I: CreditCard, f: () => ir("/cartera") },
              { t: "Trámites", I: FileText, f: () => ir("/tramites") },
              { t: "BuckMe", I: null, f: () => ir("/banco") },
            ].map(({ t, I, f }) => (
              <motion.button key={t} whileTap={{ scale: .9 }} onClick={f} style={{ display: "grid", justifyItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}>
                {I ? <span className="g" style={{ width: 58, height: 58, borderRadius: 18, display: "grid", placeItems: "center", color: "var(--acento-txt)" }}><I size={24} strokeWidth={1.8} /></span>
                  : <span style={{ width: 58, height: 58, display: "grid", placeItems: "center" }}><img src="/app/buckme.png" alt="" height={34} style={{ width: "auto" }} /></span>}{t}
              </motion.button>
            ))}
          </div>
        </motion.div>

        <button className="ap-btn ap-btn-2" style={{ marginTop: 8 }} onClick={abrirBuscar}>Buscar en Aiяǝ</button>
      </div>
    </Pantalla>
  );
}
