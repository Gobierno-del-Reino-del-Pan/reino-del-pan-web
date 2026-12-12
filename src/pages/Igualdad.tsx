import Header from "../components/Header";
import Footer from "../components/Footer";
import { Link } from "wouter";
import {
  Accessibility, ArrowLeft, ArrowRight, ArrowUpRight, Ear, Flag, HandHeart, Heart,
  MessageCircleWarning, Phone, Scale, ShieldCheck, Sparkles, Users,
} from "lucide-react";

/**
 * Ministerio de Igualdad del Estado Paniense.
 * Usa las variables del tema global (--tm-*) con la identidad morada como respaldo,
 * así sigue el tema que tenga elegido cada ciudadano.
 */

const AREAS = [
  { icon: Scale, titulo: "Igualdad de género", texto: "Mismas oportunidades, cargos y voz para todas las personas, sin importar su género." },
  { icon: Flag, titulo: "Diversidad LGTBI+", texto: "Un Estado donde cada ciudadano puede ser quien es, con respeto a su identidad y orientación." },
  { icon: Accessibility, titulo: "Accesibilidad", texto: "Espacios, eventos y servicios digitales pensados para que nadie se quede fuera." },
  { icon: Users, titulo: "Convivencia y no discriminación", texto: "Tolerancia cero con el acoso, el racismo y cualquier trato degradante en la comunidad." },
] as const;

const COMPROMISOS = [
  "Revisar que las normas y procesos del Estado traten a todos los ciudadanos por igual.",
  "Atender y acompañar a quien sufra discriminación o acoso dentro de la comunidad.",
  "Promover la participación equilibrada en gobierno, partidos, concursos y eventos.",
  "Divulgar fechas y campañas de sensibilización a través del Boletín y TVP.",
];

const PASOS = [
  { n: "01", titulo: "Guarda pruebas", texto: "Haz capturas de los mensajes o situaciones, con fecha y nombre de usuario." },
  { n: "02", titulo: "Avisa al equipo", texto: "Escribe a moderación en el servidor oficial de Discord o acude a la Policía Nacional del Pan." },
  { n: "03", titulo: "Te acompañamos", texto: "Se revisa el caso con discreción y se aplican las medidas que correspondan." },
];

export default function Igualdad() {
  const goBack = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  };

  return (
    <div className="ig-page flex min-h-screen flex-col">
      <Header />
      <main className="ig-main flex-1" id="contenido-igualdad">
        <div className="ig-ambient" aria-hidden="true" />
        <div className="ig-shell">
          <div className="ig-utility">
            <button type="button" className="ig-back" onClick={goBack}><ArrowLeft size={15} aria-hidden="true" /> Volver</button>
            <nav className="ig-breadcrumb" aria-label="Ruta de navegación"><Link href="/gobierno">Gobierno</Link><span>/</span><strong>Igualdad</strong></nav>
          </div>

          <section className="ig-hero ig-glass" aria-labelledby="ig-title">
            <div className="ig-hero-copy">
              <span className="ig-eyebrow"><span className="ig-dot" /> ESTADO PANIENSE · GOBIERNO</span>
              <h1 id="ig-title">Ministerio de <span>Igualdad</span></h1>
              <p className="ig-lead">Trabajamos para que cada ciudadano del Estado Paniense tenga los mismos derechos, el mismo respeto y las mismas oportunidades, dentro y fuera de la pantalla.</p>
              <div className="ig-actions">
                <a href="#ig-ayuda" className="ig-btn ig-btn-primary">Pedir ayuda <ArrowRight size={16} aria-hidden="true" /></a>
                <a href="#ig-areas" className="ig-btn ig-btn-ghost">Nuestras áreas</a>
              </div>
            </div>
            <div className="ig-hero-art" aria-hidden="true">
              <div className="ig-ring ig-ring-a" /><div className="ig-ring ig-ring-b" />
              <div className="ig-seal"><Scale strokeWidth={1.3} /></div>
              <div className="ig-stripes">{["#e3463c", "#f19a3e", "#f5d04c", "#4caf6a", "#3d7fd9", "#7d4fc4"].map(c => <i key={c} style={{ background: c }} />)}</div>
            </div>
          </section>

          <section className="ig-status ig-glass" aria-label="Estado del ministerio">
            <span className="ig-pill"><span className="ig-pill-dot" /> EN CONSTITUCIÓN</span>
            <p>El ministerio forma parte de la administración provisional del Estado. Mientras se nombra a su equipo, sus funciones las coordinan los moderadores y la Dirección de Reformas. Cualquier aviso llega igualmente al equipo de moderación.</p>
          </section>

          <section id="ig-areas" className="ig-section" aria-labelledby="ig-areas-title">
            <div className="ig-section-head">
              <span className="ig-kicker"><Sparkles size={15} aria-hidden="true" /> ÁREAS DE TRABAJO</span>
              <h2 id="ig-areas-title">Lo que <span>defendemos</span></h2>
            </div>
            <div className="ig-grid">
              {AREAS.map(({ icon: Icon, titulo, texto }) => (
                <article key={titulo} className="ig-card ig-glass">
                  <span className="ig-card-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="ig-duo" aria-label="Compromisos y canal de avisos">
            <div className="ig-glass ig-panel">
              <span className="ig-kicker"><HandHeart size={15} aria-hidden="true" /> COMPROMISOS</span>
              <h2>Nuestro <span>compromiso</span></h2>
              <ul className="ig-list">{COMPROMISOS.map(c => <li key={c}><ShieldCheck size={17} aria-hidden="true" /><span>{c}</span></li>)}</ul>
            </div>
            <div id="ig-ayuda" className="ig-glass ig-panel">
              <span className="ig-kicker"><MessageCircleWarning size={15} aria-hidden="true" /> CANAL DE AVISOS</span>
              <h2>¿Has sufrido <span>discriminación</span>?</h2>
              <ol className="ig-steps">{PASOS.map(p => <li key={p.n}><b>{p.n}</b><div><strong>{p.titulo}</strong><p>{p.texto}</p></div></li>)}</ol>
              <div className="ig-actions">
                <a href="https://discord.gg/RQE6DeqGcN" target="_blank" rel="noopener noreferrer" className="ig-btn ig-btn-primary">Avisar en Discord <ArrowUpRight size={15} aria-hidden="true" /></a>
                <Link href="/policia" className="ig-btn ig-btn-ghost">Policía Nacional del Pan</Link>
              </div>
            </div>
          </section>

          <section className="ig-help" aria-labelledby="ig-help-title">
            <div className="ig-help-head">
              <Heart size={20} aria-hidden="true" />
              <div>
                <h2 id="ig-help-title">Si es algo grave, fuera del juego</h2>
                <p>El Estado Paniense es una comunidad online. Si tú o alguien que conoces está en peligro real, contacta con los servicios oficiales de tu país. Estos son los de España, gratuitos y confidenciales:</p>
              </div>
            </div>
            <div className="ig-phones">
              <a href="tel:112" className="ig-phone"><Phone size={16} aria-hidden="true" /><b>112</b><span>Emergencias</span></a>
              <a href="tel:016" className="ig-phone"><Phone size={16} aria-hidden="true" /><b>016</b><span>Violencia de género · no aparece en la factura</span></a>
              <a href="tel:028" className="ig-phone"><Phone size={16} aria-hidden="true" /><b>028</b><span>Atención a personas LGTBI</span></a>
              <a href="tel:900202010" className="ig-phone"><Ear size={16} aria-hidden="true" /><b>900 20 20 10</b><span>Fundación ANAR · menores de edad</span></a>
            </div>
          </section>
        </div>
      </main>
      <Footer />

      <style>{`
        .ig-page{--ig-a:var(--tm-accent,#630B57);--ig-at:var(--tm-accent-text,#630B57);--ig-on:var(--tm-on-accent,#fff);--ig-ink:var(--tm-ink,#2E2130);--ig-muted:var(--tm-muted,#675766);--ig-line:var(--tm-line,rgba(99,11,87,.1));--ig-surface:var(--tm-surface,rgba(255,255,255,.78));--ig-solid:var(--tm-surface-solid,#fff);--ig-edge:var(--tm-edge,rgba(255,255,255,.92));--ig-shadow:var(--tm-shadow,rgba(67,23,65,.09));color:var(--ig-ink);background:var(--tm-bg,#F9F6F9);font-family:var(--body-font,system-ui,sans-serif)}
        .ig-page *,.ig-page *::before,.ig-page *::after{box-sizing:border-box}
        .ig-main{position:relative;isolation:isolate;overflow:hidden;padding:clamp(28px,4.5vw,64px) 16px 90px;background:linear-gradient(140deg,var(--tm-bg,#FCFAFC),var(--tm-bg-2,#F5EFF6))}
        .ig-ambient{position:absolute;z-index:-1;top:-140px;right:-120px;width:min(640px,80vw);height:440px;border-radius:50%;filter:blur(90px);background:color-mix(in srgb,var(--ig-a) 15%,transparent);pointer-events:none}
        .ig-shell{width:min(1180px,100%);margin:0 auto;display:grid;gap:22px}
        .ig-glass{background:var(--ig-surface);border:1px solid var(--ig-edge);box-shadow:0 14px 44px var(--ig-shadow);-webkit-backdrop-filter:blur(20px) saturate(150%);backdrop-filter:blur(20px) saturate(150%)}
        .ig-utility{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
        .ig-back{display:inline-flex;align-items:center;gap:8px;border-radius:99px;padding:10px 16px;border:1px solid var(--ig-line);background:color-mix(in srgb,var(--ig-solid) 70%,transparent);color:var(--ig-muted);font-size:12px;font-weight:700;cursor:pointer}
        .ig-back:hover{color:var(--ig-at)}
        .ig-breadcrumb{display:flex;gap:9px;font-size:11px;letter-spacing:.07em;text-transform:uppercase;font-weight:700;color:var(--ig-muted)}
        .ig-breadcrumb a{color:inherit;text-decoration:none}.ig-breadcrumb a:hover{color:var(--ig-at)}.ig-breadcrumb strong{color:var(--ig-at)}
        .ig-hero{position:relative;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(220px,.65fr);gap:24px;align-items:center;border-radius:34px;padding:clamp(28px,5vw,68px);overflow:hidden}
        .ig-eyebrow,.ig-kicker{display:inline-flex;align-items:center;gap:9px;font-size:10px;letter-spacing:.18em;font-weight:800;color:var(--ig-at);text-transform:uppercase}
        .ig-dot{width:7px;height:7px;border-radius:50%;background:var(--ig-a);box-shadow:0 0 0 5px color-mix(in srgb,var(--ig-a) 14%,transparent)}
        .ig-page h1,.ig-page h2,.ig-page h3{font-size-adjust:none;font-family:var(--display-font,serif);font-weight:500;letter-spacing:-.035em;color:var(--ig-ink);margin:0}
        .ig-page h1 span,.ig-page h2 span{color:var(--ig-at)}
        .ig-hero h1{margin-top:18px;font-size:clamp(54px,7.4vw,96px);line-height:.98}
        .ig-lead{max-width:580px;margin:22px 0 0;color:var(--ig-muted);font-size:clamp(14px,1.3vw,16px);line-height:1.85}
        .ig-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:26px}
        .ig-btn{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:0 18px;border-radius:14px;font-size:12px;font-weight:800;text-decoration:none;transition:transform .2s,box-shadow .2s,background .2s}
        .ig-btn:hover{transform:translateY(-2px)}
        .ig-btn-primary{background:var(--ig-a);color:var(--ig-on);box-shadow:0 8px 20px var(--ig-shadow)}
        .ig-btn-ghost{border:1px solid var(--ig-line);color:var(--ig-at);background:color-mix(in srgb,var(--ig-solid) 65%,transparent)}
        .ig-hero-art{position:relative;display:grid;place-items:center;min-height:270px}
        .ig-ring{position:absolute;aspect-ratio:1;border-radius:50%;border:1px solid color-mix(in srgb,var(--ig-a) 18%,transparent)}
        .ig-ring-a{width:min(290px,100%)}.ig-ring-b{width:min(225px,78%);border-style:dashed}
        .ig-seal{display:grid;place-items:center;width:150px;height:150px;max-width:60%;border-radius:42px;transform:rotate(-8deg);background:linear-gradient(145deg,var(--ig-solid),color-mix(in srgb,var(--ig-a) 16%,var(--ig-solid)));box-shadow:0 20px 50px var(--ig-shadow)}
        .ig-seal svg{width:70px;height:70px;color:var(--ig-at);transform:rotate(8deg)}
        .ig-stripes{position:absolute;bottom:14px;display:flex;gap:4px}.ig-stripes i{display:block;width:22px;height:5px;border-radius:9px}
        .ig-status{display:flex;align-items:center;gap:18px;border-radius:24px;padding:18px 24px;flex-wrap:wrap}
        .ig-status p{flex:1;min-width:240px;margin:0;font-size:13px;line-height:1.7;color:var(--ig-muted)}
        .ig-pill{display:inline-flex;align-items:center;gap:8px;border-radius:99px;padding:8px 12px;font-size:9.5px;font-weight:800;letter-spacing:.1em;color:#98681E;background:rgba(254,245,227,.8);border:1px solid rgba(166,111,32,.2)}
        .ig-pill-dot{width:7px;height:7px;border-radius:50%;background:#CD9339}
        html[data-tema="oscuro"] .ig-pill{background:rgba(205,147,57,.12);color:#e9b866}
        .ig-section{display:grid;gap:18px;margin-top:20px}
        .ig-section-head h2,.ig-panel h2{font-size:clamp(38px,4.2vw,56px);line-height:1.02;margin-top:10px}
        .ig-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
        .ig-card{border-radius:26px;padding:24px;display:flex;flex-direction:column;gap:10px;min-width:0}
        .ig-card-icon{display:grid;place-items:center;width:48px;height:48px;border-radius:16px;color:var(--ig-at);background:color-mix(in srgb,var(--ig-a) 12%,var(--ig-solid));border:1px solid var(--ig-line);margin-bottom:8px}
        .ig-page .ig-card h3{font-family:var(--body-font,system-ui,sans-serif);font-weight:800;letter-spacing:-.02em;font-size:17px;line-height:1.3}
        .ig-card p{margin:0;font-size:13px;line-height:1.7;color:var(--ig-muted)}
        .ig-duo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:20px}
        .ig-panel{border-radius:28px;padding:clamp(22px,3.4vw,38px);min-width:0}
        .ig-list{list-style:none;padding:0;margin:22px 0 0;display:grid;gap:13px}
        .ig-list li{display:flex;gap:11px;font-size:14px;line-height:1.65;color:var(--ig-muted)}
        .ig-list svg{flex:none;margin-top:3px;color:var(--ig-at)}
        .ig-steps{list-style:none;padding:0;margin:20px 0 0;display:grid;gap:12px}
        .ig-steps li{display:flex;gap:14px;align-items:flex-start}
        .ig-steps b{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:13px;font-size:12px;color:var(--ig-on);background:var(--ig-a)}
        .ig-steps strong{display:block;font-size:14px;color:var(--ig-ink)}
        .ig-steps p{margin:3px 0 0;font-size:13px;line-height:1.6;color:var(--ig-muted)}
        .ig-help{margin-top:20px;border-radius:28px;padding:clamp(22px,3.4vw,36px);background:color-mix(in srgb,var(--ig-a) 9%,var(--ig-solid));border:1px solid var(--ig-line)}
        .ig-help-head{display:flex;gap:14px;align-items:flex-start}.ig-help-head>svg{flex:none;margin-top:6px;color:var(--ig-at)}
        .ig-help h2{font-size:clamp(32px,3.4vw,44px);line-height:1.05}
        .ig-help-head p{margin:8px 0 0;font-size:13px;line-height:1.7;color:var(--ig-muted);max-width:760px}
        .ig-phones{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:20px}
        .ig-phone{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:2px 10px;padding:14px 16px;border-radius:18px;background:var(--ig-solid);border:1px solid var(--ig-line);text-decoration:none;color:var(--ig-ink);transition:transform .2s,border-color .2s}
        .ig-phone:hover{transform:translateY(-2px);border-color:var(--ig-a)}
        .ig-phone svg{grid-row:1/3;color:var(--ig-at)}
        .ig-phone b{font-size:20px;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
        .ig-phone span{font-size:11px;line-height:1.4;color:var(--ig-muted)}
        .ig-page a:focus-visible,.ig-page button:focus-visible{outline:3px solid var(--ig-a);outline-offset:3px}
        @media(max-width:1000px){.ig-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ig-phones{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:760px){.ig-hero{grid-template-columns:1fr}.ig-hero-art{min-height:220px}.ig-duo{grid-template-columns:1fr}}
        @media(max-width:480px){.ig-grid,.ig-phones{grid-template-columns:1fr}}
        @media(prefers-reduced-motion:reduce){.ig-page *{transition:none!important}}
      `}</style>
    </div>
  );
}
