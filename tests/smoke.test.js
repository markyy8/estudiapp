// Prueba de humo: abre el build web en Chromium sin red externa (nada de Supabase ni Gemini) y recorre
// las pantallas principales. Falla si alguna lanza un error de JavaScript.
// Necesita Playwright (en CI se instala en el paso de pruebas); sin él, la prueba se salta.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { ROOT } = require("./helpers");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) { }

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
function serve(dir) {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
    const f = path.join(dir, rel);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

const PAGES = ["inicio", "asignaturas", "repaso", "plan", "stats", "logros", "biblioteca", "mas", "foco", "nueva", "apuntes", "grupos", "ajustes"];

test("the app opens and every main screen renders without JavaScript errors", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  execFileSync("python3", ["scripts/build.py", "--public"], { cwd: ROOT, stdio: "pipe" });
  const srv = await serve(path.join(ROOT, "dist", "web"));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ serviceWorkers: "block", locale: "es-ES" });
    // sin red externa: así la prueba no crea sesiones en Supabase ni gasta IA
    await ctx.route(url => !url.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem("estudiapp-onboarded", "1"); localStorage.setItem("hub-ai-intro", "1"); localStorage.setItem("hub-errors", "off"); } catch (e) { } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    await page.goto(base + "#inicio");
    await page.waitForSelector("#view > *", { timeout: 20000 });
    for (const p of PAGES) {
      await page.evaluate(h => { location.hash = h; }, p);
      await page.waitForTimeout(400);
      const kids = await page.$$eval("#view > *", els => els.length);
      assert.ok(kids > 0, `#${p} rendered nothing`);
    }
    assert.ok(await page.$("#errors-card"), "Ajustes shows the error reports switch");
    assert.deepEqual(errors, []);

    // con los informes activados, un fallo real llega a Supabase limpio y sin la sesión
    const sent = [];
    await ctx.route(/\/rest\/v1\/rpc\/report_client_error$/, r => { sent.push({ body: r.request().postDataJSON(), headers: r.request().headers() }); r.fulfill({ status: 204, body: "" }); });
    await page.evaluate(() => { localStorage.removeItem("hub-errors"); setTimeout(() => { throw new Error("prueba para ana@uni.es"); }); });
    await page.waitForTimeout(500);
    assert.equal(sent.length, 1);
    assert.match(sent[0].body.p_message, /^prueba para <email>$/);
    assert.ok(!sent[0].headers.authorization, "no user session in the report");
  } finally {
    await browser.close();
    srv.close();
  }
});
