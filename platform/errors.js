/* ===== Estudiapp · informes de errores anónimos (solo fuera de Claude) =====
   Cuando la app falla en el móvil o el navegador de alguien (un error de JavaScript sin capturar o una promesa
   rechazada), se manda a Supabase (public.report_client_error) un informe pequeño y sin datos personales:
   - el mensaje del error, limpio: sin enlaces con parámetros, correos, tokens, identificadores ni números largos;
   - el archivo y la línea (core.js:123), y unas pocas líneas de la pila con solo el nombre del archivo;
   - la versión de la app, el tipo (web, PWA, Android, Windows, archivo) y el navegador y sistema a grandes rasgos.
   Nunca el usuario, el correo, la IP ni el contenido de la persona. Se manda solo con la clave pública (sin la sesión).
   Como mucho 5 informes por apertura de la app, y uno por error distinto. Se desactiva en Ajustes
   (localStorage["hub-errors"] = "off"). Se inyecta el primero de todos (scripts/build.py). */
"use strict";
(function () {
  if (window.claude && window.claude.use && !window.__HUB_BYOK__) return;
  const CFG = Object.assign({
    url: "https://mklpuylhzbnfzervpnej.supabase.co",
    key: "sb_publishable_k4lMy2iIPtMJRJ0fkyAdBw_moDJpJoO",
  }, window.__HUB_SUPABASE__ || {});
  const OFF_KEY = "hub-errors";
  const VERSION = "__ERR_VERSION__";
  const MAX_PER_SESSION = 5;
  const sent = new Set();

  const off = () => { try { return localStorage.getItem(OFF_KEY) === "off"; } catch (e) { return false; } };

  // quita de un texto todo lo que podría identificar a alguien
  function scrub(t) {
    return String(t == null ? "" : t)
      .replace(/\b(?:https?|file|capacitor|tauri|blob|data):\/*[^\s)'"]*/gi, u => {
        if (/^data:/i.test(u)) return "<data>";
        const lc = (u.match(/(?::\d+){1,2}$/) || [""])[0]; // línea y columna de una pila: se conservan
        const path = u.slice(0, u.length - lc.length).replace(/[?#].*$/, "").replace(/^[a-z]+:\/*[^/]*/i, "");
        const file = path.split("/").filter(Boolean).pop() || "";
        return file ? file + lc : "<url>";
      })
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "<token>")
      .replace(/\b(?=[\w-]*\d)(?=[\w-]*[a-zA-Z])[\w-]{24,}\b/g, "<token>")
      .replace(/\d{5,}/g, "<n>")
      .replace(/\s+/g, " ")
      .trim();
  }
  const base = u => { const s = String(u || "").replace(/[?#].*$/, ""); return s.split("/").filter(Boolean).pop() || ""; };
  function cleanStack(stack) {
    return String(stack || "").split("\n").slice(0, 8).map(l => scrub(l)).filter(Boolean).join("\n").slice(0, 2000);
  }
  function platform() {
    try {
      const C = window.Capacitor;
      if (C && C.isNativePlatform && C.isNativePlatform()) return "android";
      if (window.__TAURI__) return "windows";
      if (location.protocol === "file:") return "file";
      if (window.matchMedia && matchMedia("(display-mode: standalone)").matches) return "pwa";
    } catch (e) { }
    return "web";
  }
  function agent() {
    const ua = navigator.userAgent || "";
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows"
      : /Mac OS X/i.test(ua) ? "macOS" : /CrOS/i.test(ua) ? "ChromeOS" : /Linux/i.test(ua) ? "Linux" : "?";
    const m = ua.match(/(Edg|OPR|SamsungBrowser|Firefox|Chrome|Version)\/(\d+)/);
    const name = !m ? "?" : m[1] === "Version" ? "Safari" : m[1] === "Edg" ? "Edge" : m[1] === "OPR" ? "Opera" : m[1] === "SamsungBrowser" ? "Samsung" : m[1];
    return (name + (m ? " " + m[2] : "") + " · " + os).slice(0, 60);
  }
  function hash(s) { // FNV-1a, 32 bits, dos veces con distinta semilla: 16 cifras hexadecimales
    let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x01000193 + 2); }
    return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
  }
  // errores que no son de la app o que no se pueden arreglar
  function ignored(msg, src) {
    if (!msg || msg === "Script error." || msg === "Script error") return true; // otro dominio: sin detalles
    if (/^(chrome|moz|safari)-extension:/i.test(src || "")) return true;
    return /ResizeObserver loop|AbortError|The user aborted a request|Load failed$|NetworkError when attempting to fetch|Failed to fetch$/i.test(msg);
  }

  function build(err, extra) {
    const e = err && typeof err === "object" ? err : null;
    const rawMsg = e ? ((e.name && e.name !== "Error" ? e.name + ": " : "") + (e.message || (e.code ? "code " + e.code : String(err)))) : String(err);
    const src = extra && extra.src;
    if (ignored(rawMsg, src)) return null;
    const message = scrub(rawMsg).slice(0, 500);
    const where = src ? base(src) + (extra.line ? ":" + extra.line + (extra.col ? ":" + extra.col : "") : "") : "";
    const stack = cleanStack(e && e.stack);
    const fpSource = message.replace(/<[a-z]+>|\d+/g, "#") + "|" + (where.replace(/:\d+$/, "") || stack.split("\n")[1] || "");
    return { p_fp: hash(fpSource), p_message: message || "(sin mensaje)", p_source: scrub(where).slice(0, 200), p_stack: stack,
      p_platform: platform(), p_version: VERSION.startsWith("__") ? "dev" : VERSION, p_agent: agent() };
  }

  function report(err, extra) {
    try {
      if (off() || sent.size >= MAX_PER_SESSION || (navigator.onLine === false)) return;
      const r = build(err, extra || {});
      if (!r || sent.has(r.p_fp)) return;
      sent.add(r.p_fp);
      fetch(CFG.url.replace(/\/+$/, "") + "/rest/v1/rpc/report_client_error", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", apikey: CFG.key },
        body: JSON.stringify(r),
      }).catch(() => { });
    } catch (e) { /* un informe de errores nunca debe romper nada */ }
  }

  window.addEventListener("error", ev => {
    if (!ev || ev.target !== window && ev.target && ev.target.tagName) return; // fallo al cargar una imagen o un script: no es un error de código
    report(ev.error || ev.message, { src: ev.filename, line: ev.lineno, col: ev.colno });
  });
  window.addEventListener("unhandledrejection", ev => {
    const r = ev && ev.reason;
    if (r && typeof r === "object" && !(r instanceof Error) && r.code) return; // errores esperados de la IA o la red ({ code: "quota" }…)
    report(r instanceof Error ? r : (r && r.message) || String(r), {});
  });
  window.__HUB_REPORT_ERROR__ = report;
  window.__HUB_ERRORS__ = { scrub, build }; // para las pruebas (tests/errors.test.js)

  /* ---------- interruptor en Ajustes ---------- */
  function card() {
    const box = h("input", { type: "checkbox", checked: !off(), "aria-label": "Enviar informes de errores anónimos" });
    box.addEventListener("change", () => {
      try { box.checked ? localStorage.removeItem(OFF_KEY) : localStorage.setItem(OFF_KEY, "off"); } catch (e) { }
      if (typeof toast === "function") toast(box.checked ? "Informes de errores activados" : "Informes de errores desactivados");
    });
    return h("section", { class: "glass card stack", id: "errors-card" },
      h("h3", null, "Informes de errores"),
      h("label", { class: "spread" }, h("span", null, "Enviar informes de errores anónimos"), box),
      h("p", { class: "small muted" }, "Si la app falla, se envía qué falló y dónde (archivo y línea), la versión de la app y el tipo de dispositivo. Nunca tu cuenta, tu correo ni tus apuntes. Nos ayuda a arreglar fallos que no vemos. Se borran a los 30 días."));
  }
  document.addEventListener("DOMContentLoaded", () => {
    if (typeof render !== "function" || typeof h !== "function") return;
    const baseRender = render;
    render = function () {
      const r = baseRender.apply(this, arguments);
      try {
        if ((location.hash.replace("#", "") || "inicio") === "ajustes" && !document.getElementById("errors-card")) {
          const v = document.getElementById("view"); if (v) v.append(card());
        }
      } catch (e) { }
      return r;
    };
  });
})();
