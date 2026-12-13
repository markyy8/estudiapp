/* ===== Estudiapp · núcleo: datos, estado, gamificación ===== */
"use strict";
/* Asignaturas, entregas y perfil salen de data/workspace.json (el "pack" de curso) y de las
   asignaturas que importa el usuario (IndexedDB). main.js los rellena con applyWorkspace() y
   addSubject() antes del primer render; se mutan en el sitio para que los demás módulos los vean.
   SUBJ_META[sid]: color, file, w (peso de cada parte en el simulacro: t test · w desarrollo · e ejercicios),
   min (nota mínima sobre 10 por parte), nEx (ejercicios/problemas), exTipo, minNote. */
const SUBJ_META = {};
const DEADLINES = [];
const SIDS = [];
let WS = { profile: {}, subjects: [], deadlines: [] };
const PALETTE = ["#14b8a6", "#8b5cf6", "#f97316", "#3b82f6", "#ec4899", "#eab308", "#22c55e", "#ef4444", "#06b6d4", "#a855f7"];
const META_DEFAULT = { w: { t: .5, w: .2, e: .3 }, min: {}, nEx: 1, minNote: "" };
function addSubject(meta) {
  if (!meta || !meta.id || SUBJ_META[meta.id]) return false;
  SUBJ_META[meta.id] = Object.assign({ color: PALETTE[SIDS.length % PALETTE.length] }, META_DEFAULT, meta);
  SIDS.push(meta.id); return true;
}
function removeSubject(sid) {
  const i = SIDS.indexOf(sid); if (i < 0) return;
  SIDS.splice(i, 1); delete SUBJ_META[sid]; delete SUBJ[sid];
}
function applyWorkspace(ws) {
  WS = Object.assign({ profile: {}, subjects: [], deadlines: [] }, ws || {});
  WS.profile = WS.profile || {};
  WS.subjects.forEach(addSubject);
  DEADLINES.push(...WS.deadlines.filter(d => d && d.id && d.sid && d.date));
}
/* contexto del curso para los prompts, p. ej. ' (2º de Ingeniería Informática, Universidad de X)' */
const courseCtx = () => WS.profile.course ? " (" + WS.profile.course + ")" : "";
const userName = () => ((S && S.settings && S.settings.nick) || WS.profile.name || "").trim();
let SUBJ = {};          // id -> datos de la asignatura
let LIB = [];           // biblioteca (carga perezosa)
let _libP = null;
let LIB_BASE = [];      // la de data/library.json; LIB = esa + la importada por el usuario (S.settings.library)
const userLib = () => (S && S.settings && Array.isArray(S.settings.library)) ? S.settings.library : [];
function mergeLib() { LIB = LIB_BASE.concat(userLib()); return LIB; }
function ensureLib() {
  return _libP || (_libP = fetch("data/library.json").then(r => r.ok ? r.json() : []).then(d => { LIB_BASE = Array.isArray(d) ? d : []; return mergeLib(); }).catch(() => { LIB_BASE = []; return mergeLib(); }));
}
let S = null;           // estado persistente
let CAP = { sample: null, db: null, uid: null, cloud: "local" };
// quién corrige: "Claude" dentro de Claude; fuera, platform/ai.js lo cambia a "la IA" (puede ser Gemini, OpenRouter…)
let AI_NAME = "Claude";
const aiName = cap => cap ? AI_NAME.charAt(0).toUpperCase() + AI_NAME.slice(1) : AI_NAME;

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* ---------- subíndices y superíndices ----------
   Convierte la notación de texto plano del material en <sub>/<sup>:
     w_n, c'_n, θ_n, t_fallo, x_{n-1}, ∫_{-T/2}^{T/2}, Σ_{n>=1}   → subíndice
     x^2, 10^-3, e^(-j·w_n·t), 2^{k}, (a^(n/2))²                → superíndice (sin los paréntesis de fuera)
   Solo toca texto: no entra en etiquetas ni en <code>, <pre>, <kbd>, <textarea>.
   El subíndice exige una base de una sola letra (no rompe snake_case ni O_RDWR, F_LOCK…).
   Solo envuelve texto ya presente con <sub>/<sup>: no crea otras etiquetas, así que no abre XSS. */
const MATH_SKIP = /^<(code|pre|kbd|samp|textarea|script|style)\b/i;
const reLetter = /[\p{L}]/u, reWord = /[\p{L}\p{M}\p{N}_]/u;
function scriptArg(t, i, kind) {
  const c = t[i];
  if (c === "{" || (c === "(" && kind === "^")) {
    const close = c === "{" ? "}" : ")"; let d = 0;
    for (let j = i; j < t.length && j - i < 80; j++) {
      if (t[j] === c) d++;
      else if (t[j] === close && --d === 0) return j > i + 1 ? { inner: t.slice(i + 1, j), end: j + 1 } : null;
    }
    return null;
  }
  const m = (kind === "^" ? /^[-−+]?[\p{L}\p{N}]{1,6}/u : /^[\p{L}\p{N}]{1,5}/u).exec(t.slice(i, i + 10));
  if (!m) return null;
  const end = i + m[0].length;
  if (end < t.length && reWord.test(t[end])) return null;       // n_atómico, my_variable_larga…
  if (kind === "_" && m[0].length > 1 && /^[A-Z]+$/.test(m[0]) && /[A-Z]/.test(t[i - 2])) return null; // O_RDWR, P_MIN
  return { inner: m[0], end };
}
// 2a_n, 10x_1: un coeficiente numérico delante de la letra no impide el subíndice (sí lo impide ab_c o var2x_n)
function coefBefore(t, j) { if (!/\d/.test(t[j] || "")) return false; while (j >= 0 && /[\d.,]/.test(t[j])) j--; return j < 0 || !reWord.test(t[j]); }
function scriptText(t) {
  if (t.indexOf("_") < 0 && t.indexOf("^") < 0) return t;
  let out = "", i = 0, lastEnd = -1;
  while (i < t.length) {
    const c = t[i];
    if ((c === "_" || c === "^") && i > 0) {
      const b = t[i - 1], bb = t[i - 2] || " ";
      let ok;
      if (lastEnd === i) ok = true;                                  // ∫_{a}^{b}: script tras script
      else if (c === "_") ok = /[∫∑Σ∏α-ωΑ-Ω]/.test(b) || (reLetter.test(b) && !reWord.test(bb) && !/['.>;]/.test(bb)) || (reLetter.test(b) && coefBefore(t, i - 2)) || (b === "'" && reLetter.test(bb) && !reWord.test(t[i - 3] || " "));
      else ok = /[\p{L}\p{N})\]|'²³]/u.test(b);
      const a = ok && scriptArg(t, i + 1, c);
      if (a) {
        const tag = c === "_" ? "sub" : "sup";
        out += "<" + tag + ">" + scriptText(a.inner) + "</" + tag + ">";
        i = lastEnd = a.end; continue;
      }
    }
    out += c; i++;
  }
  return out;
}
/* ---------- fórmulas en texto plano → notación matemática ----------
   El material escribe las fórmulas en texto plano: f = 1/T, w = 2·pi/T, sqrt(a_n^2 + b_n^2), Σ_{n>=1}, e^(-j·w_n·t).
   formulaHTML localiza esos tramos dentro de un texto ya escapado y los pinta como fórmula: fracciones apiladas,
   raíces con su barra, π, θ, ≤, ∞, Σ/∫ con sus límites… con HTML y CSS propios (clases .mx*, en index.html):
   sin librerías, sin fuentes que descargar y en el mismo paso que el resto del texto, así que no cuesta nada al abrir.
   Es prudente: un tramo solo se convierte si tiene algo claramente matemático (=, /, ^, _, π, √…) y no parece código
   (==, &&, ++) ni una abreviatura (E/S, y/o, I/O) ni una fecha (12/05/2026). Lo que no convierte sigue por scriptText. */
// sin xi, nu, eta, chi ni Pi: en el material suelen ser x_i, P_i… escritos sin guion bajo
const MX_GREEK = Object.assign(Object.create(null), { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", theta: "θ", kappa: "κ", lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Sigma: "Σ", Phi: "Φ", Omega: "Ω" });
const MX_FN = new Set(["sin", "cos", "tan", "sen", "tg", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "arctg", "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "sinc", "max", "min", "lim", "mod", "det", "rect", "sgn", "gcd", "mcd", "mcm"]);
const MX_OPS = Object.assign(Object.create(null), { "-": "−", "*": "·", ">=": "≥", "<=": "≤", "!=": "≠", "->": "→", "=>": "⇒", "<->": "⇔", "<=>": "⇔", "+-": "±", "...": "…", "~": "∼" });
const MX_REL = new Set(["=", "≤", "≥", "≠", "≈", "≡", "<", ">", "→", "⇒", "⇔", "∼", "∈", "+", "−", "±", ","]);
const MX_BIG = new Set(["Σ", "∑", "∏", "∫", "∮"]);
const MX_CONNECT = new Set(["a", "e", "o", "u", "y", "A", "E", "O", "Y", "I"]);
const MX_GREEK_CH = /^[α-ωΑ-Ωϑϕ]$/;
const mxEsc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const MX_MASK = /(?:https?:\/\/|www\.)[^\s<>"]+|[\w.~-]*\/[\w.~-]*\/[\w.~/-]*|[\w.-]+\.(?:pdf|txt|html?|php|docx?|pptx?|xlsx?|zip|java|py|sql|json|png|jpe?g)\b/gi;
function mxTokens(s) {
  if (!/[/.]/.test(s)) return mxTok(s);
  const T = []; let last = 0;
  for (const m of s.matchAll(MX_MASK)) { // enlaces, rutas y archivos: tal cual
    // a/b/c sin letras seguidas sí puede ser fórmula: solo se protege si parece una ruta, un archivo o una fecha
    if (!/[a-z]{2}|:\/\/|\.\w|\d\/\d+\/\d/i.test(m[0])) continue;
    T.push(...mxTok(s.slice(last, m.index)), { t: "x", v: m[0] }); last = m.index + m[0].length;
  }
  return last ? T.concat(mxTok(s.slice(last))) : mxTok(s);
}
function mxTok(s) {
  const T = []; const re = /([  \t]+)|(\d+(?:[.,]\d+)?)|([ΣΠ](?=[_^]))|([\p{L}]+)|(<->|<=>|>=|<=|!=|==|->|=>|\+-|\.\.\.|&&|\|\||\+\+|--)|([-+−=<>≤≥≠≈≡·*×÷/^_()[\]{}|!'∞→⇒⇔±∑∫∮∏√∂∇∈~,])|([\s\S])/uy;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) T.push({ t: "sp", v: m[1] });
    else if (m[2]) T.push({ t: "num", v: m[2] });
    else if (m[3]) T.push({ t: "op", v: "Σ" === m[3] ? "Σ" : "∏" });
    else if (m[4]) T.push({ t: "word", v: m[4] });
    else if (m[5] || m[6]) T.push({ t: "op", v: m[5] || m[6] });
    else T.push({ t: "x", v: m[7] });
  }
  return T;
}
// ¿esta palabra puede ir dentro de una fórmula?
function mxWordOk(T, k) {
  const w = T[k].v, nx = T[k + 1], pv = T[k - 1];
  const opNear = () => { let a = k - 1; while (a >= 0 && T[a].t === "sp") a--; let b = k + 1; while (b < T.length && T[b].t === "sp") b++;
    const isOp = x => x && x.t === "op" && !"(),'|".includes(x.v); return isOp(T[a]) || isOp(T[b]); };
  if (MX_GREEK[w] || MX_FN.has(w) || w === "sqrt" || w === "inf") return true;
  if (w.length === 1) return MX_CONNECT.has(w) ? opNear() || (nx && (nx.t === "num" || nx.v === "_" || nx.v === "^")) : true;
  if (MX_GREEK_CH.test(w[0]) && w.length <= 2) return true;
  if (nx && nx.t === "op" && nx.v === "^") return true;
  if (w.length <= 3 && /^[A-Z]+[a-z]?$/.test(w) && (opNear() || (nx && nx.v === "("))) return w.length <= 2 || opNear(); // AB = …, f_c…
  return false;
}
// tramos candidatos: [inicio, fin) en T
function mxRuns(T) {
  const ok = new Array(T.length).fill(false); let depth = 0;
  for (let k = 0; k < T.length; k++) {
    const x = T[k];
    if (x.t === "x") { depth = 0; continue; }
    if (x.t === "op" && "([{".includes(x.v)) depth++;
    if (x.t === "op" && ")]}".includes(x.v)) depth = Math.max(0, depth - 1);
    if (x.v === "·" && T[k - 1] && T[k - 1].t === "sp" && T[k + 1] && T[k + 1].t === "sp") { depth = 0; continue; } // «Nivel 3 · 40 XP»: separador, no producto
    if (x.t === "sp" || x.t === "num") ok[k] = true;
    else if (x.t === "word") ok[k] = mxWordOk(T, k);
    else if (x.v === ",") ok[k] = depth > 0 && !(T[k + 1] && T[k + 1].t === "sp");
    else ok[k] = true;
    // _ y ^: su argumento va con ellos (t_fallo, x_{max}, e^(…)); si no vale como índice, el _ corta la fórmula
    if (x.t === "op" && (x.v === "_" || x.v === "^")) {
      const a = T[k + 1], b = T[k - 1];
      if (!a || a.t === "sp" || !b || b.t === "sp" || b.t === "x" || (b.t === "op" && !")]}|'∫∑Σ∏".includes(b.v)) || (x.v === "_" && b.t === "num")) { ok[k] = false; continue; }
      if (x.v === "_" && a.t === "num" && a.v.length > 2) { ok[k] = false; continue; }
      if (x.v === "_" && T[k - 2] && T[k - 2].t === "num" && T[k - 3] && T[k - 3].t === "word") { ok[k] = false; continue; } // v2x_n
      if (x.v === "_" && ((T[k + 2] && T[k + 2].v === "_") || (T[k - 2] && T[k - 2].v === "_"))) { ok[k] = false; continue; } // n_max_procs
      if (a.t === "word") {
        const lim = x.v === "_" ? 5 : 6;
        if (a.v.length > lim || (x.v === "_" && a.v.length > 1 && /^[A-Z]+$/.test(a.v) && /^[A-Z]$/.test(b.v)) || (x.v === "_" && b.t === "word" && b.v.length > 1 && !MX_GREEK[b.v] && !MX_FN.has(b.v) && !MX_GREEK_CH.test(b.v))) { ok[k] = false; continue; }
        ok[k + 1] = true; k++;
      } else if (a.t === "op" && "({".includes(a.v)) {
        const close = a.v === "(" ? ")" : "}"; let d = 0, j = k + 1;
        for (; j < T.length && j - k < 60; j++) { if (T[j].v === a.v) d++; else if (T[j].v === close && --d === 0) break; }
        if (j >= T.length || d !== 0) { ok[k] = false; continue; }
        for (let q = k + 1; q <= j; q++) ok[q] = T[q].t !== "x";
        if (ok.slice(k + 1, j + 1).some(v => !v)) { ok[k] = false; continue; }
        k = j;
      }
    }
  }
  const runs = []; let a = -1;
  for (let k = 0; k <= T.length; k++) {
    if (k < T.length && ok[k]) { if (a < 0) a = k; }
    else if (a >= 0) { runs.push([a, k]); a = -1; }
  }
  return runs;
}
const MX_LEAD_BAD = new Set(["=", "/", "·", "*", "×", "÷", "^", "_", ")", "]", "}", "<", ">", "≤", "≥", "≠", ",", "'", "!", "→", "⇒", "->", "=>", ">=", "<=", "!="]);
const MX_TRAIL_BAD = new Set(["=", "/", "·", "*", "×", "÷", "^", "_", "(", "[", "{", "<", ">", "≤", "≥", "≠", ",", "+", "-", "−", "→", "⇒", "->", "=>", ">=", "<=", "!=", "√", "Σ", "∑", "∫"]);
function mxTrim(T, a, b) {
  for (let changed = true; changed && a < b;) {
    changed = false;
    while (a < b && (T[a].t === "sp" || (T[a].t === "op" && (MX_LEAD_BAD.has(T[a].v) || ("+-−".includes(T[a].v) && T[a + 1] && T[a + 1].t === "sp"))))) { a++; changed = true; }
    while (b > a && (T[b - 1].t === "sp" || (T[b - 1].t === "op" && MX_TRAIL_BAD.has(T[b - 1].v)))) { b--; changed = true; }
    // paréntesis sin pareja en un extremo: «(p. ej. f = 1/T)» deja «f = 1/T)»
    let d = 0, minD = 0;
    for (let k = a; k < b; k++) { const v = T[k].v; if (T[k].t !== "op") continue; if ("([{".includes(v)) d++; else if (")]}".includes(v)) { d--; minD = Math.min(minD, d); } }
    if (d !== 0 || minD < 0) {
      if (minD < 0 && T[b - 1].t === "op" && ")]}".includes(T[b - 1].v)) { b--; changed = true; }
      else if (d > 0 && T[a].t === "op" && "([{".includes(T[a].v)) { a++; changed = true; }
      else { // «rad/s (f_AB = 1/tau Hz)»: se parte por el paréntesis sin pareja y se prueba cada lado
        let q = -1, dd = 0; const open = [];
        for (let k = a; k < b && q < 0; k++) { const v = T[k].v; if (T[k].t !== "op") continue; if ("([{".includes(v)) open.push(k); else if (")]}".includes(v)) { if (open.length) open.pop(); else q = k; } }
        if (q < 0) q = open[0];
        if (q == null || q < 0) return [];
        return [...mxTrim(T, a, q), ...mxTrim(T, q + 1, b)];
      }
    }
  }
  return a < b ? [[a, b]] : [];
}
// ¿merece la pena pintarlo como fórmula?
function mxWorth(R) {
  const v = R.filter(x => x.t !== "sp");
  if (v.some(x => x.t === "op" && ["==", "&&", "||", "++", "--"].includes(x.v))) return false;
  if (v.length === 1) return v[0].t === "word" && /^[a-z]/.test(v[0].v) && !!MX_GREEK[v[0].v];
  // comillas de SQL o de código (B='b', a=''): no es una prima
  if (v.some((x, k) => x.v === "'" && !(v[k - 1] && (v[k - 1].t === "word" || ")]'".includes(v[k - 1].v)) && R[R.indexOf(x) - 1] === v[k - 1]))) return false;
  // fechas dentro de la fórmula: (30/01/2027) = 15
  if (v.some((x, k) => x.t === "num" && v[k + 1] && v[k + 1].v === "/" && v[k + 2] && v[k + 2].t === "num" && v[k + 3] && v[k + 3].v === "/" && v[k + 4] && v[k + 4].t === "num")) return false;
  const strong = v.filter(x => x.t === "op" ? /^[=≤≥≠≈≡<>/^_√·×±∞∑∫∏Σ]$|^(>=|<=|!=|\+-|<->|<=>)$/.test(x.v) : x.t === "word" && (MX_GREEK[x.v] || x.v === "sqrt" || x.v === "inf" || MX_GREEK_CH.test(x.v[0])));
  if (!strong.length) return false;
  if (strong.every(x => x.v === "/")) {
    // solo barras: E/S, y/o, I/O, TCP/IP, 12/05/2026 se quedan como están
    const parts = []; let cur = [];
    v.forEach(x => { if (x.v === "/") { parts.push(cur); cur = []; } else cur.push(x); }); parts.push(cur);
    if (parts.length > 2 && parts.every(p => p.length === 1 && p[0].t === "num")) return false;
    if (parts.every(p => p.length === 1 && p[0].t === "word")) return false;
    // una sola barra entre dos cosas cortas: 5/6, n/3, 1/1000; no 2026/27, 383/mod, 15/T3, MHz/s
    const simple = p => (p.length === 1 && (p[0].t === "num" ? p[0].v.length <= 4 : p[0].v.length === 1)) || (p.length > 2 && p[0].v === "(" && p[p.length - 1].v === ")");
    if (parts.length !== 2 || !parts.every(simple)) return false;
    if (parts[0][0].t === "num" && parts[0][0].v.length === 4 && parts[1][0].t === "num" && parts[1][0].v.length <= 2) return false;
  }
  if (strong.every(x => x.v === "_" || x.v === "^")) return true;
  return true;
}
/* ---- de tokens a HTML ---- */
function mxParse(R) {
  const T = R; let i = 0, gap = false, bars = 0; // gap: había un espacio antes de lo que devuelve peek (n log n, lim 2/√n)
  const peek = () => { gap = false; while (i < T.length && T[i].t === "sp") { i++; gap = true; } return T[i]; };
  const atEnd = () => !peek();
  const isOp = (x, s) => x && x.t === "op" && s.includes(x.v);
  const g = (cls, inner) => '<span class="' + cls + '">' + inner + "</span>";
  // un grupo (…) devuelve {h, inner, paren}
  function group(open) {
    const close = { "(": ")", "[": "]", "{": "}" }[open];
    i++; const inner = expr(close); const c = peek(); if (c && c.v === close) i++;
    const tall = /mfrac|mbig|msqrt/.test(inner);
    const o = open === "{" ? "{" : open, cl = close;
    return { h: g("mp" + (tall ? " tall" : ""), mxEsc(o)) + inner + g("mp" + (tall ? " tall" : ""), mxEsc(cl)), inner, paren: true, brace: open === "{" };
  }
  function scriptArg(kind) {
    const x = peek(); if (!x) return "";
    if (isOp(x, "({")) { const gr = group(x.v); return gr.inner; }
    if (isOp(x, "-−+")) { i++; const y = scriptArg(kind); return g("mo un", MX_OPS[x.v] || x.v) + y; }
    if (x.t === "word" && x.v.length > 1 && !MX_GREEK[x.v] && x.v !== "inf") { i++; return g("mt", mxEsc(x.v)); }
    const a = atom(); return a ? a.h : "";
  }
  function atom() {
    const x = peek(); if (!x) return null;
    if (x.t === "num") { i++; return { h: g("mn", x.v) }; }
    if (x.t === "word") {
      i++; const w = x.v;
      if (w === "sqrt") { const y = peek(); if (y && isOp(y, "(")) { const gr = group("("); return { h: rad(gr.inner) }; } return { h: g("mfn", "sqrt") }; }
      if (w === "inf") return { h: g("mn", "∞") };
      if (MX_GREEK[w]) return { h: g(w === "pi" || w === "Pi" ? "mn" : "mi", MX_GREEK[w]) };
      if (MX_FN.has(w)) { const y = T[i]; if ((w === "log" || w === "lg") && y && y.t === "num" && /^\d{1,2}$/.test(y.v)) { i++; return { h: g("mfn", w) + "<sub>" + g("mn", y.v) + "</sub>" }; } return { h: g("mfn", w), fn: true }; }
      if (w.length === 1 || (MX_GREEK_CH.test(w[0]) && w.length === 1)) {
        const y = T[i];
        if (y && y.t === "num" && /^\d{1,2}$/.test(y.v)) { i++; return { h: g("mi", mxEsc(w)) + "<sub>" + g("mn", y.v) + "</sub>" }; } // a0 → a₀
        return { h: g("mi", mxEsc(w)) };
      }
      if (MX_GREEK_CH.test(w[0])) return { h: g("mi", mxEsc(w[0])) + (w.length > 1 ? g("mi", mxEsc(w.slice(1))) : "") };
      return { h: g("mt", mxEsc(w)) };
    }
    if (x.t === "op") {
      if ("([{".includes(x.v)) return group(x.v);
      if (x.v === "√") { i++; const y = peek(); if (y && isOp(y, "(")) { const gr = group("("); return { h: rad(gr.inner) }; } const a = factor(); return { h: rad(a ? a.h : "") }; }
      if (MX_BIG.has(x.v)) { i++; return { h: x.v === "∑" ? "Σ" : x.v, big: true }; }
      if (x.v === "∞") { i++; return { h: g("mn", "∞") }; }
      if (x.v === "|") { // |c_n|, |c_n/T|^2: si hay otra barra después, es un valor absoluto
        const j = T.indexOf(T.slice(i + 1).find(y => y.v === "|") || null, i + 1);
        if (j > i + 1) { i++; bars++; const inner = expr("|"); bars--; const c = peek(); if (c && c.v === "|") i++; return { h: g("mp", "|") + inner + g("mp", "|") }; }
        i++; return { h: g("mp", "|") };
      }
      if (x.v === "∂" || x.v === "∇") { i++; return { h: g("mi", x.v) }; }
    }
    return null;
  }
  const rad = inner => g("msqrt", g("mrad", "√") + g("mrc", inner));
  function factor() {
    const a = atom(); if (!a) return null;
    let sup = null, sub = null, prime = "";
    for (;;) {
      const y = T[i]; // sin saltar espacios: x ^2 no es potencia
      if (y && y.t === "op" && y.v === "^" && sup == null) { i++; sup = scriptArg("^"); }
      else if (y && y.t === "op" && y.v === "_" && sub == null) { i++; sub = scriptArg("_"); }
      else if (y && y.t === "op" && y.v === "'") { i++; prime += "′"; }
      else if (y && y.t === "op" && y.v === "!" && !(T[i + 1] && T[i + 1].v === "=")) { i++; prime += "!"; }
      else break;
    }
    if (a.big) {
      const op = g("mbop" + (a.h === "∫" || a.h === "∮" ? " int" : ""), a.h);
      if (a.h === "∫" || a.h === "∮") return { h: op + (sup != null || sub != null ? g("mss", g("msup", sup || "") + g("msub", sub || "")) : "") };
      return { h: sup != null || sub != null ? g("mbig", g("mlim", sup || "") + op + g("mlim", sub || "")) : op };
    }
    let h = a.h + prime;
    if (sup != null && sub != null) h += g("mss", g("msup", sup) + g("msub", sub));
    else if (sup != null) h += "<sup>" + sup + "</sup>";
    else if (sub != null) h += "<sub>" + sub + "</sub>";
    return { h, paren: a.paren && sup == null && sub == null && !prime, inner: a.inner };
  }
  const strip = f => (f.paren && !f.brace ? f.inner : f.h);
  // producto: factores seguidos (con ·, *, × o pegados) y / que parte en fracción lo que lleva a su izquierda
  function product() {
    let acc = [], accF = null;
    for (;;) {
      const x = peek(); if (!x || (x.v === "|" && bars > 0 && acc.length)) break; // la barra que cierra |…|
      if (isOp(x, "/÷") && acc.length) {
        i++; const d = factor(); if (!d) { acc.push(g("mo", "/")); break; }
        // el numerador empieza tras el último espacio: «3·10^8 m/s» es 3·10⁸ · (m/s), «log n/√n» es log (n/√n)
        const cut = acc.lastIndexOf('<span class="msp"></span>') + 1;
        const head = acc.slice(0, cut), top = acc.slice(cut);
        const num = top.length === 1 && accF && accF.paren && !cut ? strip(accF) : top.join("");
        acc = [...head, g("mfrac", g("mnum", num) + g("mden", strip(d)))]; accF = null; continue;
      }
      if (isOp(x, "·*×") && acc.length) { i++; acc.push(g("mdot", x.v === "×" ? "×" : "·")); accF = null; continue; }
      const sp = gap && acc.length && !/mdot|mo/.test(acc[acc.length - 1].slice(0, 20));
      const f = factor(); if (!f) break;
      if (sp) acc.push('<span class="msp"></span>');
      acc.push(f.h); accF = acc.length === 1 ? f : null;
    }
    return acc.join("");
  }
  function expr(close) {
    let out = "";
    for (let guard = 0; guard < 400; guard++) {
      const x = peek(); if (!x || (close && x.v === close)) break;
      if (x.t === "op" && (MX_REL.has(x.v) || MX_REL.has(MX_OPS[x.v] || "") || ["-", ">=", "<=", "!=", "->", "=>", "<->", "<=>", "+-", "~"].includes(x.v))) {
        i++; const s = MX_OPS[x.v] || x.v;
        out += x.v === "," ? g("mo cm", ",") : g("mo" + (out ? "" : " un"), mxEsc(s)); continue;
      }
      const p = product();
      if (!p) { const y = peek(); if (!y || (close && y.v === close)) break; i++; out += g("mo", mxEsc(MX_OPS[y.v] || y.v)); continue; }
      out += p;
    }
    return out;
  }
  const out = expr(null);
  if (i < T.length && !atEnd()) throw new Error("mx: resto sin leer");
  return out;
}
function formulaHTML(s) {
  if (!/[\/^_=√πΣ∑∫·≤≥<>&]|pi|sqrt|theta|lambda|omega|alpha|beta|delta|sigma|tau|inf/.test(s)) return null;
  if (/&(?!(lt|gt|amp|quot|#39|nbsp);)/.test(s)) return null;
  const raw = s.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (m, e) => ({ lt: "<", gt: ">", amp: "&", quot: '"', "#39": "'", nbsp: " " }[e]));
  const T = mxTokens(raw); const runs = mxRuns(T); let out = "", last = 0, any = false;
  for (const [a0, b0] of runs) {
    for (const [a, b] of mxTrim(T, a0, b0)) {
    const R = T.slice(a, b);
    if (!mxWorth(R)) continue;
    let html; try { html = mxParse(R); } catch (e) { continue; }
    out += scriptText(esc(T.slice(last, a).map(x => x.v).join(""))) + '<span class="mx">' + html + "</span>";
    last = b; any = true;
  } }
  if (!any) return null;
  return out + scriptText(esc(T.slice(last).map(x => x.v).join("")));
}
const MX_HINT = /[_^\/=√πΣ∑∫·≤≥]|&[lg]t;|pi|sqrt|theta|lambda|omega|alpha|beta|delta|sigma|tau|inf/;
function mathify(html) {
  if (typeof html !== "string" || !MX_HINT.test(html)) return html;
  const parts = html.split(/(<[^>]*>)/); let skip = 0;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (k % 2) { if (MATH_SKIP.test(p)) skip++; else if (skip && /^<\/(code|pre|kbd|samp|textarea|script|style)\b/i.test(p)) skip--; }
    else if (!skip && p) parts[k] = formulaHTML(p) ?? scriptText(p);
  }
  return parts.join("");
}
/* ---------- Markdown y LaTeX que se cuelan en textos de la IA ----------
   tidyMd: en el texto de un HTML (fuera de etiquetas y de <code>/<pre>) convierte **negrita**, __negrita__ y *cursiva*
   en <b>/<i>, y quita los $…$ / \(…\) de las fórmulas cambiando los comandos de LaTeX más comunes por su símbolo
   (a_n y x^2 los pinta luego mathify como subíndice y superíndice). Como mathify, solo envuelve texto ya escapado.
   mdBlocks: texto plano de la IA → HTML seguro (escapa todo; bloques ``` y `código`, títulos #, viñetas, separadores).
   aiHTML: las dos cosas más mathify, para poner directamente en innerHTML (respuestas que llegan por partes). */
const TEX = { cdot: "·", times: "×", div: "÷", pm: "±", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", infty: "∞", to: "→", rightarrow: "→", Rightarrow: "⇒", leftarrow: "←", Leftrightarrow: "⇔", iff: "⇔", implies: "⇒",
  sum: "Σ", prod: "∏", int: "∫", partial: "∂", nabla: "∇", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", cup: "∪", cap: "∩", emptyset: "∅", forall: "∀", exists: "∃", neg: "¬", land: "∧", lor: "∨", wedge: "∧", vee: "∨", oplus: "⊕", ldots: "…", cdots: "⋯", dots: "…", circ: "∘", deg: "°",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", theta: "θ", lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", omega: "ω", Delta: "Δ", Sigma: "Σ", Omega: "Ω", Phi: "Φ", Gamma: "Γ", Lambda: "Λ", Pi: "Π", Theta: "Θ" };
function texText(t) {
  for (let i = 0; i < 4 && /\\(frac|sqrt)\{/.test(t); i++) t = t.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (m, a, b) => (a.length > 1 ? "(" + a + ")" : a) + "/" + (b.length > 1 ? "(" + b + ")" : b)).replace(/\\sqrt\{([^{}]*)\}/g, "√($1)");
  return t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|textbf)\{([^{}]*)\}/g, "$1").replace(/\\(left|right|displaystyle|,|;|!|quad|qquad)\b/g, " ").replace(/\\([a-zA-Z]+)/g, (m, w) => TEX[w] || m).replace(/\\([{}%&#_])/g, "$1").replace(/[ \t]{2,}/g, " ");
}
function tidyText(t) {
  if (t.indexOf("$") >= 0) t = t.replace(/\$\$([^$]{1,400})\$\$|\$([^$\n]{1,160})\$/g, (m, a, b) => { const x = a || b; return /[_^\\=+<>]|^\s*\w\s*$/.test(x) ? texText(x.trim()) : m; });
  if (t.indexOf("\\") >= 0) t = t.replace(/\\\(([\s\S]{1,200}?)\\\)|\\\[([\s\S]{1,400}?)\\\]/g, (m, a, b) => texText((a || b).trim()));
  if (t.indexOf("\\") >= 0 && /\\(frac|sqrt)\{|\\[a-zA-Z]+(?![a-zA-Z])/.test(t)) t = t.replace(/\\(frac|sqrt)\{[^{}]*\}(\{[^{}]*\})?|\\[a-zA-Z]+(?![a-zA-Z])/g, m => { const r = texText(m); return r; });
  if (t.indexOf("**") >= 0) t = t.replace(/\*\*(?=\S)([\s\S]{0,300}?\S)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "");
  if (t.indexOf("__") >= 0) t = t.replace(/(^|[\s(¿¡"'«])__(?=\S)([^_\n]{0,300}?\S)__(?=$|[\s.,;:!?)"'»])/g, "$1<b>$2</b>");
  if (t.indexOf("*") >= 0) t = t.replace(/(^|[\s(¿¡"'«])\*(?=[^\s*])([^*\n]{0,200}?[^\s*])\*(?=$|[\s.,;:!?)"'»])/g, "$1<i>$2</i>");
  return t;
}
function tidyMd(html) {
  if (typeof html !== "string" || !/\*\*|__|\$|\\[(\[a-zA-Z]|\s\*\S/.test(html)) return html;
  const parts = html.split(/(<[^>]*>)/); let skip = 0;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (k % 2) { if (MATH_SKIP.test(p)) skip++; else if (skip && /^<\/(code|pre|kbd|samp|textarea|script|style)\b/i.test(p)) skip--; }
    else if (!skip && p) parts[k] = tidyText(p);
  }
  return parts.join("");
}
function mdBlocks(text) {
  const keep = []; const hold = x => "\u0000" + (keep.push(x) - 1) + "\u0000";
  let t = esc(String(text ?? "")).replace(/\r\n?/g, "\n");
  t = t.replace(/```[\w+-]*\n?([\s\S]*?)(?:```|$)/g, (m, c) => hold("<code>" + c.replace(/\n$/, "") + "</code>"));
  t = t.replace(/`([^`\n]{1,200})`/g, (m, c) => hold("<code>" + c + "</code>"));
  t = t.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/gm, "<b>$1</b>")
    .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "")
    .replace(/^([ \t]*)[-*+][ \t]+/gm, "$1• ")
    .replace(/^&gt;[ \t]?/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]).trim();
}
const aiHTML = text => mathify(tidyMd(mdBlocks(text)));
// para pegar en los prompts de texto libre: así la IA ni siquiera lo escribe
const PLAIN_TXT = " Escribe en texto plano: sin Markdown (nada de **, __, # ni listas con asteriscos) y sin LaTeX ni signos $; para subíndices escribe a_n o x_{n-1}, para potencias x^2, fracciones como a/b o (a+b)/(c+d), raíces como sqrt(x) y pi (la app las pinta como fórmulas).";
// título con un «?» al lado: la explicación de la página queda plegada en vez de ocupar media pantalla
function helpTitle(title, text) {
  const p = h("p", { class: "muted help-txt" }, text); p.hidden = true;
  const b = h("button", { type: "button", class: "help-q", title: "¿Qué es esto?", "aria-label": "¿Qué es esto?", "aria-expanded": "false",
    onclick: () => { p.hidden = !p.hidden; b.setAttribute("aria-expanded", String(!p.hidden)); b.classList.toggle("on", !p.hidden); } }, "?");
  return { h1: h("h1", { class: "has-help" }, title, b), p };
}
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "html") el.innerHTML = mathify(tidyMd(v));
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") { for (const p in v) { if (v[p] == null) continue; if (p.startsWith("--")) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; } } // Object.assign ignora las variables CSS (--c)
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const todayKey = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const dayMs = 864e5;
function daysUntil(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d), n = new Date(); n.setHours(0, 0, 0, 0);
  return Math.round((t - n) / dayMs);
}
// toLocaleDateString crea un formateador nuevo en cada llamada (lento: el mapa de actividad lo llama cientos de veces); se reutilizan
const DTF = {};
const dateFmt = (d, o) => { const k = o ? JSON.stringify(o) : ""; return (DTF[k] || (DTF[k] = new Intl.DateTimeFormat("es-ES", o))).format(d); };
const fmtDate = iso => { if (!iso) return "—"; const [y, m, d] = iso.split("-").map(Number); return dateFmt(new Date(y, m - 1, d), { weekday: "short", day: "numeric", month: "short" }); };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const strip = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
function seeded(seed) { let x = 0; for (const c of seed) x = (x * 31 + c.charCodeAt(0)) >>> 0; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }

/* ---------- estado ---------- */
function blank() {
  return {
    v: 1, updatedAt: 0, xp: 0, days: {}, bestStreak: 0, totalAnswered: 0, totalCorrect: 0, bestCombo: 0,
    flashReviews: 0, focusSessions: 0, gens: 0,
    tests: {}, flash: {}, written: {}, ex: {}, sims: [], ach: {}, quests: null, gen: {}, flags: {}, plan: { days: {} },
    settings: { goal: 150, strict: "normal", exams: {}, hours: 5, deadlines: {}, doneDl: {} },
  };
}
function dayRec(k = todayKey()) { return S.days[k] || (S.days[k] = { xp: 0, q: 0, ok: 0, min: 0, subj: [] }); }

const LS_KEY = "hub-semestre-v1";
/* Copia local. Varias pestañas comparten localStorage: una pestaña solo escribe si tiene cambios propios
   (lsDirty) y, si otra pestaña guardó entretanto, funde esa copia antes de escribir. Antes, una pestaña
   antigua que se cerraba (pagehide) devolvía el progreso a lo que tenía al abrirse. */
let lsRaw = null, lsDirty = false;
function loadLocal() { try { const raw = localStorage.getItem(LS_KEY); lsRaw = raw; const s = JSON.parse(raw || "null"); if (s && s.v === 1) return s; } catch (e) { } return null; }
let saveTimer = null, dirty = new Set(["core"]), saving = false, lsQueued = false;
function flushLocal() {
  lsQueued = false; if (!S || !lsDirty) return;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw && raw !== lsRaw) { try { const d = JSON.parse(raw); if (d && d.v === 1) absorb(d); } catch (e) { } }
    const out = JSON.stringify(S); localStorage.setItem(LS_KEY, out); lsRaw = out; lsDirty = false;
    if (lsFail) saveFailed(null);
  } catch (e) { saveFailed(e); }
}
/* Si el navegador no deja escribir (almacenamiento lleno, modo privado…), antes el error se tragaba: la app
   enseñaba el progreso nuevo pero al recargar volvía el último que sí se guardó. Ahora se avisa con una barra fija
   (una sola, aunque persist() se llame muchas veces), la barra superior marca «Sin guardar», se reintenta cada
   20 s y se puede copiar la copia de seguridad del estado vivo. Al volver a guardarse, la barra desaparece. */
let lsFail = null, lsRetry = null;
const isQuota = e => !!e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014 || /quota/i.test(String(e.message || "")));
function saveFailed(e) {
  const was = lsFail; lsFail = e || null;
  clearInterval(lsRetry); lsRetry = null;
  if (lsFail) lsRetry = setInterval(() => { lsDirty = true; flushLocal(); }, 20000);
  if (!!was === !!lsFail) return;
  try {
    if (typeof renderTop === "function") renderTop();
    if (lsFail) showSaveFail(); else { const b = document.getElementById("savefail"); if (b) b.remove(); if (typeof toast === "function") toast("Progreso guardado de nuevo en este dispositivo"); }
  } catch (er) { }
}
// hueco sobre la barra inferior del móvil (si se ve), para que el aviso no la tape
function barGap() { try { const mb = document.querySelector(".mobilebar"); return mb && getComputedStyle(mb).display !== "none" && !document.documentElement.classList.contains("nb-open") ? 90 : 12; } catch (e) { return 12; } }
function showSaveFail() {
  if (typeof document === "undefined" || !document.body || document.getElementById("savefail") || typeof h !== "function") return;
  const why = isQuota(lsFail) ? "El almacenamiento de este dispositivo está lleno." : "El navegador no deja guardar datos en este dispositivo.";
  const copy = h("button", { class: "btn sm" }, "Copiar copia de seguridad");
  copy.addEventListener("click", async () => {
    const txt = JSON.stringify(S);
    try { await navigator.clipboard.writeText(txt); copy.textContent = "Copiado"; }
    catch (er) { const ta = h("textarea", { rows: 3, readonly: "", "aria-label": "Copia de seguridad" }); ta.value = txt; bar.append(ta); ta.select(); copy.textContent = "Cópialo del cuadro"; }
  });
  const bar = h("div", { id: "savefail", class: "glass", role: "alert", style: { position: "fixed", left: "12px", right: "12px", bottom: "calc(" + barGap() + "px + env(safe-area-inset-bottom, 0px))", zIndex: "9999", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px", border: "1px solid var(--red)", maxWidth: "560px", margin: "0 auto" } },
    h("b", null, "Tu progreso no se está guardando"),
    h("span", { class: "small" }, h("span", null, why), " ", h("span", null, "Lo que hagas ahora se perderá al cerrar la app si no liberas espacio.")),
    h("div", { class: "row" }, h("button", { class: "btn sm pri", onclick: () => { lsDirty = true; flushLocal(); if (lsFail && typeof toast === "function") toast("Sigue sin poder guardarse"); } }, "Reintentar"), copy));
  document.body.append(bar);
}
try {
  window.addEventListener("storage", e => {
    if (e.key !== LS_KEY || !e.newValue || !S) return;
    try { const d = JSON.parse(e.newValue); if (d && d.v === 1) { absorb(d); lsRaw = e.newValue; if (typeof renderTop === "function") renderTop(); } } catch (er) { }
  });
} catch (e) { }
function persist(parts) {
  lsDirty = true;
  S.updatedAt = Date.now();
  (parts || ["core", ...SIDS]).forEach(p => dirty.add(p));
  if (!lsQueued) { lsQueued = true; queueMicrotask(flushLocal); }
  clearTimeout(saveTimer); saveTimer = setTimeout(flushCloud, 2500);
}
function splitState() {
  const core = {}; const per = {}; SIDS.forEach(s => per[s] = { tests: {}, flash: {}, written: {}, ex: {}, gen: {} });
  for (const k in S) if (!["tests", "flash", "written", "ex", "gen"].includes(k)) core[k] = S[k];
  for (const coll of ["tests", "flash", "written", "ex"]) for (const k in S[coll]) { const sid = k.split(":")[0].split("-")[0]; const tgt = per[sid] || per[SIDS[0]]; if (tgt) tgt[coll][k] = S[coll][k]; }
  for (const k in S.gen) { const sid = k.split(":")[0]; if (per[sid]) per[sid].gen[k] = S.gen[k]; }
  return { core, per };
}
/* ---------- fusión de progreso entre dispositivos ----------
   Antes, al abrir la app, ganaba entera la copia con el updatedAt más reciente (la local o la de la nube).
   Cualquier dispositivo con menos progreso que guardase algo (un ajuste, una marca de chat leído…) quedaba
   "más nuevo" y, al recargar tras una actualización, el otro dispositivo cogía su copia y perdía XP y nivel.
   Ahora las dos copias se fusionan: el progreso (XP, días, respuestas, logros, simulacros…) nunca baja;
   solo los ajustes y lo que no es progreso siguen a la copia más reciente.
   Reiniciar o importar una copia sube S.epoch: entre épocas distintas manda la más nueva, sin fusionar. */
const nn = x => (typeof x === "number" && isFinite(x) ? x : 0);
const recTime = r => (r && typeof r === "object") ? Math.max(nn(r.last) > 1e11 ? r.last : 0, nn(r.at)) : 0; // en escritas, last es la nota
function pickRec(a, b, aNewer) {
  if (a == null) return b; if (b == null) return a;
  if (typeof a !== "object" || typeof b !== "object") return aNewer ? a : b;
  if (nn(a.a) !== nn(b.a)) return nn(a.a) > nn(b.a) ? a : b;            // tests: más intentos
  const ta = recTime(a), tb = recTime(b);
  if (ta !== tb) return ta > tb ? a : b;                                  // flash, escritas: la más reciente
  if (!!a.solved !== !!b.solved) return a.solved ? a : b;                 // ejercicios: resuelto gana
  return aNewer ? a : b;
}
function mergeMap(a, b, aNewer, fn) {
  const o = {}; a = a || {}; b = b || {};
  for (const k in b) o[k] = b[k];
  for (const k in a) o[k] = k in b ? (fn || pickRec)(a[k], b[k], aNewer) : a[k];
  return o;
}
function mergeDays(a, b) {
  return mergeMap(a, b, true, (x, y) => {
    const o = Object.assign({}, y, x);
    for (const f of ["xp", "q", "ok", "min"]) o[f] = Math.max(nn(x[f]), nn(y[f]));
    o.subj = [...new Set([...(x.subj || []), ...(y.subj || [])])];
    return o;
  });
}
function mergeState(a, b) {
  a = Object.assign(blank(), a || {}); b = Object.assign(blank(), b || {});
  if (nn(a.epoch) !== nn(b.epoch)) return nn(a.epoch) > nn(b.epoch) ? a : b;
  const aNewer = nn(a.updatedAt) >= nn(b.updatedAt), nw = aNewer ? a : b, od = aNewer ? b : a;
  const m = Object.assign({}, od, nw);                                    // lo que no es progreso: la más reciente
  m.updatedAt = Math.max(nn(a.updatedAt), nn(b.updatedAt));
  m.days = mergeDays(a.days, b.days);
  const dayXp = Object.values(m.days).reduce((s, d) => s + nn(d && d.xp), 0);
  m.xp = Math.max(nn(a.xp), nn(b.xp), dayXp);
  for (const f of ["bestStreak", "totalAnswered", "totalCorrect", "bestCombo", "flashReviews", "focusSessions", "gens"]) m[f] = Math.max(nn(a[f]), nn(b[f]));
  for (const f of ["tests", "flash", "written", "ex", "flags"]) m[f] = mergeMap(a[f], b[f], aNewer);
  m.gen = mergeMap(a.gen, b.gen, aNewer, (x, y) => (Array.isArray(x) && Array.isArray(y) ? (x.length >= y.length ? x : y) : x || y));
  m.ach = mergeMap(a.ach, b.ach, aNewer, (x, y) => (nn(x) && nn(y) ? Math.min(x, y) : x || y)); // fecha del primer logro
  const seen = new Set(); m.sims = [...(a.sims || []), ...(b.sims || [])].filter(s => { const k = s && (s.sid + "|" + s.at); if (!s || seen.has(k)) return false; seen.add(k); return true; }).sort((x, y) => nn(x.at) - nn(y.at));
  m.plan = Object.assign({}, od.plan, nw.plan); m.plan.days = mergeMap((nw.plan || {}).days, (od.plan || {}).days, true, (x, y) => {
    const o = Object.assign({}, y, x); o.done = [...new Set([...(x.done || []), ...(y.done || [])])]; o.xp = [...new Set([...(x.xp || []), ...(y.xp || [])])]; return o;
  });
  m.settings = Object.assign({}, blank().settings, od.settings, nw.settings);
  const cr = mergeMap((nw.settings || {}).chatRead, (od.settings || {}).chatRead, true, (x, y) => Math.max(nn(x), nn(y)));
  if (Object.keys(cr).length) m.settings.chatRead = cr;
  const qa = a.quests, qb = b.quests;
  if (qa && qb && qa.date === qb.date && Array.isArray(qa.list) && Array.isArray(qb.list)) {
    m.quests = Object.assign({}, nw.quests, { list: qa.list.map(q => { const o = qb.list.find(x => x.id === q.id); return o ? Object.assign({}, q, { p: Math.max(nn(q.p), nn(o.p)), done: !!(q.done || o.done) }) : q; }) });
  } else if (qa && qb) m.quests = qa.date > qb.date ? qa : qb;
  return m;
}
const COLLS = ["tests", "flash", "written", "ex", "gen"];
const clone = x => JSON.parse(JSON.stringify(x));
// funde en S, sin cambiar de objeto, lo que trae otra copia (así no se pierden referencias abiertas)
function absorb(other) {
  const m = mergeState(S, other);
  for (const k in S) if (!(k in m)) delete S[k];
  Object.assign(S, m);
}
async function flushCloud() {
  // hasta fusionar con la nube no se sube nada: si no, un dispositivo vacío pisaría el progreso de los demás
  if (!CAP.db || !CAP.uid || saving) return;
  if (!CAP.synced) { if (!loadingCloud) loadCloud().then(ch => { if (ch) render(); }); return; } // la carga inicial falló (sin conexión): se reintenta
  saving = true;
  const todo = [...dirty]; dirty.clear();
  let failed = false;
  try {
    const col = CAP.db.collection("data/users/" + CAP.uid);
    const ids = todo.filter(p => p === "core" || SIDS.includes(p)).map(p => p === "core" ? "core" : "s_" + p);
    // otro dispositivo pudo subir progreso desde que abrimos la app: se lee y se funde antes de escribir.
    // Si una lectura falla no se escribe nada (no se sabe qué hay en la nube) y se reintenta luego.
    const remote = await Promise.all(ids.map(id => col.doc(id).get()));
    const other = blank(); other.updatedAt = 0; let any = false;
    remote.forEach((d, i) => {
      if (!d || !d.exists) return; const b = clone(d.data() || {}); any = true;
      if (ids[i] === "core") Object.assign(other, b, { updatedAt: b.updatedAt || 0 });
      else COLLS.forEach(c => Object.assign(other[c], b[c] || {}));
    });
    if (any) { if (!remote.some((d, i) => ids[i] === "core" && d && d.exists)) other.epoch = S.epoch; absorb(other); lsDirty = true; flushLocal(); }
    const { core, per } = splitState();
    await Promise.all(ids.map(id => col.doc(id).set(clone(id === "core" ? core : per[id.slice(2)]))));
    CAP.cloud = "cloud"; renderTop();
  } catch (e) {
    // lo que no se pudo subir vuelve a la cola
    failed = true; todo.forEach(p => dirty.add(p)); CAP.cloud = "error"; renderTop();
  }
  saving = false;
  // cambios hechos mientras se subía, o un fallo: otra vuelta (más espaciada si falló)
  if (dirty.size) { clearTimeout(saveTimer); saveTimer = setTimeout(flushCloud, failed ? 30000 : 2500); }
}
let loadingCloud = false;
/* De quién es la copia local. Si en este dispositivo se usó otra cuenta con correo (cerró sesión y entró otra
   persona), su progreso no se funde en la cuenta nueva: se aparta en LS_KEY + "@" + su id y se empieza en blanco.
   Pasar de invitado (sesión anónima) a una cuenta sí conserva el progreso, como siempre. */
const OWNER_KEY = LS_KEY + ":owner";
function claimLocal() {
  const anon = !!(window.__HUB_AUTH__ && window.__HUB_AUTH__.state && window.__HUB_AUTH__.state().anon);
  let prev = null; try { prev = JSON.parse(localStorage.getItem(OWNER_KEY) || "null"); } catch (e) { }
  if (prev && prev.uid && prev.uid !== CAP.uid && !prev.anon && S) {
    try { localStorage.setItem(LS_KEY + "@" + prev.uid, JSON.stringify(S)); } catch (e) { }
    const fresh = blank();
    for (const k in S) if (!(k in fresh)) delete S[k];
    Object.assign(S, fresh); lsDirty = true; flushLocal();
  }
  try { localStorage.setItem(OWNER_KEY, JSON.stringify({ uid: CAP.uid, anon })); } catch (e) { }
}

async function loadCloud() {
  if (loadingCloud) return false;
  loadingCloud = true;
  try {
    claimLocal();
    const col = CAP.db.collection("data/users/" + CAP.uid);
    const core = await col.doc("core").get();
    if (!core.exists) { CAP.synced = true; CAP.cloud = "cloud"; persist(); return false; }
    const n = Object.assign(blank(), clone(core.data()));
    const docs = await Promise.all(SIDS.map(sid => col.doc("s_" + sid).get()));
    for (const d of docs) if (d.exists) { const b = d.data(); for (const c of COLLS) Object.assign(n[c], clone(b[c] || {})); }
    const before = JSON.stringify(S);
    S = mergeState(S, n); lsDirty = true; flushLocal();
    const changed = JSON.stringify(S) !== before;
    CAP.synced = true; CAP.cloud = "cloud";
    // se sube la copia fundida (lleva lo de los dos lados); updatedAt no cambia
    ["core", ...SIDS].forEach(p => dirty.add(p)); flushCloud();
    return changed;
  } catch (e) { CAP.cloud = "error"; return false; }
  finally { loadingCloud = false; }
}

/* ---------- niveles, XP, racha ---------- */
const xpForLevel = L => 50 * (L - 1) * L; // L1:0 L2:100 L3:300 ...
function levelOf(xp) { let L = 1; while (xpForLevel(L + 1) <= xp) L++; return L; }
const TITLES = [[1, "Novato"], [5, "Aprendiz"], [10, "Becario"], [15, "Junior"], [20, "Ingeniero"], [30, "Senior"], [40, "Arquitecto"], [50, "Leyenda"]];
const titleOf = L => TITLES.filter(t => L >= t[0]).pop()[1];
function streakInfo() {
  let cur = 0; const d = new Date();
  const active = k => (S.days[k] && S.days[k].xp >= 20);
  if (!active(todayKey(d))) d.setDate(d.getDate() - 1);
  while (active(todayKey(d))) { cur++; d.setDate(d.getDate() - 1); }
  return { cur, today: active(todayKey()) };
}
let session = { combo: 0, lastEvent: Date.now() };
function tickTime() {
  const now = Date.now(); const dt = Math.min(now - session.lastEvent, 3 * 60e3); session.lastEvent = now;
  dayRec().min += dt / 60e3;
}
function addXP(n, why, ev) {
  n = Math.round(n); if (n <= 0) return;
  const before = levelOf(S.xp);
  S.xp += n; dayRec().xp += n;
  const st = streakInfo().cur; if (st > S.bestStreak) S.bestStreak = st;
  if (ev && ev.clientX) floatXP("+" + n + " XP", ev.clientX, ev.clientY);
  else if (why) toast("<b>+" + n + " XP</b> " + esc(why));
  const after = levelOf(S.xp);
  if (after > before) levelUp(after);
  checkAchievements(); updateQuests(); persist(["core"]); chromeSoon();
}
// la barra superior y la lateral se repintan al terminar lo que se está haciendo; casi siempre lo que viene después es
// un render() que ya las repinta (al responder una pregunta se rehacían dos veces seguidas, con el dominio de cada asignatura)
let chromeQ = false;
// una parte de la pantalla se ha rehecho sin pasar por render(): las capas que retocan la vista (animaciones, idioma) lo oyen aquí
function patched(el) { document.dispatchEvent(new CustomEvent("hub:patch", { detail: el })); }
function chromeSoon() { if (chromeQ) return; chromeQ = true; queueMicrotask(() => { if (!chromeQ) return; chromeQ = false; renderTop(); renderSide(); }); }
function markSubject(sid) { const d = dayRec(); if (!d.subj.includes(sid)) d.subj.push(sid); }

/* ---------- registros ---------- */
function recordTest(key, ok, sid, ev, tema) {
  tickTime();
  const r = S.tests[key] || (S.tests[key] = { a: 0, c: 0 });
  if (r.st == null) r.st = r.lastOk ? 1 : 0;
  kNow(r); const prevLast = r.last;
  r.a++; if (ok) r.c++; r.last = Date.now(); r.lastOk = ok; r.st = ok ? r.st + 1 : 0;
  kUpdate(r, ok, prevLast);
  S.totalAnswered++; if (ok) S.totalCorrect++;
  const d = dayRec(); d.q++; if (ok) d.ok++; markSubject(sid);
  if (ok) {
    session.combo++; if (session.combo > S.bestCombo) S.bestCombo = session.combo;
    const q = getTest(key); const dif = (q && q.dif) || 2;
    const mult = 1 + Math.min(session.combo - 1, 10) * 0.1;
    addXP((6 + dif * 3) * mult, null, ev);
  } else { session.combo = 0; addXP(1); }
  questEvent("answer", { ok, sid, tema: tema || (getTest(key) || {}).tema });
  persist(["core", sid]);
}
const BOX_DAYS = [0, 1, 2, 4, 8, 16, 32];
function recordFlash(key, rating, sid) { // 0 otra vez,1 difícil,2 bien,3 fácil
  tickTime();
  const r = S.flash[key] || (S.flash[key] = { box: 0 });
  if (rating === 0) r.box = 0; else if (rating === 1) r.box = Math.max(1, r.box); else r.box = Math.min(6, r.box + (rating === 3 ? 2 : 1));
  r.due = Date.now() + BOX_DAYS[r.box] * dayMs - (rating === 0 ? 0 : 3600e3); r.last = Date.now();
  S.flashReviews++; markSubject(sid);
  addXP(rating === 0 ? 1 : 3);
  questEvent("flash", { sid });
  persist(["core", sid]);
}
const flashDue = key => { const r = S.flash[key]; return !r || !r.due || r.due <= Date.now(); };
/* ---------- conocimiento real de cada pregunta ----------
   Cada acierto suma 1, 2, 4, 8… puntos (se dobla con cada acierto seguido, hasta 8).
   Si repites la pregunta a menos de 4 h del acierto anterior, ese acierto vale ¼ (memoria a corto plazo).
   El valor pierde un 10 % al día y tiene un techo de 10, así que nada desaparece más de ~7 días.
   Un fallo o un «no lo sabía» lo deja a 0. Por debajo de 5 la pregunta vuelve al repaso. */
const K = { known: 5, cap: 10, decay: .9, maxGain: 8, shortMs: 4 * 36e5 };
function kNow(r) {
  if (!r) return 0;
  if (r.k == null) { // registros antiguos: estimación a partir de la racha
    const st = r.st == null ? (r.lastOk ? 1 : 0) : r.st;
    r.k = r.lastOk ? Math.min(K.cap, Math.pow(2, Math.min(st, 4)) - 1) : 0; r.kt = r.last || Date.now();
  }
  return r.k * Math.pow(K.decay, Math.max(0, Date.now() - (r.kt || 0)) / dayMs);
}
function kUpdate(r, ok, prevLast) {
  const now = Date.now(), cur = kNow(r);
  if (!ok) { r.k = 0; r.kt = now; return; }
  let gain = Math.min(K.maxGain, Math.pow(2, Math.max(0, r.st - 1)));
  if (prevLast && now - prevLast < K.shortMs && cur > 0) gain *= .25;
  r.k = Math.min(K.cap, cur + gain); r.kt = now;
}
const knownQ = key => kNow(S.tests[key]) >= K.known;
/* acertada pero todavía no demostrada (o ya olvidándose): vuelve al repaso */
function retestDue(key) { const r = S.tests[key]; return !!(r && r.lastOk && kNow(r) < K.known && Date.now() - (r.last || 0) >= K.shortMs); }
function markGuess(key, sid) { // «acerté, pero no lo sabía»
  const r = S.tests[key]; if (!r || !r.lastOk) return;
  r.c = Math.max(0, r.c - 1); r.lastOk = false; r.st = 0; r.k = 0; r.kt = Date.now(); r.guess = (r.guess || 0) + 1;
  S.totalCorrect = Math.max(0, S.totalCorrect - 1); const d = dayRec(); d.ok = Math.max(0, d.ok - 1);
  session.combo = 0; persist(["core", sid]);
}
const isFlagged = key => !!(S.flags && S.flags[key]);
function deadlineDate(dl) { return (S.settings.deadlines && S.settings.deadlines[dl.id]) || dl.date; }
function deadlinesOf(sid) { return DEADLINES.filter(x => (!sid || x.sid === sid) && !(S.settings.doneDl || {})[x.id]).map(x => ({ ...x, date: deadlineDate(x), dl: daysUntil(deadlineDate(x)) })).filter(x => x.dl != null && x.dl >= 0).sort((a, b) => a.dl - b.dl); }

/* ---------- acceso a contenido ---------- */
// índice por tema del contenido de cada asignatura (fijo una vez cargado): el dominio de un tema se calculaba
// recorriendo el banco entero una vez por tema y por asignatura en cada respuesta y en cada render
const TIDX = new WeakMap();
function temaIdx(sid) {
  const d = SUBJ[sid]; let x = TIDX.get(d);
  const A = k => d[k] || [];
  const n = A("test").length + "," + A("flash").length + "," + A("escritas").length + "," + A("ejercicios").length;
  if (x && x.n === n) return x;
  x = { n, by: {} }; const g = t => x.by[t] || (x.by[t] = { t: [], f: [], w: [], e: [] });
  A("test").forEach((q, i) => g(q.tema).t.push({ key: sid + ":t" + i, q, sid }));
  A("flash").forEach((f, i) => g(f.tema).f.push({ key: sid + ":f" + i, f, sid }));
  A("escritas").forEach((w, i) => g(w.tema).w.push({ key: sid + ":w" + i, w, sid, i }));
  A("ejercicios").forEach(e => g(e.tema).e.push(e));
  TIDX.set(d, x); return x;
}
const EMPTY_IDX = { t: [], f: [], w: [], e: [] };
const idxTema = (sid, tema) => temaIdx(sid).by[tema] || EMPTY_IDX;
function testsOf(sid, tema) {
  const d = SUBJ[sid]; let out;
  if (tema) out = idxTema(sid, tema).t.map(o => ({ ...o })); // copias: antes cada llamada daba objetos nuevos
  else { out = []; d.test.forEach((q, i) => out.push({ key: sid + ":t" + i, q, sid })); }
  for (const gk in S.gen) if (gk.startsWith(sid + ":")) S.gen[gk].forEach((q, i) => { if (!tema || q.tema === tema) out.push({ key: gk + ":" + i, q, sid, gen: true }); });
  return out;
}
function getTest(key) {
  const p = key.split(":"); const sid = p[0];
  if (p[1].startsWith("t")) return SUBJ[sid] && SUBJ[sid].test[+p[1].slice(1)];
  const arr = S.gen[p[0] + ":" + p[1]]; return arr && arr[+p[2]];
}
const flashOf = (sid, tema) => tema ? idxTema(sid, tema).f.map(o => ({ ...o })) : SUBJ[sid].flash.map((f, i) => ({ key: sid + ":f" + i, f, sid }));
const writtenOf = (sid, tema) => tema ? idxTema(sid, tema).w.map(o => ({ ...o })) : SUBJ[sid].escritas.map((w, i) => ({ key: sid + ":w" + i, w, sid, i }));
const exOf = (sid, tema) => tema ? idxTema(sid, tema).e.slice() : SUBJ[sid].ejercicios.slice();
const exKey = (sid, e) => sid + ":" + e.id;
const temaOf = (sid, id) => SUBJ[sid].temas.find(t => t.id === id);
function examDate(sid) { return (S.settings.exams && S.settings.exams[sid]) || SUBJ[sid].examen; }

/* ---------- dominio ---------- */
// durante un render() el estado no cambia: el dominio de cada tema se calcula una vez (main.js abre y cierra la caché)
let MEMO = null;
function temaMastery(sid, tid) {
  if (!MEMO) return temaMastery0(sid, tid);
  const k = sid + "\u0001" + tid; return MEMO.has(k) ? MEMO.get(k) : (MEMO.set(k, temaMastery0(sid, tid)), MEMO.get(k));
}
function temaMastery0(sid, tid) {
  const comps = [];
  const ts = testsOf(sid, tid).filter(x => !x.gen && !isFlagged(x.key));
  if (ts.length) comps.push([.45, ts.reduce((a, x) => { const r = S.tests[x.key]; return a + (r ? .65 * Math.min(1, kNow(r) / K.known) + .35 * r.c / r.a : 0); }, 0) / ts.length]);
  const fs = flashOf(sid, tid);
  if (fs.length) comps.push([.15, fs.reduce((a, x) => a + ((S.flash[x.key] || {}).box || 0) / 6, 0) / fs.length]);
  const es = exOf(sid, tid);
  if (es.length) comps.push([.25, es.reduce((a, e) => { const r = S.ex[exKey(sid, e)]; return a + (r ? (r.best != null ? r.best / 10 : r.solved ? .7 : 0) : 0); }, 0) / es.length]);
  const ws = writtenOf(sid, tid);
  if (ws.length) comps.push([.15, ws.reduce((a, x) => a + ((S.written[x.key] || {}).best || 0) / 10, 0) / ws.length]);
  const W = comps.reduce((a, c) => a + c[0], 0) || 1;
  const touched = ts.some(x => S.tests[x.key]) || fs.some(x => S.flash[x.key]) || es.some(e => S.ex[exKey(sid, e)]) || ws.some(x => S.written[x.key]);
  return { m: Math.round(100 * comps.reduce((a, c) => a + c[0] * c[1], 0) / W), touched };
}
function subjMastery(sid) {
  const ts = SUBJ[sid].temas; let a = 0, w = 0;
  ts.forEach(t => { const p = t.peso || 2; a += p * temaMastery(sid, t.id).m; w += p; });
  return Math.round(a / (w || 1));
}
function statusOf(m, touched) {
  if (!touched) return { lab: "Por empezar", cls: "", col: "var(--faint)" };
  if (m < 40) return { lab: "Necesita trabajo", cls: "bad", col: "var(--red)" };
  if (m < 70) return { lab: "En progreso", cls: "warn", col: "var(--amber)" };
  if (m < 85) return { lab: "Sólido", cls: "ok", col: "var(--green)" };
  return { lab: "Pulido", cls: "gold", col: "var(--gold2)" };
}
function subjAccuracy(sid) { let a = 0, c = 0; for (const k in S.tests) if (k.startsWith(sid + ":")) { a += S.tests[k].a; c += S.tests[k].c; } return { a, c, p: a ? c / a : 0 }; }
function recommendations(n = 4) {
  const out = [];
  for (const sid of SIDS) {
    const dl = daysUntil(examDate(sid)); if (dl != null && dl < 0) continue;
    const urg = 30 / ((dl == null ? 60 : dl) + 6);
    for (const t of SUBJ[sid].temas) {
      const { m, touched } = temaMastery(sid, t.id);
      const need = (1 - m / 100) * (t.peso || 2);
      let action = "test";
      const ts = testsOf(sid, t.id).filter(x => !isFlagged(x.key)); const seen = ts.filter(x => S.tests[x.key]).length;
      if (touched && seen / Math.max(1, ts.length) > .6) action = exOf(sid, t.id).some(e => !(S.ex[exKey(sid, e)] || {}).solved) ? "ej" : "flash";
      if (!ts.length) action = exOf(sid, t.id).length ? "ej" : flashOf(sid, t.id).length ? "flash" : writtenOf(sid, t.id).length ? "written" : "leer";
      else if (action === "flash" && !flashOf(sid, t.id).length) action = "test";
      out.push({ sid, t, m, touched, score: need * urg, action, dl });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}

/* ---------- misiones diarias ---------- */
const QUEST_POOL = [
  { id: "q20", txt: "Responde 20 preguntas de test", goal: 20, ev: "answer" },
  { id: "q10ok", txt: "Acierta 12 preguntas", goal: 12, ev: "correct" },
  { id: "combo8", txt: "Encadena un combo de 8 aciertos", goal: 8, ev: "combo" },
  { id: "flash15", txt: "Repasa 15 flashcards", goal: 15, ev: "flash" },
  { id: "ex1", txt: "Resuelve 1 ejercicio práctico", goal: 1, ev: "ex" },
  { id: "w1", txt: "Corrige 1 respuesta escrita (nota ≥ 6)", goal: 1, ev: "written" },
  { id: "focus", txt: "Completa una sesión de foco", goal: 1, ev: "focus" },
  { id: "multi3", txt: "Practica 3 asignaturas distintas", goal: 3, ev: "multi" },
  { id: "weak", txt: "Responde 10 preguntas de tu tema más flojo", goal: 10, ev: "weak" },
];
function ensureQuests() {
  const k = todayKey();
  const current = S.quests && S.quests.date === k ? S.quests : null;
  const [weakSid, weakTema] = (current?.weak || "").split(":");
  const weak = SUBJ[weakSid] && testsOf(weakSid, weakTema).some(x => !isFlagged(x.key))
    ? { sid: weakSid, t: { id: weakTema } } : recommendations(1)[0];
  const has = activity => SIDS.some(sid => activity(sid).length > 0);
  const hasTests = sid => testsOf(sid).some(x => !isFlagged(x.key));
  const available = QUEST_POOL.filter(q => {
    if (q.ev === "multi") return SIDS.filter(sid => hasTests(sid) || flashOf(sid).length || exOf(sid).length || writtenOf(sid).length).length >= q.goal;
    if (q.ev === "flash") return has(flashOf);
    if (q.ev === "ex") return has(exOf);
    if (q.ev === "written") return has(writtenOf);
    if (q.ev === "weak") return weak && testsOf(weak.sid, weak.t.id).some(x => !isFlagged(x.key));
    if (["answer", "correct", "combo"].includes(q.ev)) return SIDS.some(hasTests);
    return true;
  });
  const list = current ? current.list.filter(q => q.done || available.some(def => def.id === q.id)) : [];
  const pool = available.filter(q => !list.some(saved => saved.id === q.id));
  const rnd = seeded(k);
  while (list.length < 3 && pool.length) {
    const [q] = pool.splice(Math.floor(rnd() * pool.length), 1);
    list.push({ id: q.id, p: 0, done: false });
  }
  S.quests = { date: k, weak: weak ? weak.sid + ":" + weak.t.id : null, list };
}
function questEvent(ev, data) {
  ensureQuests(); let changed = false;
  for (const q of S.quests.list) {
    if (q.done) continue; const def = QUEST_POOL.find(x => x.id === q.id); if (!def) continue;
    let inc = 0;
    if (def.ev === "answer" && ev === "answer") inc = 1;
    if (def.ev === "correct" && ev === "answer" && data.ok) inc = 1;
    if (def.ev === "combo" && ev === "answer") { q.p = Math.max(q.p, session.combo); changed = true; }
    if (def.ev === "flash" && ev === "flash") inc = 1;
    if (def.ev === "ex" && ev === "ex") inc = 1;
    if (def.ev === "written" && ev === "written") inc = 1;
    if (def.ev === "focus" && ev === "focus") inc = 1;
    if (def.ev === "multi") { q.p = dayRec().subj.length; changed = true; }
    if (def.ev === "weak" && ev === "answer" && data.tema && S.quests.weak === data.sid + ":" + data.tema) inc = 1;
    if (inc) { q.p += inc; changed = true; }
    if (q.p >= def.goal) { q.done = true; q.p = def.goal; setTimeout(() => { addXP(60, "Misión completada: " + def.txt); }, 300); }
  }
  if (changed) persist(["core"]);
}
function updateQuests() { /* gancho para render */ }

/* ---------- logros ---------- */
const ACH = [
  { id: "first", t: "Primer paso", d: "Responde tu primera pregunta", ic: "spark", f: () => S.totalAnswered >= 1 },
  { id: "q100", t: "Centenario", d: "100 preguntas respondidas", ic: "target", f: () => S.totalAnswered >= 100 },
  { id: "q500", t: "Máquina de test", d: "500 preguntas respondidas", ic: "target", f: () => S.totalAnswered >= 500 },
  { id: "q1000", t: "Mil batallas", d: "1000 preguntas respondidas", ic: "crown", f: () => S.totalAnswered >= 1000 },
  { id: "c10", t: "En racha", d: "Combo de 10 aciertos seguidos", ic: "bolt", f: () => S.bestCombo >= 10 },
  { id: "c25", t: "Imparable", d: "Combo de 25 aciertos seguidos", ic: "bolt", f: () => S.bestCombo >= 25 },
  { id: "s3", t: "Calentando", d: "Racha de 3 días", ic: "flame", f: () => S.bestStreak >= 3 },
  { id: "s7", t: "Semana perfecta", d: "Racha de 7 días", ic: "flame", f: () => S.bestStreak >= 7 },
  { id: "s14", t: "Disciplina", d: "Racha de 14 días", ic: "flame", f: () => S.bestStreak >= 14 },
  { id: "s30", t: "Hábito de hierro", d: "Racha de 30 días", ic: "flame", f: () => S.bestStreak >= 30 },
  { id: "l5", t: "Aprendiz", d: "Llega al nivel 5", ic: "star", f: () => levelOf(S.xp) >= 5 },
  { id: "l10", t: "Becario", d: "Llega al nivel 10", ic: "star", f: () => levelOf(S.xp) >= 10 },
  { id: "l20", t: "Ingeniero", d: "Llega al nivel 20", ic: "crown", f: () => levelOf(S.xp) >= 20 },
  { id: "ex1", t: "Manos a la obra", d: "Resuelve tu primer ejercicio", ic: "code", f: () => Object.values(S.ex).some(r => r.solved) },
  { id: "ex10", t: "Picacódigo", d: "10 ejercicios resueltos", ic: "code", f: () => Object.values(S.ex).filter(r => r.solved).length >= 10 },
  { id: "ex30", t: "Fábrica de soluciones", d: "30 ejercicios resueltos", ic: "code", f: () => Object.values(S.ex).filter(r => r.solved).length >= 30 },
  { id: "exl4", t: "Por encima del examen", d: "Resuelve un ejercicio de nivel 4", ic: "rocket", f: () => Object.keys(S.ex).some(k => S.ex[k].solved && (findEx(k) || {}).lvl === 4) },
  { id: "w10", t: "Matrícula", d: "Saca un 10 en una respuesta escrita", ic: "pen", f: () => Object.values(S.written).some(r => r.best >= 10) },
  { id: "w9", t: "Pluma fina", d: "Saca ≥ 9 en 5 escritas", ic: "pen", f: () => Object.values(S.written).filter(r => r.best >= 9).length >= 5 },
  { id: "sim", t: "Simulacro superado", d: "Aprueba un simulacro", ic: "shield", f: () => S.sims.some(s => s.pass ?? s.nota >= 5) },
  { id: "sim9", t: "Listo para el examen", d: "Saca ≥ 9 en un simulacro", ic: "trophy", f: () => S.sims.some(s => s.nota >= 9) },
  { id: "tema85", t: "Tema pulido", d: "Lleva un tema al 85 % de dominio", ic: "gem", f: () => SIDS.some(s => SUBJ[s].temas.some(t => temaMastery(s, t.id).m >= 85)) },
  { id: "subj70", t: "Asignatura sólida", d: "Una asignatura entera al 70 %", ic: "gem", f: () => SIDS.some(s => subjMastery(s) >= 70) },
  { id: "all5", t: "Todoterreno", d: "Practica las 5 asignaturas en un día", ic: "grid", f: () => Object.values(S.days).some(d => (d.subj || []).length >= 5) },
  { id: "fl200", t: "Memoria de elefante", d: "200 repasos de flashcards", ic: "cards", f: () => S.flashReviews >= 200 },
  { id: "focus5", t: "Modo monje", d: "5 sesiones de foco", ic: "clock", f: () => S.focusSessions >= 5 },
  { id: "night", t: "Búho", d: "Estudia pasada la medianoche", ic: "moon", f: () => S._night },
  { id: "early", t: "Madrugador", d: "Estudia antes de las 8:00", ic: "sun", f: () => S._early },
  { id: "gen", t: "Pídele más a Claude", d: "Genera preguntas nuevas con Claude", ic: "spark", f: () => S.gens >= 1 },
  { id: "perfect", t: "Sesión perfecta", d: "10 de 10 en una sesión de test", ic: "trophy", f: () => S._perfect },
];
function findEx(key) { const [sid, id] = [key.split(":")[0], key.split(":").slice(1).join(":")]; return SUBJ[sid] && SUBJ[sid].ejercicios.find(e => e.id === id); }
function checkAchievements() {
  const hr = new Date().getHours(); if (hr < 5) S._night = true; if (hr >= 5 && hr < 8) S._early = true;
  let n = 0;
  for (const a of ACH) if (!S.ach[a.id]) { let ok = false; try { ok = a.f(); } catch (e) { } if (ok) { S.ach[a.id] = Date.now(); setTimeout(() => achToast(a), 600); n++; } }
  if (n) { // +100 XP por logro: cuenta para el objetivo diario, la racha y los niveles
    const before = levelOf(S.xp); S.xp += 100 * n; dayRec().xp += 100 * n;
    const after = levelOf(S.xp); if (after > before) setTimeout(() => levelUp(after), 900);
    persist(["core"]);
  }
}

/* ---------- Claude ---------- */
function strictTxt() { return { suave: "Sé comprensivo y alentador, pero señala los errores.", normal: "Corrige como lo haría el profesor en el examen: justo y riguroso.", estricto: "Corrige con máxima exigencia, como un profesor estricto: penaliza imprecisiones, omisiones y errores de sintaxis." }[S.settings.strict] || ""; }
// images: [{ data: base64, type: "image/jpeg" }] van delante del texto (p. ej. una respuesta escrita a mano)
// opts.media: "medium" pide a Gemini menos detalle por imagen (560 tokens en vez de 1120). Solo va a la IA propia de
// la app (platform/ai.js, __HUB_BYOK__); dentro de Claude no se manda una opción que su sample no conoce
async function askJSON(prompt, tier, images, opts) {
  if (!CAP.sample) throw { code: "not_granted" };
  const r = images && images.length
    ? await CAP.sample([{ role: "user", content: [...images.map(im => ({ type: "image", source: { type: "base64", media_type: im.type || "image/jpeg", data: im.data } })), { type: "text", text: prompt + "\n\nResponde únicamente con el JSON, sin texto alrededor ni bloques de código." }] }], Object.assign({ modelTier: tier || "default", json: true }, opts && opts.media && window.__HUB_BYOK__ ? { media: opts.media } : null))
    : await CAP.sample.json(prompt, { modelTier: tier || "default" });
  if (typeof r === "string") return parseJSONish(r);
  return r;
}
function parseJSONish(t) {
  t = t.trim().replace(/^```(json)?\s*|\s*```$/g, "");
  try { return JSON.parse(t); } catch (e) { }
  const a = t.search(/[{[]/), b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { }
  throw { code: "parse" };
}
function claudeErr(e) {
  const c = e && e.code;
  if (c === "not_granted") return "La corrección con " + aiName() + " no está disponible en esta vista. Compara con la solución y autoevalúate.";
  if (c === "rate_limited") return "Demasiadas peticiones seguidas. Espera un minuto y vuelve a intentarlo.";
  return "No se pudo completar la petición a " + aiName() + ". Inténtalo de nuevo.";
}

/* ---------- asignaturas importadas (banco JSON propio o compartido) ----------
   Se guardan enteras en IndexedDB ("estudiapp-banks"); el progreso sigue en S como el resto.
   Un banco importado viene de fuera: su HTML se limpia antes de guardarlo, porque la app pinta
   q/opts/exp/enunciado/modelo… como HTML. */
const BANKS = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    // onversionchange: si se borra la base (eliminar cuenta, aquí o en otra ventana), se cierra para no bloquearlo
    try { const r = indexedDB.open("estudiapp-banks", 1); r.onupgradeneeded = () => r.result.createObjectStore("banks"); r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; res(db); }; r.onerror = () => rej(r.error); }
    catch (e) { rej(e); }
  }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction("banks", mode); const req = fn(t.objectStore("banks"));
    t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  return { all: () => tx("readonly", st => st.getAll()), put: b => tx("readwrite", st => st.put(b, b.id)), del: id => tx("readwrite", st => st.delete(id)) };
})();
const IMPORTED = new Set();
const SAFE_TAGS = new Set(["B", "I", "EM", "STRONG", "U", "CODE", "PRE", "BR", "P", "UL", "OL", "LI", "SUB", "SUP", "SMALL", "SPAN", "DIV", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "BLOCKQUOTE", "H4", "H5", "KBD", "MARK", "HR"]);
// opciones de test: texto, o HTML limitado a la lista segura (las de IA o de copias antiguas pueden traer cualquier cosa)
const optHTML = o => { o = o == null ? "" : String(o); return /<\/?(code|b|i|sub|sup)>/.test(o) ? cleanHTML(o) : esc(o); };
function cleanHTML(str) {
  if (typeof str !== "string" || !/<[a-zA-Z!\/]/.test(str)) return str;
  const tpl = document.createElement("template"); tpl.innerHTML = str;
  const walk = node => {
    for (const el of [...node.childNodes]) {
      if (el.nodeType === 8) { el.remove(); continue; }
      if (el.nodeType !== 1) continue;
      if (!SAFE_TAGS.has(el.tagName)) {
        if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "SVG", "MATH"].includes(el.tagName)) { el.remove(); continue; }
        walk(el); el.replaceWith(...el.childNodes); continue;
      }
      for (const a of [...el.attributes]) el.removeAttribute(a.name);
      walk(el);
    }
  };
  walk(tpl.content); return tpl.innerHTML;
}
const RAW_KEYS = new Set(["id", "tema", "tipo", "lenguaje", "starter", "solucion", "code", "examen", "bloque", "color"]);
function cleanDeep(v, key) {
  if (typeof v === "string") return RAW_KEYS.has(key) ? v : cleanHTML(v);
  if (Array.isArray(v)) return v.map(x => cleanDeep(x, key));
  if (v && typeof v === "object") { const o = {}; for (const k in v) o[k] = cleanDeep(v[k], k); return o; }
  return v;
}
const slugId = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
/* Comprueba y normaliza un banco. Devuelve { bank, meta } o lanza un texto de error en español. */
function normBank(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw "El archivo no es un banco de asignatura.";
  const nombre = typeof raw.nombre === "string" ? raw.nombre.trim() : "";
  if (!nombre) throw "Falta el nombre de la asignatura (\"nombre\").";
  if (!Array.isArray(raw.temas) || !raw.temas.length) throw "El banco no tiene temas (\"temas\").";
  const b = cleanDeep(raw);
  b.nombre = nombre.slice(0, 80);
  b.corto = (typeof b.corto === "string" && b.corto.trim() ? b.corto.trim() : nombre.split(/\s+/).map(w => w[0]).join("").toUpperCase()).slice(0, 8);
  let id = slugId(raw.id) || slugId(b.corto) || "asig";
  if (SUBJ_META[id] && !IMPORTED.has(id)) { let n = 2; while (SUBJ_META[id + n]) n++; id = id + n; }
  b.id = id;
  b.temas = b.temas.filter(t => t && t.id && t.titulo).map((t, i) => Object.assign({ n: i + 1, bloque: "teoria", peso: 2, resumen: "", ideas: [], trampas: [], fuentes: [] }, t, { id: String(t.id) }));
  if (!b.temas.length) throw "Ningún tema tiene \"id\" y \"titulo\".";
  const temaIds = new Set(b.temas.map(t => t.id));
  const arr = k => Array.isArray(b[k]) ? b[k] : [];
  b.test = arr("test").filter(q => q && typeof q.q === "string" && Array.isArray(q.opts) && q.opts.length >= 2 && Number.isInteger(q.ok) && q.ok >= 0 && q.ok < q.opts.length && temaIds.has(q.tema));
  b.flash = arr("flash").filter(f => f && typeof f.f === "string" && typeof f.b === "string" && temaIds.has(f.tema));
  b.escritas = arr("escritas").filter(w => w && typeof w.q === "string" && temaIds.has(w.tema)).map(w => Object.assign({ modelo: "", criterios: [] }, w));
  const seen = new Set();
  b.ejercicios = arr("ejercicios").filter(e => e && e.id && typeof e.enunciado === "string" && temaIds.has(e.tema) && !seen.has(e.id) && seen.add(e.id)).map(e => Object.assign({ tipo: "problema", lenguaje: "texto", titulo: "Ejercicio", lvl: 2, starter: "", pistas: [], solucion: "", criterios: [] }, e, { id: String(e.id) }));
  if (!(b.test.length + b.flash.length + b.escritas.length + b.ejercicios.length)) throw "El banco no tiene preguntas válidas.";
  if (b.examen && !/^\d{4}-\d{2}-\d{2}$/.test(b.examen)) delete b.examen;
  const m = raw.meta && typeof raw.meta === "object" ? raw.meta : {};
  const num = (x, d) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : d);
  const meta = { id, imported: true };
  if (/^#[0-9a-f]{6}$/i.test(m.color || "")) meta.color = m.color;
  if (m.w && typeof m.w === "object") { const w = { t: num(m.w.t, 0), w: num(m.w.w, 0), e: num(m.w.e, 0) }; const tot = w.t + w.w + w.e; if (tot > 0) meta.w = { t: w.t / tot, w: w.w / tot, e: w.e / tot }; }
  if (m.min && typeof m.min === "object") { meta.min = {}; for (const k of ["t", "w", "e"]) if (typeof m.min[k] === "number") meta.min[k] = Math.min(10, Math.max(0, m.min[k])); }
  if (Number.isInteger(m.nEx) && m.nEx >= 1 && m.nEx <= 5) meta.nEx = m.nEx;
  if (m.exTipo === "problema") meta.exTipo = "problema";
  if (typeof m.minNote === "string") meta.minNote = m.minNote.slice(0, 160);
  b.meta = meta;
  return { bank: b, meta };
}
function mountBank(b) {
  if (SUBJ_META[b.id] && !IMPORTED.has(b.id)) return false;
  if (IMPORTED.has(b.id)) removeSubject(b.id);
  addSubject(Object.assign({}, b.meta, { id: b.id })); SUBJ[b.id] = b; IMPORTED.add(b.id); return true;
}
async function importBank(raw) {
  const { bank } = normBank(raw);
  await BANKS.put(bank);
  mountBank(bank);
  return bank;
}
async function deleteImported(sid) {
  if (!IMPORTED.has(sid)) return;
  await BANKS.del(sid);
  IMPORTED.delete(sid); removeSubject(sid);
}
