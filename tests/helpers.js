// Carga scripts de la app (que comparten globales, sin módulos) en un contexto aislado de Node,
// con lo mínimo del navegador para que se puedan probar sus funciones puras.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

function browserish(extra) {
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    clear: () => store.clear(),
  };
  const noop = () => {};
  const element = () => ({ style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop, appendChild: noop, append: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [] });
  const document = { documentElement: element(), body: element(), createElement: element, getElementById: () => null,
    querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, dispatchEvent: noop };
  const ctx = {
    console, localStorage, document, navigator: { userAgent: "node", onLine: true }, location: { hash: "", protocol: "https:", href: "https://x/" },
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Intl, URL, TextEncoder, TextDecoder,
    addEventListener: noop, removeEventListener: noop, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    fetch: () => Promise.reject(new Error("no network in tests")),
    ...extra,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

// Ejecuta los archivos en orden en el mismo contexto. `expose` añade al final un bloque que copia
// a `window` los nombres pedidos (const/let de nivel superior no quedan en el objeto global).
function load(files, { expose = [], context } = {}) {
  const ctx = context || browserish();
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  if (expose.length) vm.runInContext(expose.map(n => `window.${n} = (typeof ${n} !== "undefined") ? ${n} : undefined;`).join("\n"), ctx);
  return ctx;
}

module.exports = { ROOT, browserish, load };
