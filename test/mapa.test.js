import { test } from "node:test";
import assert from "node:assert/strict";
import {
  regionDeNombre,
  contarPorRegion,
  repartoRegional,
} from "../mapaRoutes.js";

test("regionDeNombre reconoce los nombres del bot y de Electa", () => {
  assert.equal(regionDeNombre("BAGUETTE"), "baguette");
  assert.equal(regionDeNombre("Pimbo"), "pimbo");
  assert.equal(regionDeNombre("PAN PLANO"), "pan-plano-arepa");
  assert.equal(regionDeNombre("Pan Plano/Arepa 🫓"), "pan-plano-arepa");
  assert.equal(regionDeNombre("Sin Glúten 🌾"), "sin-gluten");
  assert.equal(regionDeNombre("Atlántida"), null);
});

test("contarPorRegion junta mayúsculas y minúsculas", () => {
  const c = contarPorRegion([
    { region: "BAGUETTE" },
    { region: "Baguette" },
    { region: "PRETZEL" },
    { region: null },
  ]);
  assert.deepEqual(c, { baguette: 2, pretzel: 1 });
});

test("repartoRegional lee las líneas de Electa", () => {
  const r = repartoRegional({
    regiones: [
      "**Baguette 🥖** (9 esc.): PPP 0, ERP 0, NOX 9",
      "**Pimbo 🍞** (8 esc.): NOX 0, PPP 5, FN 3",
      "línea que no encaja",
    ],
  });
  assert.deepEqual(r.baguette, {
    escanos: 9,
    reparto: [{ siglas: "NOX", escanos: 9 }],
  });
  assert.deepEqual(
    r.pimbo.reparto.map((x) => x.siglas),
    ["PPP", "FN"],
  );
  assert.equal(Object.keys(r).length, 2);
});

test("articuloExacto solo acepta el título exacto (sin tildes ni mayúsculas)", async () => {
  const { articuloExacto } = await import("../mapaRoutes.js");
  const lista = [
    { titulo: "Constitución del Pan", titulo_url: "constitución_del_pan" },
    { titulo: "Pantopía Norte", titulo_url: "pantopia_norte" },
  ];
  assert.equal(articuloExacto("Pantopía", lista), null);
  assert.deepEqual(articuloExacto("constitucion del pan", lista), {
    titulo: "Constitución del Pan",
    url: "https://enciclopan.duckdns.org/wiki/constituci%C3%B3n_del_pan",
  });
  assert.equal(articuloExacto("x", "no es una lista"), null);
});
