import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Si una pantalla falla al dibujarse, enseña un aviso con «Reintentar» en vez de
 * dejar toda la web (o la app) en blanco. `clave` es la ruta: al cambiar de
 * pantalla el aviso desaparece solo.
 *
 * Tras un despliegue, una pestaña abierta puede pedir un trozo de la web que ya
 * no existe («Failed to fetch dynamically imported module»). En ese caso recarga
 * la página una vez para traer la versión nueva.
 */
const TROZO_PERDIDO = /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i;
const MARCA = "cp-recarga-por-version";

type Props = { clave: string; variante?: "web" | "app"; children: ReactNode };
type Estado = { error: Error | null; clave: string };

export default class CapturaFallos extends Component<Props, Estado> {
  state: Estado = { error: null, clave: this.props.clave };

  static getDerivedStateFromError(error: Error) { return { error }; }

  static getDerivedStateFromProps(props: Props, estado: Estado): Partial<Estado> | null {
    return props.clave !== estado.clave ? { error: null, clave: props.clave } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[pantalla]", error, info.componentStack);
    if (navigator.onLine && TROZO_PERDIDO.test(String(error?.message))) {
      try {
        const antes = Number(sessionStorage.getItem(MARCA) || 0);
        if (Date.now() - antes > 30_000) { sessionStorage.setItem(MARCA, String(Date.now())); location.reload(); }
      } catch { /* sin sessionStorage: se queda el aviso */ }
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const app = this.props.variante === "app";
    const inicio = app ? "/app" : "/";
    const sinRed = typeof navigator !== "undefined" && !navigator.onLine;
    return (
      <div role="alert" style={{ minHeight: app ? "70svh" : "60vh", display: "grid", placeItems: "center", padding: 24 }}>
        <div className={app ? "g" : "rounded-2xl border border-border bg-background"}
          style={{ maxWidth: 420, width: "100%", padding: 24, borderRadius: 22, textAlign: "center" }}>
          <p style={{ fontSize: 19, fontWeight: 700, margin: 0 }}>
            {sinRed ? "Sin conexión" : "Esta pantalla no se ha podido mostrar"}</p>
          <p style={{ fontSize: 14, opacity: .75, margin: "10px 0 20px", lineHeight: 1.5 }}>
            {sinRed ? "Esta pantalla no está guardada en el dispositivo. Vuelve a intentarlo cuando tengas conexión."
              : "Ha ocurrido un error inesperado. Vuelve a intentarlo; si sigue pasando, recarga la página."}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className={app ? "ap-btn" : "rounded-xl bg-accent px-5 py-3 font-bold text-black"}
              onClick={() => this.setState({ error: null })}>Reintentar</button>
            <a href={inicio} className={app ? "ap-btn ap-btn-2" : "rounded-xl border border-border px-5 py-3 font-bold"}
              style={{ textDecoration: "none" }}>Ir al inicio</a>
          </div>
        </div>
      </div>
    );
  }
}
