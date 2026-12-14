import { useEffect, useState } from "react";
import { Moon, EyeOff, Accessibility, Bell, Trash2, LogOut, Info, Palette, Camera, Check } from "lucide-react";
import { type Yo, useAjustes, borrarDatosLocales } from "../datos";
import { Pantalla, Fila, Interruptor, Segmentado, Instalar, Avatar, avisar } from "../componentes";
import { PALETAS, PIELES, ESTILOS_BANCO, type Color, useFotos, avatarDe } from "../fase3";
import { EditarFoto } from "../fase3ui";
import { useInstalacion, estadoPush, activarPush, desactivarPush, borrarDatosSinConexion, type EstadoPush } from "../../pwa";

const TEXTO_PUSH: Record<EstadoPush, string> = {
  activo: "Activadas", inactivo: "Desactivadas", bloqueado: "Bloqueadas en el sistema", "no-soportado": "No disponibles aquí",
  "requiere-instalar": "Instala la app primero", "sin-servidor": "No disponibles",
};

export default function Ajustes({ yo }: { yo: Yo }) {
  const [a, cambiar] = useAjustes();
  const { estado } = useInstalacion();
  const [push, setPush] = useState<EstadoPush | null>(null);
  const fotos = useFotos();
  const [foto, setFoto] = useState(false);
  useEffect(() => { void estadoPush().then(setPush).catch(() => setPush("no-soportado")); }, []);

  async function alternarPush() {
    try { setPush(push === "activo" ? await desactivarPush() : await activarPush()); }
    catch (e) { avisar((e as Error).message); }
  }
  function borrar() {
    borrarDatosLocales(); borrarDatosSinConexion();
    try { localStorage.removeItem("estado-cartera-v1"); } catch { /* nada */ }
    avisar("Datos del dispositivo borrados");
  }
  function salir() {
    borrarDatosLocales(); borrarDatosSinConexion();
    location.href = "/auth/logout?volver=/app/";
  }

  return (
    <Pantalla titulo="Ajustes" volver="/mas">
      <div className="ap-seccion">Apariencia</div>
      <div className="g ap-tarjeta" style={{ display: "grid", gap: 10 }}>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 550 }}><Moon size={18} />Tema</span>
        <Segmentado id="tema" valor={a.tema} cambiar={tema => cambiar({ tema })} opciones={[{ v: "sistema", t: "Automático" }, { v: "claro", t: "Claro" }, { v: "oscuro", t: "Oscuro" }]} />
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 550, marginTop: 6 }}><Palette size={18} />Color · {PALETAS[a.color]?.nombre}</span>
        <div role="radiogroup" aria-label="Color de la app" style={{ display: "grid", gridTemplateColumns: "repeat(6,minmax(0,1fr))", gap: 8, padding: "2px 2px 4px", justifyItems: "center" }}>
          {(Object.keys(PALETAS) as Color[]).map(c => <button key={c} role="radio" aria-checked={a.color === c} aria-label={PALETAS[c].nombre} className="ap-muestra"
            onClick={() => cambiar({ color: c })} style={{ background: `linear-gradient(135deg,${PALETAS[c].claro["--acento"]},${PALETAS[c].claro["--acento-2"]})` }} />)}
        </div>
      </div>
      <div className="g ap-lista" style={{ marginTop: 12 }}>
        <Fila icono={<Camera size={18} />} color="#ff9500" titulo="Foto" sub={fotos.datos?.perfil ? "Usas una foto subida en Aiяǝ" : "Usas tu foto de Discord"} onClick={() => setFoto(true)}
          derecha={<Avatar id={yo.id} avatar={avatarDe(yo, fotos.datos, "perfil", 128)} tam={30} />} />
      </div>

      <div className="ap-seccion">Aspecto del banco</div>
      <div className="g ap-lista">
        {ESTILOS_BANCO.map(e => <Fila key={e.v} icono={<img src={PIELES[e.v].logo} alt="" width={30} height={30} style={{ borderRadius: 8, background: PIELES[e.v].fondoLogo }} />} color="transparent" titulo={e.t}
          sub={e.listo ? PIELES[e.v].lema : "Muy pronto"} onClick={e.listo ? () => cambiar({ estiloBanco: e.v }) : undefined}
          derecha={a.estiloBanco === e.v ? <Check size={18} style={{ color: "var(--acento-txt)" }} /> : undefined} flecha={false} />)}
      </div>
      <EditarFoto abierta={foto} cerrar={() => setFoto(false)} fotos={fotos.datos} cambiada={fotos.recargar} />

      <div className="ap-seccion">Privacidad y accesibilidad</div>
      <div className="g ap-lista">
        <Fila icono={<EyeOff size={18} />} color="#5856d6" titulo="Ocultar saldos" sub="Difumina el dinero hasta que lo toques" derecha={<Interruptor etiqueta="Ocultar saldos" valor={a.ocultarSaldos} cambiar={v => cambiar({ ocultarSaldos: v })} />} flecha={false} />
        <Fila icono={<Accessibility size={18} />} color="#007aff" titulo="Reducir movimiento" derecha={<Interruptor etiqueta="Reducir movimiento" valor={a.menosMovimiento} cambiar={v => cambiar({ menosMovimiento: v })} />} flecha={false} />
      </div>

      <div className="ap-seccion">Notificaciones</div>
      <div className="g ap-lista">
        <Fila icono={<Bell size={18} />} color="#ff3b30" titulo="Avisos en este dispositivo" sub={push ? TEXTO_PUSH[push] : "…"}
          derecha={push === "activo" || push === "inactivo" ? <Interruptor etiqueta="Notificaciones" valor={push === "activo"} cambiar={() => void alternarPush()} /> : undefined} flecha={false} />
      </div>

      {estado !== "instalada" && <>
        <div className="ap-seccion">Instalar</div>
        <div className="g ap-tarjeta" style={{ fontSize: 14.5, lineHeight: 1.5 }}>
          <Instalar margen={0} />
          <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--tinta-3)" }}>Instalada, se abre a pantalla completa y funciona sin conexión.</p>
        </div>
      </>}

      <div className="ap-seccion">Cuenta</div>
      <div className="g ap-lista">
        <Fila titulo="Sesión iniciada" derecha={`@${yo.username}`} flecha={false} />
        <Fila icono={<Trash2 size={18} />} color="#8e8e93" titulo="Borrar datos del dispositivo" sub="DPI y tarjetas guardadas para usar sin conexión" onClick={borrar} flecha={false} />
        <Fila icono={<LogOut size={18} />} color="#ff3b30" titulo={<span style={{ color: "var(--mal)" }}>Cerrar sesión</span>} onClick={salir} flecha={false} />
      </div>

      <div style={{ textAlign: "center", color: "var(--tinta-3)", fontSize: 12.5, lineHeight: 1.6, marginTop: 26 }}>
        <Info size={15} style={{ verticalAlign: "-3px" }} /> Aiяǝ 1.1<br />
        Estado Paniense · comunidad de Discord.<br />Los documentos de esta app no tienen validez fuera de ella.
      </div>
    </Pantalla>
  );
}
