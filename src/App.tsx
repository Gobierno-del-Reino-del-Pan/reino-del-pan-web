import { lazy, Suspense, type ReactNode } from "react";
import CapturaFallos from "./components/CapturaFallos";
import { Router, Route, Switch, useLocation } from "wouter";

import Home from "./pages/Home";
import { TemaGlobalProvider } from "./theme/TemaGlobal";

// El resto de páginas se descargan solo cuando se visitan.
import Seo from "./components/Seo";
const About = lazy(() => import("./pages/About"));
const DPI = lazy(() => import("./pages/DPI"));
const Gobierno = lazy(() => import("./pages/Gobierno"));
const Politics = lazy(() => import("./pages/Politics"));
const Partido = lazy(() => import("./pages/Partido"));
const Donations = lazy(() => import("./pages/Donations"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const PaginaError = lazy(() => import("./pages/errores/PaginaError"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Verificar = lazy(() => import("./pages/Verificar"));
const RestoreDPI = lazy(() => import("./pages/RestoreDPI"));
const CreateDPI = lazy(() => import("./pages/CreateDPI"));
const Carpeta = lazy(() => import("./pages/Carpeta"));
const PKMN = lazy(() => import("./pages/PKMN"));
const LaLiga = lazy(() => import("./pages/LaLiga"));
const TVP = lazy(() => import("./pages/TVP"));
const CSD = lazy(() => import("./pages/LALIGA/CSD"));
const JuegoLimpio = lazy(() => import("./pages/LALIGA/juego-limpio"));
const Reglamento = lazy(() => import("./pages/LALIGA/reglamento"));
const LPB = lazy(() => import("./pages/LaboralBank/LPB"));
const Level = lazy(() => import("./pages/level"));
const Cartera = lazy(() => import("./pages/Cartera"));
const PanelDeControl = lazy(() => import("./pages/TVP/PanelDeControl.tsx"));
const Consorcio = lazy(() => import("./pages/Consorcio/consorcio"));
const Maps = lazy(() => import("./pages/TerritorialDivisions.tsx"));
const BORP = lazy(() => import("./pages/BORP"));
const PKMNpokedex = lazy(() => import("./pages/PKMN/pokedex.tsx"));
const Policía = lazy(() => import("./pages/Policía/PolicíaPanacional.tsx"));
const Turismo = lazy(() => import("./pages/Otros/VisitPan.tsx"));
const Patrimonio = lazy(() => import("./pages/Otros/Patrimonio.tsx"));
const Selección = lazy(() => import("./pages/Otros/SelecciónPaniense.tsx"));
const PanedaContest = lazy(() => import("./pages/concursos/PanedaContest.tsx"));
const PKMNCContest = lazy(() => import("./pages/concursos/PKMNContest.tsx"));
const tvpContest = lazy(() => import("./pages/concursos/tvpContest.tsx"));
const Elecciones = lazy(() => import("./pages/Otros/Electa.tsx"));
const Alertas = lazy(() => import("./pages/Alerta.tsx"));
const FuerzaTech = lazy(() => import("./pages/Otros/FuerzaTech.tsx"));
const Pandora = lazy(() => import("./pages/Otros/Pandora.tsx"));
const ePAN = lazy(() => import("./pages/PDRN/ePAN.tsx"));
const Acceso = lazy(() => import("./pages/Acceso"));
const Registro = lazy(() => import("./pages/Registro"));
const Tramitacion = lazy(() => import("./pages/Tramitacion"));
const Portafirmas = lazy(() => import("./pages/Portafirmas"));
const Igualdad = lazy(() => import("./pages/Igualdad"));



/** La captura se reinicia al cambiar de ruta. */
function ConCaptura({ children }: { children: ReactNode }) {
  const [ruta] = useLocation();
  return <CapturaFallos clave={ruta}>{children}</CapturaFallos>;
}

function App() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Router>
        <Seo />
        <TemaGlobalProvider>
        <ConCaptura>
        <Suspense fallback={<div className="route-loading" role="status" aria-label="Cargando página" />}>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/about" component={About} />
          <Route path="/gobierno" component={Gobierno} />
          <Route path="/Politics" component={Politics} />
          <Route path="/partidos" component={Politics} />
          <Route path="/partidos/:siglas" component={Partido} />
          <Route path="/donations" component={Donations} />
          <Route path="/pkmn" component={PKMN} />
          <Route path="/electa" component={Elecciones} />

          <Route path="/laliga" component={LaLiga} />
          <Route path="/LALIGA/CSD" component={CSD} />
          <Route path="/LALIGA/juego-limpio" component={JuegoLimpio} />
          <Route path="/LALIGA/reglamento" component={Reglamento} />
          <Route path="/seleccion" component={Selección} />
          <Route path="/concursos/paneda" component={PanedaContest} />
          <Route path="/concursos/lineapoke" component={PKMNCContest} />
          <Route path="/concursos/imagentvp" component={tvpContest} />
          <Route path="/lpb" component={LPB} />
          <Route path="/level" component={Level} />
          <Route path="/consorcio" component={Consorcio} />
          <Route path="/maps" component={Maps} />
          <Route path="/borp" component={BORP} />
          <Route path="/pkmn/pokedex" component={PKMNpokedex} />
          <Route path="/policia" component={Policía} />
          <Route path="/turismo" component={Turismo} />
          <Route path="/patrimonio-panacional" component={Patrimonio} />
          <Route path="/alertas" component={Alertas} />
          <Route path="/elecciones" component={Elecciones} />
          <Route path="/tvp" component={TVP} />
          <Route path="/tvp/paneldecontrol" component={PanelDeControl} />
          <Route path="/dpi" component={DPI} />
          <Route path="/dpi/create" component={CreateDPI} />
          <Route path="/dpi/restore" component={RestoreDPI} />
          <Route path="/carpeta" component={Carpeta} />
          <Route path="/cartera" component={Cartera} />
          <Route path="/registro" component={Registro} />
          <Route path="/tramitacion" component={Tramitacion} />
          <Route path="/portafirmas" component={Portafirmas} />
          <Route path="/verificar" component={Verificar} />
          <Route path="/verificar/:codigo" component={Verificar} />
          <Route path="/acceso" component={Acceso} />
          <Route path="/Igualdad" component={Igualdad} />
          <Route path="/igualdad" component={Igualdad} />
          <Route path="/privacy" component={Privacy} />
          <Route path="/terms" component={Terms} />
          <Route path="/404" component={NotFound} />
          <Route path="/error/:codigo">{() => <PaginaError />}</Route>
          <Route path="/FTech" component={FuerzaTech} />
          <Route path="/ePAN" component={ePAN} />
          <Route path="/Pandora" component={Pandora} />

          <Route component={NotFound} />
        </Switch>
        </Suspense>
        </ConCaptura>
        </TemaGlobalProvider>
      </Router>
    </div>
  );
}

export default App;