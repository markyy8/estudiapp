// Explicación visual de los temas (app/temas.js): el evaluador de expresiones de las gráficas y la validación de lo
// que devuelve la IA. La IA solo manda datos: nada de código ni HTML puede llegar a ejecutarse o pintarse tal cual.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

const T = () => load(["app/core.js", "app/temas.js"]).__TEMAS_TEST__;

test("graph expressions: maths works, anything else is rejected", () => {
  const { compileExpr } = T();
  const f = (e, x, v) => compileExpr(e, v)(x);
  assert.equal(f("2x^2+3", 2), 11);
  assert.equal(f("-x^2", 3), -9);
  assert.equal(f("2^3^2", 0), 512, "power is right-associative");
  assert.equal(f("3sin x", Math.PI / 2), 3);
  assert.ok(Math.abs(f("sin(pi*x/2)", 1) - 1) < 1e-12);
  assert.equal(f("sinc(x)", 0), 1);
  assert.equal(f("abs(t)<0.25", 0.1, "t"), 1);
  assert.equal(f("abs(t)<=0.25", 0.3, "t"), 0);
  assert.equal(f("e^(-x)·2", 0), 2);
  for (const bad of ["alert(1)", "x.constructor", "window", "x;1", "fetch(x)", "constructor(x)"])
    assert.throws(() => compileExpr(bad), bad);
});

test("AI visual explanation is trimmed to known shapes", () => {
  const { normVis } = T();
  const out = normVis({ intuicion: "x".repeat(2000), visuales: [{ tipo: "script", src: "x" }, { tipo: "grafica", titulo: "a", curvas: [{ expr: "sin(x)" }], desde: "-2", hasta: 2, var: "<b>" },
    { tipo: "barras", datos: [["a", 1], ["b", "2"], "nope"] }, { tipo: "flujo", pasos: ["1", "2"] }, { tipo: "tabla", columnas: ["a"], filas: [["b"]] }], ejemplo: { enunciado: "e", pasos: [{ t: "p", d: "q" }] } });
  assert.equal(out.intuicion.length, 600);
  assert.equal(JSON.stringify(out.visuales.map(v => v.tipo)), '["grafica","barras","flujo"]');
  assert.equal(out.visuales[0].var, "x");
  assert.equal(out.visuales[0].desde, -2);
  assert.equal(JSON.stringify(out.visuales[1].datos), '[["a",1],["b",2]]');
  assert.equal(JSON.stringify(out.ejemplo.pasos), '["p: q"]');
  assert.throws(() => normVis({}), "an empty answer is an error, not an empty card");
});
