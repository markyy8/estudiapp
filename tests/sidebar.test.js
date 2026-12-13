// Ordenar la barra lateral con el dedo (tablet): mantener pulsado levanta el menú y, sin soltar, se mueve;
// deslizar sin esperar desplaza la barra; el asa mueve al momento; el orden se guarda al soltar.
// Usa toques reales de Chromium (los mismos que recibe el WebView de Android). Sin Playwright, se salta.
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

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

test("sidebar reorder works with touch on a tablet", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  execFileSync("python3", ["scripts/build.py", "--public"], { cwd: ROOT, stdio: "pipe" });
  const srv = await serve(path.join(ROOT, "dist", "web"));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 640 }, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: "es-ES" });
    await ctx.route(url => !url.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem("estudiapp-onboarded", "1"); localStorage.setItem("hub-ai-intro", "1"); localStorage.setItem("hub-errors", "off"); } catch (e) { } });
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(base + "#inicio");
    await page.waitForSelector("#side .nav > a");
    await sleep(800);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const slide = async (x, y, dy, n = 12) => { for (let i = 1; i <= n; i++) { await touch("touchMove", x, y + dy * i / n); await sleep(16); } };
    const order = () => page.$$eval("#side .nav > a", as => as.map(a => a.getAttribute("href").slice(1)));
    const box = href => page.$eval(`#side .nav > a[href="#${href}"]`, a => { const r = a.getBoundingClientRect(), g = a.querySelector(".nav-grip"), q = g && g.getBoundingClientRect(); return { x: r.x + 50, y: r.y + r.height / 2, gx: q ? q.x + q.width / 2 : 0, gy: q ? q.y + q.height / 2 : 0 }; });

    const start = await order();
    const i0 = start.indexOf("plan");
    // 1. mantener pulsado «Plan» y, sin soltar, bajarlo
    let b = await box("plan");
    await touch("touchStart", b.x, b.y); await sleep(600);
    assert.ok(await page.$eval("#side .nav", n => n.classList.contains("editing")), "long press enters edit mode");
    assert.ok(await page.$eval('#side a[href="#plan"]', a => a.classList.contains("nav-drag")), "long press lifts the item");
    await slide(b.x, b.y, 140); await touch("touchEnd"); await sleep(400);
    let now = await order();
    assert.ok(now.indexOf("plan") > i0 + 1, "plan moved down: " + now.join(","));
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem("hub-menu")));
    assert.deepEqual(saved.tools, now.filter(id => saved.tools.includes(id)), "order saved on drop");

    // 2. deslizar sin esperar desplaza la barra y no cambia el orden
    await page.$eval("#side", s => { s.scrollTop = 0; }); await sleep(100);
    b = await box(now[3]);
    await touch("touchStart", b.x, b.y); await slide(b.x, b.y, -120, 8); await touch("touchEnd"); await sleep(500);
    assert.deepEqual(await order(), now, "a quick swipe does not reorder");
    assert.ok(await page.$eval("#side", s => s.scrollTop) > 0, "a quick swipe scrolls the sidebar");

    // 3. el asa mueve al momento, sin esperar
    await page.$eval("#side", s => { s.scrollTop = 0; }); await sleep(100);
    const k = now[3]; b = await box(k);
    await touch("touchStart", b.gx, b.gy); await slide(b.gx, b.gy, -90, 10); await touch("touchEnd"); await sleep(400);
    assert.ok((await order()).indexOf(k) < 3, "grip drag moves up at once");

    // 4. «Listo» sale del modo edición y el siguiente toque navega
    await page.click(".nav-editbar .btn.pri"); await sleep(300);
    b = await box("repaso"); await page.touchscreen.tap(b.x, b.y); await sleep(400);
    assert.equal(await page.evaluate(() => location.hash), "#repaso");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close(); srv.close();
  }
});
