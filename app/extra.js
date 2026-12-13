/* ===== Estudiapp · extras: plan de estudio, cuaderno de errores, reportes, chuleta, enlaces a fuentes ===== */
"use strict";

/* ---------- utilidades de contenido ---------- */
function itemOf(key) {
  const p = key.split(":"); const sid = p[0];
  if (/^f\d+$/.test(p[1])) { const f = SUBJ[sid] && SUBJ[sid].flash[+p[1].slice(1)]; return f ? { kind: "flash", sid, f } : null; }
  const q = getTest(key); return q ? { kind: "test", sid, q } : null;
}
const normName = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function libFind(sid, fuente) {
  const base = normName(String(fuente).split("/").pop().replace(/\s*\(.*\)\s*$/, ""));
  if (!base || base.startsWith("complemento")) return null;
  return libIndex().get(sid + "|" + base) || null;
}
// índice de la biblioteca por asignatura + nombre normalizado: antes cada fuente recorría y normalizaba la biblioteca
// entera (la pestaña Temas de una asignatura lo hacía cientos de veces por render). Mismo resultado: el primero que coincida.
let libIdx = null, libIdxOf = null, libIdxN = -1;
function libIndex() {
  if (libIdx && libIdxOf === LIB && libIdxN === LIB.length) return libIdx;
  libIdx = new Map(); libIdxOf = LIB; libIdxN = LIB.length;
  LIB.forEach(f => { if (!f) return; [f.fn, f.name].forEach(n => { const k = f.sid + "|" + normName(n); if (!libIdx.has(k)) libIdx.set(k, f); }); });
  return libIdx;
}
function sourceLine(sid, fuentes) {
  const box = h("div", { class: "src row", style: { gap: "6px 10px" } }, h("span", null, "Fuentes:"));
  fuentes.forEach(fu => {
    const f = libFind(sid, fu); const lab = String(fu).split("/").pop();
    box.append(f && /^https:\/\//.test(f.u) ? h("a", { href: f.u, target: "_blank", rel: "noopener", class: "srclink", title: "Abrir el original" }, icon("note", "width:13px;height:13px;vertical-align:-2px;margin-right:3px"), lab) : h("span", null, lab));
  });
  return box;
}

/* ---------- reportar contenido de otras personas y de la IA ----------
   Fuera de Claude, platform/moderation.js define window.__HUB_MOD__ (envía el reporte al servidor y guarda a quién
   has bloqueado). Sin él (artifact de Claude) no sale ningún botón de reportar ni bloquear. */
const REPORT_REASONS = [["odio", "Odio u ofensivo"], ["acoso", "Acoso o intimidación"], ["sexual", "Contenido sexual"], ["violencia", "Violencia o autolesiones"], ["spam", "Spam o publicidad"], ["peligro", "Información peligrosa"], ["falso", "Información falsa o engañosa"], ["otra", "Otro motivo"]];
const MOD = () => window.__HUB_MOD__ || null;
const isBlockedUser = uid => { const M = MOD(); return !!(M && M.isBlocked(uid)); };
// o: { title, quote, kind, ref, group, user, excerpt, ctx, block: {id, nick, emoji} }
function reportDialog(o) {
  const M = MOD(); if (!M) return;
  document.querySelectorAll(".modal.rp-modal").forEach(x => x.remove());
  let pick = "";
  const close = () => m.remove();
  const send = h("button", { class: "btn pri", disabled: true }, "Enviar reporte");
  const opts = h("div", { class: "rp-reasons", role: "radiogroup", "aria-label": "Motivo" }, REPORT_REASONS.map(([k, l]) => h("label", { class: "rp-opt" }, h("input", { type: "radio", name: "rp-reason", value: k, onchange: () => { pick = k; send.disabled = false; } }), h("span", null, l))));
  const note = h("textarea", { rows: "2", maxlength: "500", placeholder: "Cuéntanos qué pasa (opcional)", "aria-label": "Detalle del reporte" });
  const canBlock = o.block && o.block.id && !M.isBlocked(o.block.id);
  const blk = canBlock ? h("input", { type: "checkbox" }) : null;
  const msg = h("p", { class: "small", style: { color: "var(--red)", margin: 0, minHeight: "1em" } });
  send.onclick = async () => {
    if (!pick) return;
    send.disabled = true; send.textContent = "Enviando…"; msg.textContent = "";
    const err = await M.report({ kind: o.kind, reason: pick, note: note.value, ref: o.ref, group: o.group, user: o.user, excerpt: o.excerpt, ctx: o.ctx });
    if (err) { msg.textContent = err; send.disabled = false; send.textContent = "Enviar reporte"; return; }
    const blocked = blk && blk.checked;
    close();
    if (blocked) await M.block(o.block);
    toast(blocked ? "Gracias. Reporte enviado y persona bloqueada." : "Gracias. Revisaremos tu reporte.");
  };
  const m = h("div", { class: "modal rp-modal", onclick: e => { if (e.target === m) close(); } },
    h("div", { class: "glass card stack rp-card", role: "dialog", "aria-modal": "true" },
      h("h2", null, o.title || "Reportar"),
      o.quote ? h("blockquote", { class: "rp-quote small", "data-no-i18n": "1" }, String(o.quote).slice(0, 400)) : null,
      h("b", { class: "small" }, "¿Qué problema hay?"),
      opts, note,
      canBlock ? h("label", { class: "rp-opt" }, blk, h("span", null, "Bloquear también a esta persona")) : null,
      msg,
      h("div", { class: "row", style: { justifyContent: "flex-end" } },
        canBlock ? h("button", { class: "btn ghost", style: { marginRight: "auto" }, onclick: async () => { close(); await M.block(o.block); toast("Persona bloqueada. Ya no verás sus mensajes."); } }, "Solo bloquear") : null,
        h("button", { class: "btn ghost", onclick: close }, "Cancelar"), send),
      h("p", { class: "tiny muted", style: { margin: 0 } }, o.kind === "ai" || o.kind === "question" ? "Se envía este texto al equipo de Estudiapp para revisarlo." : "La otra persona no sabrá quién la ha reportado. Lo revisa el equipo de Estudiapp.")));
  document.body.append(m);
  const first = m.querySelector("input"); if (first) first.focus();
}
// botón "Reportar respuesta" debajo de una respuesta de la IA. text(): el texto que se ve en ese momento
function aiReportBtn(text, ctx) {
  if (!MOD()) return null;
  return h("button", { class: "linkbtn tiny noprint", title: "Reportar esta respuesta de la IA si es ofensiva, peligrosa o falsa", onclick: () => {
    const t = String(text() || "").trim(); if (!t) return;
    reportDialog({ title: "Reportar respuesta de la IA", quote: t, kind: "ai", excerpt: t, ctx: Object.assign({ ai: typeof aiName === "function" ? aiName() : "" }, ctx || {}) });
  } }, icon("flag", "width:13px;height:13px;vertical-align:-2px"), " Reportar respuesta");
}
// texto legible de una respuesta en JSON de la IA (correcciones), para el reporte
const aiFlat = x => x == null ? "" : typeof x === "object" ? Object.values(x).map(aiFlat).filter(Boolean).join("\n") : String(x);

/* ---------- reportar preguntas ---------- */
const FLAG_REASONS = [["mal", "La respuesta marcada como correcta está mal"], ["confusa", "Enunciado confuso o ambiguo"], ["temario", "No entra / no sale en el material"], ["ofensiva", "Contenido ofensivo o inapropiado"], ["otra", "Otro problema"]];
// las preguntas ofensivas también llegan al equipo (pueden venir de la IA o de una asignatura compartida)
function sendQuestionReport(key, note) {
  const M = MOD(); const it = itemOf(key); if (!M || !it) return;
  const d = SUBJ[it.sid] || {};
  const text = it.kind === "test" ? strip(it.q.q) + (it.q.code ? "\n" + it.q.code : "") + "\n" + (it.q.opts || []).map((o, i) => "ABCD"[i] + ") " + strip(o)).join("\n") : strip(it.f.f) + "\n— " + strip(it.f.b);
  const sh = S.settings.shared && S.settings.shared[it.sid];
  M.report({ kind: "question", reason: "odio", note, ref: key, excerpt: text, ctx: { asignatura: d.nombre || it.sid, fuente: (it.q && it.q.src) || "", origen: d.origen || (IMPORTED.has(it.sid) ? "importada" : "curso"), grupo: (sh && sh.g) || "", compartida: d.shared || "" } })
    .then(err => { if (err) toast(esc(err)); });
}
function reportButton(key) {
  const wrap = h("div", { class: "report noprint" });
  const draw = () => {
    wrap.innerHTML = "";
    const f = S.flags[key];
    if (f) { wrap.append(h("span", { class: "tiny muted" }, icon("flag", "width:13px;height:13px;vertical-align:-2px;color:var(--amber)"), " Reportada: " + (FLAG_REASONS.find(r => r[0] === f.r) || [0, f.r])[1].toLowerCase() + ". Ya no saldrá en tests ni repasos. "), h("button", { class: "linkbtn tiny", onclick: () => { delete S.flags[key]; persist(["core"]); draw(); } }, "Deshacer")); return; }
    const b = h("button", { class: "linkbtn tiny", onclick: () => form() }, icon("flag", "width:13px;height:13px;vertical-align:-2px"), " Reportar pregunta");
    wrap.append(b);
  };
  const form = () => {
    wrap.innerHTML = "";
    const sel = h("select", { "aria-label": "Motivo" }, FLAG_REASONS.map(([k, l]) => h("option", { value: k }, l)));
    const note = h("input", { type: "text", placeholder: "Detalle (opcional): qué está mal y qué pone tu material", "aria-label": "Detalle", style: { flex: "1 1 260px" } });
    wrap.append(h("div", { class: "row", style: { gap: "8px" } }, sel, note,
      h("button", { class: "btn sm", onclick: () => { S.flags[key] = { r: sel.value, note: note.value.trim(), at: Date.now() }; persist(["core"]); if (sel.value === "ofensiva") sendQuestionReport(key, note.value.trim()); toast("Pregunta reportada. La tienes en el Cuaderno de errores."); draw(); } }, "Reportar"),
      h("button", { class: "btn ghost sm", onclick: draw }, "Cancelar")));
    note.focus();
  };
  draw(); return wrap;
}
async function reviewFlagWithClaude(key, out) {
  const it = itemOf(key); if (!it) return;
  const f = S.flags[key]; const subj = SUBJ[it.sid].nombre;
  out.textContent = "Revisando…";
  try {
    let r;
    if (it.kind === "test") {
      r = await askJSON(`Eres profesor de "${subj}"${courseCtx()}. Un alumno ha reportado esta pregunta tipo test. Revísala con rigor.\nENUNCIADO: ${strip(it.q.q)}${it.q.code ? "\nCÓDIGO/DATOS:\n" + it.q.code : ""}\nOPCIONES: ${it.q.opts.map((o, i) => "ABCD"[i] + ") " + strip(o)).join(" | ")}\nMARCADA COMO CORRECTA: ${"ABCD"[it.q.ok]}\nEXPLICACIÓN DEL BANCO: ${strip(it.q.exp)}\nMOTIVO DEL REPORTE: ${(FLAG_REASONS.find(x => x[0] === f.r) || [0, f.r])[1]}. ${f.note || ""}\nDevuelve SOLO JSON: {"correcta": letra A-D que de verdad es correcta, o null si hay varias o ninguna, "bancoBien": true si la marcada es correcta y la pregunta es válida, "explicacion": 2-4 frases en español}.`);
    } else {
      r = await askJSON(`Eres profesor de "${subj}"${courseCtx()}. Un alumno ha reportado esta flashcard.\nANVERSO: ${strip(it.f.f)}\nREVERSO: ${strip(it.f.b)}\nMOTIVO: ${(FLAG_REASONS.find(x => x[0] === f.r) || [0, f.r])[1]}. ${f.note || ""}\nDevuelve SOLO JSON: {"bancoBien": true si la tarjeta es correcta, "explicacion": 2-4 frases en español, "correcta": null}.`);
    }
    f.rev = { ok: !!r.bancoBien, letra: r.correcta || null, txt: String(r.explicacion || ""), at: Date.now() };
    persist(["core"]); render();
  } catch (e) { out.textContent = claudeErr(e); }
}

/* ---------- plan de estudio ---------- */
const PLAN_ACT = { leer: "Resumen + test", test: "Test del tema", ej: "Ejercicios", flash: "Flashcards y fallos", sim: "Simulacro" };
function planDays() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const exams = SIDS.map(sid => ({ sid, dl: daysUntil(examDate(sid)) })).filter(x => x.dl != null && x.dl >= 0);
  if (!exams.length) return [];
  const last = Math.max(...exams.map(x => x.dl)); const H = S.settings.hours || 5;
  const need = {}, ts = {};
  exams.forEach(({ sid }) => {
    ts[sid] = SUBJ[sid].temas.map(t => ({ t, m: temaMastery(sid, t.id).m, n: 0 }));
    need[sid] = Math.max(.5, ts[sid].reduce((a, x) => a + (1 - x.m / 100) * (x.t.peso || 2), 0));
  });
  const dls = DEADLINES.filter(x => !(S.settings.doneDl || {})[x.id]).map(x => ({ ...x, date: deadlineDate(x) }));
  const days = [];
  for (let d = 0; d <= last; d++) {
    const date = new Date(start); date.setDate(start.getDate() + d); const key = todayKey(date);
    const examToday = exams.filter(x => x.dl === d).map(x => x.sid);
    const off = !!(S.plan.off || {})[key];
    const avail = exams.filter(x => x.dl > d);
    let nb = off ? 0 : examToday.length ? Math.floor(H / 2) : H;
    const counts = {}; const blocks = [];
    for (let b = 0; b < nb; b++) {
      let best = null, bs = -1;
      for (const x of avail) {
        const left = x.dl - d; let s = need[x.sid] / Math.pow(left, .8);
        if (left === 1) s *= 4; else if (left === 2) s *= 2;
        s /= 1 + (counts[x.sid] || 0) * .6;
        if (s > bs) { bs = s; best = x; }
      }
      if (!best) break;
      const sid = best.sid, left = best.dl - d; counts[sid] = (counts[sid] || 0) + 1; need[sid] *= .985;
      if (left === 1 && counts[sid] === 1) { blocks.push({ sid, tema: null, act: "sim" }); continue; }
      let bt = null, bts = -1;
      for (const x of ts[sid]) { const sc = ((1 - x.m / 100) * (x.t.peso || 2) + .05) / (1 + x.n); if (sc > bts) { bts = sc; bt = x; } }
      bt.n++;
      const hasTest = testsOf(sid, bt.t.id).some(x => !isFlagged(x.key));
      let act = "leer";
      if (bt.m >= 65 && flashOf(sid, bt.t.id).length) act = "flash";
      else if (bt.m >= 35 && exOf(sid, bt.t.id).length) act = "ej";
      else if (hasTest) act = "test";
      bt.m = Math.min(90, bt.m + 18); // se supone que cada hora sube el dominio: la siguiente vez toca practicar, no releer
      blocks.push({ sid, tema: bt.t.id, act });
    }
    // agrupa bloques iguales: {sid, tema, act, h}
    const merged = [];
    blocks.forEach(b => { const m = merged.find(x => x.sid === b.sid && x.tema === b.tema && x.act === b.act); if (m) m.h++; else merged.push({ ...b, h: 1 }); });
    merged.sort((a, b) => SIDS.indexOf(a.sid) - SIDS.indexOf(b.sid));
    days.push({ d, date, key, off, exams: examToday, dls: dls.filter(x => x.date === key), blocks: merged });
  }
  return days;
}
function todayPlan() {
  const k = todayKey(); S.plan = S.plan || { days: {} }; S.plan.days = S.plan.days || {};
  for (const dk in S.plan.days) if (dk < k) delete S.plan.days[dk];
  if (!S.plan.days[k]) { const d0 = planDays()[0]; S.plan.days[k] = { blocks: d0 ? d0.blocks : [], done: [], xp: [] }; persist(["core"]); }
  return S.plan.days[k];
}
function startBlock(b) {
  if (b.act === "sim") go(b.sid, "sim");
  else if (b.act === "leer") go(b.sid, "temas", { openTema: b.sid + ":" + b.tema });
  else if (b.act === "test") go(b.sid, "test", { pendingTest: { sid: b.sid, tema: b.tema, n: temaMastery(b.sid, b.tema).touched ? 10 : 5 } });
  else if (b.act === "ej") go(b.sid, "ej", { exFilter: { tema: b.tema } });
  else go(b.sid, "flash", { flashTema: b.tema });
}
function blockRow(b, i, tp) {
  const done = tp && tp.done.includes(i);
  const t = b.tema ? temaOf(b.sid, b.tema) : null;
  const cb = tp ? h("input", { type: "checkbox", checked: done, "aria-label": "Hecho", style: { width: "20px", height: "20px", accentColor: SUBJ_META[b.sid].color } }) : null;
  if (cb) cb.addEventListener("change", () => {
    if (cb.checked) { if (!tp.done.includes(i)) tp.done.push(i); if (!tp.xp.includes(i)) { tp.xp.push(i); addXP(15 * b.h, "Bloque del plan completado"); } }
    else tp.done = tp.done.filter(x => x !== i);
    persist(["core"]); render();
  });
  return h("div", { class: "spread inset planrow" + (done ? " done" : ""), style: { padding: "10px 14px 10px 24px", "--c": SUBJ_META[b.sid].color } },
    h("div", { class: "row", style: { gap: "12px", flex: "1 1 240px", flexWrap: "nowrap" } }, cb, h("span", { class: "dot", style: { width: "10px", height: "10px", borderRadius: "50%", background: SUBJ_META[b.sid].color, flex: "none" } }),
      h("div", null, h("b", null, t ? t.titulo : "Simulacro completo de " + SUBJ[b.sid].corto), h("div", { class: "tiny muted" }, SUBJ[b.sid].corto + " · " + PLAN_ACT[b.act] + " · " + b.h + " h"))),
    h("button", { class: "btn sm", onclick: () => startBlock(b) }, "Empezar", icon("arrow")));
}
function todayPlanCard() {
  const tp = todayPlan(); const n = tp.blocks.length, d = tp.done.length;
  const box = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h3", null, "Plan de hoy"), h("div", { class: "row", style: { gap: "10px" } }, n ? h("span", { class: "pill" + (d >= n ? " ok" : "") }, d + "/" + n + " bloques") : null, h("a", { href: "#plan", class: "small" }, "Ver el plan completo"))));
  if (!n) box.append(h("p", { class: "small muted" }, (S.plan.off || {})[todayKey()] ? "Hoy lo tienes marcado como día libre." : "Nada planificado para hoy."));
  tp.blocks.forEach((b, i) => { if (SUBJ[b.sid]) box.append(blockRow(b, i, tp)); });
  return box;
}
function renderPlan(v) {
  const H = S.settings.hours || 5;
  const hours = h("select", { "aria-label": "Horas al día" }, [2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h("option", { value: n, selected: H === n }, n + " h al día")));
  hours.addEventListener("change", () => { S.settings.hours = +hours.value; delete S.plan.days[todayKey()]; persist(["core"]); render(); });
  const ht = helpTitle("Plan de estudio", "Reparte tus horas hasta cada examen según lo que pesa cada tema y lo que menos dominas. Los días justo antes de un examen se centran en esa asignatura, y la víspera empieza con un simulacro. Se recalcula solo a medida que estudias; el plan de hoy queda fijo hasta que lo rehagas. Cada bloque marcado da +15 XP por hora.");
  v.append(h("div", { class: "spread" }, ht.h1, h("div", { class: "row" }, hours, h("button", { class: "btn sm", onclick: () => { delete S.plan.days[todayKey()]; persist(["core"]); render(); toast("Plan de hoy recalculado con tu dominio actual"); } }, icon("repeat"), "Rehacer el de hoy"))));
  v.append(ht.p);
  const days = planDays(); const tp = todayPlan();
  if (!days.length) { v.append(h("div", { class: "glass card empty muted" }, "No quedan exámenes por delante.")); return; }
  // hoy
  const today = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h2", null, "Hoy · " + fmtDate(days[0].key)), h("span", { class: "pill" + (tp.done.length >= tp.blocks.length && tp.blocks.length ? " ok" : "") }, tp.done.length + "/" + tp.blocks.length + " bloques")));
  days[0].exams.forEach(sid => today.append(h("div", { class: "pill bad", style: { alignSelf: "flex-start" } }, "Examen de " + SUBJ[sid].nombre)));
  days[0].dls.forEach(x => today.append(h("div", { class: "pill bad", style: { alignSelf: "flex-start" } }, icon("flag", "width:14px;height:14px"), x.t + (x.hora ? " (" + x.hora + ")" : ""))));
  tp.blocks.forEach((b, i) => today.append(blockRow(b, i, tp)));
  if (!tp.blocks.length) today.append(h("p", { class: "small muted" }, days[0].off ? "Día libre." : "Nada planificado."));
  today.append(offToggle(days[0].key));
  v.append(today);
  // reparto total por asignatura
  const tot = {}; days.forEach(d => d.blocks.forEach(b => tot[b.sid] = (tot[b.sid] || 0) + b.h)); const all = Object.values(tot).reduce((a, x) => a + x, 0) || 1;
  v.append(h("section", { class: "glass card stack" }, h("h3", null, "Reparto de horas hasta el último examen"), h("div", { class: "stackbar" }, SIDS.filter(s => tot[s]).map(s => h("i", { style: { width: (100 * tot[s] / all) + "%", background: SUBJ_META[s].color }, title: SUBJ[s].corto + ": " + tot[s] + " h" }))),
    h("div", { class: "row small" }, SIDS.filter(s => tot[s]).map(s => h("span", null, h("span", { class: "dot", style: { display: "inline-block", width: "9px", height: "9px", borderRadius: "50%", background: SUBJ_META[s].color, marginRight: "6px" } }, ""), SUBJ[s].corto + " " + tot[s] + " h")))));
  // días siguientes
  const list = h("div", { class: "stack", style: { gap: "8px" } });
  const more = h("details", { class: "glass card box" }, h("summary", null, h("b", null, "Más adelante"), h("span", { class: "pill" }, Math.max(0, days.length - 15) + " días")));
  const moreList = h("div", { class: "stack", style: { gap: "8px", marginTop: "12px" } }); more.append(moreList);
  days.slice(1).forEach((d, k) => (k < 14 ? list : moreList).append(dayRow(d)));
  v.append(h("h2", null, "Próximos días"), list);
  if (days.length > 15) v.append(more);
}
function offToggle(key) {
  const cb = h("input", { type: "checkbox", checked: !!(S.plan.off || {})[key] });
  cb.addEventListener("change", () => { S.plan.off = S.plan.off || {}; if (cb.checked) S.plan.off[key] = true; else delete S.plan.off[key]; if (key === todayKey()) delete S.plan.days[key]; persist(["core"]); render(); });
  return h("label", { class: "tiny muted row", style: { gap: "6px" } }, cb, "Día libre");
}
function dayRow(d) {
  const wd = d.date.getDay(); const we = wd === 0 || wd === 6;
  return h("div", { class: "glass card dayrow" + (d.exams.length ? " exam" : ""), style: { padding: "12px 16px" } },
    h("div", { class: "spread" }, h("div", { class: "row", style: { gap: "10px" } }, h("b", { style: { minWidth: "112px", color: we ? "var(--muted)" : null } }, fmtDate(d.key)),
      d.exams.map(sid => h("span", { class: "pill bad" }, "Examen " + SUBJ[sid].corto)), d.dls.map(x => h("span", { class: "pill warn" }, icon("flag", "width:14px;height:14px"), x.t))), offToggle(d.key)),
    d.blocks.length ? h("div", { class: "row", style: { gap: "6px", marginTop: "8px" } }, d.blocks.map(b => { const tt = b.tema ? (temaOf(b.sid, b.tema) || {}).titulo : "Simulacro"; const c = h("span", { class: "chip planchip", title: PLAN_ACT[b.act] + ": " + tt }, h("b", { style: { color: SUBJ_META[b.sid].color } }, SUBJ[b.sid].corto), h("span", { class: "pc-t" }, tt), h("span", { class: "pc-h" }, b.h + " h")); c.style.setProperty("--c", SUBJ_META[b.sid].color); return c; })) : (d.off ? h("div", { class: "tiny muted", style: { marginTop: "6px" } }, "Día libre") : null));
}

/* ---------- cuaderno de errores ---------- */
function errorItems(sid, onlyPending) {
  const out = [];
  for (const k in S.tests) {
    const r = S.tests[k]; if (r.a <= r.c) continue; const ksid = k.split(":")[0]; if (sid && ksid !== sid) continue; if (onlyPending && r.lastOk) continue;
    const q = getTest(k); if (!q || !SUBJ[ksid]) continue; out.push({ key: k, q, sid: ksid, r });
  }
  return out;
}
function renderErrors(v) {
  const ht = helpTitle("Cuaderno de errores", "Todas las preguntas que has fallado alguna vez, por asignatura y tema, con la respuesta buena y la explicación. Las pendientes son las que fallaste la última vez.");
  v.append(ht.h1);
  const st = sess.errs;
  if (st) { v.append(testRunner(st, null, () => { sess.errs = null; render(); }, { label: "Errores · ", again: () => shuffle(errorItems(view.errSid || null, true).filter(x => !isFlagged(x.key))).slice(0, 20) })); return; }
  v.append(ht.p);
  const sel = h("select", { "aria-label": "Asignatura" }, h("option", { value: "" }, "Todas las asignaturas"), SIDS.map(s => h("option", { value: s, selected: view.errSid === s }, SUBJ[s].nombre)));
  sel.addEventListener("change", () => { view.errSid = sel.value; render(); });
  if (view.errPend == null) view.errPend = true;
  const pend = h("input", { type: "checkbox", checked: view.errPend }); pend.addEventListener("change", () => { view.errPend = pend.checked; render(); });
  const items = errorItems(view.errSid || null, view.errPend).filter(x => !isFlagged(x.key));
  const pendItems = errorItems(view.errSid || null, true).filter(x => !isFlagged(x.key));
  v.append(h("div", { class: "row" }, sel, h("label", { class: "row small", style: { gap: "6px" } }, pend, "Solo pendientes"),
    h("button", { class: "btn pri", style: { marginLeft: "auto" }, disabled: !pendItems.length, onclick: () => { sess.errs = { items: shuffle(pendItems).slice(0, 20), i: 0, picked: null, results: [], xp0: S.xp }; render(); } }, icon("play"), "Practicar pendientes (" + pendItems.length + ")")));
  if (!items.length) v.append(h("div", { class: "glass card empty muted" }, view.errPend ? "No tienes fallos pendientes con este filtro." : "Todavía no has fallado ninguna pregunta aquí."));
  const groups = {}; items.forEach(x => { const g = x.sid + "|" + x.q.tema; (groups[g] = groups[g] || []).push(x); });
  Object.keys(groups).sort((a, b) => SIDS.indexOf(a.split("|")[0]) - SIDS.indexOf(b.split("|")[0]) || groups[b].length - groups[a].length).forEach(g => {
    const [sid, tid] = g.split("|"); const arr = groups[g].sort((a, b) => (b.r.a - b.r.c) - (a.r.a - a.r.c));
    const det = h("details", { class: "glass card box", style: { "--c": SUBJ_META[sid].color } }, h("summary", null, h("span", null, h("span", { class: "tiny", style: { color: SUBJ_META[sid].color, fontWeight: 700 } }, SUBJ[sid].corto + " "), (temaOf(sid, tid) || {}).titulo || tid), h("span", { class: "pill bad" }, String(arr.length))));
    const body = h("div", { class: "stack", style: { marginTop: "12px" } });
    arr.forEach(x => body.append(h("div", { class: "inset stack", style: { padding: "14px", gap: "8px" } },
      h("div", { class: "row tiny" }, h("span", { class: "pill " + (x.r.lastOk ? "ok" : "bad") }, x.r.lastOk ? "Ya la acertaste" : "Pendiente"), h("span", { class: "muted" }, "Fallada " + (x.r.a - x.r.c) + " de " + x.r.a + " veces")),
      h("div", { class: "q", html: cleanHTML(x.q.q) }), x.q.code ? h("pre", { class: "codeblock" }, x.q.code) : null,
      h("div", { class: "exp" }, h("b", { style: { color: "var(--green)" } }, "Correcta: " + "ABCD"[x.q.ok] + ") "), h("span", { html: optHTML(x.q.opts[x.q.ok]) }), h("div", { style: { marginTop: "6px" }, html: cleanHTML(x.q.exp) }), h("div", { class: "src", style: { marginTop: "6px" } }, x.q.src || "")),
      reportButton(x.key))));
    det.append(body); v.append(det);
  });
  // reportadas
  const keys = Object.keys(S.flags || {}).filter(k => itemOf(k)).sort((a, b) => S.flags[b].at - S.flags[a].at);
  const fl = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h2", null, "Preguntas reportadas"), keys.length ? h("button", { class: "btn sm", onclick: async e => { const txt = keys.map(k => { const it = itemOf(k), f = S.flags[k]; return "[" + k + "] " + (FLAG_REASONS.find(r => r[0] === f.r) || [0, f.r])[1] + (f.note ? " — " + f.note : "") + "\n  " + (it.kind === "test" ? strip(it.q.q) + " (marcada: " + "ABCD"[it.q.ok] + ")" : strip(it.f.f)) + (f.rev ? "\n  Claude: " + (f.rev.ok ? "la pregunta está bien" : "la pregunta tiene un error" + (f.rev.letra ? ", correcta " + f.rev.letra : "")) + ". " + f.rev.txt : ""); }).join("\n\n"); try { await navigator.clipboard.writeText(txt); e.target.textContent = "Copiada"; } catch (er) { toast("No se pudo copiar"); } } }, "Copiar la lista") : null),
    h("p", { class: "small muted" }, "Las reportadas no salen en tests, simulacros ni repasos, y no cuentan para el dominio. Copia la lista y pásamela en el chat para corregir el banco de preguntas con tu material."));
  if (!keys.length) fl.append(h("p", { class: "small muted" }, "No has reportado nada. Si ves una pregunta rara, usa «Reportar pregunta» debajo de la explicación."));
  keys.forEach(k => {
    const it = itemOf(k), f = S.flags[k]; const out = h("div", { class: "small claudeout" });
    fl.append(h("div", { class: "inset stack", style: { padding: "14px", gap: "8px" } },
      h("div", { class: "row tiny" }, h("b", { style: { color: SUBJ_META[it.sid].color } }, SUBJ[it.sid].corto), h("span", { class: "pill warn" }, (FLAG_REASONS.find(r => r[0] === f.r) || [0, f.r])[1]), h("span", { class: "muted" }, new Date(f.at).toLocaleDateString("es-ES"))),
      it.kind === "test" ? h("div", { class: "q", html: cleanHTML(it.q.q) }) : h("div", null, h("b", { html: cleanHTML(it.f.f) }), h("div", { class: "small", html: cleanHTML(it.f.b) })),
      it.kind === "test" ? h("div", { class: "small" }, "Marcada como correcta: " + "ABCD"[it.q.ok] + ") ", h("span", { html: esc(strip(it.q.opts[it.q.ok])) })) : null,
      f.note ? h("div", { class: "small muted" }, "Tu nota: " + f.note) : null,
      f.rev ? h("div", { class: "hint" }, h("b", null, aiName(1) + ": " + (f.rev.ok ? "la pregunta está bien. " : "tiene un error" + (f.rev.letra ? " (la correcta sería la " + f.rev.letra + "). " : ". "))), h("span", { html: mdBlocks(f.rev.txt) }), h("div", null, aiReportBtn(() => f.rev.txt, { donde: "revisar reporte", pregunta: k }))) : null,
      h("div", { class: "row" }, CAP.sample ? h("button", { class: "btn claude sm", onclick: () => reviewFlagWithClaude(k, out) }, icon("spark"), f.rev ? "Revisar otra vez" : "Revisar con " + aiName()) : null, h("button", { class: "btn ghost sm", onclick: () => { delete S.flags[k]; persist(["core"]); render(); } }, "Quitar reporte")), out));
  });
  v.append(fl);
}

/* ---------- chuleta del último día ---------- */
function renderCheat(v, sid) {
  const d = SUBJ[sid], col = SUBJ_META[sid].color; v.style.setProperty("--c", col);
  v.append(h("div", { class: "spread noprint" }, h("a", { href: "#" + sid, class: "btn ghost sm" }, "← " + d.corto), h("button", { class: "btn sm", onclick: () => window.print() }, "Imprimir / guardar PDF")));
  v.append(h("section", { class: "glass card stack cheat-head" }, h("span", { class: "tag", style: { color: col, fontWeight: 700 } }, d.corto + " · examen " + fmtDate(examDate(sid))), h("h1", null, "Chuleta: " + d.nombre), h("p", { class: "small muted" }, "Ideas clave y trampas de examen de todos los temas, más tus fallos más repetidos. Para leer la noche antes.")));
  const weak = d.temas.map(t => ({ t, ...temaMastery(sid, t.id) })).filter(x => x.m < 60).sort((a, b) => (b.t.peso || 2) - (a.t.peso || 2) || a.m - b.m);
  if (weak.length) v.append(h("section", { class: "glass card stack cheat" }, h("h3", null, "Tus puntos flojos (menos del 60 %)"), h("div", { class: "row" }, weak.map(x => h("span", { class: "pill " + (x.m < 40 ? "bad" : "warn") }, x.t.titulo + " · " + x.m + " %")))));
  const errs = errorItems(sid, false).filter(x => !isFlagged(x.key)).sort((a, b) => (b.r.a - b.r.c) - (a.r.a - a.r.c) || (a.r.lastOk ? 1 : 0) - (b.r.lastOk ? 1 : 0)).slice(0, 10);
  if (errs.length) v.append(h("section", { class: "glass card stack cheat" }, h("h3", null, "Tus fallos más repetidos"), h("ol", { class: "cheatlist" }, errs.map(x => h("li", null, h("span", { html: cleanHTML(x.q.q) }), h("br"), h("b", { style: { color: "var(--green)" } }, "→ "), h("span", { html: optHTML(x.q.opts[x.q.ok]) }))))));
  const g = h("div", { class: "cheatgrid" });
  d.temas.forEach(t => g.append(h("section", { class: "glass card stack cheat", style: { gap: "8px" } },
    h("div", { class: "spread" }, h("h3", null, (t.bloque === "practica" ? "Prácticas · " : "T" + (t.n ?? "") + " · ") + t.titulo), h("span", { class: "tiny muted" }, "●".repeat(t.peso || 2))),
    h("ul", { class: "cheatlist" }, (t.ideas || []).map(x => h("li", { html: x }))),
    (t.trampas || []).length ? h("div", null, h("b", { class: "small", style: { color: "var(--red)" } }, "Trampas"), h("ul", { class: "cheatlist" }, t.trampas.map(x => h("li", { html: x })))) : null)));
  v.append(g);
}
