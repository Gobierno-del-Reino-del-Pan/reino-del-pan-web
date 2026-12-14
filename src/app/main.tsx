import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./app.css";
import { registrarPWA } from "../pwa";
import { irAlDominioAire } from "../aire";

// Aiяǝ tiene su propio dominio: si se abre desde la web, se pasa allí.
const saliendo = irAlDominioAire();
// La app vive en /app/ (su propio ámbito de instalación, separado de la web y de la Carpeta).
if (location.pathname === "/app") history.replaceState(null, "", "/app/" + location.search + location.hash);

if (!saliendo) {
  registrarPWA();
  createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
}
