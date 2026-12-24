// SEO estático tras `vite build`:
//  · dist/seo/<ruta>.html → copia de index.html con el título, la descripción, el canonical,
//    Open Graph y las migas de pan de cada página (vercel.json sirve cada ruta con su archivo).
//  · dist/sitemap.xml, dist/robots.txt y dist/errores/<código>.html.
// Todo sale de seo/rutas.json, la misma tabla que usa el componente Seo en el navegador.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { paginaErrorHtml } from "../erroresHtml.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(raiz, "dist");
const datos = JSON.parse(readFileSync(join(raiz, "seo/rutas.json"), "utf8"));
const { sitio, rutas, privadas } = datos;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const url = r => sitio + (r.ruta === "/" ? "/" : r.ruta);
const buscar = ruta => rutas.find(r => r.ruta === ruta);

export function migas(r) {
  const cadena = [];
  for (let x = r; x && x.ruta !== "/"; x = x.padre ? buscar(x.padre) : undefined) cadena.unshift(x);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ ruta: "/", migas: "Estado Paniense" }, ...cadena].map((x, i) => ({
      "@type": "ListItem", position: i + 1, name: x.migas ?? x.titulo, item: url(x),
    })),
  };
}

export function htmlDeRuta(base, r) {
  const t = esc(r.titulo), d = esc(r.descripcion), u = esc(url(r));
  let h = base
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${d}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${u}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${t}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${d}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${u}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${t}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${d}`)
    .replace(/(<noscript>\s*<h1>)[^<]*(<\/h1>\s*<p>)[^<]*/, `$1${t}$2${d}`);
  if (r.ruta !== "/") {
    const ld = JSON.stringify(migas(r)).replace(/</g, "\\u003c");
    h = h.replace("</head>", `  <script type="application/ld+json" id="seo-migas">${ld}</script>\n  </head>`);
  }
  return h;
}

export function sitemap(hoy) {
  const filas = rutas.map(r =>
    `  <url><loc>${esc(url(r))}</loc><lastmod>${hoy}</lastmod><changefreq>${r.frecuencia}</changefreq><priority>${r.prioridad}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${filas.join("\n")}\n</urlset>\n`;
}

export function robots() {
  return [
    "User-agent: *",
    "Allow: /",
    // "/app" a secas también taparía /app.webmanifest: se bloquea la carpeta y la ruta exacta.
    ...privadas.flatMap(p => (p === "/app" ? ["Disallow: /app/", "Disallow: /app$"] : [`Disallow: ${p}`])),
    "",
    `Sitemap: ${sitio}/sitemap.xml`,
    "",
  ].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const base = readFileSync(join(dist, "index.html"), "utf8");
  for (const r of rutas) {
    if (r.ruta === "/") continue;
    const archivo = join(dist, "seo", `${r.ruta.slice(1)}.html`);
    mkdirSync(dirname(archivo), { recursive: true });
    writeFileSync(archivo, htmlDeRuta(base, r));
  }
  // Páginas de error estáticas (dist/errores/500.html…), útiles si la web no puede cargar.
  const codigos = Object.keys(JSON.parse(readFileSync(join(raiz, "compartido/errores.json"), "utf8")).errores);
  mkdirSync(join(dist, "errores"), { recursive: true });
  for (const c of codigos) writeFileSync(join(dist, "errores", `${c}.html`), paginaErrorHtml(Number(c)));
  writeFileSync(join(dist, "sitemap.xml"), sitemap(new Date().toISOString().slice(0, 10)));
  writeFileSync(join(dist, "robots.txt"), robots());
  console.log(`SEO: ${rutas.length - 1} páginas, sitemap.xml, robots.txt y ${codigos.length} páginas de error`);
}
