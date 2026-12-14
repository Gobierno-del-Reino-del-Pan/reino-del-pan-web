import { useEffect, useState } from "react";
import { Moon, EyeOff, Accessibility, Bell, Download, Trash2, LogOut, Info } from "lucide-react";
import { type Yo, useAjustes, borrarDatosLocales } from "../datos";
import { Pantalla, Fila, Interruptor, Segmentado, avisar } from "../componentes";
import { useInstalacion, estadoPush, activarPush, desactivarPush, borrarDatosSinConexion, type EstadoPush } from "../../pwa";

const TEXTO_PUSH: Record<EstadoPush, string> = {
  activo: "Activadas", inactivo: "Desactivadas", bloqueado: "Bloqueadas en el sistema", "no-soportado": "No disponibles aquí",
  "requiere-instalar": "Instala la app primero", "sin-servidor": "No disponibles",
};

export default function Ajustes({ yo }: { yo: Yo }) {
  const [a, cambiar] = useAjustes();
  const { estado, instalar } = useInstalacion();
  const [push, setPush] = useState<EstadoPush | null>(null);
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
    location.href = "/auth/logout?volver=/app";
  }

  return (
    <Pantalla titulo="Ajustes" volver="/mas">
      <div className="ap-seccion">Apariencia</div>
      <div className="g ap-tarjeta" style={{ display: "grid", gap: 10 }}>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 550 }}><Moon size={18} />Tema</span>
        <Segmentado id="tema" valor={a.tema} cambiar={tema => cambiar({ tema })} opciones={[{ v: "sistema", t: "Automático" }, { v: "claro", t: "Claro" }, { v: "oscuro", t: "Oscuro" }]} />
      </div>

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
          {estado === "disponible" ? <button className="ap-btn" onClick={() => void instalar()}><Download size={18} />Instalar Carpeta Paniense</button>
            : estado === "ios" ? <p style={{ margin: 0 }}>En Safari, toca <b>Compartir</b> y luego <b>Añadir a pantalla de inicio</b>. La app se abrirá a pantalla completa y funcionará sin conexión.</p>
              : <p style={{ margin: 0 }}>Abre esta página en el navegador del móvil y añádela a la pantalla de inicio.</p>}
        </div>
      </>}

      <div className="ap-seccion">Cuenta</div>
      <div className="g ap-lista">
        <Fila titulo="Sesión iniciada" derecha={`@${yo.username}`} flecha={false} />
        <Fila icono={<Trash2 size={18} />} color="#8e8e93" titulo="Borrar datos del dispositivo" sub="DPI y tarjetas guardadas para usar sin conexión" onClick={borrar} flecha={false} />
        <Fila icono={<LogOut size={18} />} color="#ff3b30" titulo={<span style={{ color: "var(--mal)" }}>Cerrar sesión</span>} onClick={salir} flecha={false} />
      </div>

      <div style={{ textAlign: "center", color: "var(--tinta-3)", fontSize: 12.5, lineHeight: 1.6, marginTop: 26 }}>
        <Info size={15} style={{ verticalAlign: "-3px" }} /> Carpeta Paniense 1.0<br />
        Estado Paniense · comunidad de Discord.<br />Los documentos de esta app no tienen validez fuera de ella.
      </div>
    </Pantalla>
  );
}
