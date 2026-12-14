import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./app.css";
import { registrarPWA } from "../pwa";

// La app vive en /app/ (su propio ámbito de instalación, separado de la web y de la Carpeta).
if (location.pathname === "/app") history.replaceState(null, "", "/app/" + location.search + location.hash);

registrarPWA();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
