import { createLucideIcon } from "lucide-react";

/** Pokéball con el mismo trazo que los iconos de lucide (se usa como cualquier otro). */
const Pokeball = createLucideIcon("Pokeball", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "contorno" }],
  ["path", { d: "M2 12h7", key: "izquierda" }],
  ["path", { d: "M15 12h7", key: "derecha" }],
  ["circle", { cx: "12", cy: "12", r: "3", key: "boton" }],
]);

export default Pokeball;
