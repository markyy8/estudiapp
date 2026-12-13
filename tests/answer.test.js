// Cómo se responde por defecto (teclado, a mano o foto) según el dispositivo, y que lo elegido se respeta.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { browserish, load } = require("./helpers");

function device({ coarse, w, h, pen, stored, storedCode }) {
  const ctx = browserish({ matchMedia: q => ({ matches: q === "(pointer: coarse)" ? !!coarse : false }), screen: { width: w, height: h }, innerWidth: w, innerHeight: h, setInterval: () => 0 }); // practice.js tiene un reloj de simulacro que no dejaría acabar la prueba
  if (pen) ctx.localStorage.setItem("hub-nb-pen", "true");
  if (stored) ctx.localStorage.setItem("hub-answer-mode", stored);
  if (storedCode) ctx.localStorage.setItem("hub-answer-mode-code", storedCode);
  return load(["app/core.js", "app/practice.js"], { context: ctx, expose: ["ansMode", "deviceKind"] });
}

test("the answer mode follows the device until the person picks one", () => {
  const desk = device({ coarse: false, w: 1440, h: 900 });
  assert.equal(desk.deviceKind(), "desk");
  assert.deepEqual(["w", "ex", "code"].map(desk.ansMode), ["text", "text", "text"]);
  const phone = device({ coarse: true, w: 390, h: 844 });
  assert.equal(phone.deviceKind(), "phone");
  assert.deepEqual(["w", "ex", "code"].map(phone.ansMode), ["text", "photo", "text"]);
  const tablet = device({ coarse: true, w: 1180, h: 820 });
  assert.deepEqual(["w", "ex", "code"].map(tablet.ansMode), ["ink", "ink", "text"]);
  // un lápiz visto en el cuaderno cuenta como tablet aunque el puntero principal sea fino (portátil 2 en 1)
  assert.equal(device({ coarse: false, w: 1440, h: 900, pen: true }).ansMode("ex"), "ink");
});

test("a stored choice wins, and code keeps its own (editor or photo, never ink)", () => {
  const t = device({ coarse: true, w: 1180, h: 820, stored: "text" });
  assert.equal(t.ansMode("w"), "text");
  const p = device({ coarse: false, w: 1440, h: 900, stored: "photo" });
  assert.deepEqual(["w", "ex", "code"].map(p.ansMode), ["photo", "photo", "text"]);
  assert.equal(device({ coarse: false, w: 1440, h: 900, storedCode: "photo" }).ansMode("code"), "photo");
  assert.equal(device({ coarse: true, w: 1180, h: 820, storedCode: "ink" }).ansMode("code"), "text");
});
