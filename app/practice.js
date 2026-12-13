/* ===== Estudiapp · práctica: temas, test, flashcards, escritas, ejercicios, simulacro, repaso ===== */
"use strict";
const TABS = [["temas", "Temas"], ["test", "Test"], ["flash", "Flashcards"], ["escritas", "Escritas"], ["ej", "Ejercicios"], ["sim", "Simulacro"]];
let sess = { test: {}, flash: {}, written: {}, code: {}, sim: {}, review: null, explain: {} };

function renderSubject(v, sid) {
  const d = SUBJ[sid], col = SUBJ_META[sid].color, m = subjMastery(sid), dl = daysUntil(examDate(sid));
  const tab = view.tab[sid] || "temas";
  v.style.setProperty("--c", col);
  v.append(h("section", { class: "glass card", style: { "--c": col } },
    h("div", { class: "spread", style: { alignItems: "center" } },
      h("div", { class: "stack", style: { gap: "6px", flex: "1 1 320px" } }, h("span", { class: "tag", style: { color: "color-mix(in srgb," + col + " 70%, var(--ink))", fontWeight: 700, fontSize: "13px" } }, d.corto + " · examen " + fmtDate(examDate(sid)) + (dl != null && dl >= 0 ? " · faltan " + dl + " días" : "")), h("h1", null, d.nombre),
        deadlinesOf(sid).map(x => h("span", { class: "pill " + (x.dl <= 7 ? "bad" : "warn"), style: { alignSelf: "flex-start" } }, icon("flag", "width:14px;height:14px"), x.t + " · " + fmtDate(x.date) + (x.hora ? " " + x.hora : "") + " · " + (x.dl === 0 ? "¡hoy!" : "faltan " + x.dl + " días"))),
        h("details", { class: "small muted" }, h("summary", { style: { cursor: "pointer" } }, "Cómo se evalúa"), h("p", { style: { marginTop: "6px" } }, d.evaluacion)),
        h("div", null, h("a", { class: "btn sm", href: "#chuleta-" + sid }, icon("note"), "Chuleta para el último día"))),
      h("div", { class: "row", style: { gap: "18px" } }, ring(m, col, 92, 9, d.temas.some(t => temaMastery(sid, t.id).touched) ? null : "—"), h("div", { class: "stack", style: { gap: "2px" } }, kpi(d.temas.length, "temas"), h("span", { class: "tiny muted" }, d.test.length + " test · " + d.ejercicios.length + " ejercicios"))))));
  const tabs = h("div", { class: "tabs", role: "tablist" });
  TABS.forEach(([id, lab]) => tabs.append(h("button", { role: "tab", class: tab === id ? "on" : "", "aria-selected": tab === id ? "true" : "false", onclick: () => { view.tab[sid] = id; render(); } }, lab)));
  v.append(tabs);
  const p = h("div", { class: "stack" }); v.append(p);
  ({ temas: tabTemas, test: tabTest, flash: tabFlash, escritas: tabWritten, ej: tabEx, sim: tabSim })[tab](p, sid);
}

/* ---------- Temas ---------- */
function tabTemas(p, sid) {
  const col = SUBJ_META[sid].color;
  SUBJ[sid].temas.forEach(t => {
    const { m, touched } = temaMastery(sid, t.id); const st = statusOf(m, touched);
    const open = view.openTema === sid + ":" + t.id;
    const det = h("details", { class: "glass card box", open: open || null },
      h("summary", null, h("div", { class: "row", style: { gap: "14px", flex: 1, flexWrap: "nowrap" } }, ring(m, col, 52, 6, touched ? null : "—"),
        h("div", null, h("div", { class: "tiny muted" }, (t.bloque === "practica" ? "Prácticas" : "Tema " + (t.n ?? "")) + " · peso " + "●".repeat(t.peso || 2)), h("b", null, t.titulo), h("div", { class: "statuslab", style: { color: st.col } }, st.lab))),
        h("span", { class: "muted tiny hidem" }, testsOf(sid, t.id).length + " test · " + exOf(sid, t.id).length + " ej.")));
    det.addEventListener("toggle", () => { if (det.open) view.openTema = sid + ":" + t.id; });
    const body = h("div", { class: "stack", style: { marginTop: "14px" } },
      typeof temaBody === "function" ? temaBody(sid, t) : h("p", { html: esc(t.resumen) }),
      typeof temaBody === "function" ? null : h("div", { class: "g2" },
        h("div", { class: "inset", style: { padding: "14px" } }, h("b", { class: "small" }, "Ideas clave"), h("ul", { style: { margin: "8px 0 0", paddingLeft: "20px" } }, (t.ideas || []).map(x => h("li", { style: { margin: "4px 0" }, html: x })))),
        h("div", { class: "inset", style: { padding: "14px" } }, h("b", { class: "small", style: { color: "var(--red)" } }, "Trampas de examen"), h("ul", { style: { margin: "8px 0 0", paddingLeft: "20px" } }, (t.trampas || []).map(x => h("li", { style: { margin: "4px 0" }, html: x }))))),
      sourceLine(sid, t.fuentes || []),
      h("div", { class: "row" },
        h("button", { class: "btn pri sm", onclick: () => { view.tab[sid] = "test"; view.pendingTest = { sid, tema: t.id }; render(); } }, icon("play"), "Test del tema"),
        h("button", { class: "btn sm", onclick: () => { view.tab[sid] = "flash"; view.flashTema = t.id; render(); } }, "Flashcards"),
        exOf(sid, t.id).length ? h("button", { class: "btn sm", onclick: () => { view.tab[sid] = "ej"; view.exFilter = { tema: t.id }; render(); } }, "Ejercicios") : null,
        CAP.sample ? genButton(sid, t) : null));
    det.append(body); p.append(det);
  });
}
function genButton(sid, t) {
  const b = h("button", { class: "btn claude sm" }, icon("spark"), "Generar 5 preguntas nuevas");
  b.addEventListener("click", async () => {
    b.disabled = true; b.lastChild.textContent = "Generando…";
    try {
      const prompt = `Eres profesor de "${SUBJ[sid].nombre}"${courseCtx()}. Genera 5 preguntas NUEVAS de tipo test en español sobre el tema "${t.titulo}", distintas de las de ejemplo, de dificultad media-alta y estilo examen, basadas solo en este contenido:\nRESUMEN: ${t.resumen}\nIDEAS: ${(t.ideas || []).map(strip).join(" | ")}\nTRAMPAS: ${(t.trampas || []).map(strip).join(" | ")}\nEJEMPLOS YA EXISTENTES (no repetir): ${testsOf(sid, t.id).slice(0, 8).map(x => strip(x.q.q)).join(" | ")}\nDevuelve SOLO un array JSON de 5 objetos {"q": enunciado (texto plano, puedes usar <code>), "opts": [4 opciones], "ok": índice 0-3 de la correcta (varíalo), "exp": explicación breve de por qué, "dif": 2 o 3}.`;
      const arr = await askJSON(prompt, "default");
      const ok = (Array.isArray(arr) ? arr : arr.preguntas || []).filter(q => q && q.q && Array.isArray(q.opts) && q.opts.length === 4 && q.ok >= 0 && q.ok < 4)
        .map(q => ({ tema: t.id, q: esc(q.q).replace(/&lt;(\/?)code&gt;/g, "<$1code>"), opts: q.opts.map(String), ok: +q.ok, exp: esc(q.exp || ""), src: "Generada por " + aiName() + " a partir del tema", dif: +q.dif || 2 }));
      if (!ok.length) throw { code: "parse" };
      const gk = sid + ":g" + t.id; (S.gen[gk] = S.gen[gk] || []).push(...ok); S.gens++;
      persist(["core", sid]); checkAchievements(); toast("<b>" + ok.length + " preguntas</b> nuevas añadidas al test de este tema");
      b.lastChild.textContent = "Añadidas ✓";
    } catch (e) { toast(esc(claudeErr(e))); b.disabled = false; b.lastChild.textContent = "Generar 5 preguntas nuevas"; }
  });
  return b;
}

/* ---------- Test ---------- */
function buildTestQueue(sid, mode, tema, n = 10) {
  let pool = testsOf(sid, tema || null).filter(x => !isFlagged(x.key));
  if (mode === "fallos") pool = pool.filter(x => S.tests[x.key] && !S.tests[x.key].lastOk);
  if (mode === "nuevas") pool = pool.filter(x => !S.tests[x.key]);
  if (mode === "smart" && !tema) {
    const w = x => { const r = S.tests[x.key]; const tm = temaMastery(sid, x.q.tema).m; let s = (100 - tm) / 100 + ((temaOf(sid, x.q.tema) || {}).peso || 2) * .15; if (!r) s += .6; else if (!r.lastOk) s += 1; else s += .5 * (1 - Math.min(1, kNow(r) / K.known)); if (r && Date.now() - r.last < 36e5) s -= 1; return s + Math.random() * .5; };
    pool = pool.map(x => [w(x), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    return pool.slice(0, n);
  }
  return shuffle(pool).slice(0, n);
}
function tabTest(p, sid) {
  if (view.pendingTest && view.pendingTest.sid === sid) { const pt = view.pendingTest; view.pendingTest = null; sess.test[sid] = { items: buildTestQueue(sid, "tema", pt.tema, pt.n || 10), i: 0, picked: null, results: [], tema: pt.tema, xp0: S.xp }; }
  const st = sess.test[sid];
  if (!st) {
    const temaSel = h("select", { "aria-label": "Tema" }, h("option", { value: "" }, "Todos los temas"), SUBJ[sid].temas.map(t => h("option", { value: t.id }, t.titulo)));
    const nSel = h("select", { "aria-label": "Número de preguntas" }, [10, 15, 20, 30].map(n => h("option", { value: n }, n + " preguntas")));
    const start = mode => { const items = buildTestQueue(sid, mode, temaSel.value || null, +nSel.value); if (!items.length) { toast(mode === "fallos" ? "No tienes fallos pendientes aquí. ¡Bien!" : "No quedan preguntas nuevas con ese filtro."); return; } sess.test[sid] = { items, i: 0, picked: null, results: [], tema: temaSel.value || null, xp0: S.xp }; render(); };
    const fallos = testsOf(sid).filter(x => S.tests[x.key] && !S.tests[x.key].lastOk).length;
    const nuevas = testsOf(sid).filter(x => !S.tests[x.key]).length;
    p.append(h("section", { class: "glass card stack" }, h("h2", null, "Practica tipo test"), h("p", { class: "muted" }, "Cada acierto da XP según la dificultad, multiplicado por tu combo (hasta ×2). Los fallos vuelven en el repaso hasta que los aciertes."),
      h("div", { class: "row" }, temaSel, nSel),
      h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" } },
        modeCard("Inteligente", "Prioriza tus temas flojos, lo que más pesa y lo que nunca has visto.", () => start("smart"), true),
        modeCard("Solo nuevas", nuevas + " sin responder todavía.", () => start("nuevas")),
        modeCard("Mis fallos", fallos + " pendientes de acertar.", () => start("fallos")),
        modeCard("Aleatorio", "Mezcla todo el banco.", () => start("random")))));
    return;
  }
  p.append(testRunner(st, sid, () => { sess.test[sid] = null; render(); }));
}
const modeCard = (t, d, fn, pri) => h("button", { class: "glass card stack", style: { textAlign: "left", cursor: "pointer", gap: "6px", border: pri ? "1px solid var(--c)" : null }, onclick: fn }, h("b", null, t), h("span", { class: "small muted" }, d));
function testRunner(st, sid, onExit, opts = {}) {
  const box = h("div", { class: "stack" });
  // responder o pasar de pregunta solo cambia esta tarjeta: se rehace ella y no la pantalla entera
  // (vista, barra lateral, barra superior). La XP y el % de la barra lateral se actualizan aparte (chromeSoon en core.js).
  const redo = () => { if (!box.isConnected || st.i >= st.items.length) return render(); const nb = testRunner(st, sid, onExit, opts); box.replaceWith(nb); patched(nb); };
  if (st.i >= st.items.length) {
    const ok = st.results.filter(Boolean).length, n = st.items.length; const gained = S.xp - (st.xp0 ?? S.xp);
    if (n >= 10 && ok === n && !S._perfect) { S._perfect = true; checkAchievements(); }
    if (ok / n >= .8) confetti();
    const temas = {}; st.items.forEach((it, k) => { const t = it.sid + "|" + it.q.tema; temas[t] = temas[t] || [0, 0]; temas[t][1]++; if (st.results[k]) temas[t][0]++; });
    box.append(h("section", { class: "glass card stack", style: { alignItems: "center", textAlign: "center" } },
      ring(100 * ok / n, ok / n >= .8 ? "var(--green)" : ok / n >= .5 ? "var(--amber)" : "var(--red)", 120, 11, ok + "/" + n),
      h("h2", null, ok / n >= .9 ? "¡Brutal!" : ok / n >= .7 ? "Muy bien" : ok / n >= .5 ? "Vas bien, pero hay hueco" : "Toca repasar"),
      h("p", { class: "muted" }, "+" + gained + " XP en esta sesión" + (S.bestCombo ? " · mejor combo histórico: " + S.bestCombo : "")),
      h("div", { class: "stack", style: { width: "100%", maxWidth: "520px", gap: "8px" } }, Object.entries(temas).map(([t, [a, b]]) => h("div", { class: "spread inset", style: { padding: "8px 12px" } }, h("span", { class: "small" }, (temaOf(t.split("|")[0], t.split("|")[1]) || {}).titulo || t), h("b", { style: { color: a / b >= .7 ? "var(--green)" : "var(--red)" } }, a + "/" + b)))),
      h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => {
        const items = opts.again ? opts.again() : buildTestQueue(sid, "smart", st.tema, st.items.length);
        if (!items || !items.length) { toast("Ya has repasado todos los fallos pendientes"); onExit(); return; }
        Object.assign(st, { items, i: 0, picked: null, results: [], xp0: S.xp }); render();
      } }, "Otra ronda"), h("button", { class: "btn", onclick: onExit }, "Salir"))));
    return box;
  }
  const it = st.items[st.i], q = it.q, ssid = it.sid;
  const dots = h("div", { class: "progressdots" }); st.items.forEach((_, k) => dots.append(h("i", { class: (k < st.results.length ? (st.results[k] ? "ok" : "ko") : "") + (k === st.i ? " cur" : "") })));
  const tm = temaOf(ssid, q.tema);
  const card = h("section", { class: "glass card stack", style: { "--c": SUBJ_META[ssid].color } },
    h("div", { class: "spread" }, h("span", { class: "small muted" }, (opts.label || "") + (st.i + 1) + " / " + st.items.length + (tm ? " · " + tm.titulo : "")), h("div", { class: "row" }, session.combo >= 2 ? h("span", { class: "combo" }, "Combo ×" + (1 + Math.min(session.combo - 1, 10) * .1).toFixed(1)) : null, dots)),
    h("div", { class: "q", html: cleanHTML(q.q) }), q.code ? h("pre", { class: "codeblock" }, q.code) : null);
  const opts2 = h("div", { class: "opts" });
  q.opts.forEach((o, k) => {
    let cls = "opt"; if (st.picked != null) { if (k === q.ok) cls += " right"; else if (k === st.picked) cls += " wrong"; }
    const b = h("button", { class: cls, disabled: st.picked != null }, h("span", { class: "l" }, "ABCD"[k]), h("span", { html: optHTML(o) }));
    b.addEventListener("click", ev => { if (st.picked != null) return; st.picked = k; const ok = k === q.ok; st.results.push(ok); recordTest(it.key, ok, ssid, ev, q.tema); redo(); chromeSoon(); });
    opts2.append(b);
  });
  card.append(opts2);
  if (st.picked != null) {
    const ok = st.picked === q.ok;
    card.append(h("div", { class: "exp" }, h("b", { style: { color: ok ? "var(--green)" : "var(--red)" } }, ok ? "Correcto. " : "Incorrecto: era la " + "ABCD"[q.ok] + ". "), h("span", { html: cleanHTML(q.exp) }), h("div", { class: "src", style: { marginTop: "6px" } }, q.src || ""), reportButton(it.key)));
    const ex = h("div", { class: "claudeout small" });
    const row = h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => { st.i++; st.picked = null; redo(); } }, st.i + 1 < st.items.length ? "Siguiente" : "Ver resultado", icon("arrow")));
    if (ok && st.guessed !== st.i) row.append(h("button", { class: "btn ghost sm", title: "Cuenta como no sabida: vuelve al repaso y no suma a tu conocimiento", onclick: () => { markGuess(it.key, ssid); st.results[st.i] = false; st.guessed = st.i; toast("Anotada como no sabida: volverá en el repaso"); redo(); } }, "Acerté, pero no lo sabía"));
    else if (st.guessed === st.i) row.append(h("span", { class: "tiny muted" }, "Anotada como no sabida."));
    if (CAP.sample) row.append(h("button", { class: "btn claude sm", onclick: async e => { e.target.disabled = true; ex.textContent = "Pensando…"; try { await CAP.sample(`Eres tutor de ${SUBJ[ssid].nombre}${courseCtx()}. Explica en español, claro y en menos de 180 palabras, por qué la respuesta correcta a esta pregunta tipo test es la que es y por qué cada una de las otras es falsa. Añade un truco para recordarlo en el examen.${PLAIN_TXT}\nPregunta: ${strip(q.q)} ${q.code || ""}\nOpciones: ${q.opts.map((o, i) => "ABCD"[i] + ") " + strip(o)).join(" | ")}\nCorrecta: ${"ABCD"[q.ok]}\nEl alumno marcó: ${"ABCD"[st.picked]}`, { onText: ({ text }) => { ex.innerHTML = aiHTML(text); } }); const rb = aiReportBtn(() => ex.textContent, { donde: "explicación de test", asignatura: SUBJ[ssid].nombre }); if (rb) ex.after(rb); } catch (er) { ex.textContent = claudeErr(er); } } }, icon("spark"), "Explícamelo mejor"));
    card.append(row, ex);
    setTimeout(() => row.firstChild.focus(), 30);
  }
  box.append(card, h("div", null, h("button", { class: "btn ghost sm", onclick: onExit }, "Terminar sesión")));
  return box;
}
document.addEventListener("keydown", e => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const k = e.key.toLowerCase(); const idx = "abcd".indexOf(k) >= 0 ? "abcd".indexOf(k) : "1234".indexOf(k);
  if (idx >= 0) { const b = document.querySelectorAll(".opt")[idx]; if (b && !b.disabled) b.click(); }
  if (k === " " && $(".flash")) { e.preventDefault(); $(".flash").click(); }
});

/* ---------- Flashcards ---------- */
function tabFlash(p, sid) {
  const tema = view.flashTema || "";
  const temaSel = h("select", { "aria-label": "Tema" }, h("option", { value: "" }, "Todos los temas"), SUBJ[sid].temas.map(t => h("option", { value: t.id, selected: t.id === tema }, t.titulo)));
  temaSel.addEventListener("change", () => { view.flashTema = temaSel.value; sess.flash[sid] = null; render(); });
  let st = sess.flash[sid];
  if (!st || st.tema !== tema) {
    const all = flashOf(sid, tema || null).filter(x => !isFlagged(x.key));
    const due = all.filter(x => flashDue(x.key));
    const queue = shuffle(due.filter(x => S.flash[x.key])).concat(shuffle(due.filter(x => !S.flash[x.key])));
    st = sess.flash[sid] = { tema, queue: queue.slice(0, 25), i: 0, shown: false, total: all.length, done: 0 };
  }
  const boxes = [0, 0, 0, 0, 0, 0, 0]; flashOf(sid, tema || null).forEach(x => { const r = S.flash[x.key]; if (r) boxes[r.box]++; });
  p.append(h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h2", null, "Flashcards"), temaSel),
    h("p", { class: "small muted" }, "Repetición espaciada: lo que te sabes vuelve cada vez más tarde (1, 2, 4, 8, 16, 32 días). Espacio para girar."),
    h("div", { class: "row tiny" }, boxes.map((n, i) => h("span", { class: "pill" + (i >= 5 ? " gold" : i >= 3 ? " ok" : "") }, "Caja " + i + ": " + n)))));
  if (st.i >= st.queue.length) {
    p.append(h("section", { class: "glass card empty stack", style: { alignItems: "center" } }, h("h2", null, st.done ? "Repaso completado" : "Nada pendiente aquí"), h("p", { class: "muted" }, st.done ? st.done + " tarjetas repasadas. Vuelve mañana: las que fallaste saldrán antes." : "Todas las tarjetas de este filtro están programadas para más adelante."),
      h("button", { class: "btn", onclick: () => { const all = shuffle(flashOf(sid, tema || null).filter(x => !isFlagged(x.key))).slice(0, 20); sess.flash[sid] = { tema, queue: all, i: 0, shown: false, total: all.length, done: 0 }; render(); } }, "Repasar 20 igualmente")));
    return;
  }
  const it = st.queue[st.i];
  const card = h("div", { class: "glass flash", role: "button", tabindex: "0", "aria-label": "Girar tarjeta", onclick: () => { st.shown = true; render(); } },
    h("div", null, h("div", { class: "tiny muted", style: { marginBottom: "10px" } }, (st.i + 1) + " / " + st.queue.length + " · " + ((temaOf(sid, it.f.tema) || {}).titulo || "")), h("div", { class: "face", html: it.f.f }), st.shown ? h("div", { class: "back", html: it.f.b }) : h("div", { class: "tiny muted", style: { marginTop: "18px" } }, "Toca para ver la respuesta")));
  p.append(card);
  if (st.shown) p.append(h("div", { class: "g2", style: { gridTemplateColumns: "repeat(4,minmax(0,1fr))" } }, ["Otra vez", "Difícil", "Bien", "Fácil"].map((l, r) => h("button", { class: "btn" + (r === 2 ? " pri" : ""), onclick: () => { recordFlash(it.key, r, sid); if (r === 0) st.queue.push(it); st.i++; st.done++; st.shown = false; render(); } }, l))), reportButton(it.key));
}

/* ---------- Escritas ---------- */
function tabWritten(p, sid) {
  p.append(h("p", { class: "muted" }, "Contesta como en el examen. " + aiName(1) + " corrige con los criterios del modelo, te dice qué falta, qué sobra y qué es impreciso. Nota ≥ 7 da +40 XP la primera vez."));
  const tema = view.wTema || "";
  const sel = h("select", { "aria-label": "Tema" }, h("option", { value: "" }, "Todos los temas"), SUBJ[sid].temas.map(t => h("option", { value: t.id, selected: t.id === tema }, t.titulo)));
  sel.addEventListener("change", () => { view.wTema = sel.value; render(); });
  p.append(sel);
  const items = writtenOf(sid, tema || null);
  if (!items.length) p.append(h("div", { class: "glass card empty muted" }, "No hay preguntas de desarrollo para este tema."));
  items.forEach(x => p.append(writtenCard(x)));
}
/* ---------- cómo se responde: teclado, a mano o foto del cuaderno ----------
   - Teclado: el cuadro de texto de siempre (o el editor, en ejercicios de código).
   - A mano: una hoja pequeña de rayas para el lápiz (o el dedo, o el ratón). No se convierte a texto: la imagen va tal
     cual a la IA, que la lee y corrige. Los trazos viven en memoria (sess), en coordenadas relativas al ancho, así que
     girar la tablet no los descoloca.
   - Foto: resuelves en tu cuaderno de papel y le haces una foto (o subes una imagen). Se prepara en el dispositivo
     (girada, como mucho 1600 px, en gris y con el fondo del papel blanqueado, ~150 KB) y la IA la lee y corrige.
   No se hace OCR en el dispositivo: los OCR que caben en una web (Tesseract.js y similares) leen mal la letra a mano y
   nada las fórmulas, y la corrección necesita una llamada a la IA igualmente, así que mandar la imagen no gasta más
   cupo (cuenta una corrección, igual que un texto). Ver docs/PROGRESS.md (2026-12-07, fotos del cuaderno).
   Lo que elige la persona se recuerda en este dispositivo (hub-answer-mode; hub-answer-mode-code para los de código);
   si no ha elegido nada, se decide por el dispositivo: tablet o lápiz → a mano, móvil → foto en problemas y teclado
   en preguntas de desarrollo, ordenador → teclado. */
function deviceKind() {
  const mm = q => !!(window.matchMedia && matchMedia(q).matches);
  let pen = false; try { pen = localStorage.getItem("hub-nb-pen") === "true"; } catch (e) { }
  if (pen) return "tablet";
  if (!mm("(pointer: coarse)")) return "desk";
  const s = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  return s >= 600 ? "tablet" : "phone";
}
// kind: "w" (pregunta de desarrollo), "ex" (ejercicio que no es de código) o "code"
function ansMode(kind) {
  const code = kind === "code";
  let m = null; try { m = localStorage.getItem(code ? "hub-answer-mode-code" : "hub-answer-mode"); } catch (e) { }
  if (code) return m === "photo" ? "photo" : "text";
  if (m === "text" || m === "ink" || m === "photo") return m;
  const d = deviceKind();
  return d === "tablet" ? "ink" : d === "phone" && kind === "ex" ? "photo" : "text";
}
const setAnsMode = (m, kind) => { try { localStorage.setItem(kind === "code" ? "hub-answer-mode-code" : "hub-answer-mode", m); } catch (e) { } };
function modeSwitch(mode, onPick, kind) {
  const b = (m, ic, lab) => h("button", { type: "button", class: "btn sm" + (mode === m ? " pri" : " ghost"), "aria-pressed": String(mode === m), onclick: () => { if (mode !== m) { setAnsMode(m, kind); onPick(m); } } }, icon(ic), lab);
  return h("div", { class: "row", role: "group", "aria-label": "Cómo respondes" },
    kind === "code" ? b("text", "code", "Editor") : b("text", "note", "Teclado"),
    kind === "code" ? null : b("ink", "pen", "A mano"),
    b("photo", "camera", "Foto del cuaderno"));
}
if (typeof IC === "object") {
  IC.camera = IC.camera || '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/>';
  IC.upload = IC.upload || '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>';
  IC.rotate = IC.rotate || '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>';
}
/* Trazos y textos que llegan del cuaderno (notes.js: lazo → copiar, arrastrar o «A la hoja»). Coordenadas en
   unidades de página del cuaderno (pw de ancho); en la hoja todo va en fracciones de su ancho. Mismo tamaño
   relativo que en la página, más pequeño si no cabe a lo ancho. Los subrayados y las marcas de examen no pasan. */
const INK_FONT = '"Inter",-apple-system,"Segoe UI",system-ui,sans-serif';
function inkWrap(ctx, text, maxW) {
  const out = [];
  String(text).split("\n").forEach(par => {
    let line = "";
    par.split(/(\s+)/).forEach(w => { const t = line + w; if (line && ctx.measureText(t.trimEnd()).width > maxW) { out.push(line.trimEnd()); line = w.trimStart(); } else line = t; });
    out.push(line);
  });
  return out;
}
function inkPad(store, opts = {}) {
  store.strokes = store.strokes || []; store.tx = store.tx || []; store.h = store.h || opts.h || 340; store.tool = store.tool || "pen";
  const ops = []; // para deshacer: "s" = un trazo escrito aquí, o el id de un bloque pegado del cuaderno
  const clip = () => window.__HUB_INKCLIP__ ? window.__HUB_INKCLIP__() : null;
  const penSeen = () => { try { return localStorage.getItem("hub-nb-pen") === "true"; } catch (e) { return false; } };
  const cv = h("canvas", { class: "ipad-c", "aria-label": "Hoja para escribir la respuesta a mano" });
  const wrap = h("div", { class: "ipad" }, cv);
  let W = 0, rr = 1, cur = null;
  const g = cv.getContext("2d");
  const ink = () => getComputedStyle(wrap).color || "#111";
  function size() {
    const w = Math.round(wrap.clientWidth); if (!w) return;
    W = w; rr = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * rr); cv.height = Math.round(store.h * rr); cv.style.width = W + "px"; cv.style.height = store.h + "px"; wrap.style.height = store.h + "px";
    draw();
  }
  function line(ctx, st, scale, col) {
    const p = st.p; if (!p.length) return;
    ctx.strokeStyle = ctx.fillStyle = col; ctx.lineCap = ctx.lineJoin = "round";
    if (p.length === 3) { ctx.beginPath(); ctx.arc(p[0] * scale, p[1] * scale, st.w * scale * .6, 0, 7); ctx.fill(); return; }
    for (let i = 3; i < p.length; i += 3) {
      ctx.lineWidth = Math.max(.6, st.w * scale * (.55 + .9 * (p[i + 2] || .5)));
      const mx = (p[i - 3] + p[i]) / 2, my = (p[i - 2] + p[i + 1]) / 2;
      ctx.beginPath(); ctx.moveTo((i > 3 ? (p[i - 6] + p[i - 3]) / 2 : p[0]) * scale, (i > 3 ? (p[i - 5] + p[i - 2]) / 2 : p[1]) * scale);
      ctx.quadraticCurveTo(p[i - 3] * scale, p[i - 2] * scale, mx * scale, my * scale); ctx.stroke();
    }
  }
  function text(ctx, t, scale, col) {
    ctx.fillStyle = col; ctx.font = "500 " + (t.z * scale) + "px " + INK_FONT; ctx.textBaseline = "alphabetic";
    inkWrap(ctx, t.v, t.w * scale).forEach((ln, j) => ctx.fillText(ln, t.x * scale, (t.y + t.l / 2 + .3633 * t.z + j * t.l) * scale));
  }
  const txH = t => { g.font = "500 " + (t.z * W) + "px " + INK_FONT; return inkWrap(g, t.v, t.w * W).length * t.l; };
  function draw() { g.setTransform(rr, 0, 0, rr, 0, 0); g.clearRect(0, 0, W, store.h); const c = ink(); store.strokes.forEach(st => line(g, st, W, c)); store.tx.forEach(t => text(g, t, W, c)); }
  // dónde acaba lo escrito (fracción del ancho), para poner lo siguiente debajo
  function bottom() {
    let y = 0; store.strokes.forEach(st => { for (let i = 1; i < st.p.length; i += 3) y = Math.max(y, st.p[i]); });
    store.tx.forEach(t => { y = Math.max(y, t.y + txH(t)); }); return y;
  }
  const clipScale = (b, pw) => Math.min(1 / (pw || 1000), .94 / Math.max(1, b[2] - b[0]));
  // pega un bloque del cuaderno con su esquina de arriba a la izquierda en (nx, ny); grab: el punto agarrado dentro del bloque
  function addClip(c, nx, ny, grab) {
    if (!c || !W) return false;
    const b = c.box, s = clipScale(c.box, c.pw);
    if (grab) { nx -= grab[0] * s; ny -= grab[1] * s; }
    nx = Math.max(.02, Math.min(nx, .98 - (b[2] - b[0]) * s)); ny = Math.max(.02, ny);
    const id = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const sts = (c.sts || []).filter(st => st.k !== "hl" && st.k !== "imp" && st.p && st.p.length).map(st => ({
      w: Math.max(st.w * s, 1.4 / W), g: id,
      p: st.p.map((v, i) => i % 3 === 0 ? +(nx + (v - b[0]) * s).toFixed(5) : i % 3 === 1 ? +(ny + (v - b[1]) * s).toFixed(5) : v),
    }));
    const tx = (c.tx || []).filter(t => t && String(t.v || "").trim()).map(t => ({ x: nx + (t.x - b[0]) * s, y: ny + (t.y - b[1]) * s, w: t.w * s, z: t.z * s, l: (t.l || t.z * 1.35) * s, v: String(t.v).slice(0, 8000), g: id }));
    if (!sts.length && !tx.length) { toast("Lo seleccionado no tiene nada que pasar a la hoja", 2200); return false; }
    store.strokes.push(...sts); store.tx.push(...tx); ops.push(id);
    const need = Math.ceil(bottom() * W + 40); if (need > store.h) { store.h = need; size(); } else draw();
    opts.onChange && opts.onChange(); return true;
  }
  function undoLast() {
    const op = ops.pop();
    if (op && op !== "s") { store.strokes = store.strokes.filter(st => st.g !== op); store.tx = store.tx.filter(t => t.g !== op); }
    else if (!op && !store.strokes.length && store.tx.length) store.tx.pop(); // tras volver a la pregunta: lo último que quede
    else store.strokes.pop();
    draw(); opts.onChange && opts.onChange();
  }
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / W, (e.clientY - r.top) / W, e.pointerType === "pen" ? (e.pressure || .5) : .5]; };
  function eraseAt(q) {
    const n = store.strokes.length + store.tx.length, m = 14 / W;
    store.strokes = store.strokes.filter(st => { for (let i = 0; i < st.p.length; i += 3) if (Math.hypot(st.p[i] - q[0], st.p[i + 1] - q[1]) < m) return false; return true; });
    store.tx = store.tx.filter(t => !(q[0] > t.x - m && q[0] < t.x + t.w + m && q[1] > t.y - m && q[1] < t.y + txH(t) + m));
    if (store.strokes.length + store.tx.length !== n) { draw(); opts.onChange && opts.onChange(); }
  }
  /* La hoja lleva siempre touch-action: none. Con "pan-y" el navegador se quedaba los trazos verticales del lápiz para
     desplazar la página (pointercancel) y no se podía escribir. Cuando ya se ha visto un lápiz, el dedo desplaza la
     página a mano (con inercia) y la palma no pinta. */
  let pan = null, mom = 0;
  const scroller = () => { for (let el = wrap.parentElement; el && el !== document.body; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if ((o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight) return el; } return document.scrollingElement || document.documentElement; };
  const panBy = dy => { if (pan && pan.el) pan.el.scrollTop -= dy; };
  /* mantener pulsada la hoja (o clic derecho) con trazos copiados del cuaderno: menú «Pegar del cuaderno» ahí */
  let lp = null, menu = null;
  const lpOff = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  function closeMenu() { if (!menu) return; menu.remove(); menu = null; document.removeEventListener("pointerdown", menuOut, true); removeEventListener("scroll", closeMenu, true); }
  const menuOut = e => { if (menu && !menu.contains(e.target)) closeMenu(); };
  function openMenu(x, y) {
    if (!clip() || menu) return;
    const r = cv.getBoundingClientRect(), nx = (x - r.left) / W, ny = (y - r.top) / W;
    menu = h("div", { class: "ipad-menu glass", role: "menu" },
      h("button", { type: "button", role: "menuitem", onclick: () => { closeMenu(); addClip(clip(), nx, ny); } }, icon("paste"), h("span", null, "Pegar del cuaderno")));
    document.body.append(menu);
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, x + 4)) + "px"; menu.style.top = Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, y + 4)) + "px";
    setTimeout(() => { if (!menu) return; document.addEventListener("pointerdown", menuOut, true); addEventListener("scroll", closeMenu, true); }, 0);
  }
  function lpFire() {
    const l = lp; lp = null; if (!l) return;
    if (cur && cur.id === l.id) { if (cur.st) store.strokes.splice(store.strokes.indexOf(cur.st), 1); cur = null; draw(); }
    if (pan && pan.id === l.id) pan = null;
    try { cv.releasePointerCapture(l.id); } catch (er) { }
    openMenu(l.x, l.y);
  }
  cv.addEventListener("pointerdown", e => {
    if (e.pointerType === "pen" && !penSeen()) { try { localStorage.setItem("hub-nb-pen", "true"); } catch (er) { } paintBar(); }
    cancelAnimationFrame(mom); closeMenu(); lpOff();
    if (clip() && e.pointerType !== "mouse") lp = { id: e.pointerId, x: e.clientX, y: e.clientY, t: setTimeout(lpFire, e.pointerType === "pen" ? 800 : 550) };
    if (e.pointerType === "touch" && penSeen()) { // con lápiz, el dedo desplaza la página (y la palma no pinta)
      if (cur && !cur.erase && cur.id !== e.pointerId) return;
      if (!pan) { pan = { id: e.pointerId, el: scroller(), y: e.clientY, v: 0, t: performance.now() }; try { cv.setPointerCapture(e.pointerId); } catch (er) { } }
      return;
    }
    if (e.button > 0 || cur) return;
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) { }
    const q = at(e);
    if (store.tool === "eraser") { cur = { id: e.pointerId, erase: true }; eraseAt(q); return; }
    cur = { id: e.pointerId, st: { w: 2.6 / W, p: q } }; // grosor relativo al ancho, como las coordenadas
    store.strokes.push(cur.st); ops.push("s"); draw();
  });
  cv.addEventListener("pointermove", e => {
    if (lp && lp.id === e.pointerId && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) lpOff();
    if (pan && pan.id === e.pointerId) { const now = performance.now(), dy = e.clientY - pan.y; panBy(dy); pan.v = dy / Math.max(1, now - pan.t) * 16; pan.y = e.clientY; pan.t = now; return; }
    if (!cur || cur.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; const list = evs.length ? evs : [e];
    if (cur.erase) { list.forEach(ev => eraseAt(at(ev))); return; }
    const p = cur.st.p; list.forEach(ev => { const q = at(ev); const n = p.length; if (Math.hypot(q[0] - p[n - 3], q[1] - p[n - 2]) * W > .8) p.push(+q[0].toFixed(5), +q[1].toFixed(5), +q[2].toFixed(2)); });
    // solo se pinta el tramo nuevo: redibujarlo todo en cada movimiento se notaría con muchas líneas escritas
    g.setTransform(rr, 0, 0, rr, 0, 0); line(g, { w: cur.st.w, p: p.slice(Math.max(0, p.length - 12)) }, W, ink());
  });
  const calm = () => document.documentElement.dataset.motion === "off" || !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const end = e => {
    if (lp && lp.id === e.pointerId) lpOff();
    if (pan && pan.id === e.pointerId) {
      const p = pan; let v = performance.now() - p.t < 80 ? p.v : 0;
      if (v && !calm()) { const step = () => { v *= .94; if (Math.abs(v) < .3) { pan = null; return; } p.el.scrollTop -= v; mom = requestAnimationFrame(step); }; pan = { el: p.el }; mom = requestAnimationFrame(step); } else pan = null;
      return;
    }
    if (!cur || cur.id !== e.pointerId) return; const was = cur; cur = null; if (!was.erase) { draw(); opts.onChange && opts.onChange(); } };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("contextmenu", e => { e.preventDefault(); if (clip()) { if (lp) { lp.x = e.clientX; lp.y = e.clientY; lpFire(); } else openMenu(e.clientX, e.clientY); } });
  const tb = (ic, lab, fn, on) => h("button", { type: "button", class: "btn sm" + (on ? " pri" : " ghost"), title: lab, "aria-label": lab, onclick: fn }, icon(ic));
  const bar = h("div", { class: "row ipad-bar" });
  const paintBar = () => {
    bar.innerHTML = "";
    bar.append(...[tb("pen", "Escribir", () => { store.tool = "pen"; paintBar(); }, store.tool === "pen"), tb("eraser", "Borrar trazos", () => { store.tool = "eraser"; paintBar(); }, store.tool === "eraser"),
      tb("undo", "Deshacer", undoLast),
      h("button", { type: "button", class: "btn sm ghost", onclick: () => { if (!store.strokes.length && !store.tx.length) return; store.strokes = []; store.tx = []; ops.length = 0; draw(); opts.onChange && opts.onChange(); } }, "Borrar todo"),
      clip() ? h("button", { type: "button", class: "btn sm ghost", title: "Pegar debajo lo que copiaste del cuaderno con el lazo (o mantén pulsada la hoja donde lo quieras)", onclick: () => addClip(clip(), .04, bottom() ? bottom() + 24 / W : .04) }, icon("paste"), "Del cuaderno") : null,
      h("span", { class: "tiny muted", style: { marginLeft: "auto" } }, penSeen() ? "Con el dedo desplazas" : "Escribe con el lápiz, el dedo o el ratón")].filter(Boolean));
  };
  paintBar();
  const onClip = () => { if (!box.isConnected) { document.removeEventListener("hub-inkclip", onClip); return; } paintBar(); };
  document.addEventListener("hub-inkclip", onClip);
  // el cuaderno (notes.js) suelta aquí la selección del lazo o la manda con «A la hoja»
  cv.__inkDrop = (c, x, y, grab) => { const r = cv.getBoundingClientRect(); addClip(c, (x - r.left) / W, (y - r.top) / W, grab); };
  cv.__inkAdd = c => { const b = bottom(); if (addClip(c, .04, b ? b + 24 / W : .04)) wrap.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  cv.__inkScale = b => clipScale(b, 1000) * W; // píxeles de la hoja por unidad de página del cuaderno
  cv.__inkHover = on => wrap.classList.toggle("drop", !!on);
  // debajo de la hoja, a todo su ancho: un botón fino con un "+" para alargarla
  const more = h("button", { type: "button", class: "ipad-more", title: "Más espacio", "aria-label": "Más espacio", onclick: () => { store.h += 220; size(); } }, icon("plus"));
  const box = h("div", { class: "stack ipad-box", style: { gap: "8px" } }, bar, wrap, more);
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (Math.round(wrap.clientWidth) !== W) size(); }) : null;
  if (ro) ro.observe(wrap); requestAnimationFrame(size);
  const mq = window.matchMedia && matchMedia("(prefers-color-scheme: dark)"); if (mq && mq.addEventListener) mq.addEventListener("change", () => box.isConnected && draw());
  return {
    el: box,
    // tinta suficiente para corregir: unos cuantos trazos, no un punto suelto
    empty: () => store.strokes.reduce((a, st) => a + st.p.length / 3, 0) + store.tx.reduce((a, t) => a + 4 * String(t.v).trim().length, 0) < 40,
    // la imagen que se manda: tinta negra sobre blanco, recortada a lo escrito, como mucho 1400 px de ancho
    image() {
      let x0 = 1, y0 = 1e9, x1 = 0, y1 = 0;
      store.strokes.forEach(st => { for (let i = 0; i < st.p.length; i += 3) { x0 = Math.min(x0, st.p[i]); x1 = Math.max(x1, st.p[i]); y0 = Math.min(y0, st.p[i + 1]); y1 = Math.max(y1, st.p[i + 1]); } });
      store.tx.forEach(t => { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x + t.w); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y + txH(t)); });
      const m = .03; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(1, x1 + m); y1 = y1 + m;
      const S = 1400, sc = Math.min(S, S / Math.max(.2, x1 - x0)), w = Math.round((x1 - x0) * sc), hh = Math.round(Math.min(4000, (y1 - y0) * sc));
      const c = document.createElement("canvas"); c.width = Math.max(200, w); c.height = Math.max(120, hh);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.translate(-x0 * sc, -y0 * sc);
      store.strokes.forEach(st => line(x, Object.assign({}, st, { w: st.w * 1.15 }), sc, "#111"));
      store.tx.forEach(t => text(x, t, sc, "#111"));
      return { data: c.toDataURL("image/jpeg", .86).split(",")[1], type: "image/jpeg" };
    }
  };
}
/* ---------- foto del cuaderno de papel ----------
   scanPhoto: la foto se prepara aquí, sin servidor: orientación (la del móvil, más los giros que pida la persona),
   lado largo de 1600 px como mucho, escala de grises y el fondo del papel blanqueado (sombras y luz desigual fuera,
   tinta y lápiz más oscuros). Así se lee mejor y pesa ~150 KB en vez de 3-5 MB.
   El fondo se estima con una copia pequeña (1/24) aclarada con un máximo local, para que la tinta no cuente. */
async function scanPhoto(file, rot) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
    const r = ((rot % 4) + 4) % 4, W = r % 2 ? hh : w, H = r % 2 ? w : hh;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2); x.rotate(r * Math.PI / 2); x.imageSmoothingQuality = "high"; x.drawImage(img, -w / 2, -hh / 2, w, hh); x.setTransform(1, 0, 0, 1, 0, 0);
    const im = x.getImageData(0, 0, W, H), d = im.data, n = W * H;
    const g = new Uint8ClampedArray(n); let sum = 0;
    for (let i = 0, j = 0; i < n; i++, j += 4) { const v = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; g[i] = v; sum += v; }
    const flat = sum / n < 95; // foto muy oscura o pantalla en modo oscuro: solo gris, sin blanquear
    if (!flat) {
      for (let i = 0, j = 0; i < n; i++, j += 4) d[j] = d[j + 1] = d[j + 2] = g[i];
      x.putImageData(im, 0, 0);
      const sw = Math.max(2, Math.ceil(W / 24)), sh = Math.max(2, Math.ceil(H / 24));
      const s = document.createElement("canvas"); s.width = sw; s.height = sh;
      const sx = s.getContext("2d", { willReadFrequently: true }); sx.imageSmoothingQuality = "high"; sx.drawImage(c, 0, 0, sw, sh);
      const sd = sx.getImageData(0, 0, sw, sh), sp = sd.data, mx = new Uint8ClampedArray(sw * sh);
      for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) {
        let m = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = xx + dx, Y = yy + dy; if (X >= 0 && Y >= 0 && X < sw && Y < sh) m = Math.max(m, sp[(Y * sw + X) * 4]); }
        mx[yy * sw + xx] = m;
      }
      for (let i = 0; i < sw * sh; i++) sp[i * 4] = sp[i * 4 + 1] = sp[i * 4 + 2] = mx[i];
      sx.putImageData(sd, 0, 0);
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, W, H);
      const bg = x.getImageData(0, 0, W, H).data;
      // tinta/papel: papel ≈ 1, lápiz ≈ .75, bolígrafo ≈ .3-.5 → se estira y se oscurece un poco (potencia 1.6)
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const t = Math.min(1, Math.max(0, (g[i] / Math.max(24, bg[j]) - .3) / .65));
        d[j] = d[j + 1] = d[j + 2] = Math.round(255 * Math.pow(t, 1.6)); d[j + 3] = 255;
      }
    } else for (let i = 0, j = 0; i < n; i++, j += 4) d[j] = d[j + 1] = d[j + 2] = g[i];
    x.putImageData(im, 0, 0);
    const url2 = c.toDataURL("image/jpeg", .76);
    return { data: url2.split(",")[1], type: "image/jpeg", url: url2 };
  } finally { URL.revokeObjectURL(url); }
}
const PHOTO_MAX = 3;
function photoPad(store) {
  store.items = store.items || [];
  const desk = deviceKind() === "desk";
  const pick = (cam) => {
    const inp = h("input", { type: "file", accept: "image/*", capture: cam ? "environment" : null, multiple: cam ? null : true, style: { display: "none" } });
    inp.addEventListener("change", () => { add([...inp.files]); inp.remove(); });
    document.body.append(inp); inp.click();
  };
  const msg = h("p", { class: "small", role: "status", "aria-live": "polite", style: { color: "var(--red)", margin: 0 } });
  const grid = h("div", { class: "ph-grid" });
  const btns = h("div", { class: "row", style: { gap: "8px" } });
  async function prep(it) {
    it.busy = true; paint();
    try { Object.assign(it, await scanPhoto(it.file, it.rot)); it.bad = false; }
    catch (e) { it.bad = true; }
    it.busy = false;
    if (it.bad) { store.items = store.items.filter(o => o !== it); msg.textContent = "No se pudo abrir esa imagen. Prueba con una foto en JPG o PNG."; }
    paint();
  }
  function add(files) {
    msg.textContent = "";
    const room = PHOTO_MAX - store.items.length;
    files = files.filter(f => /^image\//.test(f.type || "image/"));
    if (files.length > room) msg.textContent = "Como mucho 3 páginas por respuesta.";
    files.slice(0, Math.max(0, room)).forEach(f => { const it = { file: f, rot: 0 }; store.items.push(it); prep(it); });
  }
  function paint() {
    grid.innerHTML = ""; btns.innerHTML = "";
    store.items.forEach((it, i) => grid.append(h("figure", { class: "ph-item" + (it.busy ? " busy" : "") },
      it.url ? h("img", { src: it.url, alt: "Página " + (i + 1) + " de tu solución" }) : h("div", { class: "ph-wait tiny muted" }, "Preparando…"),
      h("figcaption", { class: "row" }, h("span", { class: "tiny muted" }, "Pág. " + (i + 1)),
        h("button", { type: "button", class: "btn sm ghost", title: "Girar", "aria-label": "Girar", disabled: it.busy, onclick: () => { it.rot = (it.rot + 1) % 4; prep(it); } }, icon("rotate")),
        h("button", { type: "button", class: "btn sm ghost", title: "Quitar", "aria-label": "Quitar", onclick: () => { store.items.splice(store.items.indexOf(it), 1); msg.textContent = ""; paint(); } }, icon("x"))))));
    const full = store.items.length >= PHOTO_MAX;
    if (!desk) btns.append(h("button", { type: "button", class: "btn sm" + (store.items.length ? " ghost" : " pri"), disabled: full, onclick: () => pick(true) }, icon("camera"), store.items.length ? "Otra página" : "Hacer foto"));
    btns.append(h("button", { type: "button", class: "btn sm" + (desk && !store.items.length ? " pri" : " ghost"), disabled: full, onclick: () => pick(false) }, icon("upload"), desk ? "Subir foto" : "Desde la galería"));
  }
  paint();
  const box = h("div", { class: "stack ph-box", style: { gap: "10px" } },
    h("p", { class: "small muted", style: { margin: 0 } }, desk ? "Resuelve en tu cuaderno y sube una foto: con buena luz, de frente y con la hoja entera. Hasta 3 páginas; también puedes arrastrarlas aquí." : "Resuelve en tu cuaderno y hazle una foto: con buena luz, de frente y con la hoja entera. Hasta 3 páginas."),
    btns, grid, msg);
  box.addEventListener("dragover", e => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); box.classList.add("drop"); } });
  box.addEventListener("dragleave", () => box.classList.remove("drop"));
  box.addEventListener("drop", e => { e.preventDefault(); box.classList.remove("drop"); add([...(e.dataTransfer.files || [])]); });
  return {
    el: box,
    count: () => store.items.filter(it => it.data).length,
    busy: () => store.items.some(it => it.busy),
    images: () => store.items.filter(it => it.data).map(it => ({ data: it.data, type: it.type })),
  };
}
const PHOTO_NOTE = n => "\nLA RESPUESTA DEL ALUMNO ESTÁ EN " + (n > 1 ? "LAS " + n + " FOTOS ADJUNTAS (páginas en orden)" : "LA FOTO ADJUNTA") + " de su cuaderno de papel. Corrige solo lo que responde a este enunciado: ignora otros ejercicios, el enunciado copiado y lo tachado. Si una palabra o símbolo no se entiende, interprétalo por el contexto y no lo penalices salvo que cambie el sentido. Si la foto no se puede leer (borrosa, cortada, muy oscura) o no contiene una respuesta a este enunciado, devuelve solo {\"ilegible\": true}. Si se lee, añade al JSON el campo \"transcripcion\": lo que has leído, tal cual (fórmulas con a_n y x^2).";
/* el bloque de respuesta de una pregunta o ejercicio: el selector y lo que toque (texto, hoja o fotos).
   makeText() crea el cuadro de texto (o el editor de código). check() devuelve el error que impide corregir, o null;
   lo de texto lo comprueba quien llama (typed = true). */
function answerInput(kind, store, makeText, inkH) {
  const mode = ansMode(kind);
  const el = h("div", { class: "stack", style: { gap: "10px" } }, modeSwitch(mode, () => render(), kind));
  let pad = null, ph = null;
  if (mode === "ink") { pad = inkPad(store.ink || (store.ink = {}), { h: inkH }); el.append(pad.el); }
  else if (mode === "photo") { ph = photoPad(store.photo || (store.photo = {})); el.append(ph.el); }
  else el.append(makeText());
  return {
    el, mode, typed: !pad && !ph,
    check: () => pad ? (pad.empty() ? "Escribe tu respuesta en la hoja antes de corregir." : null)
      : ph ? (ph.busy() ? "Espera a que se prepare la foto." : !ph.count() ? "Añade una foto de tu solución antes de corregir." : null) : null,
    images: () => pad ? [pad.image()] : ph ? ph.images() : null,
    note: () => pad ? INK_NOTE : ph ? PHOTO_NOTE(ph.count()) : "",
    // la hoja es tinta negra sobre blanco: con la resolución media de Gemini se lee igual y gasta la mitad
    media: pad ? "medium" : null,
  };
}
const PHOTO_BAD = "No se lee bien la foto. Repítela con buena luz, de frente y con la hoja entera.";
const INK_NOTE = "\nLA RESPUESTA DEL ALUMNO ESTÁ ESCRITA A MANO en la imagen adjunta (es su hoja de examen). Léela con cuidado: si una palabra o símbolo no se entiende, interprétalo por el contexto y no lo penalices salvo que cambie el sentido. Los tachones son texto descartado. Añade al JSON el campo \"transcripcion\": lo que has leído, tal cual (fórmulas con a_n y x^2).";
function writtenCard(x, onDone) {
  const { key, w, sid } = x;
  const st = sess.written[key] || (sess.written[key] = { text: (S.written[key] || {}).text || "", busy: false, res: null, err: null, model: false });
  const prev = S.written[key];
  const card = h("section", { class: "glass card stack", style: { "--c": SUBJ_META[sid].color } },
    h("div", { class: "spread" }, h("span", { class: "tiny muted" }, ((temaOf(sid, w.tema) || {}).titulo || "")), prev ? h("span", { class: "pill " + (prev.best >= 7 ? "ok" : "warn") }, "Mejor nota: " + prev.best) : null),
    h("div", { class: "q", html: w.q }));
  const ans = answerInput("w", st, () => {
    const ta = h("textarea", { rows: 6, placeholder: "Escribe tu respuesta como en el examen…", "aria-label": "Tu respuesta" }); ta.value = st.text;
    ta.addEventListener("input", () => { st.text = ta.value; });
    return ta;
  }, 300);
  card.append(ans.el);
  const finish = nota => {
    tickTime(); const had = S.written[key];
    S.written[key] = { best: Math.max(nota, (had && had.best) || 0), last: nota, text: st.text, at: Date.now(), xp: (had && had.xp) || nota >= 7 };
    markSubject(sid); if (nota >= 6) questEvent("written");
    if (nota >= 7 && !(had && had.xp)) addXP(40, "Respuesta escrita con " + nota); else addXP(5);
    persist(["core", sid]); checkAchievements(); if (onDone) onDone(nota);
  };
  const row = h("div", { class: "row" });
  if (CAP.sample) row.append(h("button", { class: "btn claude", disabled: st.busy, onclick: async () => {
    const why = ans.typed ? (st.text.trim().length < 25 ? "Escribe al menos un par de frases antes de corregir." : null) : ans.check();
    if (why) { st.err = why; render(); return; }
    const imgs = ans.images(), img = imgs && imgs.length;
    st.busy = true; st.err = null; render();
    try {
      const r = await askJSON(`Eres profesor de "${SUBJ[sid].nombre}"${courseCtx()} corrigiendo una pregunta de desarrollo de examen. ${strictTxt()}\nPREGUNTA: ${strip(w.q)}\nRESPUESTA MODELO: ${strip(w.modelo)}\nCRITERIOS: ${(w.criterios || []).map(strip).join(" | ")}\n${img ? ans.note() : `RESPUESTA DEL ALUMNO:\n"""${st.text}"""`}\nDevuelve SOLO JSON (los textos, en texto plano: sin Markdown ni LaTeX; subíndices como a_n y potencias como x^2): {"nota": número 0-10 con un decimal, "resumen": una frase, "bien": [lo que está bien], "falta": [ideas que faltan], "errores": [afirmaciones incorrectas o imprecisas y por qué], "consejo": cómo subir nota en una frase, "mejorada": la respuesta del alumno reescrita para sacar un 10, breve}. Todo en español.`, "default", img ? imgs : null, { media: ans.media });
      if (img && r && r.ilegible) { st.err = PHOTO_BAD; st.busy = false; render(); return; }
      if (img && typeof r.transcripcion === "string" && r.transcripcion.trim()) st.text = r.transcripcion.trim();
      st.res = r; finish(clamp(+r.nota || 0, 0, 10));
    } catch (e) { st.err = claudeErr(e); st.model = true; }
    st.busy = false; render();
  } }, icon("spark"), st.busy ? "Corrigiendo…" : "Corregir con " + aiName()));
  row.append(h("button", { class: "btn ghost", onclick: () => { st.model = !st.model; render(); } }, st.model ? "Ocultar modelo" : "Ver respuesta modelo"));
  card.append(row);
  if (st.err) card.append(h("p", { class: "small", style: { color: "var(--red)" } }, st.err));
  if (st.res) card.append(gradeCard(st.res, sid));
  if (st.model) {
    card.append(h("div", { class: "exp" }, h("b", null, "Respuesta modelo: "), h("span", { html: w.modelo }), w.criterios ? h("ul", { style: { margin: "8px 0 0", paddingLeft: "20px" } }, w.criterios.map(c => h("li", { html: c }))) : null, h("div", { class: "src", style: { marginTop: "6px" } }, w.src || "")));
    if (!st.res) card.append(h("div", { class: "row small" }, "Autoevalúate:", [3, 5, 7, 9, 10].map(n => h("button", { class: "btn sm", onclick: () => { finish(n); st.res = { nota: n, resumen: "Autoevaluación" }; render(); } }, String(n)))));
  }
  if (st.res && CAP.sample) card.append(followUp("w:" + key, () => `Pregunta: ${strip(w.q)}\nModelo: ${strip(w.modelo)}\nRespuesta del alumno: ${st.text}\nCorrección: ${JSON.stringify(st.res)}`, sid));
  return card;
}
function gradeCard(r, sid) {
  const nota = +r.nota || 0;
  const g = h("div", { class: "glass card grade stack", style: { "--c": nota >= 5 ? "var(--green)" : "var(--red)" } },
    h("div", { class: "row", style: { gap: "14px" } }, h("span", { class: "score" }, nota.toFixed(1)), h("span", { class: "muted" }, "/ 10"), r.compila != null ? h("span", { class: "pill " + (r.compila ? "ok" : "bad") }, r.compila ? "Compila / ejecuta" : "No compila") : null, h("span", { style: { flex: "1 1 200px" }, html: mdBlocks(r.resumen) })));
  const list = (t, arr, col) => Array.isArray(arr) && arr.length ? h("div", null, h("b", { class: "small", style: { color: col } }, t), h("ul", null, arr.map(x => h("li", { html: mdBlocks(typeof x === "string" ? x : (x.tipo ? x.tipo + ": " : "") + (x.linea ? "(línea " + x.linea + ") " : "") + (x.detalle || JSON.stringify(x))) })))) : null;
  g.append(...[list("Bien", r.bien, "var(--green)"), list("Falta", r.falta, "var(--amber)"), list("Errores", r.errores, "var(--red)"), list("Cómo mejorarlo", r.mejoras, "var(--blue)")].filter(Boolean)); // append(null) escribiría «null»
  if (Array.isArray(r.desglose) && r.desglose.length) g.append(h("div", { class: "scroll" }, h("table", { class: "t" }, h("tr", null, h("th", null, "Criterio"), h("th", { class: "n" }, "Puntos"), h("th", null, "Comentario")), r.desglose.map(d => h("tr", null, h("td", null, String(d.criterio || "")), h("td", { class: "n" }, String(d.puntos ?? "")), h("td", { html: mdBlocks(d.comentario) }))))));
  if (r.consejo) g.append(h("div", { class: "hint" }, h("b", null, "Consejo: "), h("span", { html: mdBlocks(r.consejo) })));
  if (r.mejorada) g.append(h("details", null, h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "Ver tu respuesta mejorada"), h("p", { class: "claudeout", style: { marginTop: "8px" }, html: mdBlocks(r.mejorada) })));
  if (r.codigoCorregido) g.append(h("details", null, h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "Ver tu código corregido"), h("pre", { class: "codeblock", style: { marginTop: "8px" } }, String(r.codigoCorregido))));
  if (r.resumen !== "Autoevaluación") { const rb = aiReportBtn(() => aiFlat(r), { donde: "corrección", asignatura: SUBJ[sid] ? SUBJ[sid].nombre : sid }); if (rb) g.append(h("div", null, rb)); }
  return g;
}
const chats = {};
function followUp(id, ctx, sid) {
  const c = chats[id] || (chats[id] = []);
  const box = h("div", { class: "stack inset", style: { padding: "14px" } }, h("b", { class: "small" }, "Pregúntale a " + aiName() + " sobre tu corrección"));
  const rep = t => aiReportBtn(() => t, { donde: "pregunta sobre la corrección", asignatura: SUBJ[sid].nombre });
  const list = h("div", { class: "chat" }); c.forEach(m => { list.append(m.r === "cl" ? h("div", { class: "msg cl", html: mdBlocks(m.t) }) : h("div", { class: "msg " + m.r }, m.t)); if (m.r === "cl" && m.done) { const rb = rep(m.t); if (rb) list.append(h("div", { class: "msg-rep" }, rb)); } });
  const inp = h("input", { type: "text", placeholder: "¿Por qué me quitas puntos aquí? ¿Cómo lo haría más eficiente?…", "aria-label": "Pregunta a " + aiName(), style: { flex: 1 } });
  const send = async () => {
    const qv = inp.value.trim(); if (!qv) return; c.push({ r: "me", t: qv }); inp.value = "";
    const out = { r: "cl", t: "…" }; c.push(out); const node = h("div", { class: "msg cl" }, "…"); list.append(h("div", { class: "msg me" }, qv), node);
    try {
      const msgs = [{ role: "user", content: `Eres tutor de ${SUBJ[sid].nombre}${courseCtx()}. Responde en español, conciso (≤150 palabras), centrado en ayudar al alumno a mejorar.${PLAIN_TXT} Contexto:\n${ctx()}` }, { role: "assistant", content: "Entendido. ¿Qué quieres saber?" }];
      c.slice(0, -1).forEach(m => msgs.push({ role: m.r === "me" ? "user" : "assistant", content: m.t }));
      await CAP.sample(msgs, { cache: false, onText: ({ text }) => { node.innerHTML = aiHTML(text); out.t = text; } });
      out.done = true; const rb = rep(out.t); if (rb) node.after(h("div", { class: "msg-rep" }, rb));
    } catch (e) { node.textContent = claudeErr(e); out.t = node.textContent; }
  };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") send(); });
  box.append(list, h("div", { class: "row" }, inp, h("button", { class: "btn sm", onclick: send }, "Enviar")));
  return box;
}

/* ---------- Ejercicios ---------- */
const XP_EX = { 1: 30, 2: 50, 3: 90, 4: 140 };
function tabEx(p, sid) {
  const st = sess.code[sid] || (sess.code[sid] = { sel: null });
  if (st.sel) { const ex = SUBJ[sid].ejercicios.find(e => e.id === st.sel); if (ex) { p.append(exWorkspace(sid, ex, () => { st.sel = null; render(); })); return; } }
  const f = view.exFilter || (view.exFilter = {});
  const temaSel = h("select", { "aria-label": "Tema" }, h("option", { value: "" }, "Todos los temas"), SUBJ[sid].temas.filter(t => exOf(sid, t.id).length).map(t => h("option", { value: t.id, selected: f.tema === t.id }, t.titulo)));
  const lvlSel = h("select", { "aria-label": "Nivel" }, h("option", { value: "" }, "Todos los niveles"), [1, 2, 3, 4].map(n => h("option", { value: n, selected: +f.lvl === n }, "Nivel " + n)));
  const estSel = h("select", { "aria-label": "Estado" }, [["", "Todos"], ["pend", "Pendientes"], ["ok", "Resueltos"]].map(([v2, l]) => h("option", { value: v2, selected: f.est === v2 }, l)));
  [temaSel, lvlSel, estSel].forEach(s => s.addEventListener("change", () => { view.exFilter = { tema: temaSel.value, lvl: lvlSel.value, est: estSel.value }; render(); }));
  p.append(h("p", { class: "muted" }, "N1 calentamiento · N2 nivel prácticas · N3 nivel examen · N4 por encima. Escribe tu solución y pide a " + aiName() + " que la corrija. Cada pista resta un 25 % de la XP; ver la solución antes de resolverlo la deja a 0."), h("div", { class: "row" }, temaSel, lvlSel, estSel));
  const list = exOf(sid, f.tema || null).filter(e => (!f.lvl || e.lvl === +f.lvl) && (!f.est || (f.est === "ok") === !!(S.ex[exKey(sid, e)] || {}).solved));
  const g = h("div", { class: "grid" });
  list.forEach(e => {
    const r = S.ex[exKey(sid, e)] || {};
    g.append(h("button", { class: "glass card stack", style: { textAlign: "left", cursor: "pointer", gap: "8px" }, onclick: () => { st.sel = e.id; render(); window.scrollTo({ top: 0 }); } },
      h("div", { class: "spread" }, h("span", { class: "pill", style: { color: ["", "var(--green)", "var(--blue)", "var(--amber)", "var(--red)"][e.lvl] } }, "N" + e.lvl + " · " + labelTipo(e)), r.solved ? h("span", { class: "pill ok" }, icon("check", "width:14px;height:14px"), r.best != null ? r.best.toFixed(1) : "Hecho") : r.draft ? h("span", { class: "pill warn" }, "Borrador") : h("span", { class: "tiny muted" }, "+" + XP_EX[e.lvl] + " XP")),
      h("b", null, e.titulo), h("span", { class: "tiny muted" }, (temaOf(sid, e.tema) || {}).titulo || "")));
  });
  if (!list.length) g.append(h("div", { class: "glass card empty muted" }, "Ningún ejercicio con esos filtros."));
  p.append(g);
}
const labelTipo = e => ({ codigo: { java: "Java", c: "C", bash: "Bash", sql: "SQL", texto: "Código" }[e.lenguaje] || "Código", sql: "SQL", diseno: "Diseño", problema: "Problema" })[e.tipo] || e.tipo;
const isCode = e => e.tipo === "codigo" || e.tipo === "sql" || ["java", "c", "bash", "sql"].includes(e.lenguaje);
function exWorkspace(sid, ex, back, simHook) {
  const key = exKey(sid, ex);
  const r = S.ex[key] || (S.ex[key] = { hints: 0, draft: "", solved: false, saw: false });
  const cs = sess.code[key] || (sess.code[key] = { busy: false, res: null, err: null, confirm: false, show: false });
  const box = h("div", { class: "stack" });
  if (back) box.append(h("div", null, h("button", { class: "btn ghost sm", onclick: back }, "← Todos los ejercicios")));
  const xpNow = r.saw && !r.solved ? 0 : Math.round(XP_EX[ex.lvl] * Math.max(0, 1 - .25 * r.hints));
  box.append(h("section", { class: "glass card stack", style: { "--c": SUBJ_META[sid].color } },
    h("div", { class: "spread" }, h("div", { class: "row" }, h("span", { class: "pill" }, "N" + ex.lvl + " · " + labelTipo(ex)), h("h2", null, ex.titulo)), h("span", { class: "pill gold" }, r.solved ? "Resuelto" : "Vale " + xpNow + " XP")),
    h("div", { class: "statement", html: ex.enunciado }), h("div", { class: "src" }, ex.src || "")));
  let getVal = () => r.draft || "";
  const ans = answerInput(isCode(ex) ? "code" : "ex", cs, () => {
    if (isCode(ex)) { const ed = codeEditor(r.draft || ex.starter || "", ex.lenguaje, v => { r.draft = v; draftSave(sid); }); getVal = ed.get; return ed.el; }
    const ta = h("textarea", { rows: 12, placeholder: ex.tipo === "diseno" ? "Entidades, atributos (clave subrayada con _), relaciones con cardinalidades, y paso a tablas…" : "Desarrolla tu solución paso a paso…", "aria-label": "Tu solución", style: { fontFamily: ex.tipo === "problema" ? "var(--mono)" : null, fontSize: "15px" } }); ta.value = r.draft || ex.starter || ""; ta.addEventListener("input", () => { r.draft = ta.value; draftSave(sid); }); getVal = () => ta.value; return ta;
  }, 420);
  box.append(ans.el);
  const solve = nota => {
    tickTime(); r.best = Math.max(nota, r.best || 0); r.lastAt = Date.now(); markSubject(sid);
    if (nota >= 5 && !r.solved) { r.solved = true; questEvent("ex"); const gain = r.saw ? 0 : Math.round(XP_EX[ex.lvl] * Math.max(0, 1 - .25 * r.hints)); if (gain) addXP(gain, "Ejercicio N" + ex.lvl + " resuelto"); else toast("Resuelto (sin XP: habías visto la solución)"); confetti(); }
    else addXP(5);
    persist(["core", sid]); checkAchievements(); if (simHook) simHook(nota);
  };
  const actions = h("div", { class: "row" });
  if (CAP.sample) actions.append(h("button", { class: "btn claude", disabled: cs.busy, onclick: async () => {
    const val = ans.typed ? getVal() : ""; if (ans.typed) r.draft = val;
    const why = ans.typed ? (val.trim().length < 15 || val.trim() === (ex.starter || "").trim() ? "Escribe tu solución antes de corregir." : null) : ans.check();
    if (why) { cs.err = why; render(); return; }
    const imgs = ans.images(), img = imgs && imgs.length;
    cs.busy = true; cs.err = null; render();
    try {
      const res = await askJSON(`Eres profesor de "${SUBJ[sid].nombre}"${courseCtx()} corrigiendo un ejercicio de examen. ${strictTxt()}\nENUNCIADO: ${strip(ex.enunciado)}\nCRITERIOS DE CORRECCIÓN: ${(ex.criterios || []).map(strip).join(" | ")}\nSOLUCIÓN DE REFERENCIA (no es la única válida; acepta soluciones alternativas correctas):\n${ex.solucion}\nPISTAS USADAS: ${r.hints}\n${img ? ans.note() : `RESPUESTA DEL ALUMNO (${ex.lenguaje}):\n"""${val}"""`}\nAnaliza si es correcta (si es código, ejecútalo mentalmente con casos de prueba, revisa sintaxis, casos límite y estilo; si es diseño/problema, revisa cada paso). Devuelve SOLO JSON en español (los textos, en texto plano: sin Markdown ni LaTeX; subíndices como a_n y potencias como x^2): {"nota": 0-10 con un decimal, "resumen": una frase, ${isCode(ex) ? '"compila": true/false, ' : ""}"bien": [aciertos], "errores": [{"tipo": "sintaxis|lógica|concepto|estilo|incompleto", "linea": número o null, "detalle": explicación concreta}], "mejoras": [cómo mejorarlo, concreto], "desglose": [{"criterio": "...", "puntos": "x/y", "comentario": "..."}], "consejo": siguiente paso para aprender${isCode(ex) ? ', "codigoCorregido": tu misma solución con los errores corregidos (mínimos cambios)' : ', "mejorada": tu solución corregida y completa'}}.`, ex.lvl >= 3 ? "complex" : "default", img ? imgs : null, { media: ans.media });
      if (img && res && res.ilegible) { cs.err = PHOTO_BAD; cs.busy = false; render(); return; }
      if (img && typeof res.transcripcion === "string" && res.transcripcion.trim()) { r.draft = res.transcripcion.trim(); draftSave(sid); }
      cs.res = res; solve(clamp(+res.nota || 0, 0, 10));
    } catch (e) { cs.err = claudeErr(e); }
    cs.busy = false; render();
  } }, icon("spark"), cs.busy ? "Corrigiendo…" : "Corregir con " + aiName()));
  actions.append(h("button", { class: "btn", disabled: r.hints >= (ex.pistas || []).length, onclick: () => { r.draft = getVal(); r.hints++; persist([sid]); render(); } }, "Pista " + Math.min(r.hints + 1, (ex.pistas || []).length) + "/" + (ex.pistas || []).length + " (−25 %)"));
  actions.append(h("button", { class: "btn ghost", onclick: () => { r.draft = getVal(); if (r.saw || r.solved) cs.show = !cs.show; else cs.confirm = true; render(); } }, cs.show ? "Ocultar solución" : "Ver solución"));
  box.append(actions);
  if (cs.err) box.append(h("p", { class: "small", style: { color: "var(--red)" } }, cs.err));
  (ex.pistas || []).slice(0, r.hints).forEach((pi, k) => box.append(h("div", { class: "hint" }, h("b", null, "Pista " + (k + 1) + ": "), h("span", { html: esc(pi).replace(/&lt;(\/?)(code|b)&gt;/g, "<$1$2>") }))));
  if (cs.confirm && !r.saw && !r.solved) box.append(h("div", { class: "glass card row" }, h("span", { style: { flex: "1 1 240px" } }, "Si la ves antes de resolverlo, este ejercicio ya no dará XP. ¿Seguro?"), h("button", { class: "btn", onclick: () => { r.saw = true; cs.confirm = false; cs.show = true; persist([sid]); render(); } }, "Verla igualmente"), h("button", { class: "btn pri", onclick: () => { cs.confirm = false; render(); } }, "Sigo intentándolo")));
  if (cs.show) box.append(h("section", { class: "glass card stack" }, h("h3", null, "Solución de referencia"), h("pre", { class: "codeblock" }, ex.solucion), ex.criterios ? h("div", null, h("b", { class: "small" }, "Criterios"), h("ul", null, ex.criterios.map(c => h("li", { class: "small", html: c })))) : null));
  if (!CAP.sample && (!r.solved || simHook) && (r.saw || cs.show)) box.append(h("div", { class: "row small" }, "¿Tu solución coincide en lo esencial?", [4, 6, 8, 10].map(n => h("button", { class: "btn sm", onclick: () => { solve(n); render(); } }, "Me pongo un " + n))));
  if (cs.res) { box.append(gradeCard(cs.res, sid)); if (CAP.sample) box.append(followUp("e:" + key, () => `Enunciado: ${strip(ex.enunciado)}\nSolución de referencia: ${ex.solucion}\nRespuesta del alumno: ${r.draft}\nCorrección: ${JSON.stringify(cs.res)}`, sid)); }
  return box;
}
let draftT = null; function draftSave(sid) { clearTimeout(draftT); draftT = setTimeout(() => persist([sid]), 1500); }

/* ---------- editor con resaltado ---------- */
const KW = {
  java: "abstract boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws try void while true false var String List ArrayList Map HashMap Set HashSet Scanner Override",
  c: "auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while NULL include define pid_t size_t ssize_t FILE",
  bash: "if then else elif fi for while do done case esac in function return exit echo read local export shift test let until",
  sql: "select from where and or not in exists group by having order asc desc join inner left right outer full on as distinct union intersect minus all any some null is like between create table primary key foreign references insert into values update set delete drop alter add constraint check unique default count sum avg min max varchar number char date integer",
  texto: "function end if else elseif for while return plot figure subplot zeros ones length size abs exp sin cos pi linspace fft ifft disp",
};
const KW_SET = {};
function kwSet(lang) { return KW_SET[lang] || (KW_SET[lang] = new Set((KW[lang] || KW.texto).split(" "))); }
function highlight(code, lang) {
  const kws = kwSet(lang); const ci = lang === "sql";
  const re = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|--[^\n]*|#[^\n]*|%[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index)); last = re.lastIndex;
    if (m[1]) { const c = m[1]; const isCom = c.startsWith("/*") || c.startsWith("//") || (c.startsWith("--") && lang === "sql") || (c.startsWith("#") && (lang === "bash" || lang === "texto")) || (c.startsWith("%") && lang === "texto"); out += isCom ? '<span class="tk-c">' + esc(c) + "</span>" : esc(c); if (!isCom) { re.lastIndex = m.index + 1; last = m.index + 1; out = out.slice(0, out.length - esc(c).length) + esc(c[0]); } }
    else if (m[2]) out += '<span class="tk-s">' + esc(m[2]) + "</span>";
    else if (m[3]) out += '<span class="tk-n">' + m[3] + "</span>";
    else { const w = m[4]; const k = ci ? w.toLowerCase() : w; out += kws.has(k) ? '<span class="tk-k">' + esc(w) + "</span>" : /^[A-Z]/.test(w) && lang === "java" ? '<span class="tk-t">' + w + "</span>" : code[re.lastIndex] === "(" ? '<span class="tk-f">' + w + "</span>" : w; }
  }
  return out + esc(code.slice(last)) + "\n";
}
function codeEditor(initial, lang, onChange) {
  const gut = h("div", { class: "gut", "aria-hidden": "true" });
  const pre = h("pre", { "aria-hidden": "true" });
  const ta = h("textarea", { spellcheck: "false", autocomplete: "off", autocapitalize: "off", "aria-label": "Editor de código (" + lang + ")" });
  ta.value = initial;
  let lastLines = 0;
  const sync = () => {
    pre.innerHTML = highlight(ta.value, lang);
    let n = 1; for (let i = 0; i < ta.value.length; i++) if (ta.value.charCodeAt(i) === 10) n++;
    if (n !== lastLines) { lastLines = n; let g = "1"; for (let i = 2; i <= n; i++) g += "\n" + i; gut.textContent = g; }
    pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; gut.scrollTop = ta.scrollTop;
  };
  ta.addEventListener("input", () => { sync(); onChange(ta.value); });
  ta.addEventListener("scroll", () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; gut.scrollTop = ta.scrollTop; });
  ta.addEventListener("keydown", e => {
    const s = ta.selectionStart, en = ta.selectionEnd;
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); ta.setRangeText("    ", s, en, "end"); ta.dispatchEvent(new Event("input")); }
    else if (e.key === "Enter") { const line = ta.value.slice(0, s).split("\n").pop(); const ind = (line.match(/^\s*/) || [""])[0] + (/[{(]\s*$/.test(line) || /\b(then|do)\s*$/.test(line) ? "    " : ""); e.preventDefault(); ta.setRangeText("\n" + ind, s, en, "end"); ta.dispatchEvent(new Event("input")); }
    else if (e.key === "}" && /^\s{4,}$/.test(ta.value.slice(ta.value.lastIndexOf("\n", s - 1) + 1, s))) { e.preventDefault(); const ls = ta.value.lastIndexOf("\n", s - 1) + 1; ta.setRangeText(ta.value.slice(ls, s).slice(4) + "}", ls, s, "end"); ta.dispatchEvent(new Event("input")); }
  });
  sync();
  const lines = Math.max(14, initial.split("\n").length + 4);
  const area = h("div", { class: "area", style: { height: Math.min(640, lines * 20.8 + 28) + "px" } }, pre, ta);
  return { el: h("div", { class: "editor" }, gut, area), get: () => ta.value };
}

/* ---------- Simulacro ---------- */
function simParts(sid) { const M = SUBJ_META[sid]; return { W: M.w, min: M.min || {}, nEx: M.nEx || 1 }; }
/* Partes del examen con peso pero sin material (p. ej. un banco creado sin IA no tiene ejercicios). Antes el
   simulacro las omitía y dividía por el peso de las presentes: con 50 % test y 50 % ejercicios sin ejercicios,
   acertar el test daba un 10; con 100 % ejercicios y ninguno, la nota era NaN, se guardaba como null y el
   historial dejaba de abrirse. Ahora un simulacro al que le falta una parte es una práctica parcial sin nota oficial. */
const simExLab = sid => SUBJ_META[sid].exTipo === "problema" ? "problemas" : "ejercicios";
function simGaps(sid, have) {
  const W = simParts(sid).W || {}, out = [];
  if (W.t > 0 && !have.t) out.push(["test", W.t]);
  if (W.w > 0 && !have.w) out.push(["desarrollo", W.w]);
  if (W.e > 0 && !have.e) out.push([simExLab(sid), W.e]);
  return out;
}
const simHave = sim => ({ t: sim.items.length, w: sim.w ? 1 : 0, e: sim.es.length });
// lo que tendría un simulacro ahora mismo, sin elegir nada (newSim borra correcciones en curso)
function simAvail(sid) {
  const d = SUBJ[sid], { W, nEx } = simParts(sid); const tot = d.temas.reduce((a, t) => a + (t.peso || 2), 0) || 1;
  const t = Math.min(15, d.temas.reduce((a, tm) => a + Math.min(Math.max(1, Math.round(15 * (tm.peso || 2) / tot)), testsOf(sid, tm.id).filter(x => !x.gen && !isFlagged(x.key)).length), 0));
  return { t, w: W.w && writtenOf(sid).length ? 1 : 0, e: pickSimEx(sid, nEx).length };
}
const simGapsEl = gaps => h("span", null, gaps.map(([lab, w], i) => [i ? ", " : "", h("span", null, lab), " (" + Math.round(w * 100) + " %)"]));
const simNota = s => typeof s.nota === "number" && isFinite(s.nota) ? s.nota.toFixed(1) : "sin nota";
function tabSim(p, sid) {
  const { W, min, nEx } = simParts(sid); const d = SUBJ[sid];
  let sim = sess.sim[sid];
  if (!sim) {
    const hist = S.sims.filter(s => s && s.sid === sid).slice(-5).reverse();
    const av = simAvail(sid), gaps = simGaps(sid, av), W0 = W || {};
    const none = !((W0.t > 0 && av.t) || (W0.w > 0 && av.w) || (W0.e > 0 && av.e)); // ninguna parte con peso tiene material
    const struct = "15 preguntas de test (sin corrección hasta el final, repartidas según el peso de cada tema)" + (W.w ? ", 1 pregunta de desarrollo" : "") + " y " + (nEx > 1 ? nEx + " " + (SUBJ_META[sid].exTipo === "problema" ? "problemas" : "ejercicios") + " de nivel examen" : "1 ejercicio de nivel examen") + ".";
    const pond = "Ponderación: test " + Math.round(W.t * 100) + " %" + (W.w ? ", desarrollo " + Math.round(W.w * 100) + " %" : "") + ", " + (SUBJ_META[sid].exTipo === "problema" ? "problemas " : "ejercicio ") + Math.round(W.e * 100) + " %.";
    p.append(h("section", { class: "glass card stack" }, h("h2", null, "Simulacro de examen"),
      h("p", null, struct + " " + pond),
      SUBJ_META[sid].minNote ? h("p", { class: "small", style: { color: "var(--amber)" } }, "Como en el examen real: " + SUBJ_META[sid].minNote + ". Si no llegas al mínimo en una parte, el simulacro cuenta como suspenso aunque la media dé 5.") : null,
      h("p", { class: "small muted" }, "Hazlo de un tirón, sin apuntes. Tiempo orientativo: " + (nEx > 1 ? 120 : 75) + " minutos. Aprobar da +150 XP."),
      av.t > 0 && av.t < 15 ? h("p", { class: "small", style: { color: "var(--amber)" } }, h("span", null, "Ahora mismo solo hay " + av.t + " preguntas de test disponibles para el simulacro.")) : null,
      gaps.length ? h("p", { class: "small", style: { color: "var(--amber)" } }, h("span", null, "Falta material para:"), " ", simGapsEl(gaps), ". ",
        h("span", null, none ? "Añade preguntas o ejercicios a la asignatura para poder hacer un simulacro." : "Puedes hacerlo como práctica parcial: no tendrá nota oficial ni contará en tus simulacros.")) : null,
      h("div", null, h("button", { class: "btn gold", disabled: none, onclick: () => { sess.sim[sid] = newSim(sid); render(); } }, icon("play"), gaps.length ? "Empezar práctica parcial" : "Empezar simulacro")),
      hist.length ? h("div", { class: "stack", style: { gap: "6px" } }, h("b", { class: "small" }, "Últimos intentos"), hist.map(s => { const pass = s.pass ?? s.nota >= 5; return h("div", { class: "spread inset", style: { padding: "8px 12px" } }, h("span", { class: "small" }, new Date(s.at).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }) + (s.fallo ? " · mínimo no alcanzado en " + s.fallo : "")), h("b", { style: { color: typeof s.nota !== "number" || !isFinite(s.nota) ? "var(--muted)" : pass ? "var(--green)" : "var(--red)" } }, simNota(s))); })) : null));
    return;
  }
  const exLab = sim.es.length > 1 ? (SUBJ_META[sid].exTipo === "problema" ? "Problemas" : "Ejercicios") : "Ejercicio";
  const steps = sim.w ? ["Test", "Desarrollo", exLab, "Resultado"] : ["Test", exLab, "Resultado"];
  const stepIdx = sim.w ? sim.stage : [0, 0, 1, 2][sim.stage];
  p.append(h("div", { class: "spread" }, h("div", { class: "row" }, steps.map((s, k) => h("span", { class: "pill" + (k === stepIdx ? " gold" : k < stepIdx ? " ok" : "") }, (k + 1) + ". " + s))), h("span", { class: "chip", id: "simclock" }, icon("clock"), fmtClock(Date.now() - sim.at))));
  if (sim.stage === 0) {
    if (sim.i >= sim.items.length) { sim.stage = 1; render(); return; }
    const it = sim.items[sim.i];
    p.append(h("section", { class: "glass card stack" }, h("span", { class: "small muted" }, "Pregunta " + (sim.i + 1) + " de " + sim.items.length + " · " + ((temaOf(sid, it.q.tema) || {}).titulo || "")), h("div", { class: "q", html: cleanHTML(it.q.q) }), it.q.code ? h("pre", { class: "codeblock" }, it.q.code) : null,
      h("div", { class: "opts" }, it.q.opts.map((o, k) => h("button", { class: "opt", onclick: () => { sim.ans[sim.i] = k; recordTest(it.key, k === it.q.ok, sid); session.combo = 0; sim.i++; render(); } }, h("span", { class: "l" }, "ABCD"[k]), h("span", { html: optHTML(o) })))),
      h("p", { class: "tiny muted" }, "En el simulacro no ves la corrección hasta el final.")));
  } else if (sim.stage === 1) {
    if (!sim.w) { sim.stage = 2; render(); return; }
    p.append(writtenCard(sim.w, n => { sim.wn = n; }));
    p.append(h("div", { class: "row" }, h("button", { class: "btn pri", disabled: sim.wn == null, onclick: () => { sim.stage = 2; render(); } }, sim.wn == null ? "Corrige o autoevalúa la respuesta para seguir" : "Continuar"), h("button", { class: "btn ghost sm", onclick: () => { sim.wn = 0; sim.stage = 2; render(); } }, "Saltar (cuenta 0)")));
  } else if (sim.stage === 2) {
    if (sim.ei >= sim.es.length) { finishSim(sid); render(); return; }
    const ex = sim.es[sim.ei], last = sim.ei + 1 >= sim.es.length, has = sim.ens[sim.ei] != null;
    if (sim.es.length > 1) p.append(h("span", { class: "small muted" }, exLab.slice(0, -1) + " " + (sim.ei + 1) + " de " + sim.es.length));
    p.append(exWorkspace(sid, ex, null, n => { sim.ens[sim.ei] = n; }));
    const next = () => { sim.ei++; if (sim.ei >= sim.es.length) finishSim(sid); render(); window.scrollTo({ top: 0 }); };
    p.append(h("div", { class: "row" }, h("button", { class: "btn pri", disabled: !has, onclick: next }, !has ? "Corrige para seguir" : last ? "Ver resultado" : "Siguiente"), h("button", { class: "btn ghost sm", onclick: () => { sim.ens[sim.ei] = 0; next(); } }, "Entregar en blanco")));
  } else {
    const r = sim.result;
    p.append(h("section", { class: "glass card grade stack", style: { "--c": r.partial ? "var(--amber)" : r.pass ? "var(--green)" : "var(--red)" } }, h("div", { class: "row" }, h("span", { class: "score" }, r.nota.toFixed(1)), h("span", { class: "muted" }, "/ 10"), h("b", null, r.partial ? "Práctica parcial" : r.pass ? "Aprobado" : "Suspenso"), h("span", { class: "muted small" }, "· " + fmtClock(r.time))),
      r.partial ? h("p", { class: "small", style: { color: "var(--amber)" } }, h("span", null, "Sin nota oficial: faltaba material para"), " ", simGapsEl(r.partial), ". ", h("span", null, "La nota solo cuenta las partes que sí había y no se guarda en tus simulacros.")) : null,
      r.fails.length ? h("p", { class: "small", style: { color: "var(--red)" } }, "No llegas al mínimo en: " + r.fails.join(", ") + ". En el examen real esto suspende aunque la media pase de 5.") : null,
      h("table", { class: "t" }, r.parts.map(pt => h("tr", null, h("td", null, pt.lab), h("td", { class: "n" }, Math.round(pt.w * 100) + " %"), h("td", { class: "n", style: { color: pt.min != null && pt.v < pt.min ? "var(--red)" : null } }, pt.v.toFixed(1) + (pt.min != null ? " (mín. " + pt.min + ")" : "")))))));
    const fails = sim.items.map((it, k) => ({ it, k })).filter(({ it, k }) => sim.ans[k] !== it.q.ok);
    if (fails.length) { p.append(h("h3", null, "Preguntas falladas")); fails.forEach(({ it, k }) => p.append(h("section", { class: "glass card stack" }, h("div", { class: "q", html: cleanHTML(it.q.q) }), it.q.code ? h("pre", { class: "codeblock" }, it.q.code) : null, h("div", { class: "exp" }, h("b", null, "Marcaste " + "ABCD"[sim.ans[k]] + "; la correcta es la " + "ABCD"[it.q.ok] + " ("), h("span", { html: esc(strip(it.q.opts[it.q.ok])) }), "). ", h("span", { html: cleanHTML(it.q.exp) })), reportButton(it.key)))); }
    p.append(h("div", { class: "row" }, h("button", { class: "btn gold", onclick: () => { sess.sim[sid] = newSim(sid); render(); } }, "Otro simulacro"), h("button", { class: "btn", onclick: () => { sess.sim[sid] = null; render(); } }, "Salir")));
  }
}
function pickSimEx(sid, n) {
  const d = SUBJ[sid], tipo = SUBJ_META[sid].exTipo;
  let pool = (d.ejercicios || []).filter(e => e.lvl >= 2 && e.lvl <= 3 && (!tipo || e.tipo === tipo));
  if (!pool.length) pool = (d.ejercicios || []).filter(e => e.lvl >= 2 && e.lvl <= 3);
  const out = []; const used = new Set();
  // reparte entre temas distintos, con más probabilidad para los de más peso
  const w = e => ((temaOf(sid, e.tema) || {}).peso || 2) * (e.lvl === 3 ? 1.3 : 1) * Math.random();
  for (const e of pool.map(e => [w(e), e]).sort((a, b) => b[0] - a[0]).map(x => x[1])) { if (out.length >= n) break; if (used.has(e.tema)) continue; used.add(e.tema); out.push(e); }
  for (const e of shuffle(pool)) { if (out.length >= n) break; if (!out.includes(e)) out.push(e); }
  return out;
}
function newSim(sid) {
  const d = SUBJ[sid], { W, nEx } = simParts(sid); const items = []; const tot = d.temas.reduce((a, t) => a + (t.peso || 2), 0);
  const per = d.temas.map(t => [t, Math.max(1, Math.round(15 * (t.peso || 2) / tot))]);
  per.forEach(([t, n]) => shuffle(testsOf(sid, t.id).filter(x => !x.gen && !isFlagged(x.key))).slice(0, n).forEach(x => items.push(x)));
  const ws = W.w ? writtenOf(sid) : [];
  const w = ws.length ? ws[Math.floor(Math.random() * ws.length)] : null;
  const es = pickSimEx(sid, nEx);
  // empieza limpio: sin correcciones de intentos anteriores
  if (w) delete sess.written[w.key]; es.forEach(e => delete sess.code[exKey(sid, e)]);
  return { stage: 0, at: Date.now(), items: shuffle(items).slice(0, 15), ans: {}, i: 0, w, es, ei: 0, wn: null, ens: [] };
}
function finishSim(sid) {
  const sim = sess.sim[sid], { W, min } = simParts(sid);
  const ok = sim.items.filter((it, k) => sim.ans[k] === it.q.ok).length; const tn = 10 * ok / Math.max(1, sim.items.length);
  const parts = [{ k: "t", lab: "Test (" + ok + "/" + sim.items.length + ")", w: W.t, v: tn }];
  if (sim.w) parts.push({ k: "w", lab: "Desarrollo", w: W.w, v: sim.wn || 0 });
  if (sim.es.length) parts.push({ k: "e", lab: sim.es.length > 1 ? (SUBJ_META[sid].exTipo === "problema" ? "Problemas" : "Ejercicios") + " (media de " + sim.es.length + ")" : "Ejercicio", w: W.e, v: sim.es.reduce((a, _, i) => a + (sim.ens[i] || 0), 0) / sim.es.length });
  parts.forEach(pt => { if (min[pt.k] != null) pt.min = min[pt.k]; });
  const gaps = simGaps(sid, simHave(sim));
  const ws = parts.reduce((a, x) => a + (x.w || 0), 0); let nota = ws > 0 ? parts.reduce((a, x) => a + (x.w || 0) * x.v, 0) / ws : 0;
  if (!isFinite(nota)) nota = 0;
  const fails = parts.filter(pt => pt.min != null && pt.v < pt.min).map(pt => pt.lab.split(" (")[0].toLowerCase());
  const partial = gaps.length ? gaps : null;
  const pass = !partial && nota >= 5 && !fails.length;
  sim.result = { ok, tn, nota, pass, fails, parts, partial, time: Date.now() - sim.at }; sim.stage = 3;
  if (partial) addXP(30, "Práctica de simulacro completada");
  else {
    S.sims.push({ sid, at: Date.now(), nota: Math.round(nota * 10) / 10, pass, fallo: fails.join(", ") || undefined });
    if (pass) { addXP(150, "¡Simulacro aprobado!"); confetti(); } else addXP(30, "Simulacro completado");
  }
  persist(["core"]); checkAchievements();
}
setInterval(() => { const c = $("#simclock"); if (!c) return; const sid = route().page; const sim = sess.sim[sid]; if (sim && sim.stage < 3) c.lastChild.textContent = fmtClock(Date.now() - sim.at); }, 1000);

/* ---------- Repaso global ---------- */
function renderReview(v) {
  const ht = helpTitle("Repaso", "Todo lo que toca hoy en una sola cola: preguntas que fallaste la última vez y flashcards que vencen, de todas las asignaturas, con prioridad para el examen más cercano.");
  v.append(ht.h1, ht.p);
  const st = sess.review;
  if (st && st.kind === "test") { v.append(testRunner(st, null, () => { sess.review = null; render(); }, { label: "Repaso · ", again: () => st.again === "keep" ? retestItems() : reviewTests() })); return; }
  if (st && st.kind === "flash") { renderReviewFlash(v, st); return; }
  const fails = reviewTests(999).length, keep = retestItems(999).length; let dueF = 0; SIDS.forEach(s => flashOf(s).forEach(x => { const r = S.flash[x.key]; if (r && r.due <= Date.now() && !isFlagged(x.key)) dueF++; }));
  v.append(h("div", { class: "g2" },
    h("section", { class: "glass card stack" }, h("div", { class: "big" }, String(fails)), h("h3", null, "Preguntas falladas"), h("p", { class: "small muted" }, "Vuelven hasta que las aciertes."), h("div", null, h("button", { class: "btn pri", disabled: !fails, onclick: () => { sess.review = { kind: "test", items: reviewTests(), i: 0, picked: null, results: [], xp0: S.xp }; render(); } }, icon("play"), "Repasar fallos"))),
    h("section", { class: "glass card stack" }, h("div", { class: "big" }, String(dueF)), h("h3", null, "Flashcards que vencen hoy"), h("p", { class: "small muted" }, "Repetición espaciada de todas las asignaturas."), h("div", null, h("button", { class: "btn pri", disabled: !dueF, onclick: () => { const q = []; SIDS.forEach(s => flashOf(s).forEach(x => { const r = S.flash[x.key]; if (r && r.due <= Date.now() && !isFlagged(x.key)) q.push(x); })); sess.review = { kind: "flash", queue: shuffle(q).slice(0, 40), i: 0, shown: false }; render(); } }, icon("play"), "Repasar tarjetas")))));
  v.append(h("section", { class: "glass card stack" }, h("div", { class: "row", style: { gap: "16px" } }, h("div", { class: "big" }, String(keep)), h("div", { class: "stack", style: { gap: "2px", flex: "1 1 240px" } }, h("h3", null, "Para no olvidar"), h("p", { class: "small muted" }, "Acertadas que aún no se han demostrado sabidas (o que se están olvidando). Cada acierto suma 1, 2, 4, 8 puntos; el valor baja un 10 % al día y por debajo de 5 la pregunta vuelve. Salen a partir de 4 h del último intento.")), h("button", { class: "btn", disabled: !keep, onclick: () => { sess.review = { kind: "test", items: retestItems(), i: 0, picked: null, results: [], xp0: S.xp, again: "keep" }; render(); } }, icon("play"), "Repasar aciertos"))));
  if (!fails && !dueF && !keep) v.append(h("div", { class: "glass card empty stack", style: { alignItems: "center" } }, h("h2", null, "Todo al día"), h("p", { class: "muted" }, "No hay nada pendiente. Haz un test inteligente en la asignatura con el examen más cercano para seguir sumando.")));
}
function reviewTests(n = 15) {
  const out = [];
  for (const k in S.tests) { if (S.tests[k].lastOk || isFlagged(k)) continue; const q = getTest(k); if (!q) continue; const sid = k.split(":")[0]; const dl = daysUntil(examDate(sid)); if (dl != null && dl < 0) continue; out.push({ key: k, q, sid, w: 1 / ((dl ?? 60) + 3) + Math.random() * .02 }); }
  return out.sort((a, b) => b.w - a.w).slice(0, n);
}
function retestItems(n = 15) {
  const out = [];
  for (const k in S.tests) { if (isFlagged(k) || !retestDue(k)) continue; const q = getTest(k); if (!q) continue; const sid = k.split(":")[0]; const dl = daysUntil(examDate(sid)); if (dl != null && dl < 0) continue; out.push({ key: k, q, sid, w: 1 / ((dl ?? 60) + 3) + (1 - kNow(S.tests[k]) / K.known) * .05 + Math.random() * .02 }); }
  return out.sort((a, b) => b.w - a.w).slice(0, n);
}
function renderReviewFlash(v, st) {
  if (st.i >= st.queue.length) { v.append(h("section", { class: "glass card empty stack", style: { alignItems: "center" } }, h("h2", null, "Repaso de tarjetas hecho"), h("button", { class: "btn", onclick: () => { sess.review = null; render(); } }, "Volver"))); return; }
  const it = st.queue[st.i];
  v.append(h("div", { class: "glass flash", role: "button", tabindex: "0", onclick: () => { st.shown = true; render(); } }, h("div", null, h("div", { class: "tiny", style: { color: SUBJ_META[it.sid].color, fontWeight: 700, marginBottom: "10px" } }, SUBJ[it.sid].corto + " · " + (st.i + 1) + "/" + st.queue.length), h("div", { class: "face", html: it.f.f }), st.shown ? h("div", { class: "back", html: it.f.b }) : h("div", { class: "tiny muted", style: { marginTop: "18px" } }, "Toca para ver la respuesta"))));
  if (st.shown) v.append(h("div", { class: "g2", style: { gridTemplateColumns: "repeat(4,minmax(0,1fr))" } }, ["Otra vez", "Difícil", "Bien", "Fácil"].map((l, r) => h("button", { class: "btn" + (r === 2 ? " pri" : ""), onclick: () => { recordFlash(it.key, r, it.sid); if (r === 0) st.queue.push(it); st.i++; st.shown = false; render(); } }, l))));
  v.append(h("div", null, h("button", { class: "btn ghost sm", onclick: () => { sess.review = null; render(); } }, "Terminar")));
}
