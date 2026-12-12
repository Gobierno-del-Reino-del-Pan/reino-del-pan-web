import React from "react";
import ReactDOM from "react-dom/client";
import { Buffer } from "buffer";

import App from "./App";
import "./index.css";
import "./theme/tema-global.css";
import "./theme/tema-paginas.css";
import { MasaAuthProvider } from "../context/MasaAuthContext";
import { registrarPWA } from "./pwa";

window.Buffer = window.Buffer || Buffer;
registrarPWA();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MasaAuthProvider>
      <App />
    </MasaAuthProvider>
  </React.StrictMode>,
);