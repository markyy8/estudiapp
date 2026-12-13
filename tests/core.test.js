// Pruebas del núcleo (app/core.js): sobre todo la fusión de progreso entre dispositivos,
// que es lo que más daño haría si fallase (XP, rachas o respuestas perdidas).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

const core = load(["app/core.js"], { expose: ["mergeState", "blank", "levelOf", "xpForLevel", "esc", "todayKey", "daysUntil"] });
const { mergeState, blank, levelOf, xpForLevel, esc, todayKey } = core;
const plain = x => JSON.parse(JSON.stringify(x));

test("blank() has every top-level field the rest of the app expects", () => {
  const b = blank();
  for (const k of ["v", "xp", "days", "tests", "flash", "written", "ex", "sims", "ach", "gen", "flags", "plan", "settings"]) assert.ok(k in b, k);
  assert.equal(b.v, 1);
});

test("merging never loses XP, days or answers, whichever copy is newer", () => {
  const phone = Object.assign(blank(), {
    updatedAt: 1000, xp: 500, totalAnswered: 40, bestStreak: 6,
    days: { "2026-11-01": { xp: 300, q: 20, ok: 15, min: 30, subj: ["so"] } },
    tests: { "so:1": { a: 3, c: 2, last: 1.7e12 } },
  });
  const laptop = Object.assign(blank(), { // más reciente pero con menos progreso (p. ej. solo cambió un ajuste)
    updatedAt: 2000, xp: 120, totalAnswered: 5, bestStreak: 2,
    days: { "2026-11-01": { xp: 100, q: 5, ok: 3, min: 10, subj: ["bd"] }, "2026-11-02": { xp: 20, q: 1, ok: 1, min: 2, subj: [] } },
    tests: { "so:1": { a: 1, c: 1, last: 1.8e12 }, "bd:4": { a: 1, c: 0, last: 1.8e12 } },
    settings: Object.assign(blank().settings, { goal: 300 }),
  });
  for (const m of [mergeState(phone, laptop), mergeState(laptop, phone)]) {
    assert.equal(m.xp, 500, "the highest total (daily XP adds up to less here)");
    assert.equal(m.totalAnswered, 40);
    assert.equal(m.bestStreak, 6);
    assert.equal(m.days["2026-11-01"].xp, 300);
    assert.deepEqual(plain(m.days["2026-11-01"].subj).sort(), ["bd", "so"]);
    assert.ok(m.days["2026-11-02"]);
    assert.equal(m.tests["so:1"].a, 3, "the record with more attempts wins");
    assert.ok(m.tests["bd:4"]);
    assert.equal(m.settings.goal, 300, "settings follow the newest copy");
    assert.equal(m.updatedAt, 2000);
  }
});

test("XP is never below the sum of daily XP", () => {
  const a = Object.assign(blank(), { xp: 10, days: { d1: { xp: 40 }, d2: { xp: 30 } } });
  assert.equal(mergeState(a, blank()).xp, 70);
});

test("a reset (newer epoch) wins outright instead of merging", () => {
  const old = Object.assign(blank(), { xp: 900, updatedAt: 5000 });
  const reset = Object.assign(blank(), { xp: 0, epoch: 2, updatedAt: 10 });
  assert.equal(mergeState(old, reset).xp, 0);
  assert.equal(mergeState(reset, old).xp, 0);
});

test("mock exams are merged without duplicates and in date order", () => {
  const s1 = { sid: "so", at: 3 }, s2 = { sid: "bd", at: 1 }, s3 = { sid: "so", at: 2 };
  const m = mergeState(Object.assign(blank(), { sims: [s1, s2] }), Object.assign(blank(), { sims: [s1, s3] }));
  assert.deepEqual(plain(m.sims).map(s => s.at), [1, 2, 3]);
});

test("achievements keep the date they were first earned", () => {
  const m = mergeState(Object.assign(blank(), { ach: { streak7: 200 } }), Object.assign(blank(), { ach: { streak7: 100, first: 50 } }));
  assert.equal(m.ach.streak7, 100);
  assert.equal(m.ach.first, 50);
});

test("merging tolerates missing or broken copies", () => {
  assert.doesNotThrow(() => mergeState(null, undefined));
  assert.doesNotThrow(() => mergeState({ xp: "x", days: null }, { tests: null }));
  assert.equal(mergeState({ xp: "x" }, {}).xp, 0);
});

test("levels grow with XP and match xpForLevel", () => {
  assert.equal(levelOf(0), 1);
  assert.equal(levelOf(xpForLevel(2) - 1), 1);
  assert.equal(levelOf(xpForLevel(2)), 2);
  let prev = 1;
  for (let xp = 0; xp < 50000; xp += 137) { const L = levelOf(xp); assert.ok(L >= prev); prev = L; }
});

test("esc() escapes everything that could inject HTML", () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
});

test("todayKey() uses local YYYY-MM-DD", () => {
  assert.equal(todayKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("a failed local save (storage full) is reported and retried instead of swallowed", async () => {
  const { browserish, load: ld } = require("./helpers");
  let full = true; const store = new Map();
  const ctx = browserish({ localStorage: {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (full) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; } store.set(k, String(v)); },
    removeItem: k => store.delete(k), clear: () => store.clear(),
  } });
  ld(["app/core.js"], { context: ctx });
  const vm = require("node:vm"); const run = c => vm.runInContext(c, ctx);
  run("S = blank(); S.xp = 327; persist();");
  await new Promise(r => setTimeout(r, 0));
  assert.equal(run("!!lsFail && isQuota(lsFail)"), true, "the failure is remembered");
  assert.equal(run("lsDirty"), true, "the change is still pending");
  assert.equal(store.size, 0);
  full = false; run("flushLocal()");
  assert.equal(run("lsFail"), null, "a later successful save clears the warning");
  assert.equal(JSON.parse(store.get("hub-semestre-v1")).xp, 327);
  run("clearInterval(lsRetry)");
});

test("AI text: markdown and LaTeX become formatting, code and identifiers stay as they are", () => {
  const c = load(["app/core.js"], { expose: ["aiHTML", "mathify", "tidyMd", "parseJSONish"] });
  const out = c.aiHTML("La **clave** es $x_n = a_{n-1}^2$ y __siempre__ crece.\n### Truco\n- uno *dos*\n- `int **p` y my_var\n---\n5 * 3 * 2 y $HOME");
  assert.match(out, /<b>clave<\/b>/);
  const txt = h => h.replace(/<[^>]+>/g, "");
  assert.match(out, /<span class="mx">.*x<\/span><sub>.*n.*<\/sub>.*a<\/span><span class="mss">/);
  assert.match(txt(out), /es xn=a2n−1 y/);
  assert.match(out, /<b>siempre<\/b>/);
  assert.match(out, /^<b>Truco<\/b>$/m);
  assert.match(out, /• uno <i>dos<\/i>/);
  assert.match(out, /<code>int \*\*p<\/code> y my_var/);
  assert.match(out, /5 \* 3 \* 2 y \$HOME/);
  assert.ok(!/\*\*|\$x|---/.test(out.replace(/<code>.*?<\/code>/g, "")), out);
  assert.equal(c.aiHTML("<script>x</script>"), "&lt;script&gt;x&lt;/script&gt;");
  assert.equal(c.tidyMd("<code>a**b**</code> **c**"), "<code>a**b**</code> <b>c</b>");
  assert.equal(txt(c.mathify("2a_n + 3x_{n-1}")), "2an+3xn−1");
  assert.match(c.mathify("2a_n + 3x_{n-1}"), /<sub><span class="mi">n<\/span><span class="mo">−<\/span><span class="mn">1<\/span><\/sub>/);
  assert.equal(c.mathify("v2x_n O_RDWR my_var"), "v2x_n O_RDWR my_var");
  assert.equal(JSON.stringify(c.parseJSONish('Aquí va:\n```json\n{"nota": 7}\n```')), '{"nota":7}');
});

test("formulas in plain text: fractions, roots, π and limits, but not abbreviations, dates, links or code", () => {
  const c = load(["app/core.js"], { expose: ["mathify"] });
  const m = x => c.mathify(x.replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch])));
  const frac = /<span class="mfrac"><span class="mnum">(.*?)<\/span><span class="mden">(.*?)<\/span><\/span>/;
  const f = m("frecuencia f = 1/T (Hz) y w = 2·pi/T");
  assert.match(f, /^frecuencia <span class="mx">/);
  assert.match(f, /<span class="mnum"><span class="mn">1<\/span><\/span><span class="mden"><span class="mi">T<\/span><\/span>/);
  assert.match(f, /<\/span> \(Hz\) y <span class="mx">/, "units in brackets stay text");
  assert.match(f, /π/);
  assert.match(m("|c_n| = sqrt(a_n^2 + b_n^2)"), /<span class="msqrt"><span class="mrad">√<\/span><span class="mrc">/);
  assert.match(m("(a+b)/(c+d)"), frac, "outer brackets go away in a fraction");
  assert.ok(!/mp/.test(m("(a+b)/(c+d)").match(frac)[1]));
  assert.match(m("Σ_{n=-inf}^{inf} c_n"), /<span class="mbig"><span class="mlim">.*∞.*<\/span><span class="mbop">Σ<\/span><span class="mlim">/);
  assert.match(m("si x >= 0 entonces"), /≥/);
  for (const keep of ["Las operaciones de E/S y/o TCP/IP", "el 12/05/2026 a las 10:30", "curso 2026/27", "ver https://x.es/a/b?id=3/4 y tema1_2026.pdf",
    "if (a == b && c) x++;", "n_max_procs y my_var y O_RDWR", "WHERE B='b'", "la distribución Gamma", "constructor", "Nivel 3 · 40 XP", "25 · 5 · largo 15"])
    assert.ok(!/class="mx"/.test(m(keep)), keep + " → " + m(keep));
  assert.ok(!/<(?!\/?(span|sub|sup)\b)/.test(m("a<b & c>d = 1/x <script>")), "only our own tags come out");
  assert.match(m("x = 1/2 <img src=x onerror=alert(1)>"), /&lt;img/);
});
