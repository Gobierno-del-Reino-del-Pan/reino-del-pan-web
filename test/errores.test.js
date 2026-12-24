// Páginas de error: textos compartidos entre la web y el servidor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { errores, motivosLogin } = JSON.parse(readFileSync(new URL('../compartido/errores.json', import.meta.url), 'utf8'));
const { paginaErrorHtml, codigoValido } = await import('../erroresHtml.js');

test('Errores: cada código tiene página HTML completa, sin indexar y sin el nombre antiguo', () => {
  for (const [c, e] of Object.entries(errores)) {
    const h = paginaErrorHtml(Number(c));
    assert.ok(h.startsWith('<!DOCTYPE html>'));
    assert.ok(h.includes(`<title>${e.etiqueta} (${c}) · Estado Paniense</title>`));
    assert.ok(h.includes('<meta name="robots" content="noindex" />'));
    assert.ok(['cliente', 'sesion', 'servidor'].includes(e.tipo));
    assert.doesNotMatch(h, /reino del pan/i);
  }
  assert.doesNotMatch(JSON.stringify(motivosLogin), /reino del pan/i);
});

test('Errores: acciones según el tipo y código desconocido = 500', () => {
  assert.match(paginaErrorHtml(401), /href="\/auth\/discord"/);
  assert.match(paginaErrorHtml(503), /location\.reload\(\)/);
  assert.match(paginaErrorHtml(403), /Pedir acceso en Discord/);
  assert.match(paginaErrorHtml(404), /Volver al inicio/);
  assert.equal(codigoValido(418), 500);
  assert.equal(codigoValido('404'), 404);
});

test('Errores: el login lleva a /error/401 con un motivo conocido', () => {
  const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.doesNotMatch(s, /auth=error/);
  for (const m of s.matchAll(/paso = "(\w+)"/g)) assert.ok(motivosLogin[m[1]], `motivo sin texto: ${m[1]}`);
  for (const m of ['cancelado', 'sin_codigo', 'limite_discord']) assert.ok(motivosLogin[m]);
});
