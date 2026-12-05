import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";

/** Rendering failure is isolated from Header/Footer and the rest of WEBPAN. */
export class MapBoundary extends Component<
  { children: ReactNode },
  { failed: boolean; attempt: number }
> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("No se pudo dibujar el mapa", error, info.componentStack);
  }
  render() {
    if (this.state.failed)
      return (
        <div className="panmap-error" role="alert">
          <h2>No se pudo mostrar el mapa</h2>
          <p>Puedes volver a cargar esta vista sin abandonar la página.</p>
          <button
            onClick={() =>
              this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))
            }
          >
            Reintentar mapa
          </button>
        </div>
      );
    return (
      <div key={this.state.attempt} className="panmap-map-root">
        {this.props.children}
      </div>
    );
  }
}
