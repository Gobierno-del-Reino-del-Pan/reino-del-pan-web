// Páginas de error en HTML autónomo (sin React), para cuando la web no puede cargar:
// errores del servidor (Express), rutas /auth desconocidas y los archivos dist/errores/*.html.
// Los textos salen de compartido/errores.json, los mismos que usa la web (src/pages/errores).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Mismo patrón que data/roles.json en server.js (Vercel incluye el archivo en la función).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { errores } = JSON.parse(readFileSync(path.resolve(__dirname, "compartido", "errores.json"), "utf-8"));
const DISCORD = "https://discord.gg/RQE6DeqGcN";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const codigoValido = n => (Object.prototype.hasOwnProperty.call(errores, String(n)) ? Number(n) : 500);

export function paginaErrorHtml(codigo) {
  const c = codigoValido(codigo);
  const e = errores[String(c)];
  const servidor = e.tipo === "servidor";
  const principal = c === 401
    ? `<a class="b p" href="/auth/discord">Iniciar sesión con Discord</a>`
    : servidor
      ? `<button class="b p" type="button" onclick="location.reload()">Reintentar</button>`
      : `<a class="b p" href="/">Volver al inicio</a>`;
  const secundario = servidor || c === 401
    ? `<a class="b s" href="/">Inicio</a>`
    : `<button class="b s" type="button" onclick="history.length>1?history.back():location.assign('/')">Página anterior</button>`;
  const discord = servidor || c === 403
    ? `<a class="b s" href="${DISCORD}" target="_blank" rel="noopener noreferrer">${c === 403 ? "Pedir acceso en Discord" : "Avisar en Discord"}</a>`
    : "";
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#630B57" />
<title>${esc(e.etiqueta)} (${c}) · Estado Paniense</title>
<link rel="icon" type="image/svg+xml" href="/logo.svg" />
<style>
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#2A1828}
  body{min-height:100svh;display:flex;flex-direction:column;background:radial-gradient(ellipse 70% 48% at 50% -12%,rgba(99,11,87,.13),transparent 76%),linear-gradient(155deg,#fff 0%,#F8F4F8 52%,#F3EDF3 100%)}
  header,footer{width:100%;max-width:1120px;margin:0 auto;padding:20px 24px;display:flex;align-items:center;justify-content:space-between;gap:12px}
  .marca{display:flex;align-items:center;gap:12px;text-decoration:none;color:#630B57}
  .marca img{width:44px;height:44px}
  .marca small{display:block;font-size:9px;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:#98638F}
  .marca b{font-size:12px;letter-spacing:.08em;text-transform:uppercase}
  main{flex:1;display:grid;place-items:center;padding:24px}
  .caja{width:100%;max-width:980px;display:grid;gap:28px;align-items:center}
  @media(min-width:900px){.caja{grid-template-columns:.85fr 1.15fr}}
  .num{padding:0 .1em 0 0;font-weight:900;font-size:clamp(6rem,20vw,13rem);line-height:.95;letter-spacing:-.08em;text-align:center;background:linear-gradient(148deg,#440A3D 2%,#630B57 48%,#BE84B5 95%);-webkit-background-clip:text;background-clip:text;color:transparent}
  .etq{display:block;text-align:center;font-size:10px;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#805176}
  .panel{background:linear-gradient(135deg,rgba(255,255,255,.88),rgba(255,255,255,.6) 55%,rgba(249,233,246,.72));border:1px solid #fff;border-radius:32px;padding:32px;box-shadow:0 30px 75px -28px rgba(54,19,49,.19)}
  h1{margin:0;font-size:clamp(1.9rem,5vw,3rem);line-height:1.1;letter-spacing:-.04em;font-weight:650;color:#34112E}
  h1 span{color:#630B57}
  p{margin:16px 0 0;line-height:1.75;color:#705F6B;max-width:50ch}
  .acc{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}
  .b{font:inherit;font-size:13px;font-weight:700;border-radius:16px;padding:14px 22px;text-decoration:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
  .p{color:#fff;border:0;background:linear-gradient(145deg,#812676,#630B57 72%,#510747);box-shadow:0 12px 28px -8px rgba(99,11,87,.32)}
  .s{color:#630B57;border:1px solid rgba(99,11,87,.15);background:rgba(255,255,255,.65)}
  .b:focus-visible{outline:3px solid #A6659D;outline-offset:4px}
  .con{margin-top:28px;padding-top:18px;border-top:1px solid rgba(99,11,87,.1);font-size:13px;color:#887585}
  footer{font-size:10px;font-weight:600;letter-spacing:.15em;text-transform:uppercase;color:#967C90}
  @media(max-width:520px){.panel{padding:24px;border-radius:26px}.b{width:100%}}
</style>
</head>
<body>
<header>
  <a class="marca" href="/" aria-label="Estado Paniense: volver al inicio"><img src="/logo.svg" alt="" /><span><small>Artis Panis</small><b>Estado Paniense</b></span></a>
</header>
<main><div class="caja">
  <div><span class="etq">${esc(e.etiqueta)}</span><div class="num" aria-hidden="true">${c}</div></div>
  <section class="panel" aria-labelledby="t">
    <h1 id="t">${esc(e.titulo)} <span>${esc(e.destacado)}</span></h1>
    <p>${esc(e.texto)}</p>
    <div class="acc">${principal}${secundario}${discord}</div>
    <div class="con">${esc(e.consejo)}</div>
  </section>
</div></main>
<footer><span>Estado Paniense · Artis Panis</span><span>Error ${c}</span></footer>
</body>
</html>
`;
}
