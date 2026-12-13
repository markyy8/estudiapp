/* ===== Estudiapp · el tema como sección visual =====
   Lo que sale al abrir un tema en la pestaña Temas (tabTemas en practice.js llama a temaBody):
   - Resumen con el avance del tema por partes (test, flashcards, ejercicios, escritas) en barras.
   - Fórmulas clave: las fórmulas de las ideas del tema, grandes y con su nombre (solo si el tema tiene fórmulas).
   - Ideas clave en tarjetas numeradas y Trampas de examen a todo el ancho, en rejilla: ya no queda una columna
     medio vacía al lado de la otra.
   - Explicación visual (con IA, bajo demanda): intuición, 1-3 visualizaciones (gráficas de funciones exactas,
     espectros/rayas, barras, flujos, ciclos, árboles, capas, tablas) y un ejemplo resuelto paso a paso.
     La IA devuelve datos, nunca HTML ni SVG: aquí se dibujan con SVG/HTML propio y el texto pasa por esc(),
     así que no puede colar marcado. Se guarda en el propio tema (t.visual) dentro del banco de IndexedDB,
     así que no se vuelve a pedir; si la asignatura no es importada, en localStorage (hub-vis:<sid>:<tema>). */
"use strict";
{
  const SVGNS = "http://www.w3.org/2000/svg";
  const sv = (tag, attrs, ...kids) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs || {}) if (attrs[k] != null) el.setAttribute(k, attrs[k]); kids.flat().forEach(k => k != null && el.append(k)); return el; };
  const tx = s => esc(String(s ?? ""));
  const num = (x, d = 0) => (typeof x === "number" && isFinite(x) ? x : (typeof x === "string" && x.trim() !== "" && isFinite(+x) ? +x : d));
  const plain = s => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const fmtN = v => { if (!isFinite(v)) return "—"; const a = Math.abs(v); if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(2).replace("e+", "e"); return String(+v.toFixed(a >= 100 ? 1 : a >= 1 ? 2 : 3)).replace("-", "−"); };

  /* ---------- «Etiqueta: explicación» → título + texto ---------- */
  function ideaSplit(x) {
    const s = String(x ?? ""); const i = s.indexOf(": ");
    if (i > 2 && i < 70 && !/<|\(/.test(s.slice(0, i)) && s.slice(0, i).split(/\s+/).length <= 8) return { head: s.slice(0, i), body: s.slice(i + 2) };
    return { head: null, body: s };
  }

  /* ---------- fórmulas clave del tema ---------- */
  function keyFormulas(t) {
    const out = [], seen = new Set();
    for (const idea of t.ideas || []) {
      const { head } = ideaSplit(idea);
      const box = document.createElement("div"); box.innerHTML = mathify(tidyMd(idea));
      for (const m of box.querySelectorAll(".mx")) {
        const s = m.textContent;
        if (!/=/.test(s) || s.length < 5 || s.length > 90 || seen.has(s)) continue;
        if (!m.querySelector(".mfrac,.msqrt,.mbig,.mbop,sup,sub") && s.length < 9) continue; // «n = 1» no es una fórmula clave
        seen.add(s); out.push({ head: head ? plain(head) : null, html: m.outerHTML, len: s.length });
        if (out.length >= 8) return out;
      }
    }
    return out;
  }

  /* ---------- avance del tema por partes ---------- */
  function partsOf(sid, tid) {
    const rows = [];
    const ts = testsOf(sid, tid).filter(x => !x.gen);
    if (ts.length) rows.push(["Test", ts.filter(x => S.tests[x.key] && kNow(S.tests[x.key]) >= K.known).length, ts.length, "dominadas"]);
    const fs = flashOf(sid, tid);
    if (fs.length) rows.push(["Flashcards", fs.filter(x => ((S.flash[x.key] || {}).box || 0) >= 4).length, fs.length, "en caja 4+"]);
    const es = exOf(sid, tid);
    if (es.length) rows.push(["Ejercicios", es.filter(e => { const r = S.ex[exKey(sid, e)]; return r && (r.solved || (r.best || 0) >= 5); }).length, es.length, "resueltos"]);
    const ws = writtenOf(sid, tid);
    if (ws.length) rows.push(["Escritas", ws.filter(x => ((S.written[x.key] || {}).best || 0) >= 5).length, ws.length, "aprobadas"]);
    return rows;
  }

  /* ---------- evaluador seguro de expresiones para las gráficas ----------
     x, números, + − * / ^, paréntesis, multiplicación implícita (2x, 3sin(x)), pi, e y funciones conocidas.
     No usa eval ni Function: es un árbol que se recorre. */
  const FN = Object.assign(Object.create(null), { sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, lg: Math.log2,
    sqrt: Math.sqrt, abs: Math.abs, atan: Math.atan, arctan: Math.atan, asin: Math.asin, arcsin: Math.asin, acos: Math.acos, arccos: Math.acos, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, sgn: Math.sign, sinc: x => (Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x), rect: x => (Math.abs(x) <= .5 ? 1 : 0),
    u: x => (x >= 0 ? 1 : 0), step: x => (x >= 0 ? 1 : 0), escalon: x => (x >= 0 ? 1 : 0), min: Math.min, max: Math.max, pow: Math.pow, mod: (a, b) => ((a % b) + b) % b });
  function compileExpr(src, v) {
    const s = String(src || "").replace(/[·×]/g, "*").replace(/−/g, "-").replace(/\*\*/g, "^").replace(/π/g, "pi").replace(/√/g, "sqrt").replace(/,(?=\d)/g, ".");
    if (s.length > 200) throw new Error("larga");
    const T = []; const re = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|([a-zA-Z_]\w*)|(\S))/y; let m;
    while (re.lastIndex < s.length && (m = re.exec(s))) T.push(m[1] ? { n: +m[1] } : m[2] ? { id: m[2] } : { op: m[3] });
    let i = 0;
    const peek = () => T[i], take = () => T[i++];
    const startsAtom = x => x && (x.n != null || x.id || x.op === "(");
    function expr(rbp) {
      let left = nud(take());
      for (;;) {
        const x = peek(); if (!x) break;
        let bp, op;
        if (x.op === "+" || x.op === "-") { bp = 10; op = x.op; }
        else if (x.op === "*" || x.op === "/") { bp = 20; op = x.op; }
        else if (x.op === "^") { bp = 30; op = "^"; }
        else if (x.op === "<" || x.op === ">") { bp = 5; op = x.op; if (T[i + 1] && T[i + 1].op === "=") op += "="; } // abs(t) < 0.5 → 1 o 0
        else if (startsAtom(x)) { bp = 20; op = "imp"; }
        else break;
        if (bp <= rbp) break;
        if (op !== "imp") i++;
        if (op === "<=" || op === ">=") i++;
        const right = expr(op === "^" ? bp - 1 : bp);
        const a = left, b = right;
        if (op[0] === "<" || op[0] === ">") { const a = left, b = right; left = op === "<" ? (z => +(a(z) < b(z))) : op === ">" ? (z => +(a(z) > b(z))) : op === "<=" ? (z => +(a(z) <= b(z))) : (z => +(a(z) >= b(z))); continue; }
        left = op === "+" ? (z => a(z) + b(z)) : op === "-" ? (z => a(z) - b(z)) : op === "/" ? (z => a(z) / b(z)) : op === "^" ? (z => Math.pow(a(z), b(z))) : (z => a(z) * b(z));
      }
      return left;
    }
    function nud(x) {
      if (!x) throw new Error("fin");
      if (x.n != null) { const c = x.n; return () => c; }
      if (x.op === "(") { const e = expr(0); if (!take() || T[i - 1].op !== ")") throw new Error(")"); return e; }
      if (x.op === "-") { const e = expr(25); return z => -e(z); }
      if (x.op === "+") return expr(25);
      if (x.op === "|") { const e = expr(0); if (!take() || T[i - 1].op !== "|") throw new Error("|"); return z => Math.abs(e(z)); }
      if (x.id) {
        const id = x.id;
        if (id === v || (id === "x" && !v)) return z => z;
        if (id === "pi") return () => Math.PI;
        if (id === "e") return () => Math.E;
        if (id === "inf") return () => Infinity;
        if (FN[id] && peek() && peek().op === "(") {
          i++; const args = [expr(0)];
          while (peek() && peek().op === ",") { i++; args.push(expr(0)); }
          if (!take() || T[i - 1].op !== ")") throw new Error(")");
          const f = FN[id]; return args.length === 1 ? (a => z => f(a(z)))(args[0]) : z => f(...args.map(a => a(z)));
        }
        if (FN[id] && startsAtom(peek())) { const f = FN[id], a = expr(25); return z => f(a(z)); } // sin x
        throw new Error("variable " + id);
      }
      throw new Error("token");
    }
    const f = expr(0); if (i < T.length) throw new Error("resto");
    return f;
  }

  /* ---------- ejes con números redondos ---------- */
  function ticks(a, b, n = 5) {
    const span = b - a || 1, step0 = span / n, p = Math.pow(10, Math.floor(Math.log10(step0))), r = step0 / p;
    const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * p; const out = [];
    for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function frame(W, H, P, x0, x1, y0, y1, labX, labY) {
    const X = v => P.l + (v - x0) / (x1 - x0) * (W - P.l - P.r), Y = v => H - P.b - (v - y0) / (y1 - y0) * (H - P.t - P.b);
    const g = sv("g", { class: "vz-axes" });
    ticks(y0, y1, 4).forEach(v => { g.append(sv("line", { x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: v === 0 ? "vz-zero" : "vz-grid" }), sv("text", { x: P.l - 6, y: Y(v) + 4, "text-anchor": "end" }, fmtN(v))); });
    ticks(x0, x1, 6).forEach(v => { g.append(sv("text", { x: X(v), y: H - P.b + 16, "text-anchor": "middle" }, fmtN(v))); if (v === 0) g.append(sv("line", { x1: X(0), x2: X(0), y1: P.t, y2: H - P.b, class: "vz-zero" })); });
    if (labX) g.append(sv("text", { x: W - P.r, y: H - 4, "text-anchor": "end", class: "vz-lab" }, String(labX).slice(0, 40)));
    if (labY) g.append(sv("text", { x: P.l, y: 11, class: "vz-lab" }, String(labY).slice(0, 40)));
    return { g, X, Y };
  }
  const SER = ["vz-s1", "vz-s2", "vz-s3"];
  const legend = names => names.length < 2 ? null : h("div", { class: "vz-legend" }, names.map((n, k) => h("span", null, h("i", { class: SER[k] }), h("span", { html: tx(n) }))));

  /* ---------- gráfica de funciones ---------- */
  function drawPlot(v) {
    const W = 600, H = 280, P = { l: 46, r: 14, t: 18, b: 30 };
    let x0 = num(v.desde, -5), x1 = num(v.hasta, 5); if (!(x1 > x0)) [x0, x1] = [-5, 5];
    const curves = (v.curvas || []).slice(0, 3).map(c => { try { return { f: compileExpr(c.expr, v.var), name: c.nombre || c.expr }; } catch (e) { return null; } }).filter(Boolean);
    if (!curves.length) return null;
    const N = 320, xs = Array.from({ length: N + 1 }, (_, k) => x0 + (x1 - x0) * k / N);
    const ys = curves.map(c => xs.map(x => { const y = c.f(x); return isFinite(y) ? y : NaN; }));
    const all = ys.flat().filter(isFinite).sort((a, b) => a - b);
    if (!all.length) return null;
    let y0 = all[Math.floor(all.length * .01)], y1 = all[Math.ceil(all.length * .99) - 1];
    if (v.ymin != null && v.ymax != null && num(v.ymax) > num(v.ymin)) { y0 = num(v.ymin); y1 = num(v.ymax); }
    if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
    const pad = (y1 - y0) * .08; y0 -= pad; y1 += pad; if (y0 > 0 && y0 < (y1 - y0) * .5) y0 = 0; if (y1 < 0 && -y1 < (y1 - y0) * .5) y1 = 0;
    const { g, X, Y } = frame(W, H, P, x0, x1, y0, y1, v.ejeX, v.ejeY);
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "vz-svg", role: "img", "aria-label": plain(v.titulo || "Gráfica") }, g);
    ys.forEach((arr, k) => {
      let d = "", pen = false;
      arr.forEach((y, j) => { if (!isFinite(y) || y < y0 - (y1 - y0) || y > y1 + (y1 - y0)) { pen = false; return; } const yc = Math.max(y0 - (y1 - y0) * .2, Math.min(y1 + (y1 - y0) * .2, y)); d += (pen ? "L" : "M") + X(xs[j]).toFixed(1) + " " + Y(yc).toFixed(1); pen = true; });
      svg.append(sv("path", { d, class: "vz-line " + SER[k], "clip-path": "url(#vzclip)" }));
    });
    svg.prepend(sv("defs", null, sv("clipPath", { id: "vzclip" }, sv("rect", { x: P.l, y: P.t, width: W - P.l - P.r, height: H - P.t - P.b }))));
    // cruz al pasar el dedo o el ratón: valor de cada curva en ese x
    const cross = sv("line", { class: "vz-cross", y1: P.t, y2: H - P.b, x1: -10, x2: -10, visibility: "hidden" }); const dots = curves.map((c, k) => sv("circle", { r: 4.5, class: "vz-dot " + SER[k], cx: -10, cy: -10 }));
    svg.append(cross, ...dots);
    const tip = h("div", { class: "vz-tip", hidden: true });
    const wrap = h("div", { class: "vz-plot" }, svg, tip);
    const move = e => {
      const r = svg.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W; if (px < P.l || px > W - P.r) { leave(); return; }
      const x = x0 + (px - P.l) / (W - P.l - P.r) * (x1 - x0); cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      const vals = curves.map((c, k) => { const y = c.f(x); const ok = isFinite(y) && y >= y0 && y <= y1; dots[k].setAttribute("cx", ok ? px : -10); dots[k].setAttribute("cy", ok ? Y(y) : -10); return y; });
      tip.hidden = false; tip.innerHTML = esc((v.var || "x") + " = " + fmtN(x)) + vals.map((y, k) => "<br><i class='" + SER[k] + "'></i>" + (curves.length > 1 ? tx(plain(curves[k].name)).slice(0, 30) + ": " : "") + esc(fmtN(y))).join("");
      const left = (px / W) * r.width; tip.style.left = Math.min(r.width - 150, Math.max(0, left + 12)) + "px";
    };
    const leave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); dots.forEach(d => { d.setAttribute("cx", -10); }); };
    svg.addEventListener("pointermove", move); svg.addEventListener("pointerdown", move); svg.addEventListener("pointerleave", leave);
    return h("div", null, wrap, legend(curves.map(c => c.name)), curves.length ? h("div", { class: "vz-fx tiny muted" }, curves.map((c, k) => h("span", { html: (curves.length > 1 ? "" : "") + esc("y = " + String((v.curvas[k] || {}).expr || "")) }))) : null);
  }

  /* ---------- rayas (espectros, secuencias) ---------- */
  function drawStems(v) {
    const pts = (v.puntos || []).filter(p => Array.isArray(p) && p.length >= 2).slice(0, 60).map(p => [num(p[0]), num(p[1])]);
    if (!pts.length) return null;
    const W = 600, H = 250, P = { l: 46, r: 14, t: 18, b: 30 };
    let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])); const dx = (x1 - x0) * .06 || 1; x0 -= dx; x1 += dx;
    let y0 = Math.min(0, ...pts.map(p => p[1])), y1 = Math.max(0, ...pts.map(p => p[1])); if (y1 - y0 < 1e-9) y1 = 1; const pad = (y1 - y0) * .1; y1 += pad; if (y0 < 0) y0 -= pad;
    const { g, X, Y } = frame(W, H, P, x0, x1, y0, y1, v.ejeX, v.ejeY);
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "vz-svg", role: "img", "aria-label": plain(v.titulo || "") }, g);
    pts.forEach(([x, y]) => svg.append(sv("g", { class: "vz-stem" }, sv("title", null, fmtN(x) + " → " + fmtN(y)), sv("line", { x1: X(x), x2: X(x), y1: Y(0), y2: Y(y), class: "vz-s1" }), sv("circle", { cx: X(x), cy: Y(y), r: 4.5, class: "vz-s1" }))));
    return svg;
  }

  /* ---------- barras ---------- */
  function drawBars(v) {
    const rows = (v.datos || []).filter(d => Array.isArray(d) && d.length >= 2).slice(0, 10).map(d => [plain(d[0]).slice(0, 60), num(d[1], NaN)]).filter(d => isFinite(d[1]));
    if (!rows.length) return null;
    const max = Math.max(...rows.map(r => Math.abs(r[1]))) || 1;
    return h("div", { class: "vz-bars" }, rows.map(([lab, val]) => h("div", { class: "vz-bar", title: lab + ": " + fmtN(val) + (v.unidad ? " " + v.unidad : "") },
      h("span", { class: "vz-bl", html: tx(lab) }),
      h("span", { class: "vz-bt" }, h("i", { class: val < 0 ? "neg" : "", style: { width: Math.max(1.5, Math.abs(val) / max * 100) + "%" } })),
      h("b", { class: "vz-bv" }, fmtN(val) + (v.unidad ? " " + String(v.unidad).slice(0, 12) : "")))));
  }

  /* ---------- flujo, ciclo, capas, árbol, tabla ---------- */
  const steps = v => (v.pasos || []).map(plainStep).filter(Boolean).slice(0, 8);
  function plainStep(s) { return typeof s === "string" ? s : s && typeof s === "object" ? (s.t || s.titulo || "") + (s.d ? ": " + s.d : "") : ""; }
  function drawFlow(v) {
    const p = steps(v); if (!p.length) return null;
    return h("ol", { class: "vz-flow" + (p.length <= 4 ? " row" : ""), style: { "--n": p.length } }, p.map((s, k) => { const { head, body } = ideaSplit(s); return h("li", null, h("span", { class: "vz-n" }, String(k + 1)), h("div", null, head ? h("b", { html: tx(head) }) : null, h("span", { html: tx(body) }))); }));
  }
  function drawCycle(v) {
    const p = steps(v).slice(0, 6); if (p.length < 2) return drawFlow(v);
    const n = p.length, R = 38;
    const ring = sv("svg", { viewBox: "0 0 100 100", class: "vz-ring", "aria-hidden": "true" },
      sv("defs", null, sv("marker", { id: "vzarr", viewBox: "0 0 10 10", refX: "7", refY: "5", markerWidth: "4", markerHeight: "4", orient: "auto-start-reverse" }, sv("path", { d: "M0 0L10 5L0 10z", class: "vz-arrowhead" }))));
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * 2 * Math.PI - Math.PI / 2 + .32, a1 = ((k + 1) / n) * 2 * Math.PI - Math.PI / 2 - .32;
      ring.append(sv("path", { d: `M${50 + R * Math.cos(a0)} ${50 + R * Math.sin(a0)} A${R} ${R} 0 0 1 ${50 + R * Math.cos(a1)} ${50 + R * Math.sin(a1)}`, class: "vz-arc", "marker-end": "url(#vzarr)" }));
    }
    const box = h("div", { class: "vz-cycle" }, ring);
    p.forEach((s, k) => { const a = (k / n) * 2 * Math.PI - Math.PI / 2; box.append(h("div", { class: "vz-cnode", style: { left: (50 + R * Math.cos(a)) + "%", top: (50 + R * Math.sin(a)) + "%" } }, h("span", { class: "vz-n" }, String(k + 1)), h("span", { html: tx(ideaSplit(s).head || s) }))); });
    return h("div", null, box, h("ol", { class: "vz-cycle-list small" }, p.map(s => { const { head, body } = ideaSplit(s); return head ? h("li", { html: "<b>" + tx(head) + "</b>: " + tx(body) }) : null; })));
  }
  function drawLayers(v) {
    const L = (v.capas || []).slice(0, 8).map(c => typeof c === "string" ? { t: c } : c || {}).filter(c => c.t);
    if (!L.length) return null;
    return h("div", { class: "vz-layers" }, L.map((c, k) => h("div", { class: "vz-layer", style: { "--k": k / Math.max(1, L.length - 1) } }, h("b", { html: tx(c.t) }), c.d ? h("span", { html: tx(c.d) }) : null)));
  }
  function drawTree(v) {
    const node = (n, d) => { if (!n || d > 3) return null; const t = typeof n === "string" ? n : n.t; if (!t) return null; const kids = (n.hijos || []).slice(0, 8).map(c => node(c, d + 1)).filter(Boolean);
      return h("li", null, h("span", { class: "vz-tn" + (d === 0 ? " root" : ""), html: tx(t) }), kids.length ? h("ul", null, kids) : null); };
    const r = node(v.raiz, 0); return r ? h("ul", { class: "vz-tree" }, r) : null;
  }
  function drawTable(v) {
    const cols = (v.columnas || []).slice(0, 5), rows = (v.filas || []).filter(Array.isArray).slice(0, 10);
    if (!cols.length || !rows.length) return null;
    return h("div", { class: "vz-tablewrap" }, h("table", { class: "t vz-table" }, h("thead", null, h("tr", null, cols.map(c => h("th", { html: tx(c) })))), h("tbody", null, rows.map(r => h("tr", null, cols.map((_, k) => h(k ? "td" : "th", { html: tx(r[k]) })))))));
  }
  const DRAW = { grafica: drawPlot, rayas: drawStems, barras: drawBars, flujo: drawFlow, ciclo: drawCycle, capas: drawLayers, arbol: drawTree, tabla: drawTable };
  const KIND = { grafica: "Gráfica", rayas: "Gráfica", barras: "Comparación", flujo: "Proceso", ciclo: "Ciclo", capas: "Capas", arbol: "Esquema", tabla: "Comparativa" };

  function visualCard(v) {
    let body = null; try { body = DRAW[v.tipo] && DRAW[v.tipo](v); } catch (e) { body = null; }
    if (!body) return null;
    return h("figure", { class: "vz-fig" + (["grafica", "rayas", "tabla", "flujo"].includes(v.tipo) ? " wide" : "") },
      h("figcaption", null, h("span", { class: "vz-kind" }, KIND[v.tipo] || "Visual"), h("b", { html: tx(v.titulo) })),
      body, v.nota ? h("p", { class: "vz-note small muted", html: tx(v.nota) }) : null);
  }
  function exampleCard(e) {
    if (!e || !(e.enunciado || (e.pasos || []).length)) return null;
    const p = (e.pasos || []).map(plainStep).filter(Boolean).slice(0, 8);
    return h("div", { class: "vz-example" },
      h("div", { class: "vz-sec" }, icon("pen"), h("span", null, "Ejemplo resuelto"), e.titulo ? h("b", { class: "vz-ex-t", html: tx(e.titulo) }) : null),
      e.enunciado ? h("p", { class: "vz-ex-q", html: tx(e.enunciado) }) : null,
      p.length ? h("ol", { class: "vz-steps" }, p.map((s, k) => h("li", null, h("span", { class: "vz-n" }, String(k + 1)), h("span", { html: tx(s) })))) : null,
      e.resultado ? h("div", { class: "vz-result" }, icon("check"), h("span", { html: tx(e.resultado) })) : null);
  }

  /* ---------- guardar y validar lo que devuelve la IA ---------- */
  const visKey = (sid, tid) => "hub-vis:" + sid + ":" + tid;
  function getVis(sid, t) {
    if (t.visual && t.visual.data) return t.visual;
    try { const r = JSON.parse(localStorage.getItem(visKey(sid, t.id)) || "null"); return r && r.data ? r : null; } catch (e) { return null; }
  }
  async function setVis(sid, t, data) {
    const rec = { v: 1, at: Date.now(), data };
    if (IMPORTED.has(sid)) { t.visual = rec; try { await BANKS.put(SUBJ[sid]); return; } catch (e) { delete t.visual; } }
    try { localStorage.setItem(visKey(sid, t.id), JSON.stringify(rec)); } catch (e) { t.visual = rec; }
  }
  const S_ = (x, n) => String(x ?? "").slice(0, n);
  function normVis(r) {
    if (!r || typeof r !== "object") throw { code: "parse" };
    const vis = (Array.isArray(r.visuales) ? r.visuales : []).filter(v => v && DRAW[v.tipo]).slice(0, 3).map(v => {
      const o = { tipo: v.tipo, titulo: S_(v.titulo, 90), nota: S_(v.nota, 260) };
      if (v.tipo === "grafica") Object.assign(o, { var: /^[a-zA-Z]$/.test(v.var || "") ? v.var : "x", desde: num(v.desde, -5), hasta: num(v.hasta, 5), ejeX: S_(v.ejeX, 30), ejeY: S_(v.ejeY, 30),
        curvas: (Array.isArray(v.curvas) ? v.curvas : []).slice(0, 3).map(c => ({ expr: S_(c && c.expr, 160), nombre: S_(c && c.nombre, 50) })) });
      if (v.ymin != null && v.ymax != null) { o.ymin = num(v.ymin); o.ymax = num(v.ymax); }
      if (v.tipo === "rayas") Object.assign(o, { puntos: (v.puntos || []).slice(0, 60).map(p => Array.isArray(p) ? [num(p[0]), num(p[1])] : null).filter(Boolean), ejeX: S_(v.ejeX, 30), ejeY: S_(v.ejeY, 30) });
      if (v.tipo === "barras") Object.assign(o, { datos: (v.datos || []).slice(0, 10).map(d => Array.isArray(d) ? [S_(d[0], 60), num(d[1])] : null).filter(Boolean), unidad: S_(v.unidad, 12) });
      if (v.tipo === "flujo" || v.tipo === "ciclo") o.pasos = (v.pasos || []).slice(0, 8).map(p => S_(plainStep(p), 240));
      if (v.tipo === "capas") o.capas = (v.capas || []).slice(0, 8).map(c => typeof c === "string" ? { t: S_(c, 80) } : { t: S_(c && c.t, 80), d: S_(c && c.d, 200) });
      if (v.tipo === "arbol") { const n = (x, d) => !x || d > 3 ? null : { t: S_(typeof x === "string" ? x : x.t, 80), hijos: (x.hijos || []).slice(0, 8).map(c => n(c, d + 1)).filter(Boolean) }; o.raiz = n(v.raiz, 0); }
      if (v.tipo === "tabla") Object.assign(o, { columnas: (v.columnas || []).slice(0, 5).map(c => S_(c, 60)), filas: (v.filas || []).slice(0, 10).filter(Array.isArray).map(f => f.slice(0, 5).map(c => S_(c, 160))) });
      return o;
    });
    const e = r.ejemplo && typeof r.ejemplo === "object" ? { titulo: S_(r.ejemplo.titulo, 90), enunciado: S_(r.ejemplo.enunciado, 600), pasos: (r.ejemplo.pasos || []).slice(0, 8).map(p => S_(plainStep(p), 400)), resultado: S_(r.ejemplo.resultado, 300) } : null;
    const out = { intuicion: S_(r.intuicion, 600), visuales: vis, ejemplo: e };
    if (!out.intuicion && !vis.length && !e) throw { code: "parse" };
    return out;
  }
  function visPrompt(sid, t) {
    return `Eres profesor de "${SUBJ[sid].nombre}"${courseCtx()}. Prepara una explicación VISUAL del tema "${t.titulo}" para que se entienda de un vistazo, basada solo en este contenido:
RESUMEN: ${plain(t.resumen)}
IDEAS: ${(t.ideas || []).map(plain).join(" | ")}
TRAMPAS: ${(t.trampas || []).map(plain).join(" | ")}
Escribe en el mismo idioma que el contenido. Devuelve SOLO este JSON:
{"intuicion":"2-3 frases: la idea central del tema con una analogía o imagen mental",
"visuales":[de 1 a 3 elementos; elige los tipos que mejor expliquen ESTE tema (si hay fórmulas o funciones, al menos una gráfica):
 {"tipo":"grafica","titulo":"…","var":"x","desde":-5,"hasta":5,"curvas":[{"expr":"sin(x)","nombre":"…"}],"ejeX":"…","ejeY":"…","nota":"qué hay que mirar en la gráfica"},
 {"tipo":"rayas","titulo":"…","puntos":[[x,y],…],"ejeX":"…","ejeY":"…","nota":"…"},
 {"tipo":"barras","titulo":"…","datos":[["etiqueta",número],…],"unidad":"…","nota":"…"},
 {"tipo":"flujo","titulo":"…","pasos":["Nombre: qué pasa",…],"nota":"…"},
 {"tipo":"ciclo","titulo":"…","pasos":["Nombre: qué pasa",…],"nota":"…"},
 {"tipo":"arbol","titulo":"…","raiz":{"t":"…","hijos":[{"t":"…","hijos":[]}]},"nota":"…"},
 {"tipo":"capas","titulo":"…","capas":[{"t":"…","d":"…"}],"nota":"…"},
 {"tipo":"tabla","titulo":"…","columnas":["","A","B"],"filas":[["criterio","…","…"]],"nota":"…"}],
"ejemplo":{"titulo":"…","enunciado":"un ejercicio típico de examen de este tema","pasos":["cada paso con su cálculo o razonamiento"],"resultado":"…"}}
Reglas:
- grafica: "expr" es una expresión de la variable "var" que se dibuja de verdad: números, + - * / ^, paréntesis, pi, e y sin cos tan exp ln log sqrt abs sinc rect u (escalón). Máximo 3 curvas. Usa las fórmulas del tema con valores concretos (p. ej. A=2, T=1) y dilo en el título.
- rayas: valores discretos (espectros, secuencias, muestras), como máximo 30 puntos, calculados de verdad.
- barras: solo con números que salen del contenido o de un cálculo correcto.
- flujo: procesos, algoritmos o pasos de un método (3-7 pasos); ciclo: procesos que se repiten (3-6); arbol: clasificaciones (máx. 3 niveles); capas: arquitecturas por niveles, de arriba abajo; tabla: comparar conceptos parecidos que se confunden.
- Todo correcto y coherente con el contenido; nada inventado. Textos cortos.
- Fórmulas en texto plano: fracciones a/b con paréntesis si hace falta, sqrt(x), pi, potencias x^2, subíndices a_n. Sin LaTeX, sin Markdown y sin HTML.`;
  }

  function aiCard(sid, t) {
    const box = h("section", { class: "vz-ai" });
    const paint = () => {
      box.innerHTML = "";
      const rec = getVis(sid, t);
      if (rec) {
        const d = rec.data; const figs = (d.visuales || []).map(visualCard).filter(Boolean);
        box.append(
          h("div", { class: "vz-head" }, h("div", { class: "vz-sec" }, icon("eye"), h("span", null, "Explicación visual")),
            CAP.sample ? h("button", { class: "btn ghost sm", onclick: e => gen(e.currentTarget) }, icon("repeat"), "Rehacer") : null),
          d.intuicion ? h("div", { class: "vz-intu" }, icon("spark"), h("p", { html: tx(d.intuicion) })) : null,
          figs.length ? h("div", { class: "vz-figs" }, figs) : null,
          exampleCard(d.ejemplo),
          h("p", { class: "tiny muted" }, "Hecha por " + aiName() + " a partir del tema. Si algo no cuadra con tus apuntes, fíate de tus apuntes."));
      } else {
        box.classList.add("empty");
        box.append(h("div", { class: "vz-cta" },
          h("div", { class: "vz-cta-art", "aria-hidden": "true" }, ctaArt()),
          h("div", { class: "stack", style: { gap: "6px" } }, h("b", null, "Explicación visual"),
            h("span", { class: "small muted" }, "Gráficas, esquemas y un ejemplo resuelto paso a paso de este tema, para entenderlo de un vistazo."),
            CAP.sample ? h("div", null, h("button", { class: "btn claude sm", onclick: e => gen(e.currentTarget) }, icon("spark"), "Crear explicación visual"))
              : h("span", { class: "tiny muted" }, "Necesita la IA: conéctala en Ajustes."))));
      }
    };
    async function gen(btn) {
      btn.disabled = true; const lab = btn.lastChild; const old = lab.textContent; lab.textContent = "Creando…";
      try {
        const data = normVis(await askJSON(visPrompt(sid, t), "default"));
        await setVis(sid, t, data); box.classList.remove("empty"); paint();
      } catch (e) { toast(esc(claudeErr(e))); btn.disabled = false; lab.textContent = old; }
    }
    paint();
    return box;
  }
  function ctaArt() {
    const s = sv("svg", { viewBox: "0 0 120 70" });
    let d = ""; for (let k = 0; k <= 60; k++) { const x = 6 + k * 1.8, y = 38 - 20 * Math.sin(k / 60 * 2 * Math.PI * 1.5) * Math.exp(-k / 90); d += (k ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }
    s.append(sv("line", { x1: 6, x2: 114, y1: 38, y2: 38, class: "vz-zero" }), sv("path", { d, class: "vz-line vz-s1" }), sv("path", { d: d.replace(/(\d+\.\d) (\d+\.\d)/g, (m, x, y) => x + " " + (76 - +y).toFixed(1)), class: "vz-line vz-s2", opacity: ".7" }));
    return s;
  }

  /* ---------- el cuerpo del tema ---------- */
  window.temaBody = function (sid, t) {
    const col = SUBJ_META[sid].color;
    const parts = partsOf(sid, t.id);
    const ideas = (t.ideas || []).map(ideaSplit), traps = t.trampas || [];
    const fx = keyFormulas(t);
    const out = h("div", { class: "tm-body", style: { "--c": col } });
    out.append(h("div", { class: "tm-top" + (parts.length ? "" : " solo") },
      h("div", { class: "tm-sum" }, h("div", { class: "vz-sec" }, icon("book"), h("span", null, "Resumen")), h("p", { html: esc(t.resumen) })),
      parts.length ? h("div", { class: "tm-parts" }, h("div", { class: "vz-sec" }, icon("chart"), h("span", null, "Tu avance")),
        parts.map(([lab, ok, of, what]) => h("div", { class: "tm-part" }, h("div", { class: "spread tiny" }, h("span", null, lab), h("span", { class: "muted" }, h("b", null, ok + "/" + of), " ", h("span", null, what))), h("span", { class: "tm-pbar" }, h("i", { style: { width: (of ? ok / of * 100 : 0) + "%" } }))))) : null));
    if (fx.length) out.append(h("section", { class: "tm-fx" }, h("div", { class: "vz-sec" }, h("span", { class: "tm-sigma" }, "∑"), h("span", null, "Fórmulas clave")),
      h("div", { class: "tm-fx-grid" }, fx.map(f => h("div", { class: "tm-fx-card" + (f.len > 34 ? " long" : "") }, f.head ? h("span", { class: "tiny muted", html: tx(f.head) }) : null, h("div", { class: "tm-fx-f", html: f.html }))))));
    if (ideas.length) out.append(h("section", { class: "tm-ideas" }, h("div", { class: "vz-sec" }, icon("bolt"), h("span", null, "Ideas clave"), h("span", { class: "tm-count" }, String(ideas.length))),
      h("ol", { class: "tm-idea-grid" }, ideas.map((x, k) => h("li", { class: "tm-idea" }, h("span", { class: "tm-n" }, String(k + 1)),
        h("div", null, x.head ? h("b", { html: x.head }) : null, h("span", { html: x.body })))))));
    if (traps.length) out.append(h("section", { class: "tm-traps" }, h("div", { class: "vz-sec red" }, icon("alert"), h("span", null, "Trampas de examen"), h("span", { class: "tm-count" }, String(traps.length))),
      h("ul", { class: "tm-trap-grid" }, traps.map(x => h("li", { class: "tm-trap" }, h("span", { html: x }))))));
    out.append(aiCard(sid, t));
    return out;
  };
  window.__TEMAS_TEST__ = { compileExpr, normVis, ideaSplit };
}
