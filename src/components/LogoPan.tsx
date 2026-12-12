import type { CSSProperties } from "react";
import logoSvg from "../assets/logo-pan.svg?raw";

/**
 * Escudo de Artis Panis en SVG en línea.
 * Los colores salen de --logo-ink (escudo) y --logo-letters (lema),
 * así cada tema puede repintarlo sin otra imagen.
 */
export default function LogoPan({ className = "", titulo, style }: { className?: string; titulo?: string; style?: CSSProperties }) {
  return (
    <span
      className={`logo-pan ${className}`}
      style={style}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
      dangerouslySetInnerHTML={{ __html: logoSvg }}
    />
  );
}
