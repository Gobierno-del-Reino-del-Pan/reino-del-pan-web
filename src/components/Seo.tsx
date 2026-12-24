import { useEffect } from "react";
import { useLocation } from "wouter";
import datos from "../../seo/rutas.json";

// SEO de cada página: título, descripción, canonical, Open Graph y migas de pan (JSON-LD).
// La misma tabla (seo/rutas.json) genera en el build el HTML de cada ruta, el sitemap y el robots.txt.

type Ruta = { ruta: string; titulo: string; descripcion: string; migas?: string; padre?: string };

const SITIO = datos.sitio;
const RUTAS = datos.rutas as Ruta[];
const ALIAS = datos.alias as Record<string, string>;
const PRIVADAS = datos.privadas as string[];

const normal = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
const buscar = (p: string) => RUTAS.find(r => r.ruta.toLowerCase() === p.toLowerCase());

function meta(atributo: "name" | "property", clave: string, valor: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${atributo}="${clave}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(atributo, clave);
    document.head.appendChild(el);
  }
  el.content = valor;
}

function enlace(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

function migasJsonLd(r: Ruta) {
  const cadena: Ruta[] = [];
  let actual: Ruta | undefined = r;
  while (actual && actual.ruta !== "/") {
    cadena.unshift(actual);
    actual = actual.padre ? buscar(actual.padre) : undefined;
  }
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ ruta: "/", migas: "Estado Paniense" } as Ruta, ...cadena].map((x, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: x.migas ?? x.titulo,
      item: SITIO + (x.ruta === "/" ? "/" : x.ruta),
    })),
  };
}

export default function Seo() {
  const [ubicacion] = useLocation();

  useEffect(() => {
    const p = normal(ubicacion);
    const destino = ALIAS[p] ?? p;
    const r = buscar(destino);
    const privada = PRIVADAS.some(x => p === x || p.startsWith(x + "/"));
    const url = SITIO + (r ? (r.ruta === "/" ? "/" : r.ruta) : destino);

    // Páginas privadas o desconocidas: que Google no las indexe (evita «soft 404»).
    // Los partidos sin web propia (/partidos/xxx) mantienen el título que pone su página.
    const esPartido = /^\/partidos\/[^/]+$/i.test(destino);
    meta("name", "robots", r ? "index, follow, max-image-preview:large" : privada || !esPartido ? "noindex, follow" : "index, follow");
    enlace("canonical", url);
    meta("property", "og:url", url);

    if (r) {
      document.title = r.titulo;
      meta("name", "description", r.descripcion);
      meta("property", "og:title", r.titulo);
      meta("property", "og:description", r.descripcion);
      meta("name", "twitter:title", r.titulo);
      meta("name", "twitter:description", r.descripcion);
    }

    let ld = document.getElementById("seo-migas") as HTMLScriptElement | null;
    if (r && r.ruta !== "/") {
      if (!ld) {
        ld = document.createElement("script");
        ld.type = "application/ld+json";
        ld.id = "seo-migas";
        document.head.appendChild(ld);
      }
      ld.textContent = JSON.stringify(migasJsonLd(r));
    } else ld?.remove();
  }, [ubicacion]);

  return null;
}
