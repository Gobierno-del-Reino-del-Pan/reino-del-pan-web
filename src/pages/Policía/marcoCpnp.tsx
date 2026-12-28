import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

/**
 * Identidad visual del CPNP, compartida por /policia y por los trámites del DPI
 * (/dpi/create y /dpi/restore). Azul #011E64 con el morado #630B57.
 */
export const ESTILOS_CPNP = `
        @font-face {
          font-family: 'POLNAC';
          src: url('/Policía/POLNAC.ttf') format('truetype');
          font-weight: 400;
          font-style: normal;
          font-display: swap;
        }
        .cpnp-page {
          --cpnp-blue: #011E64;
          --cpnp-violet: #630B57;
          --cpnp-ink: #17213B;
          --cpnp-subtle: #526078;
          --cpnp-line: rgba(52, 62, 103, .13);
          position: relative;
          isolation: isolate;
          color: var(--cpnp-ink);
          background:
            radial-gradient(ellipse 68% 39% at 5% 12%, rgba(99,11,87,.105), transparent 80%),
            radial-gradient(ellipse 55% 45% at 94% 30%, rgba(1,30,100,.09), transparent 82%),
            linear-gradient(150deg, #FAF8FC 0%, #F5F7FC 48%, #FBF8FC 100%);
        }
        .cpnp-page *, .cpnp-page *::before, .cpnp-page *::after { box-sizing: border-box; }
        .cpnp-page .cpnp-type { font-family: 'POLNAC', 'RMNeue', Inter, system-ui, sans-serif; }
        .cpnp-page .cpnp-glass {
          background: linear-gradient(135deg, rgba(255,255,255,.84), rgba(255,255,255,.59) 57%, rgba(247,243,253,.70));
          border: 1px solid rgba(255,255,255,.92);
          -webkit-backdrop-filter: blur(24px) saturate(155%);
          backdrop-filter: blur(24px) saturate(155%);
          box-shadow: inset 0 1px 0 rgba(255,255,255,.95), inset 0 -1px 0 rgba(30,36,90,.035),
            0 14px 46px -24px rgba(19,30,76,.22), 0 2px 9px rgba(19,30,76,.04);
        }
        .cpnp-page .cpnp-surface { border-radius: 26px; }
        .cpnp-page .cpnp-focus:focus-visible { outline: 3px solid #9E73AA; outline-offset: 4px; }
        .cpnp-page .cpnp-back {
          display: inline-flex; align-items: center; gap: 9px; flex-shrink: 0;
          color: var(--cpnp-blue); font-size: 12px; font-weight: 750;
          border: 1px solid rgba(1,30,100,.16); background: rgba(255,255,255,.68);
          border-radius: 999px; padding: 11px 15px; transition: transform .2s, background .2s;
        }
        .cpnp-page .cpnp-back:hover { background: white; transform: translateX(-2px); }
        .cpnp-page .cpnp-navlink {
          display: inline-flex; align-items: center; min-height: 38px;
          border-radius: 999px; padding: 8px 14px; font-size: 12px; font-weight: 700;
          color: #3C4965; white-space: nowrap; transition: background .2s, color .2s;
        }
        .cpnp-page .cpnp-navlink:hover { background: rgba(1,30,100,.075); color: var(--cpnp-blue); }
        .cpnp-page .cpnp-hero {
          position: relative; overflow: hidden; border-radius: 34px;
          background: radial-gradient(circle at 88% 15%, rgba(159,124,202,.31), transparent 35%),
            linear-gradient(120deg, #011642, #011E64 52%, #32104F 100%);
          color: white;
          box-shadow: 0 26px 55px -27px rgba(1,30,100,.43);
        }
        .cpnp-page .cpnp-hero::before {
          content: ''; position: absolute; pointer-events: none; inset: 1px;
          border: 1px solid rgba(255,255,255,.17); border-radius: inherit;
          background: linear-gradient(to bottom, rgba(255,255,255,.085), transparent 34%);
        }
        .cpnp-page .cpnp-action {
          display: inline-flex; align-items: center; justify-content: center; gap: 10px;
          min-height: 49px; border-radius: 15px; padding: 12px 19px;
          font-size: 12px; line-height: 1.35; font-weight: 800; text-align: center;
          transition: transform .2s, background .2s, box-shadow .2s;
        }
        .cpnp-page .cpnp-action:hover { transform: translateY(-2px); }
        .cpnp-page .cpnp-action-primary { background: white; color: var(--cpnp-blue); box-shadow: 0 9px 25px rgba(0,0,0,.14); }
        .cpnp-page .cpnp-action-primary:hover { background: #F0E7F7; }
        .cpnp-page .cpnp-action-secondary { color: white; border: 1px solid rgba(255,255,255,.36); background: rgba(255,255,255,.12); backdrop-filter: blur(12px); }
        .cpnp-page .cpnp-action-secondary:hover { background: rgba(255,255,255,.2); }
        .cpnp-page .cpnp-tag { display: inline-flex; align-items: center; gap: 7px; color: #630B57; background: rgba(99,11,87,.065); border: 1px solid rgba(99,11,87,.11); border-radius: 99px; padding: 7px 11px; font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
        .cpnp-page .cpnp-news { transition: transform .25s, border-color .25s, box-shadow .25s; border: 1px solid var(--cpnp-line); }
        .cpnp-page .cpnp-news:hover { transform: translateY(-3px); border-color: rgba(99,11,87,.25); box-shadow: 0 15px 25px -18px rgba(29,22,65,.18); }
        .cpnp-page .cpnp-track { width: 100%; height: 7px; overflow: hidden; border-radius: 99px; background: rgba(1,30,100,.075); }
        .cpnp-page .cpnp-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #011E64, #630B57); }
        .cpnp-page .cpnp-strike { text-decoration: line-through; text-decoration-thickness: 1.5px; text-decoration-color: #B17AA8; text-decoration-skip-ink: none; }
        .cpnp-page a { text-decoration: none; }
        .cpnp-page .cpnp-body { width: 100%; max-width: 1216px; margin-inline: auto; padding-inline: clamp(16px, 3vw, 32px); }

        /* Formularios de trámites (crear y recuperar DPI) */
        .cpnp-page .cpnp-card { padding: clamp(18px, 4vw, 30px); }
        .cpnp-page .cpnp-label { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 700; color: #3C4965; }
        .cpnp-page .cpnp-input {
          width: 100%; min-height: 48px; border-radius: 14px; padding: 11px 14px;
          font-size: 14px; color: var(--cpnp-ink); background: rgba(255,255,255,.85);
          border: 1px solid rgba(1,30,100,.16); outline: none; transition: border-color .2s, box-shadow .2s;
          color-scheme: light;
        }
        .cpnp-page .cpnp-input::placeholder { color: #8A93A8; }
        .cpnp-page .cpnp-input:focus { border-color: var(--cpnp-blue); box-shadow: 0 0 0 3px rgba(1,30,100,.12); }
        .cpnp-page .cpnp-input[aria-invalid="true"], .cpnp-page .cpnp-input-error { border-color: #B4233A; }
        .cpnp-page .cpnp-input:disabled { opacity: .65; }
        .cpnp-page .cpnp-error { margin-top: 5px; font-size: 12px; font-weight: 600; color: #A42135; }
        .cpnp-page .cpnp-enlace { color: var(--cpnp-violet); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
        .cpnp-page .cpnp-btn {
          display: inline-flex; width: 100%; align-items: center; justify-content: center; gap: 10px;
          min-height: 52px; border-radius: 15px; padding: 13px 20px; font-size: 14px; font-weight: 800;
          color: white; background: linear-gradient(120deg, #011642, #011E64 52%, #32104F);
          box-shadow: 0 12px 26px -14px rgba(1,30,100,.55); transition: transform .2s, opacity .2s; cursor: pointer;
        }
        .cpnp-page .cpnp-btn:hover:not(:disabled) { transform: translateY(-2px); }
        .cpnp-page .cpnp-btn:disabled { opacity: .6; cursor: default; }
        .cpnp-page .cpnp-btn-sec {
          display: inline-flex; width: 100%; align-items: center; justify-content: center; gap: 10px;
          min-height: 52px; border-radius: 15px; padding: 13px 20px; font-size: 14px; font-weight: 800;
          color: var(--cpnp-blue); background: rgba(255,255,255,.8); border: 1px solid rgba(1,30,100,.22); cursor: pointer;
          transition: background .2s;
        }
        .cpnp-page .cpnp-btn-sec:hover { background: white; }
        .cpnp-page .cpnp-hero-tramite { border-radius: 28px; }
        @media (max-width: 639px) {
          .cpnp-page .cpnp-surface { border-radius: 21px; }
          .cpnp-page .cpnp-hero { border-radius: 25px; }
          .cpnp-page .cpnp-action { width: 100%; }
          .cpnp-page .cpnp-back { padding: 10px 12px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cpnp-page *, .cpnp-page *::before, .cpnp-page *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; }
        }
      `;

/** Franja oficial y cabecera del CPNP. `children` va en el centro (p. ej. un menú). */
export function CabeceraCpnp({ children, volver = "/" }: { children?: ReactNode; volver?: string }) {
  return (
    <>
      <div className="border-b border-[#011E64]/10 bg-white/55 px-4 py-2.5">
        <div className="cpnp-body flex items-center justify-center gap-2 text-center text-[10px] sm:text-xs font-semibold tracking-[.06em] text-[#465171]">
          <img src="/flag.png" alt="" className="h-3.5 w-[21px] shrink-0 rounded-[2px] object-cover" />
          <span>Web oficial del Gobierno del Estado Paniense · Ministerio del Interior y Defensa</span>
        </div>
      </div>
      <header className="relative z-20 px-3 pt-3 sm:px-5 sm:pt-5">
        <div className="cpnp-glass cpnp-surface cpnp-body flex min-h-[72px] items-center justify-between gap-3 py-3 sm:min-h-[86px]">
          <a href="/policia" aria-label="Inicio de la Policía Nacional del Pan" className="cpnp-focus flex min-w-0 items-center gap-3 sm:gap-4 rounded-xl">
            <img src="/Policía/POLNAC.png" alt="" className="h-11 w-11 shrink-0 object-contain sm:h-14 sm:w-14" />
            <span className="min-w-0">
              <span className="cpnp-type block text-[22px] leading-[1.05] font-bold tracking-tight text-[#011E64] sm:text-[29px]">CPNP</span>
              <span className="mt-1 block text-[9px] font-bold uppercase tracking-[.12em] text-[#630B57] sm:text-[11px]">Estado Paniense</span>
            </span>
          </a>
          {children}
          <a href={volver} className="cpnp-back cpnp-focus" aria-label={volver === "/" ? "Volver al portal principal" : "Volver"}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden min-[360px]:inline">Volver</span>
          </a>
        </div>
      </header>
    </>
  );
}

/** Página de trámite del CPNP: cabecera, título en banda azul y el formulario en una tarjeta. */
export function TramiteCpnp({ etiqueta, accion, titulo, descripcion, children }: {
  etiqueta: string; accion: string; titulo: string; descripcion: ReactNode; children: ReactNode;
}) {
  return (
    <div className="cpnp-page flex-1 flex flex-col min-w-0">
      <style>{ESTILOS_CPNP}</style>
      <CabeceraCpnp volver="/policia" />
      <main className="cpnp-body flex-1 pb-16 pt-5 sm:pb-20 sm:pt-7">
        <div className="mx-auto max-w-2xl">
          <section className="cpnp-hero cpnp-hero-tramite px-5 py-7 sm:px-9 sm:py-9">
            <div className="relative z-10">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-[10px] font-bold uppercase tracking-[.15em] text-white/90">
                {etiqueta}
              </span>
              <h1 className="mt-4">
                <span className="block text-lg font-bold normal-case tracking-normal text-white/90 sm:text-xl" style={{ fontFamily: "'RMNeue', Inter, system-ui, sans-serif" }}>{accion}</span>
                <span className="cpnp-type block text-[clamp(2.6rem,10vw,4.2rem)] font-bold leading-[1.02] tracking-[-.03em]">{titulo}</span>
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-white/85">{descripcion}</p>
            </div>
          </section>
          <div className="cpnp-glass cpnp-surface cpnp-card mt-5 space-y-4">{children}</div>
          <p className="mt-6 text-center text-xs leading-6 text-[#697187]">CPNP · Policía Nacional del Pan · Servicio de identificación</p>
        </div>
      </main>
    </div>
  );
}
