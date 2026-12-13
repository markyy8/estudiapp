/* ===== Estudiapp · tus asignaturas en tu cuenta (solo fuera de Claude) =====
   Las asignaturas creadas con IA o importadas (.json) se guardan en el IndexedDB del dispositivo (BANKS, core.js).
   Con una cuenta (correo o Google), este módulo las copia también en public.user_subjects
   (supabase/migrations/20261210000000_user_subjects.sql) para que salgan en la web, Android y el escritorio.
   - Cada cambio local (BANKS.put / BANKS.del) se apunta con su hora y se sube unos segundos después.
   - Al conectar con la nube (loadCloud), al volver a la app y al recuperar la conexión se compara la lista de la nube
     (sin los bancos) con lo apuntado: lo más reciente gana. Solo se descargan los bancos que han cambiado.
   - Quitar una asignatura deja una marca en la nube (deleted) para que los otros dispositivos también la quiten.
   - El ejemplo (demo.js) no se sube. Si en el dispositivo había otra cuenta, sus asignaturas se quedan aquí pero no
     se suben a la nueva (igual que el progreso, ver claimLocal en core.js).
   - Sin la tabla (migración sin aplicar), sin conexión o como invitado no hace nada: todo sigue en el dispositivo.
   localStorage["hub-subj-sync"] = { uid, at: {sid: hora en la nube ya aplicada}, dirty: {sid: hora del cambio local},
   gone: {sid: hora del borrado local}, foreign: {sid: true} }. Va después de demo.js y antes de main.js. */
"use strict";
(function () {
  const SB = window.__HUB_SB__;
  if (!SB || typeof BANKS !== "object" || typeof importBank !== "function" || typeof normBank !== "function") return;
  const KEY = "hub-subj-sync", MAX = 4e6;
  const empty = uid => ({ uid: uid || null, at: {}, dirty: {}, gone: {}, foreign: {} });
  let M = (() => { try { const m = JSON.parse(localStorage.getItem(KEY) || "null"); if (m && m.at) return Object.assign(empty(), m); } catch (e) { } return empty(); })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { } };
  const me = () => { const s = SB.getCachedSession(); return s && s.user && s.user.email && !s.user.is_anonymous ? s.user.id : null; };
  const isDemo = b => !b || b.demo === true;

  /* ---------- cambios locales ---------- */
  const fromCloud = new WeakSet(), droppingFromCloud = new Set();
  let timer = 0;
  const soon = ms => { clearTimeout(timer); timer = setTimeout(sync, ms || 3000); };
  function mark(sid) { if (M.foreign[sid]) return; M.dirty[sid] = Date.now(); delete M.gone[sid]; save(); soon(); }
  function markGone(sid) {
    const known = M.at[sid] || M.dirty[sid];
    delete M.dirty[sid];
    if (known && !M.foreign[sid]) { M.gone[sid] = Date.now(); soon(); }
    delete M.foreign[sid]; save();
  }
  const basePut = BANKS.put, baseDel = BANKS.del;
  BANKS.put = async function (b) {
    const r = await basePut.apply(this, arguments);
    if (b && b.id && !fromCloud.has(b) && !isDemo(b)) mark(b.id);
    return r;
  };
  BANKS.del = async function (sid) {
    const r = await baseDel.apply(this, arguments);
    if (!droppingFromCloud.has(sid)) markGone(sid);
    return r;
  };
  // importar a mano (o añadir desde un grupo) una asignatura que era de otra cuenta: ahora es tuya
  const baseImport = importBank;
  importBank = async function () {
    const b = await baseImport.apply(this, arguments);
    if (b && M.foreign[b.id] && !isDemo(b)) { delete M.foreign[b.id]; mark(b.id); }
    return b;
  };

  /* ---------- sincronizar ---------- */
  // otra cuenta en este dispositivo: lo que ya hay aquí no se sube a la nueva
  function adopt(uid) {
    if (M.uid === uid) return;
    const prev = M.uid; M = empty(uid);
    if (prev) IMPORTED.forEach(sid => { M.foreign[sid] = true; });
    save();
  }
  const localSubjects = () => new Set([...IMPORTED].filter(sid => SUBJ[sid] && !isDemo(SUBJ[sid]) && !M.foreign[sid]));
  const iso = t => new Date(t).toISOString();
  const enc = encodeURIComponent;
  let running = null, again = false, reloading = false, lastPull = 0;

  async function sync() {
    if (running) { again = true; return running; }
    const uid = me(); if (!uid || typeof CAP !== "object" || !CAP.synced) return;
    adopt(uid);
    running = run(uid).catch(() => { }).finally(() => {
      running = null;
      if (again) { again = false; soon(1000); }
    });
    return running;
  }
  async function run(uid) {
    let rows;
    try { rows = await SB.rest("/user_subjects?select=sid,nombre,updated_at,deleted", { requireAuth: true }); }
    catch (e) { return; } // tabla sin crear, sin conexión o sesión caducada: se reintenta la próxima vez
    lastPull = Date.now();
    const local = localSubjects(), seen = new Set(), fetchIds = [], drop = [];
    for (const r of rows || []) {
      const sid = r.sid, t = Date.parse(r.updated_at) || 0; seen.add(sid);
      if (M.foreign[sid]) continue;
      const mine = Math.max(M.dirty[sid] || 0, M.gone[sid] || 0);
      if (mine > t) continue; // lo de este dispositivo es más nuevo: se sube abajo
      const known = t <= (M.at[sid] || 0);
      if (r.deleted) {
        delete M.dirty[sid]; delete M.gone[sid];
        if (local.has(sid)) drop.push([sid, t]); else M.at[sid] = t;
        continue;
      }
      if (known && local.has(sid)) continue;
      if (M.gone[sid] && known) continue;
      // una asignatura de aquí, nunca sincronizada, con el mismo id que otra distinta de la nube: no se pisa
      if (local.has(sid) && !M.at[sid] && SUBJ[sid].nombre !== r.nombre) { M.foreign[sid] = true; continue; }
      delete M.dirty[sid]; delete M.gone[sid];
      fetchIds.push([sid, t]);
    }
    // lo de aquí que la nube aún no tiene (asignaturas de antes de esta función, o creadas sin conexión)
    local.forEach(sid => { if (!seen.has(sid) && !M.dirty[sid]) M.dirty[sid] = Date.now(); });
    save();

    let changed = false, added = false;
    for (const [sid, t] of fetchIds) {
      try {
        const r = await SB.rest("/user_subjects?sid=eq." + enc(sid) + "&deleted=is.false&select=bank,updated_at&limit=1", { requireAuth: true });
        const raw = r && r[0] && r[0].bank; if (!raw) continue;
        const { bank } = normBank(raw);
        if (bank.id !== sid) { M.foreign[sid] = true; continue; } // choca con una asignatura incluida en este dispositivo
        const isNew = !IMPORTED.has(sid);
        fromCloud.add(bank);
        try { await BANKS.put(bank); } finally { fromCloud.delete(bank); } // luego es la asignatura montada: sus cambios sí se suben
        mountBank(bank);
        if (bank.examen && S && S.settings && !S.settings.exams[sid]) S.settings.exams[sid] = bank.examen;
        M.at[sid] = t; save();
        changed = true; if (isNew) added = true;
      } catch (e) { }
    }
    for (const [sid, t] of drop) {
      try { droppingFromCloud.add(sid); await deleteImported(sid); M.at[sid] = t; save(); changed = true; }
      catch (e) { } finally { droppingFromCloud.delete(sid); }
    }

    // subir lo que ha cambiado aquí
    for (const sid of Object.keys(M.dirty)) {
      const t = M.dirty[sid], b = SUBJ[sid];
      if (!IMPORTED.has(sid) || !b || isDemo(b) || M.foreign[sid]) { delete M.dirty[sid]; continue; }
      if (JSON.stringify(b).length > MAX) { delete M.dirty[sid]; continue; } // demasiado grande para la nube: se queda aquí
      try {
        await SB.rest("/user_subjects?on_conflict=user_id,sid", { method: "POST", requireAuth: true,
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: { user_id: uid, sid, nombre: String(b.nombre || "").slice(0, 80), bank: b, deleted: false, updated_at: iso(t) } });
        if (M.dirty[sid] === t) delete M.dirty[sid];
        M.at[sid] = Math.max(M.at[sid] || 0, t); save();
      } catch (e) { if (e && /too_many/.test(e.message || "")) delete M.dirty[sid]; }
    }
    for (const sid of Object.keys(M.gone)) {
      const t = M.gone[sid];
      try {
        await SB.rest("/user_subjects?on_conflict=user_id,sid", { method: "POST", requireAuth: true,
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: { user_id: uid, sid, nombre: "", bank: null, deleted: true, updated_at: iso(t) } });
        if (M.gone[sid] === t) delete M.gone[sid];
        M.at[sid] = Math.max(M.at[sid] || 0, t); save();
      } catch (e) { }
    }
    save();

    if (changed && typeof S === "object" && S) {
      persist(["core"]);
      // asignaturas nuevas: su progreso (s_<sid> en user_docs) no se leyó al arrancar
      if (added && typeof loadCloud === "function") { reloading = true; try { await loadCloud(); } finally { reloading = false; } }
      render();
      if (added) toast("Asignaturas de tu cuenta añadidas a este dispositivo");
    }
  }

  // al conectar con la nube (arranque, iniciar sesión)
  if (typeof loadCloud === "function") {
    const baseCloud = loadCloud;
    loadCloud = async function () {
      const r = await baseCloud.apply(this, arguments);
      if (!reloading) sync();
      return r;
    };
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastPull > 60000) sync(); });
  window.addEventListener("online", () => sync());
  window.__HUB_SUBJ_SYNC__ = { sync, state: () => JSON.parse(JSON.stringify(M)) };
})();
