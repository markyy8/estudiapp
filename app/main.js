/* ===== Estudiapp · arranque ===== */
"use strict";
{
  // envoltorio más externo de render(): mientras se pinta, el dominio de cada tema se calcula una sola vez (MEMO en core.js)
  { const inner = render; let depth = 0;
    render = function () { if (!depth++) MEMO = new Map(); try { return inner.apply(this, arguments); } finally { if (!--depth) MEMO = null; } }; }
  const setLoad =p => { const b = document.getElementById("loadbar"); if (b) b.style.width = p + "%"; };
  async function boot() {
    let done = 0;
    // pack de curso (asignaturas, entregas, perfil); sin él la app arranca vacía
    const ws = await fetch("data/workspace.json").then(r => r.ok ? r.json() : null).catch(() => null);
    applyWorkspace(ws);
    const packed = SIDS.filter(sid => SUBJ_META[sid].file);
    const jobs = packed.map(sid => fetch(SUBJ_META[sid].file).then(r => r.json()).then(d => { SUBJ[sid] = d; setLoad(10 + 80 * (++done) / (packed.length + 1)); }));
    // asignaturas importadas por el usuario (IndexedDB); si no hay IndexedDB, simplemente no hay
    // si IndexedDB tarda más de 4 s la app arranca igual y las asignaturas se montan en cuanto lleguen
    const banksP = Promise.resolve().then(() => BANKS.all()).catch(() => []);
    let banksIn = false;
    const mountAll = list => (list || []).forEach(b => { try { mountBank(b); } catch (e) { } });
    jobs.push(Promise.race([banksP, new Promise(r => setTimeout(() => r(null), 4000))]).then(list => { if (list) { banksIn = true; mountAll(list); } }).catch(() => { }));
    try { await Promise.all(jobs); }
    catch (e) { document.getElementById("loading").innerHTML = '<div class="glass card">No se pudo cargar el contenido. Recarga la página.</div>'; return; }
    SIDS.filter(sid => !SUBJ[sid]).forEach(removeSubject); // entrada del pack sin archivo de datos
    S = Object.assign(blank(), loadLocal() || {});
    S.settings = Object.assign(blank().settings, S.settings || {});
    try { const f = JSON.parse(localStorage.getItem("hub-focus") || "null"); if (f && f.end > Date.now()) focus = f; } catch (e) { }
    ensureQuests();
    setLoad(100);
    document.getElementById("loading").remove();
    document.getElementById("shell").hidden = false;
    render();
    // primera pantalla pintada sin errores: la capa nativa (platform/native.js) solo da por buena una actualización
    // en vivo a partir de aquí (antes bastaba con que existiera S, aunque el primer render fallase)
    window.__HUB_FIRST_RENDER__ = true;
    window.addEventListener("hashchange", render);
    if (!banksIn) banksP.then(list => { if (list && list.length) { mountAll(list); render(); } });
    connect();
    (window.requestIdleCallback || (fn => setTimeout(fn, 1200)))(() => ensureLib());
  }
  async function connect() {
    if (!window.claude || !window.claude.use) return;
    claude.use("sample").then(s => { if (s) { CAP.sample = s; render(); } }).catch(() => { });
    try {
      const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
      if (!db || !user) return;
      const uid = await user.id(); if (!uid) return;
      CAP.db = db; CAP.uid = uid;
      const changed = await loadCloud();
      if (changed) render(); else renderTop();
    } catch (e) { CAP.cloud = "error"; renderTop(); }
  }
  window.addEventListener("pagehide", () => { flushLocal(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { flushLocal(); flushCloud(); } });
  boot();
}
