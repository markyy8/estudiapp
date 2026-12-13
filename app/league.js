/* ===== Estudiapp · Clasificación del grupo =====
   Cada persona publica una tarjeta-resumen (solo números) en board/<id> de la base compartida.
   Siempre activo: no hay interruptor. Primera vez: aviso + elección de apodo.
   Se carga después de motion.js y antes de main.js. Estilos en league.css.
   Reglas de la base: board (leer: view, escribir: owner) y board/{self} (escribir: interact). */
"use strict";
{
  if (typeof IC === "object" && !IC.chat) IC.chat = '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.3A8 8 0 1 1 21 12z"/>';
  const EMOJIS = ["🦊", "🐼", "🐙", "🦉", "🐢", "🦄", "🐧", "🐝", "🦖", "🐸", "🐯", "🐳", "🦁", "🐨", "🦩", "🌵", "🔥", "⚡", "🚀", "🎯", "🧠", "☕", "🎧", "👾"];
  const DAY_CAP = 3000;          // XP máximo por día que cuenta en la tarjeta
  const STALE_DAYS = 14;         // se oculta a quien lleva más de 14 días sin actividad
  const MIN_ACC = 30;            // preguntas mínimas para entrar en los rankings de acierto
  const L = { db: null, user: null, uid: null, owner: false, rows: null, err: null, slow: false, unsub: null, last: "", timer: null, pubBusy: false, pubFailed: false, prompted: false };

  /* ---------- utilidades ---------- */
  const num = x => { x = +x; return Number.isFinite(x) && x > 0 ? x : 0; };
  const cleanNick = s => String(s || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 20);
  function weekStart(d = new Date()) { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; }
  const wkKey = () => todayKey(weekStart());
  function defaultNick() { let x = 0; for (const c of L.uid || "x") x = (x * 31 + c.charCodeAt(0)) >>> 0; return "Estudiante " + String(1000 + x % 9000); }
  const myNick = () => cleanNick(S.settings.nick) || defaultNick();
  const myGroupKeys = () => (Array.isArray(S.settings.groups) ? S.settings.groups : []).filter(k => typeof k === "string");
  const myEmoji = () => EMOJIS.includes(S.settings.emoji) ? S.settings.emoji : EMOJIS[0];
  // Privacidad (Ajustes → Privacidad en los grupos). Sin tocar nada: sales en la clasificación, pero sin tu
  // porcentaje de acierto ni tus notas de simulacro, y la última actividad solo por semanas.
  const priv = () => { const p = S.settings.priv && typeof S.settings.priv === "object" ? S.settings.priv : {}; return { board: p.board !== false, acc: p.acc === true, sim: p.sim === true }; };
  const setPriv = (k, val) => { S.settings.priv = Object.assign({}, S.settings.priv || {}, { [k]: !!val }); persist(["core"]); L.last = ""; publish(); };
  // Al entrar en el primer grupo se pregunta una vez si compartir el % de acierto y la mejor nota (desactivados por
  // defecto, art. 25 RGPD). Después se cambia en Ajustes → Privacidad en los grupos.
  function askShareOnce() {
    const p = S.settings.priv || {};
    if (p.asked || p.board === false || p.acc === true || p.sim === true) return;
    // primero el aviso de la clasificación con el apodo; al guardarlo se vuelve aquí
    if (!S.settings.leagueSeen) { L.shareAfter = true; firstTime(); return; }
    S.settings.priv = Object.assign({}, p, { asked: true }); persist(["core"]);
    const box = (label, sub) => { const cb = h("input", { type: "checkbox", "aria-label": label }); return [cb, h("label", { class: "spread", style: { cursor: "pointer", gap: "12px", textAlign: "left" } }, h("span", null, label, h("div", { class: "tiny muted" }, sub)), cb)]; };
    const [acc, accRow] = box("Compartir mi porcentaje de acierto", "En las tablas de acierto y en tu tarjeta de miembro.");
    const [sim, simRow] = box("Compartir mi mejor nota de simulacro", "En la tabla de cada asignatura.");
    const close = () => md.remove();
    const md = h("div", { class: "modal", onclick: e => { if (e.target === md) close(); } }, h("div", { class: "glass card stack bar-modal" },
      h("h2", null, "¿Qué compartes con tu grupo?"),
      h("p", { class: "small muted" }, "Tu grupo ya ve tu apodo, avatar, XP, nivel y racha. Elige si también quieres que vean esto:"),
      accRow, simRow,
      h("p", { class: "tiny muted", style: { margin: 0 } }, "Puedes cambiarlo cuando quieras en Ajustes → Privacidad en los grupos."),
      h("div", { class: "row", style: { justifyContent: "flex-end", gap: "8px" } },
        h("button", { class: "btn ghost", onclick: close }, "Ahora no"),
        h("button", { class: "btn", onclick: () => { if (acc.checked) setPriv("acc", true); if (sim.checked) setPriv("sim", true); if (acc.checked || sim.checked) toast("Guardado: se compartirá con tus grupos"); close(); } }, "Guardar"))));
    document.body.append(md);
  }

  /* ---------- tarjeta propia ---------- */
  // full = true: la tarjeta completa, solo para pintar la tuya en tu propia pantalla (nunca se publica)
  function buildCard(full) {
    const P = full ? { board: true, acc: true, sim: true } : priv();
    // fuera de la clasificación: solo apodo y avatar, para que tus grupos sigan viendo quién escribe en el chat
    if (!P.board) return { v: 1, nick: myNick(), emoji: myEmoji(), off: 1, groups: window.__HUB_GROUPS__ ? undefined : myGroupKeys().slice(0, 12) };
    const ws = weekStart(); let wxp = 0, wmin = 0, activeDays = 0, minTot = 0, lastDay = "";
    for (const k in S.days) {
      const d = S.days[k]; const x = Math.min(num(d.xp), DAY_CAP);
      if (x > 0) { activeDays++; if (k > lastDay) lastDay = k; }
      minTot += num(d.min);
      const [y, m, dd] = k.split("-").map(Number); const t = new Date(y, m - 1, dd);
      if (t >= ws) { wxp += x; wmin += num(d.min); }
    }
    const subj = {};
    SIDS.forEach(sid => {
      const acc = subjAccuracy(sid); const sims = S.sims.filter(s => s.sid === sid);
      const x = { m: subjMastery(sid) };
      if (P.acc) { x.a = acc.a; x.c = acc.c; }
      if (P.sim) { const ns = sims.map(s => s && s.nota).filter(n => typeof n === "number" && isFinite(n)); x.sim = ns.length ? Math.max(...ns) : null; }
      subj[sid] = x;
    });
    // última actividad: el lunes de esa semana, no el día exacto (lw: 1 avisa a las versiones nuevas)
    if (lastDay && !full) { const [y, m, dd] = lastDay.split("-").map(Number); lastDay = todayKey(weekStart(new Date(y, m - 1, dd))); }
    return {
      v: 1, nick: myNick(), emoji: myEmoji(),
      xp: Math.round(num(S.xp)), level: levelOf(S.xp), streak: streakInfo().cur, bestStreak: num(S.bestStreak),
      wk: { k: wkKey(), xp: Math.round(wxp), min: Math.round(wmin) },
      // sin el acierto no se publica ninguno de los dos: con solo "answered" las versiones antiguas enseñarían 0 %
      answered: P.acc ? num(S.totalAnswered) : undefined, correct: P.acc ? num(S.totalCorrect) : undefined, subj,
      use: { days: activeDays, min: Math.round(minTot), flash: num(S.flashReviews), focus: num(S.focusSessions), ex: Object.values(S.ex).filter(r => r && r.solved).length, sims: S.sims.length },
      lastDay, lw: full ? undefined : 1,
      // con Supabase los grupos salen de group_members: la tarjeta ya no tiene por qué listarlos
      groups: window.__HUB_GROUPS__ ? undefined : myGroupKeys().slice(0, 12),
    };
  }
  async function publish() {
    if (!L.db || !L.uid || L.pubBusy || L.pubFailed) return;
    const card = buildCard(); const sig = JSON.stringify(card);
    if (sig === L.last) return;
    L.pubBusy = true;
    try { await L.db.collection("board").doc(L.uid).set(Object.assign(card, { updatedAt: Date.now() })); L.last = sig; }
    catch (e) { if (e && e.code === "invalid_argument") L.pubFailed = true; }
    L.pubBusy = false;
  }
  const schedule = (ms = 15000) => { clearTimeout(L.timer); L.timer = setTimeout(publish, ms); };

  // cada vez que la app guarda progreso, reprogramamos la publicación
  const basePersist = persist;
  persist = function () { const r = basePersist.apply(this, arguments); if (L.db) schedule(); return r; };
  document.addEventListener("visibilitychange", () => { if (document.hidden && L.db) publish(); });

  /* ---------- lectura de la clasificación ---------- */
  function subscribe() {
    if (L.unsub) return;
    const t = setTimeout(() => { L.slow = true; if (route().page === "clasificacion") render(); }, 10000);
    L.unsub = L.db.collection("board").onSnapshot(snap => {
      if (!snap.metadata.fromCache) { clearTimeout(t); L.slow = false; }
      L.rows = snap.docs.filter(d => d.exists).map(d => sanitize(d.id, d.data()));
      refresh();
    }, e => { clearTimeout(t); L.err = e && e.code || "unavailable"; if (route().page === "clasificacion") render(); });
  }
  function sanitize(id, d) {
    d = d || {}; const subj = {}; const s = d.subj && typeof d.subj === "object" ? d.subj : {};
    const keys = [...new Set([...SIDS, ...Object.keys(s).filter(k => /^[a-z0-9]{1,16}$/.test(k)).slice(0, 60)])];
    keys.forEach(sid => { const x = s[sid] || {}; subj[sid] = { m: Math.min(100, num(x.m)), a: num(x.a), c: Math.min(num(x.c), num(x.a)), sim: x.sim == null ? null : Math.min(10, num(x.sim)) }; });
    const wk = d.wk || {}; const u = d.use || {};
    return {
      id, me: id === L.uid, nick: cleanNick(d.nick) || "Anónimo", emoji: EMOJIS.includes(d.emoji) ? d.emoji : "🙂",
      xp: num(d.xp), level: Math.max(1, num(d.level)), streak: num(d.streak), bestStreak: num(d.bestStreak),
      wxp: wk.k === wkKey() ? num(wk.xp) : 0, wmin: wk.k === wkKey() ? num(wk.min) : 0,
      answered: d.answered == null ? null : num(d.answered), correct: Math.min(num(d.correct), num(d.answered)), subj,
      use: { days: num(u.days), min: num(u.min), flash: num(u.flash), focus: num(u.focus), ex: num(u.ex), sims: num(u.sims) },
      lastDay: typeof d.lastDay === "string" ? d.lastDay.slice(0, 10) : "", lw: !!d.lw, off: !!d.off,
      groups: Array.isArray(d.groups) ? d.groups.filter(x => typeof x === "string").slice(0, 12) : [],
    };
  }
  // con lw la fecha es el lunes de la semana: se dan 6 días más de margen
  const isActive = r => !r.off && (r.me || (r.lastDay && -daysUntil(r.lastDay) <= STALE_DAYS + (r.lw ? 6 : 0)));
  // tu fila con tus datos completos (los ves tú); si no sales en la clasificación, tampoco te ves en ella
  const myRow = () => Object.assign(sanitize(L.uid, buildCard(true)), { off: !priv().board });
  const lastTxt = r => !r.lastDay ? "sin actividad" : r.lw ? (r.lastDay >= wkKey() ? "activo esta semana" : "activo la semana del " + fmtDate(r.lastDay)) : "activo " + fmtDate(r.lastDay);

  /* ---------- primera vez: aviso + apodo ---------- */
  function nickModal(first) {
    document.querySelectorAll(".modal.lg-nick").forEach(m => m.remove());
    let emoji = myEmoji();
    const inp = h("input", { type: "text", maxlength: "20", placeholder: defaultNick(), value: cleanNick(S.settings.nick) || "", "aria-label": "Apodo" });
    const grid = h("div", { class: "lg-emojis" });
    const paint = () => grid.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.e === emoji));
    EMOJIS.forEach(e => grid.append(h("button", { type: "button", "data-e": e, onclick: () => { emoji = e; paint(); } }, e)));
    paint();
    const save = () => { S.settings.nick = cleanNick(inp.value) || defaultNick(); S.settings.emoji = emoji; S.settings.leagueSeen = true; persist(["core"]); m.remove(); L.last = ""; publish(); if (route().page === "clasificacion") render(); if (L.shareAfter) { L.shareAfter = false; askShareOnce(); } };
    const m = h("div", { class: "modal lg-nick" },
      h("div", { class: "glass stack", style: { textAlign: "left" } },
        h("h2", null, first ? "Clasificación del grupo" : "Tu apodo"),
        first ? h("p", { class: "small" }, "Tus compañeros de grupo ven un resumen de tu progreso bajo el apodo que elijas: XP, nivel, racha, minutos de estudio, dominio por asignatura y la semana de tu última actividad.") : null,
        first ? h("p", { class: "small muted" }, "Tu porcentaje de acierto y tus notas de simulacro no se comparten salvo que lo actives. Nunca se comparten tus respuestas, tus apuntes ni tu nombre o correo. En Ajustes → Privacidad en los grupos puedes elegir qué se ve o salir de la clasificación.") : null,
        h("label", { class: "small muted" }, "Apodo (máx. 20 caracteres)"), inp,
        h("label", { class: "small muted" }, "Avatar"), grid,
        h("button", { class: "btn pri", onclick: save }, first ? "Entendido, guardar" : "Guardar")));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    document.body.append(m); setTimeout(() => inp.focus(), 50);
  }

  // el aviso sale la primera vez que se entra en Grupos o Clasificación (o al unirse con un enlace), no al abrir la app
  function firstTime() {
    if (!L.ready || !S || S.settings.leagueSeen || L.prompted) return;
    L.prompted = true; nickModal(true);
  }

  /* ---------- conexión ---------- */
  async function connect() {
    if (!window.claude || !window.claude.use) return;
    try {
      const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
      if (!db || !user) return;
      const uid = await user.id(); if (!uid) return;
      L.db = db; L.user = user; L.uid = uid;
      L.owner = !!(await user.isOwner().catch(() => false));
      subscribe(); startGroups();
      const t0 = Date.now();
      const wait = setInterval(() => {   // espera a que la app termine de cargar el progreso de la nube
        if (!S || (CAP.cloud === "local" && Date.now() - t0 < 8000)) return;
        clearInterval(wait);
        L.ready = true;
        if (["grupos", "clasificacion"].includes(route().page)) firstTime();
        publish();
      }, 400);
    } catch (e) { }
  }
  connect();

  /* ---------- página ---------- */
  // nombre, abreviatura y color de una asignatura: la tuya si la tienes; si no, la que comparte el grupo
  function subjInfo(sid) {
    if (SUBJ[sid] && SUBJ_META[sid]) return { nombre: SUBJ[sid].nombre, corto: SUBJ[sid].corto, color: SUBJ_META[sid].color };
    if (G.b && G.b.subjects) for (const g of myGroups()) { const x = G.b.subjects(g).find(y => y.sid === sid); if (x) return { nombre: x.name, corto: x.short, color: x.color || "#64748b" }; }
    return { nombre: sid.toUpperCase(), corto: sid.toUpperCase(), color: "#64748b" };
  }
  const SUBTABS = sids => [["semana", "Esta semana"], ["racha", "Rachas"], ["total", "XP total"], ...sids.map(s => [s, subjInfo(s).corto])];
  const medal = i => ["🥇", "🥈", "🥉"][i] || String(i + 1);
  const pct = (c, a) => a ? Math.round(100 * c / a) : 0;

  function board(rows, cols, opts = {}) {
    const tb = h("table", { class: "t lg-table" }, h("thead", null, h("tr", null, h("th", { style: { width: "44px" } }, "#"), h("th", null, "Compañero"), ...cols.map(c => h("th", { class: "n" + (c.hide ? " hidem" : "") }, c.lab)))));
    const body = h("tbody");
    if (!rows.length) body.append(h("tr", null, h("td", { colspan: String(cols.length + 2), class: "muted small" }, opts.empty || "Todavía nadie aquí.")));
    rows.forEach((r, i) => body.append(h("tr", { class: r.me ? "lg-me" : "" },
      h("td", { class: "lg-rank" }, medal(i)),
      h("td", null, h("span", { class: "lg-who" }, h("span", { class: "lg-av" }, r.emoji), h("span", null, h("b", null, r.nick), r.me ? h("span", { class: "pill gold", style: { marginLeft: "8px" } }, "tú") : null, h("div", { class: "tiny muted" }, "Nivel " + r.level + " · " + titleOf(r.level))))),
      ...cols.map(c => h("td", { class: "n" + (c.hide ? " hidem" : "") }, c.f(r))))));
    tb.append(body);
    return h("div", { class: "scroll" }, tb);
  }

  function vsAvg(rows, sid) {
    const me = rows.find(r => r.me); const others = rows.filter(r => !r.me && (r.subj[sid].m || r.subj[sid].a));
    if (!me || !others.length) return null;
    const avg = f => others.reduce((a, r) => a + f(r), 0) / others.length;
    const accRows = others.filter(r => r.subj[sid].a >= MIN_ACC);
    const line = (lab, mine, theirs, unit) => h("div", { class: "row" }, h("span", { class: "small", style: { width: "120px" } }, lab),
      h("div", { class: "lg-vs" }, h("div", { class: "mbar", style: { "--c": subjInfo(sid).color } }, h("i", { style: { width: Math.min(100, mine) + "%" } })), h("div", { class: "mbar", style: { "--c": "var(--faint)" } }, h("i", { style: { width: Math.min(100, theirs) + "%" } }))),
      h("span", { class: "small n", style: { width: "130px", textAlign: "right" } }, "tú " + Math.round(mine) + unit + " · media " + Math.round(theirs) + unit));
    return h("section", { class: "glass card stack" }, h("h3", null, "Tú frente a la media del grupo"),
      line("Dominio", me.subj[sid].m, avg(r => r.subj[sid].m), "%"),
      accRows.length ? line("Acierto", pct(me.subj[sid].c, me.subj[sid].a), accRows.reduce((a, r) => a + pct(r.subj[sid].c, r.subj[sid].a), 0) / accRows.length, "%") : null,
      h("p", { class: "tiny muted" }, "Barra de color: tú. Barra gris: media de " + others.length + (others.length === 1 ? " compañero" : " compañeros") + " con actividad en " + subjInfo(sid).corto + "."));
  }

  function usagePanel(rows) {
    const today = todayKey(); const ws = wkKey();
    const sum = f => rows.reduce((a, r) => a + f(r), 0);
    return h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h3", null, "Uso de la app"), h("span", { class: "pill" }, "solo lo ves tú")),
      h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(140px,1fr))" } },
        kpi(rows.length, "participantes"), kpi(rows.filter(r => r.lastDay === today).length, "activos hoy"), kpi(rows.filter(r => r.lastDay >= ws).length, "activos esta semana"),
        kpi(Math.round(sum(r => r.wmin) / 60 * 10) / 10 + " h", "estudio del grupo esta semana"), kpi(sum(r => r.answered).toLocaleString("es-ES"), "preguntas respondidas"),
        kpi(sum(r => r.use.flash).toLocaleString("es-ES"), "repasos de flashcards"), kpi(sum(r => r.use.ex), "ejercicios resueltos"), kpi(sum(r => r.use.sims), "simulacros"), kpi(sum(r => r.use.focus), "sesiones de foco")),
      h("div", { class: "g2" }, ...[["Dominio medio por asignatura", r => SIDS.map(s => r.subj[s].m)], ["Participantes activos por asignatura", null]].map(([t], idx) =>
        h("div", { class: "stack" }, h("b", { class: "small" }, t), ...SIDS.map(sid => {
          const act = rows.filter(r => r.subj[sid].m || r.subj[sid].a);
          const val = idx === 0 ? (act.length ? act.reduce((a, r) => a + r.subj[sid].m, 0) / act.length : 0) : 100 * act.length / Math.max(1, rows.length);
          return h("div", { class: "row" }, h("span", { class: "small", style: { width: "48px", color: SUBJ_META[sid].color, fontWeight: 700 } }, SUBJ[sid].corto), h("div", { class: "mbar", style: { flex: 1, "--c": SUBJ_META[sid].color } }, h("i", { style: { width: val + "%" } })), h("span", { class: "small n", style: { width: "60px", textAlign: "right" } }, idx === 0 ? Math.round(val) + "%" : act.length + "/" + rows.length));
        })))),
      h("p", { class: "tiny muted" }, "Como propietario puedes ver estos totales. Para retirar a alguien de la clasificación, borra su tarjeta desde la tabla de abajo."));
  }

  function boardsBlock(v, rows, tabKey, sids) {
    sids = sids || SIDS;
    let tab = view.tab[tabKey] || "semana";
    if (!["semana", "racha", "total"].includes(tab) && !sids.includes(tab)) tab = "semana";
    const tabs = h("div", { class: "tabs" }, SUBTABS(sids).map(([k, lab]) => h("button", { class: tab === k ? "on" : "", onclick: () => { view.tab[tabKey] = k; render(); } }, lab)));
    v.append(tabs);

    const sec = (title, sub, el) => h("section", { class: "glass card stack" }, h("div", null, h("h3", null, title), sub ? h("p", { class: "small muted" }, sub) : null), el);
    if (tab === "semana") {
      const r = rows.slice().sort((a, b) => b.wxp - a.wxp || b.wmin - a.wmin);
      const d = new Date(weekStart()); d.setDate(d.getDate() + 7);
      v.append(sec("Liga semanal de XP", "Se reinicia el lunes. Quedan " + Math.max(0, daysUntil(todayKey(d))) + " días. Cuentan como máximo " + DAY_CAP.toLocaleString("es-ES") + " XP por día.",
        board(r, [{ lab: "XP semana", f: x => x.wxp.toLocaleString("es-ES") }, { lab: "Minutos", hide: true, f: x => x.wmin }, { lab: "Racha", hide: true, f: x => x.streak + " d" }])));
    } else if (tab === "racha") {
      const r = rows.slice().sort((a, b) => b.streak - a.streak || b.bestStreak - a.bestStreak);
      v.append(sec("Rachas", "Días seguidos con al menos 20 XP.", board(r, [{ lab: "Racha actual", f: x => x.streak + " d" }, { lab: "Mejor racha", f: x => x.bestStreak + " d" }])));
    } else if (tab === "total") {
      const r = rows.slice().sort((a, b) => b.xp - a.xp);
      v.append(sec("XP total del curso", null, board(r, [{ lab: "XP", f: x => x.xp.toLocaleString("es-ES") }, { lab: "Preguntas", hide: true, f: x => x.answered == null ? "—" : x.answered }, { lab: "Acierto", hide: true, f: x => x.answered >= MIN_ACC ? pct(x.correct, x.answered) + "%" : "—" }])));
    } else if (sids.includes(tab)) {
      const sid = tab; const info = subjInfo(sid); const col = info.color;
      rows.forEach(r => { if (!r.subj[sid]) r.subj[sid] = { m: 0, a: 0, c: 0, sim: null }; });
      const act = rows.filter(r => r.me || r.subj[sid].m || r.subj[sid].a);
      const byM = act.slice().sort((a, b) => b.subj[sid].m - a.subj[sid].m || b.subj[sid].a - a.subj[sid].a);
      v.append(sec("Dominio en " + info.nombre, "Mismo cálculo que el porcentaje de dominio de cada asignatura.",
        board(byM, [{ lab: "Dominio", f: x => h("span", { class: "row", style: { gap: "8px", flexWrap: "nowrap", justifyContent: "flex-end" } }, h("span", { class: "mbar hidem", style: { width: "80px", "--c": col } }, h("i", { style: { width: x.subj[sid].m + "%" } })), x.subj[sid].m + "%") }, { lab: "Mejor simulacro", hide: true, f: x => x.subj[sid].sim == null ? "—" : x.subj[sid].sim.toFixed(1) }])));
      const byA = act.filter(r => r.subj[sid].a >= MIN_ACC && !(r.me && !priv().acc)).sort((a, b) => pct(b.subj[sid].c, b.subj[sid].a) - pct(a.subj[sid].c, a.subj[sid].a) || b.subj[sid].a - a.subj[sid].a);
      v.append(sec("Acierto en test", "Solo entra quien ha respondido " + MIN_ACC + " preguntas o más de " + info.corto + ".",
        board(byA, [{ lab: "Acierto", f: x => pct(x.subj[sid].c, x.subj[sid].a) + "%" }, { lab: "Preguntas", f: x => x.subj[sid].a }], { empty: "Nadie llega aún a " + MIN_ACC + " preguntas." })));
      const vs = vsAvg(act, sid); if (vs) v.append(vs);
    }

  }

  // asignaturas que tiene sentido comparar: las compartidas en tus grupos y las tuyas en las que alguien más tiene actividad
  function leagueSids(rows, groups) {
    const out = new Set();
    (groups || myGroups()).forEach(g => (G.b && G.b.subjects ? G.b.subjects(g) : []).forEach(x => out.add(x.sid)));
    SIDS.forEach(sid => { if (rows.some(r => !r.me && r.subj[sid] && (r.subj[sid].m || r.subj[sid].a))) out.add(sid); });
    const list = [...out];
    return list.length ? list : SIDS.slice();
  }

  function renderLeague(v) {
    firstTime();
    v.append(h("div", { class: "spread" }, h("h1", null, "Clasificación"),
      L.db ? h("button", { class: "btn sm", onclick: () => nickModal(false) }, h("span", null, myEmoji()), myNick(), " · cambiar apodo") : null));
    if (!L.db) { v.append(h("section", { class: "glass card stack" }, h("h3", null, "Clasificación no disponible aquí"), h("p", { class: "small muted" }, "Abre Estudiapp con tu cuenta de Claude para ver y aparecer en la clasificación del grupo."))); return; }
    if (L.pubFailed) v.append(h("section", { class: "glass card" }, h("p", { class: "small" }, "Puedes ver la clasificación, pero tu acceso no permite publicar tu tarjeta. Pide al propietario de Estudiapp que te dé permiso de edición.")));
    if (L.err && !L.rows) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, "No se pudo cargar la clasificación. Vuelve a intentarlo más tarde."))); return; }
    if (!L.rows) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, L.slow ? "La clasificación tarda en responder…" : "Cargando la clasificación…"))); return; }
    if (L.slow) v.append(h("p", { class: "tiny muted" }, "Puede que los datos no estén al día."));

    // la propia tarjeta siempre con los datos locales más recientes
    const mine = myRow();
    const all = L.rows.filter(r => !r.me).concat([mine]);
    // solo la gente de tus grupos (el servidor ya no deja leer a nadie más, salvo al propietario)
    const groupsReady = G.b && G.b.ready();
    const peers = new Set(); if (groupsReady) myGroups().forEach(g => G.b.members(g).forEach(id => peers.add(id)));
    const visible = all.filter(r => r.me || peers.has(r.id));
    const rows = visible.filter(isActive);
    if (groupsReady && !myGroups().length) {
      v.append(h("section", { class: "glass card stack" }, h("h3", null, "Compite con tus amigos"),
        h("p", { class: "small muted" }, "La clasificación junta a la gente de todos tus grupos. Crea un grupo o únete con un código y aquí verás quién estudia más esta semana."),
        h("div", { class: "row" }, h("a", { class: "btn pri", href: "#grupos" }, icon("chat"), "Ir a Grupos"))));
    } else {
      v.append(h("p", { class: "small muted", style: { marginTop: "-6px" } }, "Todos tus grupos juntos" + (myGroups().length ? " (" + myGroups().map(g => g.name).join(", ") + ")" : "") + "."));
      boardsBlock(v, rows, "clasificacion", leagueSids(rows));
      const hidden = visible.filter(r => !r.off).length - rows.length;
      if (!priv().board) v.append(h("p", { class: "small muted" }, "No apareces en la clasificación. Puedes volver a entrar en ", h("a", { href: "#ajustes" }, "Ajustes → Privacidad en los grupos"), "."));
      v.append(h("p", { class: "tiny muted" }, rows.length + (rows.length === 1 ? " participante" : " participantes") + (hidden ? " · " + hidden + " sin actividad en " + STALE_DAYS + " días (ocultos)" : "") + ". Los datos los publica la app de cada uno; es una competición sana, ¡sin trampas!"));
    }

    if (L.owner) {
      v.append(usagePanel(all));
      const list = h("div", { class: "stack" });
      all.filter(r => !r.me).sort((a, b) => a.nick.localeCompare(b.nick)).forEach(r => list.append(h("div", { class: "spread inset", style: { padding: "8px 12px" } },
        h("span", null, r.emoji + " ", h("b", null, r.nick), h("span", { class: "tiny muted" }, " · " + (r.off ? "fuera de la clasificación" : lastTxt(r)))),
        h("button", { class: "btn sm ghost", onclick: async e => { const b = e.currentTarget; if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "¿Seguro? Pulsa otra vez"; return; } b.disabled = true; try { await L.db.collection("board").doc(r.id).delete(); } catch (er) { b.textContent = "No se pudo borrar"; } } }, "Quitar"))));
      v.append(h("section", { class: "glass card stack" }, h("h3", null, "Moderación"), h("p", { class: "small muted" }, "Quitar borra la tarjeta de esa persona. Si sigue usando Estudiapp, su app la volverá a publicar."), all.length > 1 ? list : h("p", { class: "small muted" }, "Aún no hay compañeros.")));
    }
  }

  /* =================== Grupos: crear, unirse por código, ranking, miembros y chat =================== */
  // La interfaz habla con un "backend de grupos" (GB). Hay dos:
  //  · Supabase (platform/supabase.js define window.__HUB_GROUPS__): tablas con RLS, solo los miembros
  //    leen el grupo y su chat, y el chat llega en tiempo real.
  //  · Documentos (dentro de Claude): groups/<uid> = { g: { <gid>: { name, code, at, kicked } } },
  //    chat/<uid> = { m: { <clave>: [ { id, t, at } ] } } y la pertenencia va en board/<uid>.groups.
  // Un grupo es { key, name, code, owner }; un mensaje es { uid, id, t, at }.
  const MAX_GROUPS = 12, MAX_MSGS = 60, MAX_LEN = 500;
  const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = (n, abc) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => abc[x % abc.length]).join(""); };
  const cleanName = s => String(s || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 30);
  const cleanMsg = s => String(s || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, MAX_LEN);
  const G = { b: null, seen: new Set(), boot: Date.now(), lastSend: 0, joining: false };

  /* ---------- enlaces de invitación: <sitio>/i/CODIGO ---------- */
  // La web pública sirve /i/CODIGO con la vista previa (functions/i/[code].js) y lleva a ?join=CODIGO.
  // Desde la app de Android, la app nativa o el archivo único se comparte el enlace de la web pública.
  const SITE = (window.__HUB_SITE__ || (location.protocol === "https:" && !/(^|\.)localhost$|^127\./.test(location.hostname) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ? location.origin + location.pathname.replace(/[^/]*$/, "") : "https://estudiapp.dev/")).replace(/\/*$/, "/");
  const JOIN_KEY = "estudiapp-join";
  const cleanCode = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  // ?l=en: la tarjeta de vista previa sale en el idioma de quien invita (functions/i/[code].js)
  const inviteUrl = g => SITE + "i/" + g.code + (typeof window.getLang === "function" && window.getLang() === "en" ? "?l=en" : "");
  const pendingJoin = () => { try { return cleanCode(localStorage.getItem(JOIN_KEY)); } catch (e) { return ""; } };
  const setPendingJoin = c => { try { c ? localStorage.setItem(JOIN_KEY, c) : localStorage.removeItem(JOIN_KEY); } catch (e) { } };
  // ?join=CODIGO (lo pone la página del enlace) se guarda hasta que haya sesión, aunque antes se inicie sesión y se recargue
  try {
    const q = new URLSearchParams(location.search); const c = cleanCode(q.get("join"));
    if (c) { setPendingJoin(c); q.delete("join"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + (location.hash || "#grupos")); }
  } catch (e) { }
  async function tryPendingJoin() {
    const code = pendingJoin(); if (!code || G.joining || !G.b || !G.b.ready()) return;
    if (!S) { setTimeout(tryPendingJoin, 800); return; }   // la app aún está cargando el progreso
    G.joining = true;
    const already = myGroups().find(g => g.code === code);
    const res = already ? { key: already.key } : await G.b.join(code);
    G.joining = false; setPendingJoin("");
    if (res.err) { toast(esc(res.err), 4200); return; }
    const g = myGroups().find(x => x.key === res.key);
    view.grp = res.key; view.tab.grp = "chat";
    if (!already) toast("Te has unido a <b>" + esc(g ? g.name : "el grupo") + "</b>. ¡Saluda en el chat!", 4200);
    if (!already) askShareOnce();
    if (route().page === "grupos") render(); else location.hash = "grupos";
  }
  // la app nativa (estudiapp://join/CODIGO) y otros módulos llaman aquí
  window.__HUB_JOIN__ = code => { const c = cleanCode(code); if (!c) return; setPendingJoin(c); tryPendingJoin(); };
  async function shareInvite(g, b) {
    const url = inviteUrl(g);
    const text = "¡Únete a mi grupo «" + g.name + "» en Estudiapp! Estudiamos juntos, con clasificación y chat.";
    const done = t => { if (!b) return; const old = b.dataset.label || b.textContent; b.dataset.label = old; b.textContent = t; setTimeout(() => { b.textContent = old; }, 1600); };
    try {
      if (typeof window.__HUB_SHARE__ === "function") { await window.__HUB_SHARE__({ title: "Invitación a " + g.name, text, url }); return; }
      if (navigator.share) { await navigator.share({ title: "Invitación a " + g.name, text, url }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text + " " + url); done("¡Enlace copiado!"); }
    catch (e) { prompt("Copia el enlace de invitación:", url); }
  }

  function docBackend() {
    const D = { all: null, mineRaw: { g: {} }, chat: null, myChat: { m: {} }, busy: false, dirty: false, err: null };
    const setMine = keys => { S.settings.groups = [...new Set(keys)].slice(0, MAX_GROUPS); persist(["core"]); L.last = ""; publish(); };
    async function writeGroups(mut) { const next = JSON.parse(JSON.stringify(D.mineRaw)); next.g = next.g || {}; mut(next.g); await L.db.collection("groups").doc(L.uid).set(next); D.mineRaw = next; }
    async function flush() {
      if (D.busy) { D.dirty = true; return; }
      D.busy = true;
      do {
        D.dirty = false;
        const keep = new Set(myGroupKeys()); const m = {};
        for (const k in D.myChat.m) if (keep.has(k)) m[k] = D.myChat.m[k].slice(-MAX_MSGS);
        D.myChat.m = m;
        try { await L.db.collection("chat").doc(L.uid).set({ m: JSON.parse(JSON.stringify(m)) }); }
        catch (e) { toast("No se pudo enviar el mensaje."); break; }
      } while (D.dirty);
      D.busy = false;
    }
    const raw = key => D.all && D.all[key];
    return {
      start(notify) {
        L.db.collection("groups").onSnapshot(snap => {
          const all = {};
          snap.docs.forEach(d => {
            if (!d.exists) return; const data = d.data() || {}; const g = data.g && typeof data.g === "object" ? data.g : {};
            if (d.id === L.uid) D.mineRaw = JSON.parse(JSON.stringify({ g }));
            for (const gid in g) {
              const x = g[gid] || {}; const name = cleanName(x.name); const code = String(x.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
              if (name && code) all[d.id + "~" + gid] = { key: d.id + "~" + gid, owner: d.id, gid, name, code, kicked: Array.isArray(x.kicked) ? x.kicked.filter(k => typeof k === "string") : [] };
            }
          });
          D.all = all; notify();
        }, e => { D.err = e && e.code || "unavailable"; notify(); });
        L.db.collection("chat").onSnapshot(snap => {
          const c = {};
          snap.docs.forEach(d => { if (!d.exists) return; const m = (d.data() || {}).m; if (m && typeof m === "object") c[d.id] = m; if (d.id === L.uid && !D.busy && !D.dirty) D.myChat = JSON.parse(JSON.stringify({ m: m || {} })); });
          D.chat = c; notify(true);
        }, () => { });
      },
      ready: () => !!D.all, error: () => D.err,
      list: () => !D.all ? [] : myGroupKeys().map(raw).filter(g => g && !g.kicked.includes(L.uid)),
      members(g) { const x = raw(g.key); return allRows().filter(r => r.groups.includes(g.key) && !(x && x.kicked.includes(r.id))).map(r => r.id); },
      messages(g) {
        const ids = new Set(this.members(g)); ids.add(L.uid); const out = [];
        const mine = D.myChat.m[g.key] || [];
        mine.forEach(x => out.push({ uid: L.uid, id: x.id, t: x.t, at: x.at }));
        for (const uid in D.chat || {}) {
          if (uid === L.uid || !ids.has(uid)) continue;
          const list = D.chat[uid][g.key]; if (!Array.isArray(list)) continue;
          list.slice(-MAX_MSGS).forEach(x => { if (x && typeof x.t === "string" && num(x.at)) out.push({ uid, id: String(x.id || ""), t: x.t.slice(0, MAX_LEN), at: num(x.at) }); });
        }
        return out.sort((a, b) => a.at - b.at).slice(-200);
      },
      async create(name) {
        if (myGroupKeys().length >= MAX_GROUPS) return { err: "Has llegado al máximo de " + MAX_GROUPS + " grupos." };
        const used = new Set(Object.values(D.all || {}).map(g => g.code)); let code; do code = rnd(6, CODE_ABC); while (used.has(code));
        const gid = rnd(8, "abcdefghijkmnpqrstuvwxyz23456789");
        try { await writeGroups(gg => { gg[gid] = { name, code, at: Date.now(), kicked: [] }; }); } catch (e) { return { err: "No se pudo crear el grupo (" + (e && e.code || "error") + ")." }; }
        const key = L.uid + "~" + gid; D.all[key] = { key, owner: L.uid, gid, name, code, kicked: [] };
        setMine([...myGroupKeys(), key]); return { key };
      },
      async join(code) {
        const g = Object.values(D.all || {}).find(x => x.code === code);
        if (!g) return { err: "No hay ningún grupo con ese código." };
        if (g.kicked.includes(L.uid)) return { err: "El creador del grupo te ha bloqueado: no puedes volver a entrar." };
        if (myGroupKeys().includes(g.key)) return { key: g.key };
        if (myGroupKeys().length >= MAX_GROUPS) return { err: "Has llegado al máximo de " + MAX_GROUPS + " grupos." };
        setMine([...myGroupKeys(), g.key]); return { key: g.key };
      },
      async leave(g) { setMine(myGroupKeys().filter(k => k !== g.key)); flush(); return null; },
      async destroy(g) { try { await writeGroups(gg => { delete gg[raw(g.key).gid]; }); } catch (e) { return "No se pudo eliminar."; } setMine(myGroupKeys().filter(k => k !== g.key)); flush(); return null; },
      // aquí la pertenencia va en el documento de cada uno, así que quitar siempre es bloquear (se puede deshacer)
      async remove(g, uid) { try { await writeGroups(gg => { const x = gg[raw(g.key).gid]; x.kicked = [...new Set([...(x.kicked || []), uid])]; }); } catch (e) { return "No se pudo quitar."; } return null; },
      canSoftRemove: false,
      async blocks(g) { const x = raw(g.key); if (!x) return []; const byId = {}; allRows().forEach(r => byId[r.id] = r); return x.kicked.map(id => ({ id, nick: byId[id] && byId[id].nick, emoji: byId[id] && byId[id].emoji })); },
      async unblock(g, uid) { try { await writeGroups(gg => { const x = gg[raw(g.key).gid]; x.kicked = (x.kicked || []).filter(k => k !== uid); }); } catch (e) { return "No se pudo desbloquear."; } return null; },
      send(g, text) { (D.myChat.m[g.key] = D.myChat.m[g.key] || []).push({ id: rnd(8, CODE_ABC), t: text, at: Date.now() }); flush(); return true; },
      open() { },
    };
  }

  function allRows() { const mine = myRow(); return (L.rows || []).filter(r => !r.me).concat([mine]); }
  function memberRows(g) {
    const byId = {}; allRows().forEach(r => byId[r.id] = r);
    return G.b.members(g).map(id => byId[id] || Object.assign(sanitize(id, { nick: "Compañero" }), { noCard: true }));
  }
  const myGroups = () => G.b ? G.b.list() : [];
  // los mensajes de quien has bloqueado no se ven (ni cuentan como no leídos ni avisan)
  const messagesOf = g => G.b ? G.b.messages(g).filter(m => !isBlockedUser(m.uid)) : [];

  const readMap = () => (S.settings.chatRead && typeof S.settings.chatRead === "object") ? S.settings.chatRead : (S.settings.chatRead = {});
  function markRead(g) { const r = readMap(); const now = Date.now(); if ((r[g.key] || 0) < now - 5000) { r[g.key] = now; persist(["core"]); } }
  const unreadOf = g => { const t = readMap()[g.key] || 0; return messagesOf(g).filter(m => m.uid !== L.uid && m.at > t).length; };
  const totalUnread = () => myGroups().reduce((a, g) => a + unreadOf(g), 0);

  function sendMsg(g, text) {
    text = cleanMsg(text); if (!text) return false;
    if (Date.now() - G.lastSend < 800) return false;
    G.lastSend = Date.now();
    if (!G.b.send(g, text)) return false;
    markRead(g); paintChat(); return true;
  }

  function startGroups() {
    G.b = (typeof window.__HUB_GROUPS__ === "function" && window.__HUB_GROUPS__()) || docBackend();
    G.b.start(chatOnly => chatOnly ? onChat() : (refresh(), onChat(), restoreShared(), tryPendingJoin()));
  }

  function onChat() {
    if (!S || !document.getElementById("view") || document.getElementById("shell").hidden) return;
    const page = route().page; const chatOpen = page === "grupos" && (view.tab.grp || "chat") === "chat";
    const nameOf = uid => { const r = allRows().find(x => x.id === uid); return r ? r.nick : "Alguien"; };
    myGroups().forEach(g => messagesOf(g).forEach(m => {
      const k = g.key + ":" + m.uid + ":" + m.id; if (G.seen.has(k)) return; G.seen.add(k);
      if (m.uid === L.uid || m.at < G.boot) return;
      if (chatOpen && view.grp === g.key) return;
      toast("<b>" + esc(nameOf(m.uid) + " · " + g.name) + "</b> " + esc(m.t.slice(0, 90)));
    }));
    if (chatOpen && document.getElementById("lg-chat-list")) paintChat();
    else if (page === "grupos" && !document.querySelector("#view input:focus, #view textarea:focus")) render();
    paintBadge();
  }
  // contador de no leídos: barra lateral, pestaña "Más" de la barra móvil y tarjeta Grupos de la página Más
  function paintBadge() {
    const n = totalUnread(); const txt = n > 99 ? "99+" : String(n);
    const put = (a, cls) => {
      if (!a) return; let b = a.querySelector(".lg-badge");
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = h("span", { class: cls + " lg-badge" }); a.append(b); }
      b.textContent = txt;
    };
    put(document.querySelector('#side .nav a[href="#grupos"]'), "pct pill gold");
    put(document.querySelector('#mobilebar a[href="#mas"]'), "lg-mbadge");
    put(document.querySelector('#view a.lg-more-grupos'), "pill gold");
  }
  function paintChat() {
    const list = document.getElementById("lg-chat-list"); if (!list) return;
    const g = myGroups().find(x => x.key === view.grp); if (!g) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const byId = {}; allRows().forEach(r => byId[r.id] = r);
    list.innerHTML = "";
    const msgs = messagesOf(g);
    if (!msgs.length) list.append(h("p", { class: "small muted", style: { textAlign: "center", margin: "auto" } }, "Aún no hay mensajes. ¡Rompe el hielo!"));
    let lastDay = "", lastUid = "";
    msgs.forEach(m => {
      const d = todayKey(new Date(m.at)); if (d !== lastDay) { list.append(h("div", { class: "lg-day tiny muted" }, fmtDate(d))); lastDay = d; lastUid = ""; }
      const r = byId[m.uid]; const mine = m.uid === L.uid;
      const more = !mine && MOD() ? h("button", { class: "lg-more", title: "Reportar o bloquear", "aria-label": "Reportar o bloquear", onclick: () => reportDialog({ title: "Reportar mensaje", quote: m.t, kind: "message", ref: m.id, group: g.key, block: { id: m.uid, nick: r ? r.nick : "", emoji: r ? r.emoji : "" } }) }, icon("flag", "width:13px;height:13px")) : null;
      list.append(h("div", { class: "lg-msg" + (mine ? " mine" : "") + (m.pending ? " pending" : "") },
        !mine && lastUid !== m.uid ? h("div", { class: "tiny lg-from" }, (r ? r.emoji + " " + r.nick : "🙂 Alguien")) : null,
        h("div", { class: "lg-line" }, h("div", { class: "lg-bubble" }, h("span", { text: m.t, "data-no-i18n": "1" }), h("span", { class: "lg-time" }, new Date(m.at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }))), more)));
      lastUid = m.uid;
    });
    if (nearBottom || !list.dataset.init) list.scrollTop = list.scrollHeight;
    list.dataset.init = "1";
    markRead(g); paintBadge();
  }

  /* ---------- página Grupos ---------- */
  const confirmBtn = (label, ask, run) => h("button", { class: "btn sm ghost", onclick: async e => {
    const b = e.currentTarget; if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = ask; return; }
    b.disabled = true; const err = await run(); if (err) { b.textContent = err; b.disabled = false; b.dataset.ok = ""; } } }, label);

  // Bloqueados (solo lo ve el creador): quien está aquí no puede volver a entrar con el código hasta que se le desbloquee
  G.blocks = {};
  function blockedBlock(g) {
    const box = h("div");
    const paint = list => {
      box.replaceChildren();
      if (!list || !list.length) return;
      box.append(h("section", { class: "glass card stack" },
        h("h3", null, "Expulsados del grupo"),
        h("p", { class: "small muted" }, "No pueden volver a entrar con el código. Si readmites a alguien, podrá unirse otra vez."),
        ...list.map(b => h("div", { class: "spread" },
          h("span", { class: "lg-who" }, h("span", { class: "lg-av" }, b.emoji || "🙂"), h("b", null, b.nick || "Compañero")),
          h("button", { class: "btn sm ghost", onclick: async e => {
            const bt = e.currentTarget; bt.disabled = true; const err = await G.b.unblock(g, b.id);
            if (err) { bt.textContent = err; bt.disabled = false; return; }
            G.blocks[g.key] = (G.blocks[g.key] || []).filter(x => x.id !== b.id); toast("Readmitido"); render();
          } }, "Readmitir")))));
    };
    if (G.blocks[g.key]) paint(G.blocks[g.key]);
    else G.b.blocks(g).then(list => { G.blocks[g.key] = list || []; paint(G.blocks[g.key]); });
    return box;
  }

  function memberCard(r, g, sids) {
    const canKick = g.owner === L.uid && !r.me;
    const M = !r.me && MOD(); const blocked = isBlockedUser(r.id);
    // cualquiera puede reportar o bloquear a otra persona (solo para sí); el creador además puede quitar o expulsar
    const modRow = M ? h("div", { class: "row", style: { gap: "6px" } },
      h("button", { class: "btn sm ghost", onclick: () => reportDialog({ title: "Reportar a " + r.nick, kind: "user", user: r.id, group: g.key, block: { id: r.id, nick: r.nick, emoji: r.emoji } }) }, icon("flag", "width:13px;height:13px"), "Reportar"),
      blocked ? h("button", { class: "btn sm ghost", onclick: () => { M.unblock(r.id); toast("Desbloqueado"); } }, "Desbloquear")
        : confirmBtn("Bloquear", "¿Bloquear? No verás sus mensajes", async () => { await M.block({ id: r.id, nick: r.nick, emoji: r.emoji }); toast("Persona bloqueada. Ya no verás sus mensajes."); return null; })) : null;
    return h("div", { class: "glass card stack lg-mcard" + (r.me ? " lg-me-card" : "") },
      h("div", { class: "spread" }, h("span", { class: "lg-who" }, h("span", { class: "lg-av" }, r.emoji), h("span", null, h("b", null, r.nick), r.id === g.owner ? h("span", { class: "pill", style: { marginLeft: "6px" } }, "creador") : null, blocked ? h("span", { class: "pill bad", style: { marginLeft: "6px" } }, "bloqueado") : null, h("div", { class: "tiny muted" }, r.noCard ? "Aún no ha publicado sus datos" : r.off ? "No participa en la clasificación" : "Nivel " + r.level + " · " + titleOf(r.level) + " · " + lastTxt(r)))),
        canKick ? h("div", { class: "row", style: { gap: "6px" } },
          G.b.canSoftRemove ? confirmBtn("Quitar", "¿Quitar? Podrá volver con el código", async () => { const err = await G.b.remove(g, r.id, false); if (!err) render(); return err; }) : null,
          confirmBtn(G.b.canSoftRemove ? "Expulsar" : "Quitar", G.b.canSoftRemove ? "¿Expulsar? No podrá volver" : "¿Seguro?", async () => { const err = await G.b.remove(g, r.id, true); if (!err) { delete G.blocks[g.key]; render(); } return err; })) : null),
      modRow,
      r.off ? null : h("div", { class: "lg-mk" }, kpi(r.wxp.toLocaleString("es-ES"), "XP semana"), kpi(r.streak + " d", "racha"), kpi(Math.round(r.wmin), "min"), kpi(r.answered >= MIN_ACC ? pct(r.correct, r.answered) + "%" : "—", "acierto")),
      r.off ? null : h("div", { class: "stack", style: { gap: "6px" } }, ...sids.map(sid => h("div", { class: "row", style: { gap: "8px", flexWrap: "nowrap" } },
        h("span", { class: "tiny", style: { width: "46px", color: subjInfo(sid).color, fontWeight: 700 } }, subjInfo(sid).corto),
        h("div", { class: "mbar", style: { flex: 1, "--c": subjInfo(sid).color } }, h("i", { style: { width: ((r.subj[sid] || {}).m || 0) + "%" } })),
        h("span", { class: "tiny n", style: { width: "34px", textAlign: "right" } }, ((r.subj[sid] || {}).m || 0) + "%")))));
  }

  /* ---------- asignaturas compartidas en el grupo ----------
     Quien comparte sube su banco; los demás lo añaden con el mismo id, así la clasificación por asignatura
     compara lo mismo. S.settings.shared[sid] = { g, v } recuerda de qué grupo y versión viene cada una
     (va en el progreso de la nube: en otro dispositivo se vuelve a descargar sola). */
  const sharedMap = () => (S.settings.shared && typeof S.settings.shared === "object") ? S.settings.shared : (S.settings.shared = {});
  function bankFor(sid) {
    const b = JSON.parse(JSON.stringify(SUBJ[sid]));
    const m = Object.assign({}, SUBJ_META[sid]); delete m.file; delete m.imported; delete m.id;
    b.id = sid; b.meta = Object.assign({}, b.meta || {}, m);
    return b;
  }
  async function adoptSubject(g, x, quiet) {
    const { bank, v } = await G.b.fetchBank(g, x.sid);
    if (SUBJ_META[x.sid] && !IMPORTED.has(x.sid)) throw "Ya tienes esa asignatura en tu curso.";
    bank.id = x.sid;
    const b = await importBank(bank);
    sharedMap()[b.id] = { g: g.key, v };
    persist(["core"]); L.last = ""; schedule(2000);
    if (!quiet) toast("Asignatura añadida: " + esc(b.nombre));
    return b;
  }
  const restoring = new Set();
  function restoreShared() {
    if (!G.b || !G.b.subjects || !S) return;
    const map = sharedMap();
    for (const sid in map) {
      if (SIDS.includes(sid) || restoring.has(sid)) continue;
      const g = myGroups().find(x => x.key === map[sid].g); const x = g && G.b.subjects(g).find(y => y.sid === sid);
      if (!x) continue;
      restoring.add(sid);
      adoptSubject(g, x, true).then(() => render()).catch(() => { });
    }
  }
  function renderGroupSubjects(v, g, members) {
    if (!G.b.subjects) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, "Compartir asignaturas está disponible en la app (web, Android y escritorio)."))); return; }
    if (G.b.subjectsReady && !G.b.subjectsReady()) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, "Compartir asignaturas aún no está activado en el servidor."))); return; }
    // lo que comparte alguien a quien has bloqueado no se ve (salvo si ya la tienes añadida)
    const list = G.b.subjects(g).filter(x => !isBlockedUser(x.by) || SIDS.includes(x.sid)); const byId = {}; members.forEach(r => byId[r.id] = r);
    const msg = h("p", { class: "small", style: { color: "var(--red)", minHeight: "1em", margin: 0 } });
    const fail = e => { msg.textContent = typeof e === "string" ? e : "No se pudo completar. Revisa tu conexión."; };
    const cards = h("div", { class: "grid lg-sgrid" });
    list.forEach(x => {
      const local = SIDS.includes(x.sid); const from = sharedMap()[x.sid];
      const outdated = local && from && from.g === g.key && from.v < x.v;
      const pack = local && !IMPORTED.has(x.sid);
      const who = byId[x.by]; const mineShare = x.by === L.uid;
      const c = x.counts || {};
      const facts = [c.temas && c.temas + " temas", c.test && c.test + " preguntas", c.flash && c.flash + " flashcards", c.ejercicios && c.ejercicios + " ejercicios"].filter(Boolean).join(" · ");
      const addBtn = h("button", { class: "btn sm pri", onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = "Añadiendo…"; try { await adoptSubject(g, x); render(); } catch (er) { fail(er); b.disabled = false; b.textContent = "Añadir"; } } }, icon("plus"), "Añadir");
      const updBtn = h("button", { class: "btn sm pri", onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = "Actualizando…"; try { await adoptSubject(g, x); render(); } catch (er) { fail(er); b.disabled = false; b.textContent = "Actualizar"; } } }, "Actualizar");
      // tienes una tuya con el mismo código pero no viene de aquí: reemplazar pide confirmación
      const replaceBtn = confirmBtn("Usar la del grupo", "¿Reemplazar la tuya?", async () => { try { await adoptSubject(g, x); render(); return null; } catch (er) { return typeof er === "string" ? er : "No se pudo."; } });
      const action = !local ? addBtn : outdated ? updBtn : pack || (from && from.g === g.key) || mineShare ? h("span", { class: "pill", style: { color: "var(--green)" } }, "Ya la tienes") : replaceBtn;
      const canRemove = mineShare || g.owner === L.uid;
      cards.append(h("div", { class: "glass card stack lg-scard", style: { "--c": x.color || "#64748b" } },
        h("div", { class: "spread", style: { alignItems: "flex-start" } },
          h("div", { class: "stack", style: { gap: "2px" } }, h("span", { class: "tag" }, x.short), h("h3", { style: { margin: 0 } }, x.name)),
          action),
        h("p", { class: "tiny muted", style: { margin: 0 } }, (facts ? facts + " · " : "") + "compartida por " + (mineShare ? "ti" : who ? who.emoji + " " + who.nick : "alguien") + (x.v > 1 ? " · versión " + x.v : "")),
        h("div", { class: "row" },
          local ? h("a", { class: "btn sm ghost", href: "#" + x.sid }, "Abrir") : null,
          mineShare && local ? h("button", { class: "btn sm ghost", title: "Sube tu versión actual (con las preguntas que hayas añadido)", onclick: async e => { const b = e.currentTarget; b.disabled = true; const err = await G.b.shareSubject(g, bankFor(x.sid)); if (err) { fail(err); b.disabled = false; } else { toast("Nueva versión compartida"); render(); } } }, "Subir versión nueva") : null,
          canRemove ? confirmBtn("Dejar de compartir", "¿Quitar del grupo?", async () => { const err = await G.b.unshareSubject(g, x.sid); if (!err) render(); return err; }) : null,
          !mineShare && MOD() ? h("button", { class: "linkbtn tiny", style: { marginLeft: "auto" }, onclick: () => reportDialog({ title: "Reportar asignatura", quote: x.name, kind: "subject", ref: "gs:" + x.sid, group: g.key, block: { id: x.by, nick: who ? who.nick : "", emoji: who ? who.emoji : "" } }) }, icon("flag", "width:13px;height:13px;vertical-align:-2px"), " Reportar") : null)));
    });
    if (list.length) v.append(cards);
    else v.append(h("section", { class: "glass card stack" }, h("h3", null, "Aún no hay asignaturas compartidas"), h("p", { class: "small muted" }, "Comparte una asignatura y todo el grupo podrá añadirla con un toque: mismos temas, test, flashcards y ejercicios. Así la clasificación por asignatura compara lo mismo.")));

    const shareable = SIDS.filter(sid => !list.some(x => x.sid === sid));
    const sel = h("select", { "aria-label": "Asignatura para compartir", style: { flex: 1, minWidth: 0 } }, shareable.map(sid => h("option", { value: sid }, SUBJ[sid].nombre)));
    const shareBtn = h("button", { class: "btn pri", onclick: async e => {
      const b = e.currentTarget; const sid = sel.value; if (!sid) return; b.disabled = true; b.textContent = "Compartiendo…"; msg.textContent = "";
      const err = await G.b.shareSubject(g, bankFor(sid));
      if (err) { fail(err); b.disabled = false; b.textContent = "Compartir"; return; }
      if (IMPORTED.has(sid)) { sharedMap()[sid] = { g: g.key, v: 1 }; persist(["core"]); }
      toast("Compartida con " + esc(g.name)); render();
    } }, "Compartir");
    v.append(h("section", { class: "glass card stack" }, h("b", null, "Compartir una asignatura tuya"),
      shareable.length ? h("div", { class: "row", style: { flexWrap: "nowrap" } }, sel, shareBtn) : h("p", { class: "small muted", style: { margin: 0 } }, SIDS.length ? "Ya has compartido todas tus asignaturas aquí." : "Aún no tienes asignaturas. Crea una desde tus apuntes en Asignaturas."),
      msg, h("p", { class: "tiny muted", style: { margin: 0 } }, "Se comparte el contenido (temas, preguntas, flashcards y ejercicios), nunca tu progreso ni tus respuestas.")));
  }

  function renderGroups(v) {
    firstTime();
    v.append(h("h1", null, "Grupos"));
    if (!L.db || !G.b) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, "Conéctate (Ajustes → Cuenta) para crear grupos o unirte a ellos."))); return; }
    // los grupos no esperan a la clasificación: si esta falla o tarda, se ven igual (sin estadísticas)
    if (!G.b.ready() || (!L.rows && !L.err && !L.slow)) { v.append(h("section", { class: "glass card" }, h("p", { class: "small muted" }, G.b.error() ? "No se pudieron cargar los grupos." : "Cargando grupos…"), G.b.error() ? h("p", { class: "tiny muted", style: { margin: "6px 0 0" } }, "Detalle: " + String(G.b.error()).slice(0, 160)) : null)); return; }
    const mine = myGroups();
    if (!mine.some(g => g.key === view.grp)) view.grp = mine[0] && mine[0].key;
    const msg = h("p", { class: "small", style: { color: "var(--red)", minHeight: "1em", margin: 0 } });
    const nameIn = h("input", { type: "text", maxlength: "30", placeholder: "Nombre del grupo (p. ej. 2º Info · BD)", "aria-label": "Nombre del grupo", style: { flex: 1, minWidth: 0 } });
    const codeIn = h("input", { type: "text", maxlength: "8", placeholder: "Código (6 letras)", "aria-label": "Código de invitación", style: { flex: 1, minWidth: 0, textTransform: "uppercase", letterSpacing: ".12em" } });
    const go2 = res => { if (res.err) { msg.textContent = res.err; return false; } view.grp = res.key; view.tab.grp = "chat"; render(); askShareOnce(); return true; };
    const doCreate = async e => { const b = e.currentTarget; const name = cleanName(nameIn.value); if (!name) { msg.textContent = "Ponle un nombre al grupo."; return; } b.disabled = true; if (!go2(await G.b.create(name))) b.disabled = false; };
    const doJoin = async e => { const b = e && e.currentTarget; const code = String(codeIn.value || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (!code) { msg.textContent = "Escribe el código."; return; } if (b) b.disabled = true; if (!go2(await G.b.join(code)) && b) b.disabled = false; };
    codeIn.addEventListener("keydown", e => { if (e.key === "Enter") doJoin(); });
    const actions = h("section", { class: "glass card stack" },
      h("div", { class: "g2" },
        h("div", { class: "stack" }, h("b", null, "Crear un grupo"), h("div", { class: "row", style: { flexWrap: "nowrap" } }, nameIn, h("button", { class: "btn pri", onclick: doCreate }, "Crear"))),
        h("div", { class: "stack" }, h("b", null, "Unirme con código"), h("div", { class: "row", style: { flexWrap: "nowrap" } }, codeIn, h("button", { class: "btn", onclick: doJoin }, "Unirme")))),
      msg, h("p", { class: "tiny muted" }, "Invita a tus amigos con el enlace del grupo o pásales el código."));

    if (!mine.length) { v.append(h("section", { class: "glass card stack" }, h("h3", null, "Estudia en grupo"), h("p", { class: "small muted" }, "Crea un grupo e invita a tus amigos con un enlace: tendréis vuestra propia clasificación, las estadísticas de cada uno y un chat.")), actions); return; }

    if (mine.length > 1) v.append(h("div", { class: "tabs" }, mine.map(g => { const n = unreadOf(g); return h("button", { class: view.grp === g.key ? "on" : "", onclick: () => { view.grp = g.key; render(); } }, g.name, n ? h("span", { class: "pill gold", style: { marginLeft: "6px" } }, String(n)) : null); })));
    const g = mine.find(x => x.key === view.grp);
    G.b.open(g);
    const members = memberRows(g);
    const isOwnerG = g.owner === L.uid;
    const inviteBtn = h("button", { class: "btn sm pri", onclick: e => shareInvite(g, e.currentTarget) }, "Invitar amigos");
    const copyBtn = h("button", { class: "btn sm", onclick: async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(g.code); b.textContent = "¡Copiado!"; } catch (er) { b.textContent = g.code; } setTimeout(() => b.textContent = "Copiar código", 1500); } }, "Copiar código");
    const leaveBtn = isOwnerG
      ? confirmBtn("Eliminar grupo", "¿Eliminar el grupo para todos?", async () => { const err = await G.b.destroy(g); if (!err) { view.grp = null; render(); } return err; })
      : confirmBtn("Salir del grupo", "¿Seguro?", async () => { const err = await G.b.leave(g); if (!err) { view.grp = null; render(); } return err; });
    v.append(h("section", { class: "glass card spread lg-ghead" },
      h("div", null, h("h2", { style: { margin: 0 } }, g.name), h("div", { class: "small muted" }, members.length + (members.length === 1 ? " miembro" : " miembros") + " · código ", h("b", { class: "lg-code" }, g.code))),
      h("div", { class: "row" }, inviteBtn, copyBtn, leaveBtn)));

    const tab = view.tab.grp || "chat";
    v.append(h("div", { class: "tabs" }, [["chat", "Chat"], ["ranking", "Clasificación"], ["asignaturas", "Asignaturas"], ["miembros", "Miembros"]].map(([k, lab]) => h("button", { class: tab === k ? "on" : "", onclick: () => { view.tab.grp = k; render(); } }, lab, k === "chat" && tab !== "chat" && unreadOf(g) ? h("span", { class: "pill gold", style: { marginLeft: "6px" } }, String(unreadOf(g))) : null))));

    if (tab === "chat") {
      const inp = h("textarea", { rows: "1", maxlength: String(MAX_LEN), placeholder: "Escribe un mensaje…", "aria-label": "Mensaje" });
      const send = () => { if (sendMsg(g, inp.value)) { inp.value = ""; inp.style.height = ""; } inp.focus(); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
      inp.addEventListener("input", () => { inp.style.height = "auto"; inp.style.height = Math.min(140, inp.scrollHeight) + "px"; });
      v.append(h("section", { class: "glass card lg-chat" }, h("div", { id: "lg-chat-list", class: "lg-chat-list" }), h("div", { class: "lg-chat-in" }, inp, h("button", { class: "btn pri", onclick: send }, "Enviar"))));
      setTimeout(paintChat, 0);
    } else if (tab === "ranking") {
      const rows = members.filter(r => !r.noCard && isActive(r));
      boardsBlock(v, rows, "grp-rank", leagueSids(rows, [g]));
    } else if (tab === "asignaturas") {
      renderGroupSubjects(v, g, members);
    } else {
      const grid = h("div", { class: "grid lg-mgrid" }); const sids = leagueSids(members, [g]);
      members.slice().sort((a, b) => b.wxp - a.wxp).forEach(r => grid.append(memberCard(r, g, sids)));
      v.append(grid);
      if (g.owner === L.uid && G.b.blocks) v.append(blockedBlock(g));
    }
    v.append(h("details", { class: "glass card" }, h("summary", { class: "small", style: { cursor: "pointer" } }, "Crear otro grupo o unirme a otro"), actions));
  }

  function refresh() {
    if (!S || !document.getElementById("view") || document.getElementById("shell").hidden) return;
    const page = route().page;
    if (page === "clasificacion") render();
    else if (page === "grupos") { if ((view.tab.grp || "chat") === "chat" && document.getElementById("lg-chat-list")) paintChat(); else if (!document.querySelector("#view input:focus, #view textarea:focus")) render(); }
    paintBadge();
  }

  /* ---------- enganche con la app ---------- */
  ROUTES.clasificacion = renderLeague;
  ROUTES.grupos = renderGroups;
  const baseRender = render;
  render = function () {
    const page = route().page;
    baseRender.apply(this, arguments);
    const nav = $("#side .nav");
    if (nav && !nav.querySelector('a[href="#clasificacion"]')) {
      const a = h("a", { href: "#clasificacion", class: page === "clasificacion" ? "on" : "" }, icon("crown"), "Clasificación");
      const st = nav.querySelector('a[href="#stats"]'); st ? st.after(a) : nav.append(a);
      if (page === "clasificacion") nav.querySelectorAll(":scope > a.on").forEach(x => { if (x !== a) x.classList.remove("on"); });
    }
    if (nav && !nav.querySelector('a[href="#grupos"]')) {
      const a = h("a", { href: "#grupos", class: page === "grupos" ? "on" : "" }, icon("chat"), "Grupos");
      const cl = nav.querySelector('a[href="#clasificacion"]'); cl ? cl.after(a) : nav.append(a);
      if (page === "grupos") nav.querySelectorAll(":scope > a.on").forEach(x => { if (x !== a) x.classList.remove("on"); });
    }
    if (nav && typeof sortNav === "function") sortNav(nav); // orden elegido en "Editar menú"
    const v = $("#view");
    if (page === "mas" && v && !v.querySelector('a[href="#clasificacion"]')) { const g = v.querySelector(".grid"); if (g) g.prepend(h("a", { class: "glass card row lg-more-grupos", href: "#grupos", style: { textDecoration: "none", color: "inherit" } }, icon("chat", "width:26px;height:26px"), h("h3", null, "Grupos"))); if (g) g.prepend(h("a", { class: "glass card row", href: "#clasificacion", style: { textDecoration: "none", color: "inherit" } }, icon("crown", "width:26px;height:26px"), h("h3", null, "Clasificación"))); }
    if (page === "ajustes" && v && L.db) v.append(privacyCard());
    paintBadge();
  };

  /* ---------- Ajustes → Privacidad en los grupos ---------- */
  function privacyCard() {
    const P = priv();
    const opt = (key, label, sub) => {
      const cb = h("input", { type: "checkbox", checked: P[key], "aria-label": label });
      cb.addEventListener("change", () => { setPriv(key, cb.checked); toast(cb.checked ? "Guardado: se compartirá con tus grupos" : "Guardado: ya no se comparte"); render(); });
      return h("label", { class: "spread", style: { cursor: "pointer", gap: "12px" } }, h("span", null, label, h("div", { class: "tiny muted" }, sub)), cb);
    };
    return h("section", { class: "glass card stack", id: "privacidad" },
      h("h3", null, "Privacidad en los grupos"),
      h("p", { class: "small muted" }, "Solo la gente de tus grupos ve tu tarjeta de la clasificación. Nunca ven tus respuestas, tus apuntes, tu nombre ni tu correo."),
      opt("board", "Aparecer en la clasificación", "Si lo quitas, tus grupos solo ven tu apodo y avatar (para saber quién escribe en el chat)."),
      P.board ? opt("acc", "Mostrar mi porcentaje de acierto", "En las tablas de acierto y en tu tarjeta de miembro.") : null,
      P.board ? opt("sim", "Mostrar mi mejor nota de simulacro", "En la tabla de cada asignatura.") : null,
      P.board ? h("p", { class: "tiny muted", style: { margin: 0 } }, "Siempre se comparten tu apodo, avatar, XP, nivel, racha, minutos de estudio, dominio por asignatura y la semana de tu última actividad.") : null);
  }
}
