// Iconos del mapa: una sola familia de trazo (24 × 24, trazo 2, extremos redondos).
const trazos = {
  monumento:
    '<path d="M3 21h18M5 21v-9M9.5 21v-9M14.5 21v-9M19 21v-9M3 10l9-6 9 6z"/>',
  aeropuerto:
    '<path d="M12 3c1 0 1.6.9 1.6 2v4.4L21 14v2l-7.4-2.2V18l2.2 1.7V21L12 20l-3.8 1v-1.3l2.2-1.7v-4.2L3 16v-2l7.4-4.6V5c0-1.1.6-2 1.6-2z"/>',
  puerto:
    '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4.5 14a7.5 7.5 0 0 0 15 0"/>',
  hospital:
    '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  estacion:
    '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10h12M9.5 13.5h.01M14.5 13.5h.01M9 17l-2 4M15 17l2 4"/>',
  estadio:
    '<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="4" ry="2.2"/><path d="M12 6v3.8M12 14.2V18"/>',
  naturaleza: '<path d="M12 22v-5M12 2 6.5 10H9l-4 6h14l-4-6h2.5z"/>',
  fabrica:
    '<path d="M3 21V11l5 3v-3l5 3v-3l5 3V4h3v17z"/><path d="M7 17h2M12 17h2"/>',
  plaza: '<path d="M6 22V3M6 4h11l-2.5 4 2.5 4H6"/>',
  pico: '<path d="m3 20 6.5-11 3.5 6 2.5-4L21 20z"/>',
  rio: '<path d="M3 8c3-2.5 6 2.5 9 0s6-2.5 9 0M3 15c3-2.5 6 2.5 9 0s6-2.5 9 0"/>',
  mar: '<path d="M2 10c2.5-2 5 2 7.5 0s5-2 7.5 0 3 1 5 0M2 16c2.5-2 5 2 7.5 0s5-2 7.5 0 3 1 5 0"/>',
  region:
    '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  ciudad:
    '<path d="M3 21h18M5 21V9l5-3v15M10 21V4l9 4v13M13 10h3M13 14h3M7 12h1M7 16h1"/>',
  pueblo: '<path d="M4 21V11l8-6 8 6v10z"/><path d="M10 21v-5h4v5"/>',
  distrito:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>',
  carretera: '<path d="M7 3 4 21M17 3l3 18M12 4v3M12 10.5v3M12 17v3"/>',
  ferri: '<path d="M4 15h16l-2 5H6zM7 15V9h10v6M12 9V4"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  capas: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  casa: '<path d="M3 11 12 3l9 8M5 9.5V21h14V9.5"/>',
  enlace:
    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  volver: '<path d="M15 6l-6 6 6 6"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  luna: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  leyenda:
    '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  explorar: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  ruta: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  regla:
    '<path d="m3 17 14-14 4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>',
  superficie: '<path d="M4 7 12 3l8 5-2 11H7z"/><circle cx="4" cy="7" r="1"/><circle cx="20" cy="8" r="1"/>',
  estrella:
    '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  historial: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  ubicacion: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  copiar: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  intercambiar: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
} as const;

export type Icono = keyof typeof trazos;

/** SVG en texto, para iconos de Leaflet y para `dangerouslySetInnerHTML`. */
export function svg(nombre: Icono, tam = 16) {
  return `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${trazos[nombre]}</svg>`;
}
