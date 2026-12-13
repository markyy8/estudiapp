// Pruebas de platform/errors.js: los informes de errores no pueden llevar datos personales.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

const w = load(["platform/errors.js"]);
const { scrub, build } = w.__HUB_ERRORS__;

test("scrub() removes emails, tokens, ids, long numbers and URL parameters", () => {
  const out = scrub("Fallo para ana.garcia+x@uni.es en https://estudiapp.pages.dev/#access_token=eyJhbGciOi.eyJzdWIiOi.abc123 " +
    "uid 3f2b8c1e-9a7d-4c3b-8e2f-1a2b3c4d5e6f tel 612345678 key sk-or-v1-AbCdEf0123456789AbCdEf0123 " +
    "src https://mklpuylhzbnfzervpnej.supabase.co/rest/v1/rpc/x?apikey=sb_publishable_k4lMy2iIPtMJRJ0fkyAdBw_moDJpJoO");
  for (const bad of ["ana.garcia", "uni.es", "eyJ", "3f2b8c1e", "612345678", "AbCdEf0123", "mklpuylhzbnfzervpnej", "apikey", "access_token", "sb_publishable"]) {
    assert.ok(!out.includes(bad), `"${bad}" leaked into: ${out}`);
  }
  assert.match(out, /<email>/);
  assert.match(out, /<id>/);
});

test("scrub() keeps file names so the report still says where it failed", () => {
  assert.equal(scrub("at render (https://estudiapp.pages.dev/core.js?v=3:120:7)"), "at render (core.js:120:7)");
  assert.equal(scrub("at x (capacitor://localhost/ui.js:5:1)"), "at x (ui.js:5:1)");
});

test("build() makes a small anonymous report", () => {
  const err = new TypeError("Cannot read properties of undefined (reading 'temas') for pepe@gmail.com");
  const r = build(err, { src: "https://estudiapp.pages.dev/practice.js?x=1", line: 55, col: 9 });
  assert.equal(r.p_source, "practice.js:55:9");
  assert.match(r.p_message, /^TypeError: Cannot read properties of undefined/);
  assert.ok(!JSON.stringify(r).includes("pepe"));
  assert.match(r.p_fp, /^[0-9a-f]{16}$/);
  assert.deepEqual(Object.keys(r).sort(), ["p_agent", "p_fp", "p_message", "p_platform", "p_source", "p_stack", "p_version"]);
  assert.ok(r.p_message.length <= 500 && r.p_stack.length <= 2000 && r.p_agent.length <= 60);
});

test("the same error groups under one fingerprint, a different one doesn't", () => {
  const a = build(new Error("Falta el tema 12 de 48213"), { src: "a/core.js", line: 10 });
  const b = build(new Error("Falta el tema 7 de 99999"), { src: "b/core.js", line: 10 });
  const c = build(new Error("Otra cosa"), { src: "core.js", line: 10 });
  assert.equal(a.p_fp, b.p_fp);
  assert.notEqual(a.p_fp, c.p_fp);
});

test("noise that isn't a bug in the app isn't reported", () => {
  assert.equal(build("Script error.", {}), null);
  assert.equal(build(new Error("ResizeObserver loop completed with undelivered notifications."), {}), null);
  assert.equal(build(new TypeError("Failed to fetch"), {}), null);
  assert.equal(build(new Error("boom"), { src: "chrome-extension://abc/content.js" }), null);
});

test("nothing is sent when the person turned reports off", async () => {
  const calls = [];
  const { browserish } = require("./helpers");
  const ctx = browserish({ fetch: (...a) => { calls.push(a); return Promise.resolve({}); } });
  const x = load(["platform/errors.js"], { context: ctx });
  x.localStorage.setItem("hub-errors", "off");
  x.__HUB_REPORT_ERROR__(new Error("uno"));
  assert.equal(calls.length, 0);
  x.localStorage.removeItem("hub-errors");
  x.__HUB_REPORT_ERROR__(new Error("dos"));
  x.__HUB_REPORT_ERROR__(new Error("dos")); // repetido: no se vuelve a mandar
  for (let i = 0; i < 10; i++) x.__HUB_REPORT_ERROR__(new Error("distinto " + "abcdefghij"[i]));
  assert.equal(calls.length, 5, "at most 5 reports per session");
  const [url, opts] = calls[0];
  assert.match(url, /\/rest\/v1\/rpc\/report_client_error$/);
  assert.ok(!("Authorization" in opts.headers) && !("authorization" in opts.headers), "sent without the user's session");
});
