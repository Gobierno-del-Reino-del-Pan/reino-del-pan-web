import PaginaError from "./errores/PaginaError";

// Página 404: usa la página de errores común (src/pages/errores).
export default function NotFound() {
  return <PaginaError codigo={404} />;
}
