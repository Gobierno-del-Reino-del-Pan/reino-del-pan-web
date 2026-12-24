import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "wouter";
import LogoPan from "./LogoPan";

// Conservamos los enlaces originales y los iconos vectoriales.
const SOCIALS = [
  { href: "https://x.com/gov_pan", label: "Twitter / X", path: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.514l-5.106-6.694-5.934 6.694H2.88l7.644-8.769-8.16-10.731h6.514l4.888 6.465L15.939 2.25h2.305zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z", brandClass: "social-x" },
  { href: "https://www.instagram.com/gov_pan", label: "Instagram", path: "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077", brandClass: "social-instagram" },
  { href: "https://www.tiktok.com/@gov_pan", label: "TikTok", path: "M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.78 1.52V6.77a4.85 4.85 0 01-1.01-.08z", brandClass: "social-tiktok" },
  { href: "https://www.youtube.com/@gov_pan", label: "YouTube", path: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z", brandClass: "social-youtube" },
  { href: "https://discord.gg/RQE6DeqGcN", label: "Discord", path: "M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z", brandClass: "social-discord" },
  { href: "https://www.twitch.tv/televisionpaniense", label: "Twitch", path: "M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z", brandClass: "social-twitch" },
];

const IMPORTANT_LINKS = [
  { label: "Ministerio de Economía, Comercio y Empresa", href: "https://mineco.duckdns.org/", isExternal: true },
  { label: "Ministerio de Transformación Digital", href: "https://mitd.duckdns.org/", isExternal: true },
  { label: "Enciclopan", href: "https://enciclopan.duckdns.org/", isExternal: true },
  { label: "Policía Nacional del Pan", href: "/policia", isExternal: false },
];

const LEGAL_LINKS = [
  { label: "Política de Privacidad", href: "/privacy" },
  { label: "Términos y Condiciones", href: "/terms" },
];

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#630B57] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FBF6FA]";

// <Link> para rutas internas y <a> para destinos externos.
function FooterLink({ href, external = false, children }: { href: string; external?: boolean; children: ReactNode; }) {
  const className = `pan-footer-link group relative inline-flex max-w-full items-center rounded-md py-1.5 text-[13px] leading-relaxed ${focusRing}`;
  if (external) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{children}<span className="ml-1 text-[10px] opacity-40" aria-hidden="true">↗</span></a>;
  }
  return <Link href={href} className={className}>{children}</Link>;
}

export default function Footer() {
  const reduceMotion = useReducedMotion();
  const rise = {
    initial: { opacity: 0, y: reduceMotion ? 0 : 14 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: reduceMotion ? 0 : 0.55, ease: "easeOut" as const },
  };

  return (
    <footer className="pan-footer relative isolate overflow-hidden border-t border-[#630B57]/10 px-4 pb-5 pt-14 text-[#291524] sm:px-6 sm:pt-20" aria-label="Pie de página">
      <style>{`
        .pan-footer {
          background: linear-gradient(135deg, #FCF9FB 0%, #F4ECF3 51%, #F9F3F8 100%);
        }
        /* Bloqueo: el CSS de cada página (p. ej. ".lvl-page h2" o "* {font-size-adjust:none}")
           no puede cambiar el footer. Selectores dobles para ganar en especificidad. */
        .pan-footer.pan-footer { font-family: var(--body-font); line-height: 1.5; text-align: left; letter-spacing: normal; }
        .pan-footer.pan-footer, .pan-footer.pan-footer * { box-sizing: border-box; font-size-adjust: none; font-family: var(--body-font) !important; }
        /* Títulos de columna con la misma letra que el resto de la web (antes usaban la decorativa). */
        .pan-footer.pan-footer .pan-footer-label {
          margin: 0 0 1rem; font-size: 11px; line-height: 1.5;
          font-weight: 800; text-transform: uppercase; letter-spacing: .16em;
        }
        .pan-footer.pan-footer ul { margin: 0; padding: 0; list-style: none; }
        .pan-footer.pan-footer .pan-footer-text { margin: 1.5rem 0 0; }
        .pan-footer.pan-footer .pan-footer-note { margin: .75rem 0 0; }
        .pan-footer.pan-footer .pan-footer-copy { margin: 0; }
        .pan-footer::before {
          content: ""; pointer-events: none; position: absolute; inset: 0;
          background: radial-gradient(ellipse at 12% 12%, rgba(166,101,157,.17), transparent 42%),
                      radial-gradient(ellipse at 88% 80%, rgba(99,11,87,.09), transparent 43%);
        }
        .pan-footer-glass {
          position: relative; isolation: isolate;
          background: linear-gradient(135deg, rgba(255,255,255,.78), rgba(255,255,255,.48) 52%, rgba(255,255,255,.66));
          border: 1px solid rgba(255,255,255,.90);
          box-shadow: inset 0 1px 0 rgba(255,255,255,.96), inset 0 -1px 0 rgba(99,11,87,.035),
                      0 20px 55px -26px rgba(83,12,71,.19), 0 2px 8px rgba(69,12,61,.045);
          -webkit-backdrop-filter: blur(28px) saturate(175%);
          backdrop-filter: blur(28px) saturate(175%);
        }
        .pan-footer-glass::before {
          content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
          background: linear-gradient(155deg, rgba(255,255,255,.6), transparent 29%, rgba(99,11,87,.025) 85%);
          z-index: -1;
        }
        .pan-footer-mark {
          background: linear-gradient(145deg,rgba(255,255,255,.96),rgba(241,211,236,.67));
          border: 1px solid rgba(255,255,255,.9);
          box-shadow: inset 0 1px 0 #fff, 0 6px 22px rgba(99,11,87,.13);
          transition: transform .3s cubic-bezier(.2,.8,.2,1), box-shadow .3s ease;
        }
        .pan-footer-brand:hover .pan-footer-mark { transform: translateY(-2px) rotate(-3deg); box-shadow: 0 10px 26px rgba(99,11,87,.21); }
        .pan-footer-strike { text-decoration: line-through; text-decoration-color: #A6659D; text-decoration-thickness: 2px; text-decoration-skip-ink: none; opacity: .8; }
        .pan-footer.pan-footer .pan-footer-label { color: #7D5276; }
        .pan-footer-link { color: #685365; transition: color .2s ease, transform .2s ease; }
        .pan-footer-link:hover { color: #630B57; transform: translateX(3px); }
        .pan-footer-link::after {
          content: ""; position: absolute; left: 0; bottom: 3px; width: 0; height: 1px;
          background: #A6659D; transition: width .24s ease;
        }
        .pan-footer-link:hover::after { width: 100%; }
        .pan-footer-social {
          display: inline-flex; align-items: center; justify-content: center;
          width: 43px; height: 43px; border-radius: 15px; color: #630B57;
          background: linear-gradient(135deg,rgba(255,255,255,.75),rgba(248,233,245,.65));
          border: 1px solid rgba(255,255,255,.92);
          box-shadow: inset 0 1px rgba(255,255,255,.9), 0 4px 14px rgba(99,11,87,.07);
          -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
          transition: transform .22s ease, color .22s ease, background .22s ease, box-shadow .22s ease;
        }
        .pan-footer-social:hover { transform: translateY(-3px); color: white; box-shadow: 0 8px 18px rgba(99,11,87,.16); }
        .pan-footer-social.social-x:hover { background: #171717; }
        .pan-footer-social.social-instagram:hover { background: radial-gradient(circle at 30% 107%, #fdf497 0%, #fd5949 45%, #d6249f 60%, #285AEB 90%); }
        .pan-footer-social.social-tiktok:hover { background: #FF0050; }
        .pan-footer-social.social-discord:hover { background: #5865F2; }
        .pan-footer-social.social-twitch:hover { background: #9146FF; }
        .pan-footer-social.social-youtube:hover { background: #FF0000; }
        .pan-footer-bottom { border-top: 1px solid rgba(99,11,87,.11); }
        @media (prefers-reduced-motion: reduce) {
          .pan-footer-mark,.pan-footer-link,.pan-footer-link::after,.pan-footer-social { transition: none !important; }
          .pan-footer-brand:hover .pan-footer-mark, .pan-footer-link:hover, .pan-footer-social:hover { transform: none; }
        }
        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
          .pan-footer-glass { background: #FDF9FC; }
          .pan-footer-social { background: #F8EBF4; }
        }
      `}</style>

      <div className="pan-footer-orb pointer-events-none absolute -left-20 top-0 h-72 w-72 rounded-full bg-[#A6659D]/15 blur-[90px]" aria-hidden="true" />
      <div className="pan-footer-orb pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-[#630B57]/10 blur-[110px]" aria-hidden="true" />

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="pan-footer-glass overflow-hidden rounded-[30px] p-6 sm:rounded-[36px] sm:p-9 lg:p-12">
          <div className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent" aria-hidden="true" />
          <div className="grid gap-12 lg:grid-cols-[1.12fr_1.45fr] lg:gap-12 xl:gap-20">
            <motion.div {...rise} className="flex min-w-0 flex-col items-start">
              <Link href="/" aria-label="Ir al inicio de Artis Panis" className={`pan-footer-brand group inline-flex items-center gap-3.5 rounded-xl ${focusRing}`}>
                <span className="pan-footer-mark grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[20px]">
                  <LogoPan className="logo-pan-footer block h-12 w-12" />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="pan-footer-eyebrow text-[10px] font-semibold uppercase tracking-[.3em] text-[#8C6488]">ARTIS PANIS</span>
                  <span className="pan-footer-name flex flex-wrap items-baseline gap-x-1.5 text-[17px] font-extrabold uppercase tracking-[.055em] text-[#630B57] sm:text-lg">
                    ESTADO PANIENSE
                  </span>
                </span>
              </Link>
              <p className="pan-footer-text mt-6 max-w-sm text-[13px] leading-7 text-[#6F5B6C] sm:text-sm">
                Infraestructura digital y registro institucional oficial. Coordinando el desarrollo tecnológico, legal y administrativo del ecosistema.
              </p>
              <div className="pan-footer-pill mt-7 flex items-center gap-2 rounded-full border border-[#630B57]/10 bg-white/55 px-4 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#7D5276] shadow-[inset_0_1px_0_rgba(255,255,255,.9)]">
                <span className="pan-footer-dot h-1.5 w-1.5 rounded-full bg-[#630B57]" aria-hidden="true" />
                Desde 2025
              </div>
            </motion.div>

            <motion.div {...rise} className="grid min-w-0 grid-cols-1 gap-10 sm:grid-cols-2 xl:grid-cols-[1.45fr_.85fr_.9fr] xl:gap-8">
              <nav aria-label="Enlaces importantes">
                <h2 className="pan-footer-label mb-4 text-[11px] font-extrabold uppercase">Enlaces importantes</h2>
                <ul className="space-y-1.5">
                  {IMPORTANT_LINKS.map(link => (
                    <li key={link.href}><FooterLink href={link.href} external={link.isExternal}>{link.label}</FooterLink></li>
                  ))}
                </ul>
                <p className="pan-footer-note mt-3 text-[11px] italic text-[#988693]">Más en el futuro...</p>
              </nav>

              <div>
                <h2 className="pan-footer-label mb-4 text-[11px] font-extrabold uppercase">Comunidad</h2>
                <ul className="flex flex-wrap gap-2" aria-label="Redes sociales">
                  {SOCIALS.map(social => (
                    <li key={social.label}>
                      {social.href.startsWith("/") ? (
                        <Link href={social.href} className={`pan-footer-social ${social.brandClass} ${focusRing}`} aria-label={social.label} title={social.label}>
                          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d={social.path} /></svg>
                        </Link>
                      ) : (
                        <a href={social.href} target="_blank" rel="noopener noreferrer" className={`pan-footer-social ${social.brandClass} ${focusRing}`} aria-label={social.label} title={social.label}>
                          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d={social.path} /></svg>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <nav aria-label="Enlaces legales">
                <h2 className="pan-footer-label mb-4 text-[11px] font-extrabold uppercase">Legal</h2>
                <ul className="space-y-1.5">
                  {LEGAL_LINKS.map(link => (
                    <li key={link.href}><FooterLink href={link.href}>{link.label}</FooterLink></li>
                  ))}
                </ul>
              </nav>
            </motion.div>
          </div>

          <div className="pan-footer-bottom mt-12 flex flex-col items-start justify-between gap-4 pt-6 sm:flex-row sm:items-center">
            <p className="pan-footer-copy text-[11px] leading-relaxed text-[#816D7C]">
              <strong className="font-semibold text-[#630B57]">ESTADO PANIENSE</strong>{" "}
              © {new Date().getFullYear()} · Todos los derechos reservados.
            </p>
            <span className="pan-footer-pill rounded-full border border-[#630B57]/10 bg-white/45 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#886580]">
              EST. 2025
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
