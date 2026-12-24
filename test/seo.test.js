// SEO: la tabla seo/rutas.json, las rutas de vercel.json y el HTML generado van a la par.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const datos = JSON.parse(readFileSync(new URL('../seo/rutas.json', import.meta.url), 'utf8'));
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const { htmlDeRuta, sitemap, robots, migas } = await import('../scripts/seo.mjs');

test('SEO: cada página indexable tiene su ruta en vercel.json y viceversa', () => {
  const enVercel = vercel.routes.filter(r => String(r.dest ?? '').startsWith('/seo/'))
    .map(r => ({ src: r.src, dest: r.dest }));
  const esperadas = datos.rutas.filter(r => r.ruta !== '/')
    .map(r => ({ src: `^${r.ruta}/?$`, dest: `/seo${r.ruta}.html` }));
  assert.deepEqual(enVercel, esperadas);
  const fs = vercel.routes.findIndex(r => r.handle === 'filesystem');
  assert.ok(vercel.routes.findIndex(r => String(r.dest ?? '').startsWith('/seo/')) < fs);
});

test('SEO: títulos y descripciones únicos, con longitud adecuada y sin el nombre antiguo', () => {
  const titulos = new Set(), descs = new Set();
  for (const r of datos.rutas) {
    assert.ok(!titulos.has(r.titulo), `título repetido: ${r.titulo}`); titulos.add(r.titulo);
    assert.ok(!descs.has(r.descripcion), `descripción repetida: ${r.ruta}`); descs.add(r.descripcion);
    assert.ok(r.titulo.length <= 65, `título largo (${r.titulo.length}): ${r.ruta}`);
    assert.ok(r.descripcion.length >= 50 && r.descripcion.length <= 170, `descripción ${r.descripcion.length}: ${r.ruta}`);
    assert.match(r.titulo + r.descripcion, /Estado Paniense|Paniense/);
  }
  assert.doesNotMatch(JSON.stringify(datos), /reino del pan/i);
});

test('SEO: el HTML de una ruta cambia título, canonical, Open Graph y añade migas', () => {
  const base = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const nox = datos.rutas.find(r => r.ruta === '/partidos/nox');
  const h = htmlDeRuta(base, nox);
  assert.ok(h.includes(`<title>${nox.titulo}</title>`));
  assert.ok(h.includes('<link rel="canonical" href="https://www.estado-paniense.eu/partidos/nox" />'));
  assert.ok(h.includes(`<meta property="og:title" content="${nox.titulo}" />`));
  assert.ok(h.includes('"@type":"BreadcrumbList"'));
  assert.deepEqual(migas(nox).itemListElement.map(x => x.name), ['Estado Paniense', 'Partidos políticos', 'NOX']);
});

test('SEO: sitemap y robots', () => {
  const s = sitemap('2026-12-24');
  assert.equal((s.match(/<url>/g) ?? []).length, datos.rutas.length);
  const r = robots();
  assert.match(r, /Sitemap: https:\/\/www\.estado-paniense\.eu\/sitemap\.xml/);
  assert.match(r, /Disallow: \/carpeta/);
  assert.doesNotMatch(r, /Disallow: \/api/);
  assert.doesNotMatch(r, /Disallow: \/app\n/);
});
