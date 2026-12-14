// Pruebas de la lógica del servidor que no necesita base de datos ni Discord.
// Se ejecutan con: npm test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.FIRMA_SECRETO ||= 'secreto-solo-para-pruebas';

const { claveDirecto, resumen, tipoImagen } = await import('../aireWhatup.js');
const { miles, sumarDias, medianocheMadrid, hoyMadrid, generarExtracto } = await import('../aireBancoPlus.js');
const { canonico, crearClaves, abrirClave, firmar, comprobarFirma, winansi } = await import('../firmaRoutes.js');

test('WhatUP: la clave de un chat directo no depende del orden', () => {
  assert.equal(claveDirecto('2', '1'), claveDirecto('1', '2'));
  assert.equal(claveDirecto('900000000000000002', '900000000000000001'), '900000000000000001:900000000000000002');
});

test('WhatUP: resumen de cada tipo de mensaje', () => {
  assert.equal(resumen({ tipo: 'texto', texto: 'hola' }), 'hola');
  assert.equal(resumen({ tipo: 'foto', texto: null }), '📷 Foto');
  assert.equal(resumen({ tipo: 'foto', texto: 'pan' }), '📷 pan');
  assert.equal(resumen({ tipo: 'pago', texto: 'Pago de 5 Ᵽ' }), '💸 Pago de 5 Ᵽ');
  assert.equal(resumen({ tipo: 'solicitud', texto: null }), '🧾 Solicitud de dinero');
  assert.equal(resumen({ tipo: 'pokemon', texto: 'Pikachu (Nv. 5)' }), '🎁 Pikachu (Nv. 5)');
  assert.equal(resumen({ tipo: 'texto', texto: 'x', borrado: true }), 'Mensaje eliminado');
  assert.equal(resumen(null), null);
});

test('WhatUP: solo acepta imágenes reales (por sus bytes, no por la cabecera)', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
  assert.ok(tipoImagen(png, 'image/png'));
  assert.ok(tipoImagen(jpg, 'image/jpeg'));
  assert.equal(tipoImagen(png, 'image/png'), 'png');
  assert.equal(tipoImagen(jpg, 'image/png'), null);                         // bytes JPEG con cabecera PNG
  assert.equal(tipoImagen(Buffer.from('<svg onload=alert(1)> rellenando'), 'image/png'), null);
  assert.equal(tipoImagen(Buffer.from([0x89, 0x50]), 'image/png'), null);   // demasiado corto
});

test('Banco+: miles con punto también con 4 cifras', () => {
  assert.equal(miles(0), '0');
  assert.equal(miles(1500), '1.500');
  assert.equal(miles(845320), '845.320');
  assert.equal(miles(-2000), '2.000');
  assert.equal(miles(1234567890), '1.234.567.890');
});

test('Banco+: fechas en hora de Madrid (cambios de horario)', () => {
  assert.equal(medianocheMadrid(2026, 12, 1).toISOString(), '2026-11-30T23:00:00.000Z'); // invierno, UTC+1
  assert.equal(medianocheMadrid(2026, 7, 1).toISOString(), '2026-06-30T22:00:00.000Z');  // verano, UTC+2
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2028-02-28', 1), '2028-02-29');
  assert.equal(hoyMadrid(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
});

test('Banco+: el extracto es un PDF válido aunque haya emojis y muchas páginas', async () => {
  const filas = Array.from({ length: 120 }, (_, i) => ({
    fecha: new Date(Date.UTC(2026, 10, 1 + (i % 29), 10)).toISOString(),
    etiqueta: i % 2 ? 'BuckMe a @pepito · Cena 🍕 con amigos' : 'A la hucha «Viaje»', importe: i % 2 ? -1500 : 2300, saldo: 100000 + i,
  }));
  const pdf = Buffer.from(await generarExtracto({ periodo: 'noviembre de 2026', titular: 'Ana Pérez', iban: 'PN00', inicial: 1, final: 2, entradas: 3, salidas: 4, intereses: 5, filas }));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 3000);
  const vacio = Buffer.from(await generarExtracto({ periodo: 'enero de 2026', titular: null, iban: null, inicial: null, final: null, entradas: 0, salidas: 0, intereses: 0, filas: [] }));
  assert.equal(vacio.subarray(0, 5).toString(), '%PDF-');
});

test('Firma: JSON canónico estable', () => {
  assert.equal(canonico({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}');
  assert.equal(canonico({ a: 1, b: 2 }), canonico({ b: 2, a: 1 }));
});

test('Firma: firmar y comprobar; un PIN incorrecto no abre la clave', () => {
  const claves = crearClaves('pin-de-prueba');
  const clave = abrirClave(claves, 'pin-de-prueba');
  const texto = canonico({ tipo: 'multa', numero: 'M-2026-000001', importe: 500 });
  const f = firmar(clave, texto);
  assert.ok(comprobarFirma(claves.clave_publica, texto, f));
  assert.equal(comprobarFirma(claves.clave_publica, texto.replace('500', '5000'), f), false);
  assert.throws(() => abrirClave(claves, 'otro-pin'), e => e.pin === true);
});

test('PDF: los caracteres fuera de WinAnsi se sustituyen', () => {
  assert.equal(winansi('Hola 🍞 ñandú'), 'Hola  ñandú');
  assert.equal(winansi('Aiяǝ'), 'Ai??');
});
