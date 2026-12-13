// Pruebas de scripts/build.py: el build web y el de archivo único salen completos y en el orden correcto.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { ROOT } = require("./helpers");

const WEB = path.join(ROOT, "dist", "web");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");

for (const flavour of [[], ["--public"]]) {
  test("build.py " + (flavour.join(" ") || "(full)"), () => {
    execFileSync("python3", ["scripts/build.py", ...flavour], { cwd: ROOT, stdio: "pipe" });
    const html = read("dist/web/index.html");
    const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
    for (const s of scripts) assert.ok(fs.existsSync(path.join(WEB, s)), "missing " + s);
    const at = s => scripts.indexOf(s);
    assert.ok(at("errors.js") >= 0 && at("errors.js") < at("core.js"), "errors.js runs before the app");
    assert.ok(at("ai.js") < at("supabase.js") && at("supabase.js") < at("league.js"), "ai.js, supabase.js before league.js");
    assert.ok(at("i18n.js") < at("main.js") && at("main.js") === scripts.length - 1, "main.js last");
    assert.ok(!read("dist/web/errors.js").includes("__ERR_VERSION__"), "version stamped in errors.js");
    const font = /<link rel="preload" href="fonts\/(inter-latin-[0-9a-f]+\.woff2)" as="font"[^>]*crossorigin>/.exec(html);
    assert.ok(font && fs.existsSync(path.join(WEB, "fonts", font[1])), "Inter latin font preloaded");
    const sw = read("dist/web/sw.js");
    assert.ok(!sw.includes("__BUILD__") && !sw.includes("__FILES__"), "service worker stamped");
    const single = read("dist/estudiapp.html");
    assert.ok(!/<script src="(?!https?:)/.test(single), "single file inlines every script");
    assert.ok(single.includes("report_client_error"), "single file includes errors.js");
    const ws = JSON.parse(read("dist/web/data/workspace.json"));
    assert.ok(Array.isArray(ws.subjects));
    if (flavour.length) assert.deepEqual(ws.subjects, [], "public build ships no course pack");
    // asignatura de ejemplo: en la web como archivos que solo se piden la primera vez, en el archivo único dentro
    assert.ok(at("demo.js") > at("shared.js") && at("demo.js") < at("main.js"), "demo.js after shared.js, before main.js");
    assert.ok(at("subjsync.js") > at("demo.js") && at("subjsync.js") < at("main.js"), "subjsync.js after demo.js, before main.js");
    for (const l of ["es", "en"]) {
      assert.ok(fs.existsSync(path.join(WEB, "demo", l + ".json")), "demo/" + l + ".json in the web build");
      assert.ok(single.includes('"demo/' + l + '.json"'), "demo/" + l + ".json inlined in the single file");
    }
    assert.ok(!sw.includes("demo/"), "demo files are not precached");
  });
}

test("sample subject: same questions in the same order in both languages", () => {
  const load = l => JSON.parse(fs.readFileSync(path.join(ROOT, "platform", "demo", l + ".json"), "utf8"));
  const es = load("es"), en = load("en");
  assert.equal(es.id, "demo"); assert.equal(en.id, "demo"); assert.ok(es.demo === true && en.demo === true);
  // el progreso va por posición ("demo:3"): si los dos idiomas no cuadran, cambiar de idioma lo mezcla
  for (const k of ["temas", "test", "flash", "escritas", "ejercicios"]) {
    assert.equal(es[k].length, en[k].length, k + ": same count");
    es[k].forEach((x, i) => {
      const y = en[k][i];
      for (const f of ["id", "tema", "ok"]) assert.equal(x[f], y[f], `${k} ${i}: ${f}`);
      if (x.opts) assert.equal(x.opts.length, y.opts.length, `${k} ${i}: opts`);
      if (x.ok != null) assert.ok(x.ok >= 0 && x.ok < x.opts.length, `${k} ${i}: ok in range`);
    });
  }
});

test("every bundled data file is valid JSON with the expected shape", () => {
  const dir = path.join(ROOT, "app", "data");
  const ws = JSON.parse(fs.readFileSync(path.join(dir, "workspace.json"), "utf8"));
  for (const s of ws.subjects || []) {
    assert.ok(s.id, "subject without id");
    const f = s.file && path.join(ROOT, "app", s.file);
    if (!f || !fs.existsSync(f)) continue; // el pack de curso no está en el repositorio público
    const bank = JSON.parse(fs.readFileSync(f, "utf8"));
    for (const [i, q] of (bank.test || []).entries()) {
      assert.ok(Array.isArray(q.opts) && q.opts.length >= 2, `${s.id} test ${i}: opts`);
      assert.ok(Number.isInteger(q.ok) && q.ok >= 0 && q.ok < q.opts.length, `${s.id} test ${i}: ok`);
    }
  }
});
