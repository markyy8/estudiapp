// Guardados que no deben fallar en silencio (auditoría de diciembre 2026): almacenamiento lleno y copias de
// Apuntes a las que les falta un archivo. Abre el build web en Chromium sin red externa, como smoke.test.js.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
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

let built = false;
async function withApp(fn) {
  if (!built) { execFileSync("python3", ["scripts/build.py", "--public"], { cwd: ROOT, stdio: "pipe" }); built = true; }
  const srv = await serve(path.join(ROOT, "dist", "web"));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ serviceWorkers: "block", locale: "es-ES" });
    await ctx.route(url => !url.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem("estudiapp-onboarded", "1"); localStorage.setItem("hub-ai-intro", "1"); localStorage.setItem("hub-errors", "off"); } catch (e) { } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    await page.goto(base + "#inicio");
    await page.waitForSelector("#view > *", { timeout: 20000 });
    await fn(page, base);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.close();
  }
}
const toasts = page => page.$$eval("#toasts .toast", els => els.map(e => e.textContent));
const clearToasts = page => page.evaluate(() => { const box = document.getElementById("toasts"); if (box) box.textContent = ""; });

test("a full storage shows a warning, keeps the change pending and recovers on retry", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  await withApp(async page => {
    await page.evaluate(() => {
      window.__realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === "hub-semestre-v1") { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; } return window.__realSet.call(this, k, v); };
      S.xp += 123; persist();
    });
    await page.waitForSelector("#savefail", { timeout: 3000 });
    assert.ok(await page.$("#top >> text=Sin guardar"), "the top bar marks the progress as not saved");
    await page.evaluate(() => { S.xp += 1; persist(); S.xp += 1; persist(); });
    await page.waitForTimeout(100);
    assert.equal((await page.$$("#savefail")).length, 1, "one banner, not one per save");
    const xp = await page.evaluate(() => S.xp);
    await page.evaluate(() => { Storage.prototype.setItem = window.__realSet; });
    await page.click("#savefail >> text=Reintentar");
    await page.waitForSelector("#savefail", { state: "detached", timeout: 3000 });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("hub-semestre-v1")).xp), xp);
  });
});

test("an Apuntes backup missing its PDF is not reported as a clean import, and re-importing repairs it", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nb-"));
  const nb = { id: "nbtest1", v: 1, kind: "pdf", title: "Tema 1", sid: null, paper: "blank", bg: "white", created: 1, updated: 1000, pages: [{ s: [], pdf: 1 }] };
  const pdf = Buffer.from("%PDF-1.4\n% prueba\n").toString("base64");
  const without = path.join(dir, "sin-pdf.json"), withPdf = path.join(dir, "con-pdf.json");
  fs.writeFileSync(without, JSON.stringify({ app: "estudiapp-apuntes", v: 1, at: 1, notebooks: [nb], blobs: {} }));
  fs.writeFileSync(withPdf, JSON.stringify({ app: "estudiapp-apuntes", v: 1, at: 1, notebooks: [nb], blobs: { nbtest1: pdf } }));
  const hasBlob = page => page.evaluate(() => new Promise(res => { const r = indexedDB.open("estudiapp-notes", 1); r.onsuccess = () => { const g = r.result.transaction("blob").objectStore("blob").get("nbtest1"); g.onsuccess = () => { res(!!g.result); r.result.close(); }; }; }));
  const importFile = async (page, file) => {
    await page.evaluate(() => { location.hash = "apuntes"; });
    await clearToasts(page);
    await page.click("#view >> text=Copia de seguridad");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(".nb-modal >> text=Importar copia")]);
    await chooser.setFiles(file);
  };
  await withApp(async page => {
    await importFile(page, without);
    await page.waitForSelector("text=A esta copia le faltan archivos", { timeout: 5000 });
    await page.click("text=Importar solo los completos");
    await page.waitForTimeout(400);
    assert.ok((await toasts(page)).some(t => /No se importó nada/.test(t)), "says nothing was imported");
    assert.equal(await page.evaluate(() => NOTES_DB.all().then(l => l.length)), 0);

    await importFile(page, without);
    await page.waitForSelector("text=A esta copia le faltan archivos", { timeout: 5000 });
    await page.click("text=Importar también estos");
    await page.waitForTimeout(400);
    let t = await toasts(page);
    assert.ok(t.some(x => /1 cuaderno importado/.test(x)) && t.some(x => /sin algún archivo/.test(x)), "the import says the notebook is partial: " + t);
    assert.equal(await hasBlob(page), false);

    await importFile(page, withPdf); // misma versión: antes se saltaba y el PDF seguía faltando
    await page.waitForTimeout(600);
    t = await toasts(page);
    assert.ok(t.some(x => /Recuperados los archivos/.test(x)), "re-importing the same version repairs the PDF: " + t);
    assert.equal(await hasBlob(page), true);
  });
});

test("a mock exam missing a weighted part is partial practice, never a null grade, and old null grades still render", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  await withApp(async page => {
    const out = await page.evaluate(() => {
      const raw = { id: "simt", nombre: "Simulacro prueba", meta: { w: { t: 0, w: 0, e: 1 } }, temas: [{ id: "t1", titulo: "Tema 1" }],
        test: [1, 2, 3, 4, 5].map(i => ({ tema: "t1", q: "Pregunta " + i, opts: ["a", "b", "c"], ok: 0 })) };
      const b = normBank(raw).bank; mountBank(b); const sid = b.id;
      sess.sim[sid] = newSim(sid);
      sess.sim[sid].items.forEach((_, k) => { sess.sim[sid].ans[k] = 0; });
      const before = S.sims.length;
      finishSim(sid);
      const r = sess.sim[sid].result;
      // una nota null que ya guardó una versión anterior no debe romper el historial
      S.sims.push({ sid, at: Date.now(), nota: null, pass: false });
      return { sid, saved: S.sims.length - before - 1, partial: !!r.partial, finite: isFinite(r.nota), pass: r.pass };
    });
    assert.equal(out.saved, 0, "a partial attempt isn't saved as a mock exam grade");
    assert.ok(out.partial && out.finite && !out.pass);
    await page.evaluate(sid => { sess.sim[sid] = null; view.tab[sid] = "sim"; location.hash = sid; render(); }, out.sid);
    await page.waitForTimeout(300);
    const txt = await page.textContent("#view");
    assert.match(txt, /sin nota/);
    assert.match(txt, /Falta material para/);
    await page.evaluate(() => { location.hash = "stats"; });
    await page.waitForTimeout(300);
    assert.match(await page.textContent("#view"), /sin nota/);
  });
});

test("erasing this device's data isn't blocked by another open window of the app", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  await withApp(async (page, base) => {
    const other = await page.context().newPage();
    await other.goto(base + "#apuntes");
    await other.waitForSelector("#view > *", { timeout: 20000 });
    // las dos ventanas tienen abiertas las bases de asignaturas y de Apuntes
    for (const p of [page, other]) await p.evaluate(() => Promise.all([NOTES_DB.all(), BANKS.all()]));
    const r = await page.evaluate(() => Promise.all(["estudiapp-banks", "estudiapp-notes"].map(n => new Promise(res => {
      const q = indexedDB.deleteDatabase(n); let blocked = false;
      q.onblocked = () => { blocked = true; }; q.onsuccess = () => res(blocked ? "blocked, then deleted" : "deleted"); q.onerror = () => res("error");
      setTimeout(() => res("still blocked"), 3000);
    }))));
    assert.deepEqual(r, ["deleted", "deleted"]);
    await other.close();
  });
});
