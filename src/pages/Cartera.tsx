// Cartera: el DPI y la Tarjeta de Transporte a pantalla completa, con su QR de
// verificación, disponibles sin conexión y con la web añadida a la pantalla de inicio.
//
// Datos: /api/me (DPI) y /api/transporte/tarjeta. La última copia buena se guarda en
// este dispositivo (localStorage) para abrir la Cartera sin conexión; se borra al
// cerrar sesión o con el botón «Quitar de este dispositivo».
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import QRCode from "qrcode";
import {
  ArrowLeft, Bus, Download, IdCard, Plus, RefreshCw, Share, ShieldCheck, Smartphone, Trash2, WifiOff, X,
} from "lucide-react";
import { borrarDatosSinConexion, esIOS, useInstalacion } from "../pwa";

type DPI = {
  dpi_number: string; nombre: string; apellidos: string; genero?: string | null;
  fecha_nac?: string | null; region?: string | null; issued_at?: string | null; valid_until?: string | null;
};
type Tarjeta = {
  numero_tarjeta: string; nombre: string; apellidos: string; region?: string | null;
  emitida_at?: string | null; caduca_at?: string | null; activa: boolean;
};
type Guardado = { usuario: string; avatar: string | null; dpi: DPI | null; tarjeta: Tarjeta | null; actualizado: string };
type Estado = "cargando" | "listo" | "sin-sesion" | "error";

const CLAVE = "estado-cartera-v1";
const leerGuardado = (): Guardado | null => {
  try { const v = JSON.parse(localStorage.getItem(CLAVE) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
};
/** Las fechas del DPI llegan como "dd/mm/aaaa" (emisión y validez) o ISO (nacimiento, tarjeta). */
function aFecha(d?: string | null): Date | null {
  if (!d) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(d).trim());
  const f = m ? new Date(+m[3], +m[2] - 1, +m[1]) : new Date(d);
  return Number.isNaN(f.getTime()) ? null : f;
}
const fecha = (d?: string | null) => aFecha(d)?.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) ?? "—";
const fechaLarga = (d?: string | null) => d ? new Date(d).toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
const sinPrefijo = (dpi: string) => dpi.replace(/^DPI - /, "");
const vigente = (hasta?: string | null) => { const f = aFecha(hasta); return !f || f > new Date(); };

/** Copia el avatar como data URL para verlo sin conexión (si el CDN lo permite). */
async function avatarSinConexion(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const blob = await (await fetch(url, { mode: "cors" })).blob();
    if (blob.size > 200_000) return url;
    return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(url); r.readAsDataURL(blob); });
  } catch { return url; }
}

function useQr(texto: string | null) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!texto) return;
    void QRCode.toDataURL(texto, { margin: 1, width: 520, errorCorrectionLevel: "M", color: { dark: "#1b1220", light: "#ffffff" } }).then(setSrc);
  }, [texto]);
  return src;
}

/** Mantiene la pantalla encendida mientras se enseña el QR (si el navegador lo permite). */
function usePantallaEncendida(activo: boolean) {
  useEffect(() => {
    if (!activo || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const pedir = () => (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } })
      .wakeLock.request("screen").then(l => { lock = l; }).catch(() => { });
    void pedir();
    const alVolver = () => { if (document.visibilityState === "visible") void pedir(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { document.removeEventListener("visibilitychange", alVolver); void lock?.release().catch(() => { }); };
  }, [activo]);
}

export default function Cartera() {
  const [datos, setDatos] = useState<Guardado | null>(leerGuardado);
  const [estado, setEstado] = useState<Estado>(datos ? "listo" : "cargando");
  const [sinRed, setSinRed] = useState(false);
  const [abierto, setAbierto] = useState<"dpi" | "tarjeta" | null>(null);
  const [recarga, setRecarga] = useState(0);
  const { estado: instalacion, instalar } = useInstalacion();

  useEffect(() => {
    let vivo = true;
    (async () => {
      // Sin conexión, el service worker devolvería la última respuesta como si fuera nueva:
      // mostramos directamente la copia guardada con su fecha real.
      if (!navigator.onLine) { setSinRed(true); setEstado(leerGuardado() ? "listo" : "error"); return; }
      try {
        const rMe = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
        if (rMe.status === 401) {
          // Sin sesión: no dejamos documentos de nadie guardados en este dispositivo.
          localStorage.removeItem(CLAVE);
          if (vivo) { setDatos(null); setEstado("sin-sesion"); }
          return;
        }
        if (!rMe.ok) throw new Error(String(rMe.status));
        const { user } = await rMe.json();
        const rT = await fetch("/api/transporte/tarjeta", { credentials: "same-origin", cache: "no-store" });
        const tarjeta = rT.ok ? ((await rT.json()).tarjeta ?? null) : (leerGuardado()?.tarjeta ?? null);
        const avatar = await avatarSinConexion(user.avatar || null);
        const nuevo: Guardado = {
          usuario: String(user.id), avatar, dpi: user.dpi ?? null,
          tarjeta: tarjeta ? {
            numero_tarjeta: tarjeta.numero_tarjeta, nombre: tarjeta.nombre, apellidos: tarjeta.apellidos, region: tarjeta.region,
            emitida_at: tarjeta.emitida_at, caduca_at: tarjeta.caduca_at, activa: tarjeta.activa !== false,
          } : null,
          actualizado: new Date().toISOString(),
        };
        try { localStorage.setItem(CLAVE, JSON.stringify(nuevo)); } catch { /* sin espacio: se sigue mostrando */ }
        if (vivo) { setDatos(nuevo); setEstado("listo"); setSinRed(false); }
      } catch {
        if (!vivo) return;
        setSinRed(true);
        setEstado(leerGuardado() ? "listo" : "error");
      }
    })();
    return () => { vivo = false; };
  }, [recarga]);

  useEffect(() => {
    document.title = "Cartera · Estado Paniense";
    const on = () => setRecarga(v => v + 1), off = () => setSinRed(true);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  function quitar() {
    if (!window.confirm("¿Quitar tus documentos de este dispositivo? Podrás volver a cargarlos con conexión.")) return;
    localStorage.removeItem(CLAVE); borrarDatosSinConexion();
    window.location.href = "/auth/logout";
  }

  const dpi = datos?.dpi ?? null, tarjeta = datos?.tarjeta ?? null;

  return <div className="ca-page">
    <style>{CSS}</style>
    <header className="ca-top">
      <a href="/carpeta" className="ca-icon" aria-label="Volver a la Carpeta"><ArrowLeft size={20} /></a>
      <div className="ca-title"><img src="/logo.png" alt="" /><div><small>Estado Paniense</small><strong>Cartera</strong></div></div>
      <button type="button" className="ca-icon" aria-label="Actualizar" onClick={() => setRecarga(v => v + 1)}><RefreshCw size={18} /></button>
    </header>

    <main className="ca-main">
      {sinRed && datos && <p className="ca-aviso"><WifiOff size={15} /> Sin conexión · datos del {fechaLarga(datos.actualizado)}</p>}

      {estado === "cargando" && <div className="ca-stack"><div className="ca-card ca-skel" /><div className="ca-card ca-skel" /></div>}

      {estado === "sin-sesion" && <Bloque icono={<IdCard size={30} />} titulo="Entra para ver tu Cartera">
        Tus documentos se guardan en este dispositivo después de entrar con Discord.
        <a className="ca-btn" href="/auth/discord?next=/cartera">Entrar con Discord</a>
      </Bloque>}

      {estado === "error" && <Bloque icono={<WifiOff size={30} />} titulo="No se ha podido cargar">
        Necesitas conexión la primera vez que abres la Cartera en este dispositivo.
        <button type="button" className="ca-btn" onClick={() => setRecarga(v => v + 1)}>Reintentar</button>
      </Bloque>}

      {estado === "listo" && datos && <>
        <div className="ca-stack">
          {dpi
            ? <button type="button" className="ca-card ca-dpi" onClick={() => setAbierto("dpi")} aria-label="Abrir el DPI"><TarjetaDpi dpi={dpi} avatar={datos.avatar} /></button>
            : <a className="ca-card ca-hueco" href="/dpi/create"><Plus size={22} /><span><strong>Aún no tienes DPI</strong><small>Solicítalo para tenerlo en tu Cartera</small></span></a>}
          {tarjeta
            ? <button type="button" className="ca-card ca-bus" onClick={() => setAbierto("tarjeta")} aria-label="Abrir la tarjeta de transporte"><TarjetaBus t={tarjeta} /></button>
            : <a className="ca-card ca-hueco" href="/consorcio"><Plus size={22} /><span><strong>Tarjeta de Transporte</strong><small>{dpi ? "Solicítala en el Consorcio" : "Necesitas el DPI para pedirla"}</small></span></a>}
        </div>
        <p className="ca-pista">Toca un documento para enseñar su código QR.</p>

        <Instalar estado={instalacion} instalar={instalar} />

        <section className="ca-info">
          <p><ShieldCheck size={15} /> Al escanear el QR se abre la página oficial que confirma si el documento es auténtico y está en vigor.</p>
          <p className="ca-legal">Documentos del Estado Paniense, comunidad de Discord. No tienen validez fuera de ella.</p>
          <button type="button" className="ca-link" onClick={quitar}><Trash2 size={14} /> Quitar de este dispositivo y cerrar sesión</button>
        </section>
      </>}
    </main>

    {abierto && datos && <Pase tipo={abierto} datos={datos} onClose={() => setAbierto(null)} />}
  </div>;
}

function Bloque({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return <section className="ca-bloque"><span>{icono}</span><h1>{titulo}</h1><div>{children}</div></section>;
}

function TarjetaDpi({ dpi, avatar }: { dpi: DPI; avatar: string | null }) {
  return <>
    <div className="ca-c-top"><span><img src="/logo.png" alt="" /> Documento Paniense de Identidad</span><b>DPI</b></div>
    <div className="ca-c-mid">
      {avatar ? <img className="ca-foto" src={avatar} alt="" /> : <span className="ca-foto ca-foto-vacia">{dpi.nombre.charAt(0)}</span>}
      <div><small>Titular</small><strong>{dpi.nombre} {dpi.apellidos}</strong><small>Región</small><strong>{dpi.region || "—"}</strong></div>
    </div>
    <div className="ca-c-bottom"><span className="ca-num">{sinPrefijo(dpi.dpi_number)}</span><span>Válido hasta <b>{fecha(dpi.valid_until)}</b></span></div>
  </>;
}

function TarjetaBus({ t }: { t: Tarjeta }) {
  const ok = t.activa && vigente(t.caduca_at);
  return <>
    <div className="ca-c-top"><span><img src="/CONSORCIO/consorcio-128.png" alt="" /> Consorcio de Transportes</span><b className={ok ? "" : "ca-mal"}>{ok ? "Activa" : t.activa ? "Caducada" : "Desactivada"}</b></div>
    <div className="ca-c-mid ca-c-mid-bus"><Bus size={30} /><div><small>Titular</small><strong>{t.nombre} {t.apellidos}</strong></div></div>
    <div className="ca-c-bottom"><span className="ca-num">{t.numero_tarjeta}</span><span>Caduca <b>{fecha(t.caduca_at)}</b></span></div>
  </>;
}

function Pase({ tipo, datos, onClose }: { tipo: "dpi" | "tarjeta"; datos: Guardado; onClose: () => void }) {
  const dpi = datos.dpi, t = datos.tarjeta;
  const url = tipo === "dpi" && dpi
    ? `${window.location.origin}/api/dpi/verify/${encodeURIComponent(sinPrefijo(dpi.dpi_number))}`
    : t ? `${window.location.origin}/api/transporte/verificar/${encodeURIComponent(t.numero_tarjeta)}` : null;
  const qr = useQr(url);
  const cerrar = useRef<HTMLButtonElement>(null);
  usePantallaEncendida(true);
  useEffect(() => {
    cerrar.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, [onClose]);

  const filas: [string, string][] = tipo === "dpi" && dpi ? [
    ["Número", dpi.dpi_number], ["Nombre", `${dpi.nombre} ${dpi.apellidos}`], ["Fecha de nacimiento", fecha(dpi.fecha_nac)],
    ["Género", dpi.genero || "—"], ["Región", dpi.region || "—"], ["Emisión", fecha(dpi.issued_at)], ["Validez", fecha(dpi.valid_until)],
  ] : t ? [
    ["Número", t.numero_tarjeta], ["Titular", `${t.nombre} ${t.apellidos}`], ["Región", t.region || "—"],
    ["Emitida", fecha(t.emitida_at)], ["Caduca", fecha(t.caduca_at)], ["Estado", t.activa ? (vigente(t.caduca_at) ? "Activa" : "Caducada") : "Desactivada"],
  ] : [];

  return <div className="ca-pase" role="dialog" aria-modal="true" aria-label={tipo === "dpi" ? "DPI" : "Tarjeta de Transporte"}>
    <div className="ca-pase-in">
      <button ref={cerrar} type="button" className="ca-icon ca-cerrar" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
      <div className={`ca-card ca-card-static ${tipo === "dpi" ? "ca-dpi" : "ca-bus"}`}>
        {tipo === "dpi" && dpi ? <TarjetaDpi dpi={dpi} avatar={datos.avatar} /> : t && <TarjetaBus t={t} />}
      </div>
      <div className="ca-qr">
        {qr ? <img src={qr} alt="Código QR de verificación" /> : <div className="ca-qr-hueco" />}
        <p>Escanéalo para verificar</p>
      </div>
      <dl className="ca-datos">{filas.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  </div>;
}

function Instalar({ estado, instalar }: { estado: string; instalar: () => Promise<boolean> }) {
  if (estado === "instalada") return null;
  if (estado === "disponible") return <section className="ca-instalar">
    <Smartphone size={22} /><div><strong>Lleva la Cartera en tu móvil</strong><small>Se abre como una app y funciona sin conexión.</small></div>
    <button type="button" className="ca-btn ca-btn-sm" onClick={() => void instalar()}><Download size={15} /> Instalar</button>
  </section>;
  if (estado === "ios" || esIOS()) return <section className="ca-instalar">
    <Smartphone size={22} /><div><strong>Añádela a tu pantalla de inicio</strong>
      <small>Pulsa <Share size={13} aria-label="Compartir" /> <b>Compartir</b> y luego <b>«Añadir a pantalla de inicio»</b>. Se abrirá como una app y funcionará sin conexión.</small></div>
  </section>;
  return <section className="ca-instalar">
    <Smartphone size={22} /><div><strong>Llévala en el móvil</strong><small>Abre esta página en el móvil y añádela a la pantalla de inicio desde el menú del navegador.</small></div>
  </section>;
}

const CSS = `
.ca-page{min-height:100dvh;background:radial-gradient(ellipse 90% 50% at 50% 0%,#3a2346 0%,transparent 70%),#140e18;color:#f4ecf7;font-family:var(--body-font,Inter,system-ui,sans-serif);padding-bottom:env(safe-area-inset-bottom)}
.ca-page *{box-sizing:border-box}
.ca-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:calc(env(safe-area-inset-top) + 12px) 16px 12px;background:rgba(20,14,24,.82);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}
.ca-title{display:flex;align-items:center;gap:10px}.ca-title img{width:34px;height:34px}
.ca-title small{display:block;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#bfa6c9}.ca-title strong{font-size:20px;letter-spacing:-.02em}
.ca-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#f4ecf7;cursor:pointer}
.ca-icon:focus-visible,.ca-card:focus-visible,.ca-btn:focus-visible,.ca-link:focus-visible{outline:2px solid #e2b6f0;outline-offset:3px}
.ca-main{max-width:460px;margin:0 auto;padding:10px 16px 34px}
.ca-aviso{display:flex;align-items:center;gap:8px;justify-content:center;font-size:12.5px;color:#f3d38f;background:rgba(243,211,143,.1);border:1px solid rgba(243,211,143,.22);border-radius:12px;padding:8px 12px;margin:4px 0 14px}
.ca-stack{display:grid;gap:14px;margin-top:8px}
.ca-card{position:relative;display:flex;flex-direction:column;justify-content:space-between;width:100%;aspect-ratio:1.586;border-radius:20px;padding:16px 18px;border:0;text-align:left;color:#fff;cursor:pointer;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.22);transition:transform .2s}
.ca-card:active{transform:scale(.985)}
.ca-card-static{cursor:default}.ca-card-static:active{transform:none}
.ca-dpi{background:radial-gradient(circle at 85% 15%,rgba(255,255,255,.22),transparent 40%),linear-gradient(140deg,#8b4fa0,#5a2e6b 55%,#36183f)}
.ca-dpi::after{content:"";position:absolute;right:-40px;bottom:-60px;width:220px;height:220px;background:url(/logo.png) center/contain no-repeat;opacity:.09;pointer-events:none}
.ca-bus{background:radial-gradient(circle at 85% 15%,rgba(255,255,255,.2),transparent 42%),linear-gradient(140deg,#d0707f,#9a3347 55%,#5a1626)}
.ca-bus::after{content:"";position:absolute;right:-30px;bottom:-50px;width:200px;height:200px;background:url(/CONSORCIO/consorcio-128.png) center/contain no-repeat;opacity:.12;pointer-events:none}
.ca-c-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;font-weight:750;letter-spacing:.11em;text-transform:uppercase}
.ca-c-top span{display:flex;align-items:center;gap:7px;min-width:0}.ca-c-top img{width:22px;height:22px;object-fit:contain}
.ca-c-top b{font-size:11px;padding:4px 9px;border-radius:99px;background:rgba(255,255,255,.18);letter-spacing:.06em}
.ca-c-top b.ca-mal{background:#b3261e}
.ca-c-mid{display:flex;align-items:center;gap:14px}
.ca-c-mid small{display:block;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;opacity:.72;margin-top:2px}
.ca-c-mid strong{display:block;font-size:15px;line-height:1.25;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:62vw}
.ca-c-mid-bus svg{flex-shrink:0;opacity:.9}
.ca-foto{width:64px;height:64px;border-radius:14px;object-fit:cover;border:2px solid rgba(255,255,255,.55);flex-shrink:0;background:#4a2756}
.ca-foto-vacia{display:grid;place-items:center;font-size:26px;font-weight:800}
.ca-c-bottom{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;font-size:11px;opacity:.95}
.ca-num{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:clamp(14px,4.3vw,17px);font-weight:700;letter-spacing:.08em}
.ca-hueco{aspect-ratio:auto;min-height:96px;flex-direction:row;align-items:center;justify-content:flex-start;gap:14px;background:rgba(255,255,255,.04);border:1.5px dashed rgba(255,255,255,.22);box-shadow:none;color:#e6d6ec;text-decoration:none}
.ca-hueco strong{display:block;font-size:15px}.ca-hueco small{display:block;font-size:12.5px;color:#bfa6c9;margin-top:3px}
.ca-skel{cursor:default;background:linear-gradient(110deg,#2a1f30,#3a2c42,#2a1f30);background-size:220% 100%;animation:caBrillo 1.3s linear infinite}
@keyframes caBrillo{to{background-position-x:-220%}}
.ca-pista{text-align:center;font-size:12.5px;color:#bfa6c9;margin:14px 0 18px}
.ca-instalar{display:flex;align-items:center;gap:12px;padding:14px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);margin-bottom:16px}
.ca-instalar>svg{flex-shrink:0;color:#e2b6f0}.ca-instalar div{flex:1;min-width:0}
.ca-instalar strong{display:block;font-size:14px}.ca-instalar small{display:block;font-size:12.5px;color:#cdb9d5;line-height:1.5;margin-top:3px}
.ca-instalar small svg{display:inline;vertical-align:-2px}
.ca-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:10px 18px;border-radius:14px;border:0;background:#e2b6f0;color:#2a1433;font-weight:800;font-size:14px;text-decoration:none;cursor:pointer;margin-top:14px}
.ca-btn-sm{min-height:38px;padding:8px 13px;margin:0;font-size:13px;flex-shrink:0}
.ca-info{font-size:12.5px;color:#cdb9d5;line-height:1.55}
.ca-info p{display:flex;gap:8px;margin:0 0 8px}.ca-info p svg{flex-shrink:0;margin-top:2px;color:#9fe0b0}
.ca-legal{color:#9d88a6;font-size:11.5px}
.ca-link{display:inline-flex;align-items:center;gap:6px;background:none;border:0;color:#f0a9a9;font-size:12.5px;padding:6px 0;cursor:pointer}
.ca-bloque{text-align:center;padding:48px 10px;color:#cdb9d5;font-size:14px;line-height:1.6}
.ca-bloque>span{display:inline-grid;place-items:center;width:64px;height:64px;border-radius:20px;background:rgba(255,255,255,.07);color:#e2b6f0;margin-bottom:12px}
.ca-bloque h1{font-size:21px;color:#fff;margin:0 0 6px}
.ca-pase{position:fixed;inset:0;z-index:50;background:#0e0911;overflow-y:auto;animation:caEntra .22s ease-out}
@keyframes caEntra{from{opacity:0;transform:translateY(16px)}}
.ca-pase-in{max-width:440px;margin:0 auto;padding:calc(env(safe-area-inset-top) + 60px) 16px calc(env(safe-area-inset-bottom) + 28px);position:relative}
.ca-cerrar{position:absolute;top:calc(env(safe-area-inset-top) + 12px);right:16px}
.ca-qr{margin:18px auto 0;background:#fff;border-radius:22px;padding:16px 16px 12px;text-align:center;width:min(100%,320px)}
.ca-qr img,.ca-qr-hueco{width:100%;aspect-ratio:1;display:block;image-rendering:pixelated}
.ca-qr p{margin:8px 0 0;color:#4a3852;font-size:12.5px;font-weight:650}
.ca-datos{margin:18px 0 0;padding:6px 16px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1)}
.ca-datos div{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:13.5px}
.ca-datos div:last-child{border-bottom:0}.ca-datos dt{color:#bfa6c9}.ca-datos dd{margin:0;font-weight:650;text-align:right;overflow-wrap:anywhere}
@media(prefers-reduced-motion:reduce){.ca-pase,.ca-skel{animation:none}.ca-card{transition:none}}
`;
