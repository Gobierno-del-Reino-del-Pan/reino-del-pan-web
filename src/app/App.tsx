// Aiяǝ (antes «Carpeta Paniense»): app independiente (PWA) dentro de la web, en /app.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Router, Route, Switch, useLocation } from "wouter";
import CapturaFallos from "../components/CapturaFallos";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { Home, Wallet, Landmark, Vote, LayoutGrid, Search, WifiOff, LogIn } from "lucide-react";
import { useAjustes, useYo, hace } from "./datos";
import { Avisos, Instalar, muelle } from "./componentes";
import { aplicarColor } from "./fase3";
import { AvisoFirma } from "./fase5ui";
import Inicio from "./pantallas/Inicio";
import Buscar from "./pantallas/Buscar";

const Cartera = lazy(() => import("./pantallas/Cartera"));
const Dpi = lazy(() => import("./pantallas/Dpi"));
const Banco = lazy(() => import("./pantallas/Banco"));
const Multas = lazy(() => import("./pantallas/Multas"));
const PanelStaff = lazy(() => import("./pantallas/Multas").then(m => ({ default: m.PanelStaff })));
const Huchas = lazy(() => import("./pantallas/BancoPlus").then(m => ({ default: m.Huchas })));
const Programadas = lazy(() => import("./pantallas/BancoPlus").then(m => ({ default: m.Programadas })));
const Electa = lazy(() => import("./pantallas/Electa"));
const Mas = lazy(() => import("./pantallas/Mas"));
const Ajustes = lazy(() => import("./pantallas/Ajustes"));
const Tramites = lazy(() => import("./pantallas/Tramites"));
const Notificaciones = lazy(() => import("./pantallas/Notificaciones"));
const Carnet = lazy(() => import("./pantallas/Carnet"));
const Entrenador = lazy(() => import("./pantallas/Entrenador"));
const Sanitaria = lazy(() => import("./pantallas/Sanitaria"));
const Bienes = lazy(() => import("./pantallas/Bienes"));
const Rotomi = lazy(() => import("./pantallas/Rotomi"));
const Roles = lazy(() => import("./pantallas/Secciones").then(m => ({ default: m.Roles })));
const Familia = lazy(() => import("./pantallas/Secciones").then(m => ({ default: m.Familia })));
const Nivel = lazy(() => import("./pantallas/Secciones").then(m => ({ default: m.Nivel })));
const Borp = lazy(() => import("./pantallas/Secciones").then(m => ({ default: m.Borp })));
const Consorcio = lazy(() => import("./pantallas/Secciones").then(m => ({ default: m.Consorcio })));
const Certificado = lazy(() => import("./pantallas/Certificado"));
const WhatUP = lazy(() => import("./pantallas/WhatUP"));

const PESTANAS = [
  { ruta: "/", nombre: "Inicio", Icono: Home },
  { ruta: "/cartera", nombre: "Cartera", Icono: Wallet },
  { ruta: "/banco", nombre: "Banco", Icono: Landmark },
  { ruta: "/electa", nombre: "Electa", Icono: Vote },
  { ruta: "/mas", nombre: "Más", Icono: LayoutGrid },
] as const;

function useTema() {
  const [{ tema, menosMovimiento, color }] = useAjustes();
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const aplicar = () => {
      const oscuro = tema === "oscuro" || (tema === "sistema" && mq.matches);
      document.documentElement.dataset.tema = oscuro ? "oscuro" : "claro";
      const fondo = aplicarColor(color, oscuro);
      document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", fondo));
    };
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, [tema, color]);
  useEffect(() => { document.documentElement.dataset.movimiento = menosMovimiento ? "reducido" : "normal"; }, [menosMovimiento]);
  return menosMovimiento;
}

function BarraPestanas({ abrirBuscar }: { abrirBuscar: () => void }) {
  const [ruta, ir] = useLocation();
  const activa = PESTANAS.find(p => p.ruta !== "/" && (ruta === p.ruta || ruta.startsWith(p.ruta + "/")))?.ruta
    ?? (ruta === "/dpi" || ruta === "/carnet" ? "/cartera" : ruta === "/huchas" ? "/banco" : ruta === "/ajustes" || ruta.startsWith("/tramites") || ruta === "/whatup" || ruta === "/multas" || ruta === "/staff" ? "/mas" : "/");
  return (
    <nav className="ap-tabbar" aria-label="Secciones">
      <div className="ap-tabs g">
        {PESTANAS.map(({ ruta: r, nombre, Icono }) => (
          <button key={r} className="ap-tab" aria-current={activa === r ? "page" : undefined}
            onClick={() => { if (activa === r) window.scrollTo({ top: 0, behavior: "smooth" }); else ir(r); }}>
            {activa === r && <motion.span layoutId="burbuja" className="ap-burbuja" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
            <Icono size={23} strokeWidth={activa === r ? 2.1 : 1.7} />
            <span>{nombre}</span>
          </button>
        ))}
      </div>
      <button className="ap-lupa g" onClick={abrirBuscar} aria-label="Buscar"><Search size={23} strokeWidth={1.9} /></button>
    </nav>
  );
}

function Entrar({ sinRed }: { sinRed: boolean }) {
  return (
    <div style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: "24px 22px calc(env(safe-area-inset-bottom) + 24px)", position: "relative", zIndex: 1 }}>
      <motion.div initial={{ opacity: 0, y: 30, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={muelle}
        className="g" style={{ width: "100%", maxWidth: 400, padding: "34px 24px 24px", textAlign: "center" }}>
        <img src="/logo.png" className="ap-escudo-tema" alt="Estado Paniense" width={78} height={78} style={{ margin: "0 auto 10px" }} />
        <h1 style={{ margin: 0 }}><span className="ap-sr">Aiяǝ</span><span className="ap-marca" aria-hidden="true" style={{ height: 52 }} /></h1>
        <p className="ap-sub" style={{ margin: "8px 0 22px", lineHeight: 1.5 }}>Tu DPI, tu tarjeta de transporte, tus votaciones y tu dinero del Estado Paniense, en una sola app.</p>
        {sinRed
          ? <p className="ap-aviso" style={{ justifyContent: "center" }}><WifiOff size={16} />Sin conexión. Conéctate para entrar por primera vez.</p>
          : <a className="ap-btn" href="/auth/discord?next=/app/"><LogIn size={19} />Entrar con Discord</a>}
        <Instalar />
        <p style={{ fontSize: 12, color: "var(--tinta-3)", margin: "18px 0 0", lineHeight: 1.5 }}>Estado Paniense · comunidad de Discord. Los documentos de esta app no tienen validez fuera de ella.</p>
      </motion.div>
    </div>
  );
}

function Cargando() {
  return <div style={{ minHeight: "100svh", display: "grid", placeItems: "center", position: "relative", zIndex: 1 }}>
    <motion.img src="/app/icon-192.png" alt="" width={72} height={72} style={{ borderRadius: 18 }}
      animate={{ scale: [1, 1.06, 1] }} transition={{ repeat: Infinity, duration: 1.4 }} />
  </div>;
}

function Contenido() {
  const yo = useYo();
  const [ruta] = useLocation();
  const [buscar, setBuscar] = useState(false);

  if (!yo.datos) {
    if (yo.cargando) return <Cargando />;
    return <Entrar sinRed={yo.sinRed || !navigator.onLine} />;
  }
  return (
    <>
      {yo.sinRed && <div className="g" style={{ position: "fixed", zIndex: 25, top: "calc(env(safe-area-inset-top) + 56px)", left: "50%", transform: "translateX(-50%)", padding: "6px 12px", borderRadius: 99, fontSize: 12.5, fontWeight: 600, display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
        <WifiOff size={14} />Sin conexión · datos de {hace(yo.fecha)}</div>}
      <AnimatePresence mode="wait" initial={false}>
        <motion.main key={ruta} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
          transition={{ duration: .22, ease: [.22, 1, .36, 1] }} onAnimationStart={() => window.scrollTo(0, 0)}>
          <CapturaFallos clave={ruta} variante="app">
          <Suspense fallback={<div style={{ minHeight: "100svh" }} />}>
            <Switch location={ruta}>
              <Route path="/"><Inicio yo={yo.datos} abrirBuscar={() => setBuscar(true)} /></Route>
              <Route path="/cartera"><Cartera yo={yo.datos} /></Route>
              <Route path="/dpi"><Dpi yo={yo.datos} recargar={yo.recargar} /></Route>
              <Route path="/banco"><Banco yo={yo.datos} /></Route>
              <Route path="/banco/pagar"><Banco yo={yo.datos} /></Route>
              <Route path="/banco/programadas"><Programadas /></Route>
              <Route path="/huchas"><Huchas /></Route>
              <Route path="/multas"><Multas /></Route>
              <Route path="/staff"><PanelStaff /></Route>
              <Route path="/carnet"><Carnet yo={yo.datos} /></Route>
              <Route path="/entrenador"><Entrenador yo={yo.datos} /></Route>
              <Route path="/sanitaria"><Sanitaria yo={yo.datos} /></Route>
              <Route path="/bienes"><Bienes yo={yo.datos} /></Route>
              <Route path="/rotomi"><Rotomi /></Route>
              <Route path="/whatup"><WhatUP yo={yo.datos} /></Route>
              <Route path="/whatup/:id"><WhatUP yo={yo.datos} /></Route>
              <Route path="/roles"><Roles yo={yo.datos} /></Route>
              <Route path="/familia"><Familia /></Route>
              <Route path="/nivel"><Nivel yo={yo.datos} /></Route>
              <Route path="/borp"><Borp /></Route>
              <Route path="/consorcio"><Consorcio /></Route>
              <Route path="/certificado"><Certificado yo={yo.datos} /></Route>
              <Route path="/electa"><Electa /></Route>
              <Route path="/electa/resultado/:id"><Electa /></Route>
              <Route path="/electa/:id"><Electa /></Route>
              <Route path="/mas"><Mas yo={yo.datos} /></Route>
              <Route path="/tramites"><Tramites /></Route>
              <Route path="/tramites/*"><Tramites /></Route>
              <Route path="/notificaciones"><Notificaciones /></Route>
              <Route path="/ajustes"><Ajustes yo={yo.datos} /></Route>
              <Route><Inicio yo={yo.datos} abrirBuscar={() => setBuscar(true)} /></Route>
            </Switch>
          </Suspense>
          </CapturaFallos>
        </motion.main>
      </AnimatePresence>
      {!ruta.startsWith("/whatup/") && <BarraPestanas abrirBuscar={() => setBuscar(true)} />}
      <Buscar abierta={buscar} cerrar={() => setBuscar(false)} />
      <AvisoFirma yo={yo.datos} />
    </>
  );
}

/** Pantalla de arranque con el logo «Estado Paniense · Aiяǝ» (una vez por sesión de la app). */
function Arranque() {
  const [ver, setVer] = useState(() => { try { return !sessionStorage.getItem("aire-arranque"); } catch { return true; } });
  useEffect(() => {
    if (!ver) return;
    try { sessionStorage.setItem("aire-arranque", "1"); } catch { /* nada */ }
    const t = window.setTimeout(() => setVer(false), 1400);
    return () => window.clearTimeout(t);
  }, [ver]);
  return (
    <AnimatePresence>
      {ver && <motion.div className="ap-arranque" aria-hidden="true" exit={{ opacity: 0, scale: 1.04 }} transition={{ duration: .45, ease: [.22, 1, .36, 1] }} onClick={() => setVer(false)}>
        <motion.img src="/app/aire-estado.svg" alt="" initial={{ opacity: 0, scale: .92 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} />
      </motion.div>}
    </AnimatePresence>
  );
}

export default function App() {
  const menosMovimiento = useTema();
  const fondo = useMemo(() => <div className="ap-fondo" aria-hidden="true"><i /><i /><i /></div>, []);
  return (
    <MotionConfig reducedMotion={menosMovimiento ? "always" : "user"}>
      {fondo}
      <div className="ap">
        <Router base="/app">
          <Contenido />
        </Router>
      </div>
      <Avisos />
      <Arranque />
    </MotionConfig>
  );
}
