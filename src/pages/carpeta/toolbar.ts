/**
 * En el móvil, las pestañas de la Carpeta se convierten en una barra flotante
 * inferior al estilo «Liquid Glass» de iOS: cápsula translúcida con desenfoque,
 * brillo en el borde superior y la pestaña activa como una lente más clara.
 * En escritorio no cambia nada.
 */
export const CSS_TOOLBAR = `
@media (max-width: 620px) {
  .cp-page .cp-main { padding-bottom: 40px; }
  .cp-page { padding-bottom: calc(92px + env(safe-area-inset-bottom)); }
  .cp-page nav.cp-tabs {
    position: fixed; z-index: 70; left: 50%; transform: translateX(-50%);
    bottom: calc(10px + env(safe-area-inset-bottom));
    width: calc(100% - 20px); max-width: 480px; margin: 0;
    display: flex; flex-wrap: nowrap; gap: 2px; padding: 5px;
    overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x proximity;
    scrollbar-width: none; -webkit-overflow-scrolling: touch;
    border-radius: 30px;
    background:
      linear-gradient(180deg, rgba(255,255,255,.58) 0%, rgba(255,255,255,.30) 55%, rgba(255,255,255,.38) 100%);
    -webkit-backdrop-filter: blur(22px) saturate(190%) brightness(1.05);
    backdrop-filter: blur(22px) saturate(190%) brightness(1.05);
    border: 1px solid rgba(255,255,255,.62);
    box-shadow:
      0 14px 34px rgba(36,18,52,.20), 0 2px 8px rgba(36,18,52,.10),
      inset 0 1px 0 rgba(255,255,255,.95), inset 0 -1px 1px rgba(255,255,255,.30),
      inset 0 0 18px rgba(255,255,255,.18);
  }
  .cp-page nav.cp-tabs::-webkit-scrollbar { display: none; }
  .cp-page nav.cp-tabs .cp-tab {
    flex: 1 0 auto; min-width: 46px; height: 46px; scroll-snap-align: center;
    gap: 0; padding: 0 10px;
    border: 0; border-radius: 26px; background: transparent;
    color: rgba(46,32,54,.72); font-size: 10px; font-weight: 650; letter-spacing: -.01em; line-height: 1.1;
    white-space: nowrap; box-shadow: none !important;
    transition: background .22s ease, color .22s ease, transform .18s cubic-bezier(.3,1.4,.5,1);
    -webkit-tap-highlight-color: transparent;
  }
  .cp-page nav.cp-tabs .cp-tab:first-child { margin-left: auto; }
  .cp-page nav.cp-tabs .cp-tab:last-child { margin-right: auto; }
  .cp-page nav.cp-tabs .cp-tab svg { width: 23px; height: 23px; stroke-width: 1.9; flex: none; }
  /* Solo iconos: el nombre queda para lectores de pantalla y como título. */
  .cp-page nav.cp-tabs .cp-tab-label {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  .cp-page nav.cp-tabs .cp-tab:hover { background: transparent; }
  .cp-page nav.cp-tabs .cp-tab:active { transform: scale(.92); }
  .cp-page nav.cp-tabs .cp-tab[data-active=true] {
    color: #5b2f68; border: 0; font-weight: 750;
    background: linear-gradient(180deg, rgba(150,96,170,.20), rgba(150,96,170,.11)), rgba(255,255,255,.55);
    box-shadow: inset 0 1px 0 rgba(255,255,255,1), inset 0 0 0 .5px rgba(255,255,255,.7), 0 2px 10px rgba(36,18,52,.12) !important;
  }
  .cp-page nav.cp-tabs .cp-tab:focus-visible { outline: 2px solid rgba(100,64,111,.55); outline-offset: -2px; }

  /* Temas: el cristal toma el color de fondo del tema (claro u oscuro). */
  .cp-page[data-themed=true] nav.cp-tabs {
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--t-ink) 12%, transparent), color-mix(in srgb, var(--t-ink) 4%, transparent)),
      color-mix(in srgb, var(--t-bg) 52%, transparent);
    border-color: color-mix(in srgb, var(--t-ink) 18%, transparent);
    box-shadow:
      0 14px 34px rgba(0,0,0,.32), 0 2px 8px rgba(0,0,0,.14),
      inset 0 1px 0 color-mix(in srgb, var(--t-ink) 30%, transparent),
      inset 0 0 18px color-mix(in srgb, var(--t-ink) 6%, transparent);
  }
  .cp-page[data-themed=true] nav.cp-tabs .cp-tab { background: transparent; color: var(--t-muted); border: 0; }
  .cp-page[data-themed=true] nav.cp-tabs .cp-tab[data-active=true] {
    color: var(--t-accent-text);
    background: linear-gradient(180deg, color-mix(in srgb, var(--t-ink) 18%, transparent), color-mix(in srgb, var(--t-ink) 9%, transparent));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--t-ink) 28%, transparent), 0 2px 10px rgba(0,0,0,.18) !important;
  }

  /* Sin desenfoque disponible o con «reducir transparencia»: cristal más opaco. */
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    .cp-page nav.cp-tabs { background: rgba(255,255,255,.94); }
    .cp-page[data-themed=true] nav.cp-tabs { background: color-mix(in srgb, var(--t-bg) 94%, var(--t-ink)); }
  }
  @media (prefers-reduced-transparency: reduce) {
    .cp-page nav.cp-tabs { background: rgba(255,255,255,.95); }
    .cp-page[data-themed=true] nav.cp-tabs { background: color-mix(in srgb, var(--t-bg) 95%, var(--t-ink)); }
  }
}
`;

/** Cabecera de la Carpeta en el móvil: más compacta y sin huecos vacíos. */
export const CSS_HERO_MOVIL = `
@media (max-width: 620px) {
  .cp-page .cp-hero { padding: 20px 16px; gap: 16px; }
  .cp-page .cp-hero-pokemon {
    display: grid; grid-template-columns: minmax(0,1fr) auto; grid-template-areas: "top top" "poke link";
    align-items: center; gap: 6px 10px; min-height: 0; padding: 12px 14px; text-align: left;
  }
  .cp-page .cp-hero-pokemon .cp-pokemon-topline { grid-area: top; justify-content: flex-start; }
  .cp-page .cp-hero-pokemon > :is(.cp-favorite-poke, .cp-fav-placeholder) { grid-area: poke; justify-self: start; flex-direction: row; justify-content: flex-start; align-items: center; min-width: 0; max-width: 100%; }
  .cp-page .cp-hero-pokemon .cp-favorite-poke .cp-pokemon-small { width: 52px; height: 50px; }
  .cp-page .cp-hero-pokemon .cp-fav-placeholder img { width: 40px; height: 42px; }
  .cp-page .cp-hero-pokemon .cp-favorite-link { grid-area: link; white-space: nowrap; font-size: 11px; }
  .cp-page .cp-mini-stats { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
  .cp-page .cp-mini { padding: 14px; border-radius: 19px; }
  .cp-page .cp-mini-level { grid-column: 1 / -1; }
  .cp-page .cp-mini-level .cp-money-below { display: none; }
  .cp-page .cp-mini.cp-mini-money { display: flex; }
  .cp-page :is(.cp-mini-points, .cp-mini-money) strong { font-size: clamp(18px, 5.6vw, 24px); }
  .cp-page :is(.cp-mini-points, .cp-mini-money) small { margin-top: 8px; font-size: 10px; display: block; line-height: 1.4; }
  .cp-page .cp-mini-money small { color: var(--cp-muted, #7b6d82); }
  .cp-page[data-themed=true] .cp-mini-money small { color: var(--t-muted); }
  .cp-page .cp-mini-level strong { display: inline-block; }
}
`;
