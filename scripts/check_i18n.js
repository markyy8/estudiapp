#!/usr/bin/env node
/* ===== Estudiapp · comprobación de traducciones =====
   Busca en app/ y platform/ los textos de interfaz en español y comprueba que la capa de idiomas
   (platform/i18n.js) sabe traducirlos al inglés, ya sea con el diccionario ES_EN o con PATTERNS.
   Sale con código 1 si encuentra textos sin traducir, para que CI falle.

   Uso:  node scripts/check_i18n.js          # comprueba
         node scripts/check_i18n.js --list   # imprime los textos que faltan como líneas listas para pegar en ES_EN

   Cómo funciona:
   - Lee cada .js y app/index.html con un tokenizador pequeño (sin dependencias) y saca las cadenas literales.
   - Se queda con las que parecen texto visible (tienen letras, espacios o mayúscula inicial y no son
     clases, selectores, CSS, rutas, claves ni HTML de iconos).
   - Las plantillas `...${x}...` y las cadenas que se concatenan con + se prueban sustituyendo la parte
     variable por un número o un nombre, para que cuenten las reglas de PATTERNS.
   - scripts/i18n-ignore.txt lista textos que no hay que traducir a propósito (nombres propios, texto de
     depuración, partes de una frase que se traduce entera...). Una línea por texto, # para comentarios. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "platform"];
const SKIP_FILES = new Set(["platform/i18n.js", "platform/sw.js"]);
const IGNORE_FILE = path.join(__dirname, "i18n-ignore.txt");

/* ---------- cargar el traductor real de platform/i18n.js ---------- */
function loadTranslator() {
  const code = fs.readFileSync(path.join(ROOT, "platform/i18n.js"), "utf8");
  const store = { "hub-lang": "en" };
  const noop = () => { };
  const elem = { lang: "", dataset: {} };
  const sandbox = {
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    document: { documentElement: elem, readyState: "loading", addEventListener: noop, body: null },
    MutationObserver: function () { return { observe: noop, disconnect: noop }; },
    NodeFilter: {}, requestAnimationFrame: noop, location: { hash: "" }, console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: "platform/i18n.js" });
  if (!sandbox.__i18n || typeof sandbox.__i18n.translate !== "function")
    throw new Error("platform/i18n.js debe exponer window.__i18n.translate");
  return sandbox.__i18n;
}

/* ---------- tokenizador mínimo de JavaScript ---------- */
const KW_BEFORE_REGEX = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);

function tokenize(src) {
  const toks = [];
  let i = 0, line = 1;
  const n = src.length;
  const last = () => toks[toks.length - 1];
  function regexAllowed() {
    const t = last();
    if (!t) return true;
    if (t.t === "str" || t.t === "num" || t.t === "tpl") return false;
    if (t.t === "id") return KW_BEFORE_REGEX.has(t.v);
    if (t.t === "p") return !(t.v === ")" || t.v === "]" || t.v === "}");
    return true;
  }
  function readTemplate() {
    // i apunta a la comilla invertida de apertura
    i++;
    const parts = []; let buf = ""; const start = line;
    while (i < n) {
      const c = src[i];
      if (c === "\\") { buf += src[i + 1] === "`" ? "`" : src[i + 1] === "$" ? "$" : "\\" + src[i + 1]; i += 2; continue; }
      if (c === "`") { i++; break; }
      if (c === "$" && src[i + 1] === "{") {
        parts.push(buf); buf = ""; i += 2;
        const inner = []; let depth = 1;
        // tokeniza el código de dentro hasta la llave de cierre
        const sub = readCodeUntilBrace();
        for (const t of sub) inner.push(t);
        parts.push(null); // hueco variable
        toks.push(...inner.filter(t => t.t === "str" || t.t === "tpl"));
        void depth;
        continue;
      }
      if (c === "\n") line++;
      buf += c; i++;
    }
    parts.push(buf);
    return { t: "tpl", parts, line: start };
  }
  function readCodeUntilBrace() {
    // lee tokens hasta la } que cierra el ${ actual
    const saved = toks.length;
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === "}" && depth === 0) { i++; break; }
      if (c === "{") depth++;
      if (c === "}") depth--;
      step();
    }
    return toks.splice(saved);
  }
  function step() {
    const c = src[i];
    if (c === "\n") { line++; i++; return; }
    if (c === " " || c === "\t" || c === "\r") { i++; return; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; return; }
    if (c === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2); const end = e < 0 ? n : e + 2;
      for (let k = i; k < end; k++) if (src[k] === "\n") line++;
      i = end; return;
    }
    if (c === "'" || c === '"') {
      const q = c, start = line; let buf = ""; i++;
      while (i < n && src[i] !== q) {
        if (src[i] === "\\") {
          const e = src[i + 1];
          buf += e === "n" ? "\n" : e === "t" ? "\t" : e === "u" ? String.fromCharCode(parseInt(src.substr(i + 2, 4), 16)) : e;
          i += e === "u" ? 6 : 2; continue;
        }
        if (src[i] === "\n") line++;
        buf += src[i++];
      }
      i++;
      toks.push({ t: "str", v: buf, line: start }); return;
    }
    if (c === "`") { toks.push(readTemplate()); return; }
    if (c === "/" && regexAllowed()) {
      i++; let inClass = false;
      while (i < n) {
        const d = src[i];
        if (d === "\\") { i += 2; continue; }
        if (d === "[") inClass = true; else if (d === "]") inClass = false;
        else if (d === "/" && !inClass) { i++; break; }
        else if (d === "\n") break;
        i++;
      }
      while (i < n && /[a-z]/i.test(src[i])) i++;
      toks.push({ t: "re", line }); return;
    }
    if (/[A-Za-z_$\u00c0-\uffff]/.test(c)) {
      let j = i; while (j < n && /[\w$\u00c0-\uffff]/.test(src[j])) j++;
      toks.push({ t: "id", v: src.slice(i, j), line }); i = j; return;
    }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < n && /[\w.]/.test(src[j])) j++;
      toks.push({ t: "num", line }); i = j; return;
    }
    toks.push({ t: "p", v: c, line }); i++;
  }
  while (i < n) step();
  return toks;
}

/* ---------- ¿parece texto de interfaz? ---------- */
const SPANISH_HINT = /[áéíóúñü¿¡ÁÉÍÓÚÑ]|\b(el|la|los|las|de|del|un|una|y|o|en|con|sin|para|por|tu|tus|que|se|al|es|no|ya|más|este|esta)\b/i;

function looksLikeUi(s) {
  const t = s.trim();
  if (t.length < 2) return false;
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return false;
  if (/^[\s\d\W]*$/.test(t.replace(/[A-Za-zÀ-ÿ]/g, ""))) { /* tiene letras */ }
  if (/^(https?:|data:|blob:|mailto:|\.{0,2}\/|#[\w-]+$|\w+:\/\/)/.test(t)) return false;
  if (/^[#.\[]/.test(t) && !/\s\w+\s\w+/.test(t)) return false;              // selectores
  if (/var\(--|\d(px|rem|em|vh|vw|ms|deg)\b|;\s*\w[\w-]*\s*:|^[a-z-]+\s*:\s*[^ ]/.test(t)) return false; // CSS
  if (/=>|\bfunction\b|[{}]|&&|\|\||===/.test(t)) return false;               // código
  if (/^[a-z0-9_$.:\-\/#*+=,<>()\[\]@%!?^~|&]+$/.test(t)) return false;        // claves, clases, eventos
  if (/^[A-Z0-9_]+$/.test(t)) return false;                                    // CONSTANTES, etiquetas, siglas
  if (/^&#?\w+;$/.test(t) || /^[a-z]{2}(-[A-Z]{2})?$/.test(t)) return false;  // entidades, códigos de idioma
  if (/cubic-bezier|linear-gradient|rgba?\(|^\d/.test(t) && !/\s[a-záéíóúñ]{2,}/i.test(t)) return false;
  if (/^[a-z]+[A-Z]\w*$/.test(t)) return false;                                // camelCase
  if (/^[\w-]+\.(js|css|json|html|png|svg|pdf|webmanifest|txt|wav|mp3)$/i.test(t)) return false;
  if (/^(image|application|text|audio|video)\/[\w.+-]+$/.test(t)) return false;
  if (/^[a-z][\w-]*$/.test(t) && !SPANISH_HINT.test(t)) return false;           // una palabra: clave o clase
  if (/^[a-z][\w-]*( [a-z][\w-]*)*$/.test(t) && /-|\b(btn|sm|lg|xs|ghost|row|col|card|pill|muted|small|tiny|on|off|active|hidden|open|glass|stack|spread|wrap)\b/.test(t)) return false; // "btn sm ghost"
  return true;
}

function htmlTextChunks(s) {
  // de una cadena con HTML saca los trozos de texto y los atributos traducibles
  const out = [];
  const attrRe = /\b(?:title|placeholder|aria-label)="([^"]*)"/g;
  let m; while ((m = attrRe.exec(s))) out.push(m[1]);
  for (const chunk of s.replace(/<[^>]*>/g, "\u0000").split("\u0000")) out.push(chunk);
  return out.map(x => x.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
}

/* ---------- ¿lo traduce i18n.js? ---------- */
const SAMPLES = ["3", "Marc", "Tema 1", "3,5"];
function makeChecker(i18n) {
  // traducido si cambia, o si está en el diccionario aunque sea igual en inglés ("Local", "Plan")
  const ok = s => { const t = s.trim(); return !t || i18n.translate(t) !== t || Object.prototype.hasOwnProperty.call(i18n.dict, t); };
  return {
    whole: s => ok(s),
    // fragmento que se completa con valores en tiempo de ejecución
    withHoles: parts => SAMPLES.some(x => ok(parts.map(p => p === null ? x : p).join(""))),
  };
}

/* ---------- recorrido ---------- */
function listFiles() {
  const out = [];
  for (const d of SCAN_DIRS) {
    const dir = path.join(ROOT, d);
    for (const f of fs.readdirSync(dir)) {
      const rel = d + "/" + f;
      if (SKIP_FILES.has(rel)) continue;
      if (f.endsWith(".js")) out.push(rel);
    }
  }
  out.push("app/index.html");
  return out;
}

function loadIgnore() {
  if (!fs.existsSync(IGNORE_FILE)) return new Set();
  return new Set(fs.readFileSync(IGNORE_FILE, "utf8").split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => l.replace(/\\n/g, "\n")));
}

// Une "a" + x + "b" en una sola plantilla con huecos: en pantalla es un solo nodo de texto.
const STOP = new Set([",", ";", ")", "]", "}", "?", ":", "(", "[", "{", "=", "!", "&", "|", "<", ">"]);
function operandEnd(toks, k, dir) {
  // salta un operando (no literal) en dirección dir y devuelve el índice del token más allá de él
  let depth = 0, j = k;
  while (j >= 0 && j < toks.length) {
    const t = toks[j];
    if (t.t === "p") {
      const open = dir > 0 ? "([{" : ")]}", close = dir > 0 ? ")]}" : "([{";
      if (open.includes(t.v)) depth++;
      else if (close.includes(t.v)) { if (depth === 0) return j; depth--; }
      else if (depth === 0 && (t.v === "+" || STOP.has(t.v))) return j;
    } else if (depth === 0 && (t.t === "str" || t.t === "tpl") && j !== k) return j;
    j += dir;
  }
  return j;
}
function matchParen(toks, o) {
  let d = 0;
  for (let j = o + 1; j < toks.length; j++) {
    const t = toks[j]; if (t.t !== "p") continue;
    if ("([{".includes(t.v)) d++;
    else if (")]}".includes(t.v)) { if (d === 0) return j; d--; }
  }
  return -1;
}
// (c ? "a" : d ? "b" : x) -> alternativas [["a"], ["b"], [null]]; null si no es un ternario
function ternaryAlts(toks, o, c, used) {
  const depth0 = [];
  let d = 0;
  for (let j = o + 1; j < c; j++) {
    const t = toks[j];
    if (t.t === "p" && "([{".includes(t.v)) d++;
    else if (t.t === "p" && ")]}".includes(t.v)) d--;
    else if (d === 0 && t.t === "p" && (t.v === "?" || t.v === ":")) depth0.push(j);
  }
  if (!depth0.length || toks[depth0[0]].v !== "?") return null;
  const alts = [];
  const branch = (from, to) => {
    const t = toks[from];
    if (to === from + 1 && t && (t.t === "str" || t.t === "tpl")) { used.push(from); alts.push(t.t === "str" ? [t.v] : t.parts); return; }
    // rama que es a su vez una concatenación que empieza por un literal: "en " + n + " d"
    if (t && (t.t === "str" || t.t === "tpl")) {
      const ch = chainAt(toks, from);
      if (ch.end === to) { used.push(...ch.used); expandAlts(ch.parts).forEach(v => alts.push(v)); return; }
    }
    alts.push([null]);
  };
  // ramas: después de cada "?" hasta su ":"; y lo que va detrás del último ":"
  for (let i = 0; i < depth0.length; i++) {
    if (toks[depth0[i]].v !== "?") continue;
    const colon = depth0[i + 1];
    if (colon == null) return null;
    branch(depth0[i] + 1, colon);
    const nextQ = depth0[i + 2];
    if (nextQ == null || toks[nextQ].v !== "?") { branch(colon + 1, c); break; }
  }
  return alts;
}
function chainAt(toks, k) {
  const parts = [];
  const used = [k];
  // "ABCD"[i] es una letra cualquiera: cuenta como hueco
  const lit = (t, idx) => toks[idx + 1] && toks[idx + 1].t === "p" && toks[idx + 1].v === "[" ? [null] : t.t === "str" ? [t.v] : t.parts;
  parts.push(...lit(toks[k], k));
  // hacia delante
  let j = k + 1;
  while (j < toks.length && toks[j].t === "p" && toks[j].v === "+") {
    const nx = toks[j + 1];
    if (!nx) break;
    if (nx.t === "str" || nx.t === "tpl") { parts.push(...lit(nx, j + 1)); used.push(j + 1); j += 2; continue; }
    if (nx.t === "p" && nx.v === "(") {
      const c = matchParen(toks, j + 1);
      const alts = c > 0 && ternaryAlts(toks, j + 1, c, used);
      if (alts && !(toks[c + 1] && toks[c + 1].t === "p" && (toks[c + 1].v === "." || toks[c + 1].v === "["))) { parts.push({ alt: alts }); j = c + 1; continue; }
    }
    parts.push(null);
    j = operandEnd(toks, j + 1, 1);
  }
  const end = j;
  // hacia atrás
  j = k - 1;
  while (j >= 0 && toks[j].t === "p" && toks[j].v === "+") {
    const pv = toks[j - 1];
    if (!pv) break;
    if (pv.t === "str" || pv.t === "tpl") { parts.unshift(...lit(pv, j - 1)); used.push(j - 1); j -= 2; continue; }
    if (pv.t === "p" && pv.v === ")") {
      // busca el "(" que abre
      let d = 0, o = -1;
      for (let q = j - 2; q >= 0; q--) { const t = toks[q]; if (t.t !== "p") continue; if (")]}".includes(t.v)) d++; else if ("([{".includes(t.v)) { if (d === 0) { o = q; break; } d--; } }
      const isCall = o > 0 && toks[o - 1].t === "id";
      const alts = o >= 0 && toks[o].v === "(" && !isCall && ternaryAlts(toks, o, j - 1, used);
      if (alts) { parts.unshift({ alt: alts }); j = o - 1; continue; }
    }
    parts.unshift(null);
    j = operandEnd(toks, j - 1, -1);
  }
  return { parts, used, end };
}
// expande las alternativas de los ternarios: cada combinación es un texto posible en pantalla
function expandAlts(parts) {
  let out = [[]];
  for (const p of parts) {
    if (p && typeof p === "object") {
      const next = [];
      for (const pre of out) for (const a of p.alt) next.push(pre.concat(a));
      out = next.slice(0, 64);
    } else out = out.map(pre => pre.concat([p]));
  }
  return out;
}

function candidatesFromJs(src) {
  const toks = tokenize(src);
  const out = [];
  const done = new Set();
  // contexto que no es texto visible: console.*, selectores, claves de almacenamiento, eventos...
  const NON_UI_CALL = new Set(["log", "warn", "error", "debug", "info", "querySelector", "querySelectorAll", "closest", "matches", "getElementById",
    "getItem", "setItem", "removeItem", "addEventListener", "removeEventListener", "dispatchEvent", "getAttribute", "setAttribute", "removeAttribute",
    "toggleAttribute", "hasAttribute", "add", "remove", "toggle", "contains", "createElement", "createElementNS", "require", "importScripts", "postMessage",
    "getPropertyValue", "setProperty", "fetch", "split", "join", "replace", "replaceAll", "startsWith", "endsWith", "includes", "indexOf", "test", "match",
    "normalize", "toLocaleDateString", "toLocaleTimeString", "toLocaleString", "Intl", "DateTimeFormat", "NumberFormat", "localeCompare",
    "Error", "TypeError", "RangeError", "DOMException", "CustomEvent", "Event", "rpc", "invoke", "channel", "eq", "storage", "insert", "upsert"]);
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    if ((tk.t !== "str" && tk.t !== "tpl") || done.has(k)) continue;
    const p1 = toks[k - 1], p2 = toks[k - 2], nx = toks[k + 1];
    // primer argumento de una llamada que no muestra texto (console.log("..."), el.closest(".x")...)
    if (p1 && p1.t === "p" && p1.v === "(" && p2 && p2.t === "id" && NON_UI_CALL.has(p2.v)) continue;
    // valores de class / className
    if (p1 && p1.t === "p" && (p1.v === ":" || p1.v === "=") && p2 && p2.t === "id" && /^(class|className|cls)$/.test(p2.v)) continue;
    if (p1 && p1.t === "p" && p1.v === ":" && p2 && p2.t === "str" && /^(class|role|type|dir|lang|inputmode|autocomplete|rel|target|loading|decoding|preload)$/.test(p2.v)) continue;
    // clave de objeto: { "clave": valor }
    if (nx && nx.t === "p" && nx.v === ":" && p1 && p1.t === "p" && (p1.v === "{" || p1.v === ",")) continue;
    // comparaciones: x === "valor"
    if (p1 && p1.t === "p" && p1.v === "=" && p2 && p2.t === "p" && (p2.v === "=" || p2.v === "!")) continue;
    // n + (n === 1 ? " página" : " páginas") + x: se prueban todas las combinaciones de los ternarios
    const { parts, used } = chainAt(toks, k);
    used.forEach(u => done.add(u));
    for (const variant of expandAlts(parts)) {
      if (variant.some(p => p === null)) {
        // une los trozos literales consecutivos
        const merged = [];
        for (const p of variant) {
          if (p !== null && typeof merged[merged.length - 1] === "string") merged[merged.length - 1] += p;
          else merged.push(p);
        }
        out.push({ text: holeText(merged), parts: merged, line: tk.line });
      } else out.push({ text: variant.join(""), line: tk.line });
    }
  }
  return out;
}

function candidatesFromHtml(src) {
  // texto entre etiquetas y atributos traducibles del HTML estático (sin <script>/<style>)
  const body = src.replace(/<script[\s\S]*?<\/script>/gi, m => m.replace(/[^\n]/g, " ")).replace(/<style[\s\S]*?<\/style>/gi, m => m.replace(/[^\n]/g, " "));
  const out = [];
  const lineAt = idx => body.slice(0, idx).split("\n").length;
  const re = />([^<]+)<|\b(?:title|placeholder|aria-label)="([^"]+)"/g;
  let m;
  while ((m = re.exec(body))) {
    const s = (m[1] || m[2] || "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    if (s.trim()) out.push({ text: s, line: lineAt(m.index) });
  }
  return out;
}

// ["Hola ", null, " y ", null] -> "Hola {0} y {1}" (el formato de TEMPLATES en platform/i18n.js)
function holeText(parts) { let n = 0; return parts.map(p => p === null ? "{" + (n++) + "}" : p).join(""); }

function splitHtmlParts(parts) {
  // ["<b>Hola ", null, "</b> adiós"] -> [["Hola ", null], [" adiós"]] (atributos traducibles incluidos)
  const H = "\u0001";
  const joined = parts.map(p => p === null ? H : p).join("");
  const pieces = [];
  const attrRe = /\b(?:title|placeholder|aria-label)="([^"]*)"/g; let m;
  while ((m = attrRe.exec(joined))) pieces.push(m[1]);
  for (const chunk of joined.split(/<[^>]*>/)) pieces.push(chunk.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"));
  return pieces.filter(c => c.replace(H, "").trim()).map(c => {
    const out = [];
    c.split(H).forEach((x, i) => { if (i > 0) out.push(null); if (x) out.push(x); });
    return out;
  });
}

// Instrucciones para el modelo de IA: se quedan en español a propósito (el temario está en español)
const isPrompt = s => /\\n/.test(s) || (/\n/.test(s) && /JSON|Devuelve|Eres (tutor|profesor)|Responde/.test(s)) || (s.length > 160 && /JSON|Devuelve|Eres (tutor|profesor)/.test(s)) || /^(<<|xref|trailer)/.test(s.trim());

function main() {
  const listMode = process.argv.includes("--list");
  const chk = makeChecker(loadTranslator());
  const ignore = loadIgnore();
  const missing = new Map(); // texto -> [file:line]
  const note = (text, where) => { if (!missing.has(text)) missing.set(text, []); missing.get(text).push(where); };

  for (const rel of listFiles()) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const cands = rel.endsWith(".html") ? candidatesFromHtml(src) : candidatesFromJs(src);
    for (const c of cands) {
      const where = rel + ":" + c.line;
      if (c.parts) {
        const lits = c.parts.filter(p => p !== null);
        if (isPrompt(lits.join(" "))) continue;
        if (!lits.some(p => /[A-Za-zÀ-ÿ]{2}/.test(p.replace(/<[^>]*>/g, " ")))) continue;
        // con HTML, cada trozo de texto entre etiquetas es un nodo aparte
        const isHtml = lits.some(p => /<[a-z][^>]*>|<\/[a-z]+>/i.test(p));
        const pieces = isHtml ? splitHtmlParts(c.parts) : [c.parts];
        for (const pc of pieces) {
          const plits = pc.filter(p => p !== null);
          const shown = holeText(pc).trim();
          if (!plits.some(p => /[A-Za-zÀ-ÿ]{2}/.test(p))) continue;
          if (!looksLikeUi(pc.map(p => p === null ? "1" : p).join(""))) continue;
          if (ignore.has(shown)) continue;
          if (!pc.some(p => p === null)) { if (!chk.whole(shown)) note(shown, where); continue; }
          if (chk.withHoles(pc)) continue;
          note(shown, where);
        }
        continue;
      }
      const chunks = /<[a-z][^>]*>/i.test(c.text) ? htmlTextChunks(c.text) : [c.text];
      for (const raw of chunks) {
        const t = raw.trim();
        if (!looksLikeUi(t) || ignore.has(t) || isPrompt(t)) continue;
        if (chk.whole(t)) continue;
        note(t, where);
      }
    }
  }

  if (!missing.size) { console.log("i18n: todos los textos de interfaz tienen traducción ✓"); return; }
  if (listMode) {
    for (const [t, ws] of missing) console.log(JSON.stringify({ es: t, at: ws[0] }));
  } else {
    console.error(`i18n: ${missing.size} texto(s) de interfaz sin traducción al inglés:\n`);
    for (const [t, ws] of missing) console.error(`  ${JSON.stringify(t)}\n      ${ws.slice(0, 3).join(", ")}${ws.length > 3 ? ` (+${ws.length - 3})` : ""}`);
    console.error(`\nAñádelos a ES_EN en platform/i18n.js; si llevan partes variables ({0}, {1}...), a TEMPLATES.\n` +
      `Si un texto no debe traducirse (nombre propio, depuración...), ponlo en scripts/i18n-ignore.txt.`);
    process.exit(1);
  }
}

main();
