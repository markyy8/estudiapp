// Sincronización de asignaturas con la cuenta (platform/subjsync.js): dos "dispositivos" contra una nube falsa.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const { browserish, load } = require("./helpers");

// nube falsa: lo justo de PostgREST para user_subjects
function fakeCloud() {
  const rows = new Map(); // sid -> fila
  const rest = async (path, opts = {}) => {
    const [p, q] = path.split("?"); const qs = new URLSearchParams(q);
    assert.equal(p, "/user_subjects");
    if ((opts.method || "GET") === "GET") {
      let list = [...rows.values()];
      const sid = qs.get("sid"); if (sid) list = list.filter(r => r.sid === sid.replace(/^eq\./, ""));
      if (qs.get("deleted") === "is.false") list = list.filter(r => !r.deleted);
      const cols = qs.get("select").split(",");
      return JSON.parse(JSON.stringify(list.map(r => Object.fromEntries(cols.map(c => [c, r[c]])))));
    }
    const b = JSON.parse(JSON.stringify(opts.body));
    rows.set(b.sid, Object.assign(b, { bank: b.deleted ? null : b.bank }));
    return null;
  };
  return { rows, rest };
}

// lo que subjsync.js usa de core.js, con BANKS en memoria
const CORE_STUB = `
  var SUBJ = {}, SUBJ_META = {}, IMPORTED = new Set(), S = { settings: { exams: {} } }, CAP = { synced: true };
  var STORE = new Map(), toasts = [], loads = 0;
  var BANKS = { all: async () => [...STORE.values()], put: async b => { STORE.set(b.id, JSON.parse(JSON.stringify(b))); }, del: async id => { STORE.delete(id); } };
  function normBank(raw) { return { bank: JSON.parse(JSON.stringify(raw)) }; }
  function mountBank(b) { SUBJ[b.id] = b; SUBJ_META[b.id] = { id: b.id }; IMPORTED.add(b.id); return true; }
  async function importBank(raw) { const { bank } = normBank(raw); await BANKS.put(bank); mountBank(bank); return bank; }
  async function deleteImported(sid) { await BANKS.del(sid); IMPORTED.delete(sid); delete SUBJ[sid]; delete SUBJ_META[sid]; }
  async function loadCloud() { loads++; return false; }
  function persist() {} function render() {} function toast(t) { toasts.push(t); }
`;

function device(cloud, uid = "u1") {
  const ctx = browserish({ __HUB_SB__: { rest: cloud.rest, getCachedSession: () => ({ user: { id: uid, email: uid + "@x", is_anonymous: false } }) } });
  vm.runInContext(CORE_STUB, ctx);
  load(["platform/subjsync.js"], { context: ctx });
  const sync = () => ctx.__HUB_SUBJ_SYNC__.sync();
  const run = js => vm.runInContext(js, ctx);
  return { ctx, sync, run, subjects: () => run("[...IMPORTED].sort()") };
}
const bank = (id, nombre, extra) => Object.assign({ id, nombre, temas: [{ id: "t1", titulo: "T" }], test: [] }, extra);
const tick = () => new Promise(r => setTimeout(r, 5));

test("a subject created on one device shows up on another, and its changes and removal follow", async () => {
  const cloud = fakeCloud();
  const a = device(cloud), b = device(cloud);
  a.ctx.B = bank("so", "Sistemas Operativos");
  await a.run("importBank(B)");
  await a.sync();
  assert.ok(cloud.rows.get("so") && cloud.rows.get("so").bank.nombre === "Sistemas Operativos", "uploaded");

  await b.sync();
  assert.deepEqual(b.subjects(), ["so"], "downloaded on the other device");
  assert.equal(b.run("loads"), 1, "progress reloaded for the new subject");
  assert.deepEqual(b.run("toasts").length, 1);

  // cambio en B (p. ej. un tema con visual): llega a A
  await tick();
  await b.run("SUBJ.so.temas[0].visual = 'x'; BANKS.put(SUBJ.so)");
  await b.sync();
  await a.sync();
  assert.equal(a.run("SUBJ.so.temas[0].visual"), "x", "the change reached A");

  // quitar en A: B también la quita y no la vuelve a subir
  await tick();
  await a.run("deleteImported('so')");
  await a.sync();
  assert.equal(cloud.rows.get("so").deleted, true);
  assert.equal(cloud.rows.get("so").bank, null);
  await b.sync();
  assert.deepEqual(b.subjects(), [], "removed on B too");
  await b.sync();
  assert.equal(cloud.rows.get("so").deleted, true, "B did not upload it again");

  // volver a importarla en B la recupera en todas partes
  await tick();
  b.ctx.B = bank("so", "Sistemas Operativos");
  await b.run("importBank(B)");
  await b.sync();
  await a.sync();
  assert.deepEqual(a.subjects(), ["so"]);
});

test("subjects from before the feature upload on the first sync; the sample subject never does", async () => {
  const cloud = fakeCloud();
  const a = device(cloud);
  a.ctx.B = bank("p3", "Programación"); a.ctx.D = bank("demo", "Ejemplo", { demo: true });
  a.run("mountBank(B); mountBank(D)"); // ya estaban en el dispositivo (sin pasar por BANKS.put ahora)
  await a.sync();
  assert.deepEqual([...cloud.rows.keys()], ["p3"]);
});

test("a different local subject with the same id is not overwritten", async () => {
  const cloud = fakeCloud();
  const a = device(cloud), b = device(cloud);
  a.ctx.B = bank("bd", "Bases de Datos"); await a.run("importBank(B)"); await a.sync();
  b.ctx.B = bank("bd", "Biología del Desarrollo"); b.run("mountBank(B)");
  await b.sync();
  assert.equal(b.run("SUBJ.bd.nombre"), "Biología del Desarrollo", "local one kept");
  assert.equal(cloud.rows.get("bd").bank.nombre, "Bases de Datos", "cloud one kept");
});

test("guests and other accounts: nothing is uploaded for a guest, and one account's subjects don't go into another", async () => {
  const cloud = fakeCloud();
  const ctx = browserish({ __HUB_SB__: { rest: cloud.rest, getCachedSession: () => ({ user: { id: "g", is_anonymous: true } }) } });
  vm.runInContext(CORE_STUB, ctx); load(["platform/subjsync.js"], { context: ctx });
  ctx.B = bank("so", "SO"); await vm.runInContext("importBank(B)", ctx); await ctx.__HUB_SUBJ_SYNC__.sync();
  assert.equal(cloud.rows.size, 0, "guest uploads nothing");

  const other = fakeCloud();
  let uid = "u1";
  const c2 = browserish({ __HUB_SB__: { rest: (p, o) => (uid === "u1" ? cloud : other).rest(p, o), getCachedSession: () => ({ user: { id: uid, email: "x@x" } }) } });
  vm.runInContext(CORE_STUB, c2); load(["platform/subjsync.js"], { context: c2 });
  c2.B = bank("so", "SO"); await vm.runInContext("importBank(B)", c2); await c2.__HUB_SUBJ_SYNC__.sync();
  assert.ok(cloud.rows.has("so"));
  uid = "u2"; await c2.__HUB_SUBJ_SYNC__.sync();
  assert.equal(other.rows.size, 0, "the first account's subject is not uploaded to the second");
});
