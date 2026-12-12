/** Temas de la Carpeta Ciudadana.
 * Un tema son tres decisiones: color de acento, color de fondo y modo claro u oscuro.
 * Todo lo demás (superficies, textos, bordes) se deriva para que siempre se lea bien.
 */
import type { CSSProperties } from "react";

export type TemaCarpeta = { id: string; nombre: string; acento: string; fondo: string; oscuro: boolean };
export type EstadoTemas = { activo: string; personalizados: TemaCarpeta[] };

export const TEMA_ORIGINAL = "p-lavanda";
export const MAX_TEMAS_PROPIOS = 8;
const CACHE_KEY = "carpeta-tema-v1";

export const TEMAS_PREDEFINIDOS: TemaCarpeta[] = [
  { id: "p-lavanda", nombre: "Lavanda", acento: "#6e447f", fondo: "#f5eff7", oscuro: false },
  { id: "p-oceano", nombre: "Océano", acento: "#1f6f99", fondo: "#eef5f9", oscuro: false },
  { id: "p-bosque", nombre: "Bosque", acento: "#2f6b4a", fondo: "#eff5f0", oscuro: false },
  { id: "p-atardecer", nombre: "Atardecer", acento: "#c2553a", fondo: "#fbf1ea", oscuro: false },
  { id: "p-pan", nombre: "Pan dorado", acento: "#9a6a12", fondo: "#fbf5e6", oscuro: false },
  { id: "p-noche", nombre: "Noche", acento: "#b39cff", fondo: "#15121d", oscuro: true },
  { id: "p-medianoche", nombre: "Medianoche", acento: "#5cc3e6", fondo: "#0d1a22", oscuro: true },
  { id: "p-carbon", nombre: "Carbón", acento: "#f0b44c", fondo: "#171717", oscuro: true },
];

export const ESTADO_INICIAL: EstadoTemas = { activo: TEMA_ORIGINAL, personalizados: [] };

export function buscarTema(estado: EstadoTemas, id: string): TemaCarpeta {
  return TEMAS_PREDEFINIDOS.find(t => t.id === id) ?? estado.personalizados.find(t => t.id === id) ?? TEMAS_PREDEFINIDOS[0];
}

export function nuevoIdTema() {
  return `c-${Math.random().toString(36).slice(2, 10)}`;
}

function luminancia(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores: 4,5 es el mínimo recomendado para texto. */
export function contraste(a: string, b: string) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Variables CSS del tema. El tema original no se toca: conserva el diseño Liquid Glass tal cual. */
export function variablesTema(t: TemaCarpeta): CSSProperties | undefined {
  if (t.id === TEMA_ORIGINAL) return undefined;
  const sobreAcento = contraste(t.acento, "#ffffff") >= contraste(t.acento, "#17131c") ? "#ffffff" : "#17131c";
  const v = t.oscuro ? {
    "--t-ink": "#f2eff7", "--t-muted": "#b4adbf",
    "--t-surface": "color-mix(in srgb, var(--t-bg) 82%, white 6%)",
    "--t-surface-2": "rgba(255,255,255,.055)", "--t-surface-solid": "color-mix(in srgb, var(--t-bg) 90%, white)",
    "--t-edge": "rgba(255,255,255,.11)", "--t-accent-text": "color-mix(in srgb, var(--t-accent) 78%, white)",
    "--t-shadow": "0 18px 50px rgba(0,0,0,.35)",
  } : {
    "--t-ink": "#29222f", "--t-muted": "#6c6475",
    "--t-surface": "rgba(255,255,255,.66)",
    "--t-surface-2": "rgba(255,255,255,.58)", "--t-surface-solid": "#ffffff",
    "--t-edge": "rgba(255,255,255,.9)", "--t-accent-text": "color-mix(in srgb, var(--t-accent) 82%, black)",
    "--t-shadow": "0 18px 56px rgba(40,30,60,.08)",
  };
  return { "--t-accent": t.acento, "--t-bg": t.fondo, "--t-on-accent": sobreAcento, ...v, colorScheme: t.oscuro ? "dark" : "light" } as CSSProperties;
}

export function leerCache(): EstadoTemas | null {
  try {
    const x = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return x && typeof x.activo === "string" && Array.isArray(x.personalizados) ? x : null;
  } catch { return null; }
}
export function guardarCache(estado: EstadoTemas) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(estado)); } catch { /* modo privado */ }
}

/** Capa de tema: solo actúa con data-themed="true", sobre el CSS original de la Carpeta. */
export const CSS_TEMAS = `
.cp-page[data-themed=true]{--cp-ink:var(--t-ink);--cp-muted:var(--t-muted);--cp-edge:var(--t-edge);color:var(--t-ink);background:radial-gradient(ellipse 620px 540px at 96% 4%,color-mix(in srgb,var(--t-accent) 22%,transparent),transparent 74%),radial-gradient(ellipse 600px 520px at 0% 30%,color-mix(in srgb,var(--t-accent) 12%,transparent),transparent 74%),radial-gradient(ellipse 680px 520px at 65% 97%,color-mix(in srgb,var(--t-accent) 16%,transparent),transparent 74%),var(--t-bg)}
.cp-page[data-themed=true] .cp-glass{background:var(--t-surface);border-color:var(--t-edge);box-shadow:var(--t-shadow),inset 0 1px 0 color-mix(in srgb,white 18%,transparent)}
.cp-page[data-themed=true] .cp-glass::before{opacity:.35}
.cp-page[data-themed=true] .cp-hero::after{background:radial-gradient(circle,color-mix(in srgb,var(--t-accent) 26%,transparent),transparent 70%)}
.cp-page[data-themed=true] :is(.cp-mini,.cp-fact,.cp-tab,.cp-role,.cp-person-row,.cp-certificate,.cp-poke-card,.cp-public-result,.cp-public-hero,.cp-public-favorites>div,.cp-hero-pokemon,.cp-input,.cp-btn-light,.cp-upload-tile,.cp-favorite-poke,.cp-edition,.cp-registry-logo,.cp-rotomi-logo,.cp-pet-name,.cp-tema-card){background:var(--t-surface-2);border-color:var(--t-edge);color:var(--t-ink)}
.cp-page[data-themed=true] .cp-panel-action>svg{stroke:var(--t-accent-text)}
.cp-page[data-themed=true] :is(.cp-tab,.cp-btn-light,.cp-public-result,.cp-upload-tile):hover{background:color-mix(in srgb,var(--t-accent) 12%,var(--t-surface-2))}
.cp-page[data-themed=true] .cp-poke-card[data-shiny=true]{background:color-mix(in srgb,#f3c648 18%,var(--t-surface-2))}
.cp-page[data-themed=true] :is(.cp-eyebrow,.cp-hero-topline,.cp-mini-head,.cp-pokemon-topline,.cp-money-below span,.cp-favorite-link,.cp-title em,.cp-upload-tile,.cp-shiny-label){color:var(--t-accent-text)}
.cp-page[data-themed=true] :is(.cp-handle,.cp-fact small,.cp-person-row small,.cp-certificate small,.cp-poke-meta,.cp-progress-label,.cp-level-progress small,.cp-mini-points small,.cp-nav-intro>div>p:last-child,.cp-public-result small,.cp-label,.cp-upload-tile small,.cp-fav-placeholder,.cp-upload-preview,.cp-hero-split,.cp-search-wrap>svg){color:var(--t-muted)}
.cp-page[data-themed=true] :is(.cp-money-below b,.cp-panel-title,.cp-title,.cp-name){color:var(--t-ink)!important}
.cp-page[data-themed=true] :is(.cp-tab[data-active=true],.cp-btn:not(.cp-btn-light):not(.cp-btn-red)){background:var(--t-accent);border-color:var(--t-accent);color:var(--t-on-accent)}
.cp-page[data-themed=true] .cp-btn:not(.cp-btn-light):not(.cp-btn-red):hover{background:color-mix(in srgb,var(--t-accent) 84%,black);border-color:color-mix(in srgb,var(--t-accent) 84%,black)}
.cp-page[data-themed=true] .cp-id-chip{background:linear-gradient(120deg,color-mix(in srgb,var(--t-accent) 42%,black),color-mix(in srgb,var(--t-accent) 58%,black) 58%,color-mix(in srgb,var(--t-accent) 72%,black));border-color:color-mix(in srgb,white 14%,transparent)}
.cp-page[data-themed=true] .cp-progress-track{background:color-mix(in srgb,var(--t-accent) 14%,transparent);border-color:color-mix(in srgb,var(--t-accent) 12%,transparent)}
.cp-page[data-themed=true] .cp-progress-track>span{background:linear-gradient(90deg,color-mix(in srgb,var(--t-accent) 55%,white),var(--t-accent))}
.cp-page[data-themed=true] .cp-money-below{border-top-color:color-mix(in srgb,var(--t-accent) 18%,transparent)}
.cp-page[data-themed=true] .cp-notice{background:color-mix(in srgb,var(--t-accent) 10%,transparent);border-color:color-mix(in srgb,var(--t-accent) 16%,transparent);color:var(--t-ink)}
.cp-page[data-themed=true] .cp-input:focus{background:var(--t-surface-solid);border-color:var(--t-accent);outline-color:color-mix(in srgb,var(--t-accent) 22%,transparent)}
.cp-page[data-themed=true] :where(button,a,input):focus-visible{outline-color:color-mix(in srgb,var(--t-accent) 60%,transparent)}
.cp-page[data-themed=true] .cp-dialog{background:var(--t-surface-solid);border-color:var(--t-edge);color:var(--t-ink)}
.cp-page[data-themed=true] .cp-pet-area{background:linear-gradient(180deg,color-mix(in srgb,var(--t-accent) 14%,var(--t-surface-2)),var(--t-surface-2) 68%,color-mix(in srgb,#5fae74 30%,var(--t-surface-2)) 69%);border-color:var(--t-edge)}
.cp-page[data-themed=true] .cp-public-privacy{background:color-mix(in srgb,var(--t-accent) 9%,transparent);color:var(--t-muted)}
.cp-page[data-themed=true] .cp-danger{background:color-mix(in srgb,#d9475f 14%,transparent);color:color-mix(in srgb,#d9475f 70%,var(--t-ink));border-color:color-mix(in srgb,#d9475f 30%,transparent)}

/* Editor de temas (sirve también con el tema original). */
.cp-tema-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.cp-tema-card{position:relative;width:100%;height:100%;display:flex;flex-direction:column;gap:10px;min-width:0;padding:10px;border-radius:19px;border:1px solid rgba(143,114,158,.18);background:rgba(255,255,255,.55);color:var(--cp-ink);text-align:left;cursor:pointer;transition:transform .16s,border-color .16s}
.cp-tema-card:hover{transform:translateY(-2px)}
.cp-tema-card[data-active=true]{border-color:var(--t-accent,#6e447f);box-shadow:0 0 0 2px var(--t-accent,#6e447f)!important}
.cp-tema-mini{position:relative;height:74px;border-radius:13px;overflow:hidden;border:1px solid rgba(0,0,0,.06)}
.cp-tema-mini i{position:absolute;display:block;border-radius:6px}
.cp-tema-mini .a{left:9px;top:10px;width:42%;height:11px}
.cp-tema-mini .b{left:9px;top:28px;width:62%;height:7px;opacity:.5}
.cp-tema-mini .c{left:9px;bottom:10px;width:28%;height:15px;border-radius:7px}
.cp-tema-mini .d{right:9px;bottom:10px;width:34%;height:36px;border-radius:9px}
.cp-tema-card strong{font-size:12px;font-weight:760;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-tema-card small{font-size:10px;color:var(--cp-muted)}
.cp-tema-check{position:absolute;top:16px;right:16px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--t-accent,#6e447f);color:var(--t-on-accent,#fff)}
.cp-tema-delete{position:absolute;top:16px;left:16px;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;border:0;background:rgba(0,0,0,.45);color:#fff;cursor:pointer}
.cp-tema-editor{display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,.8fr);gap:22px;align-items:start}
.cp-tema-colors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.cp-color-field{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:14px;border:1px solid rgba(131,102,147,.27);background:rgba(255,255,255,.75)}
.cp-color-field input[type=color]{width:38px;height:38px;padding:0;border:0;border-radius:10px;background:none;cursor:pointer;flex-shrink:0}
.cp-color-field input[type=color]::-webkit-color-swatch-wrapper{padding:0}.cp-color-field input[type=color]::-webkit-color-swatch{border:1px solid rgba(0,0,0,.12);border-radius:10px}
.cp-color-field input[type=text]{width:100%;min-width:0;border:0;outline:0;background:none;color:inherit;font-size:13px;font-weight:700;text-transform:uppercase;font-variant-numeric:tabular-nums}
.cp-page[data-themed=true] .cp-color-field{background:var(--t-surface-2);border-color:var(--t-edge)}
.cp-mode-switch{display:inline-flex;padding:4px;gap:4px;border-radius:13px;border:1px solid rgba(131,102,147,.22);background:rgba(255,255,255,.5)}
.cp-mode-switch button{border:0;border-radius:9px;padding:8px 14px;background:none;color:inherit;font-size:12px;font-weight:720;cursor:pointer}
.cp-mode-switch button[data-active=true]{background:var(--t-accent,#64406f);color:var(--t-on-accent,#fff)}
.cp-page[data-themed=true] .cp-mode-switch{background:var(--t-surface-2);border-color:var(--t-edge)}
.cp-tema-preview{border-radius:22px;padding:16px;display:grid;gap:10px;border:1px solid rgba(0,0,0,.06)}
.cp-tema-preview .chip{border-radius:16px;padding:16px;font-size:11px;letter-spacing:.1em;font-weight:760}
.cp-tema-preview .chip b{display:block;font-size:20px;letter-spacing:.04em;margin-top:12px}
.cp-tema-preview .row{display:flex;gap:8px;flex-wrap:wrap}
.cp-tema-preview .row span{border-radius:11px;padding:8px 12px;font-size:11px;font-weight:740}
.cp-contrast{font-size:11px;line-height:1.5}
@media(max-width:900px){.cp-tema-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.cp-tema-editor{grid-template-columns:1fr}}
@media(max-width:560px){.cp-tema-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-tema-colors{grid-template-columns:1fr}}
`;
