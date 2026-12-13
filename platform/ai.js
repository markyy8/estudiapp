/* ===== Estudiapp · IA fuera de Claude =====
   Si la app NO corre dentro de un artefacto de Claude (no hay window.claude), este archivo crea un
   window.claude mínimo que solo ofrece "sample", con este orden:
     1) la IA que la persona haya conectado en Ajustes: OpenRouter (inicio de sesión, sin copiar claves),
        una clave gratuita de Gemini o una clave de Anthropic. Se guarda solo en este dispositivo.
     2) si no ha conectado nada, la IA de Estudiapp: la función "ai" de Supabase (Gemini, con la clave en el
        servidor y un cupo diario por persona). Crear una asignatura gasta del cupo "create"; corregir,
        explicar y el resto, del cupo "assist".
   db/user los pone supabase.js (que se carga justo después). Se inyecta antes de league.js (scripts/build.py). */
"use strict";
(function () {
  if (window.claude && window.claude.use) return; // dentro de Claude: no tocar nada
  const KEY = "hub-byok";
  const PROV = {
    openrouter: { name: "OpenRouter", models: [] }, // la lista se pide a OpenRouter al abrir Ajustes
    gemini: {
      name: "Gemini", models: [
        ["gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite (rápido, gratis con límite)"],
        ["gemini-3.8-flash", "Gemini 3.8 Flash (mejor calidad)"],
        ["gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite (el más ligero)"],
      ],
    },
    anthropic: {
      name: "Claude (Anthropic)", models: [
        ["claude-opus-5-5", "Claude Opus 5.5 (mejor calidad)"],
        ["claude-sonnet-5-5", "Claude Sonnet 5.5 (más barato)"],
        ["claude-haiku-5-5", "Claude Haiku 5.5 (el más barato)"],
      ],
    },
  };
  const load = () => {
    let c; try { c = JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { c = {}; }
    if (c.key && !c.keys) c = { prov: "anthropic", keys: { anthropic: c.key }, models: { anthropic: c.model } }; // formato antiguo (solo Anthropic)
    c.keys = c.keys || {}; c.models = c.models || {};
    if (c.prov && !c.keys[c.prov]) c.prov = "";
    return c;
  };
  let cfg = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } };
  const own = () => (cfg.prov && cfg.keys[cfg.prov] ? cfg.prov : "");
  const modelOf = p => cfg.models[p] || (PROV[p].models[0] || [])[0] || "";
  const SYS_JSON = "\n\nResponde únicamente con el JSON, sin texto alrededor ni bloques de código.";
  const toMsgs = input => (typeof input === "string" ? [{ role: "user", content: input }] : input);

  /* ---------- lectura de streams ---------- */
  async function readSSE(res, onData) {
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const d = line.slice(5).trim(); if (!d || d === "[DONE]") continue;
        let ev; try { ev = JSON.parse(d); } catch (e) { continue; }
        onData(ev);
      }
    }
  }
  const httpErr = s => ({ code: s === 429 ? "rate_limited" : s === 401 || s === 403 ? "bad_key" : s === 402 ? "no_credit" : "http_" + s });

  /* ---------- Anthropic (clave propia) ---------- */
  async function callAnthropic(msgs, opts) {
    const body = { model: modelOf("anthropic"), max_tokens: 16000, stream: true, messages: msgs, fallbacks: "default" };
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json", "x-api-key": cfg.keys.anthropic, "anthropic-version": "2026-10-21",
        "anthropic-beta": "server-side-fallback-2026-07-01", "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    }).catch(() => { throw { code: "network" }; });
    if (!res.ok) throw httpErr(res.status);
    let text = "", stop = null;
    await readSSE(res, ev => {
      if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") { text += ev.delta.text; if (opts.onText) opts.onText({ text }); }
      else if (ev.type === "message_delta" && ev.delta) stop = ev.delta.stop_reason || stop;
      else if (ev.type === "error") throw { code: (ev.error && ev.error.type) === "rate_limit_error" ? "rate_limited" : "api_error" };
    });
    if (stop === "refusal" && !text) throw { code: "refusal" };
    return text;
  }

  /* ---------- Gemini (clave propia, gratuita en AI Studio) ---------- */
  function geminiContents(msgs) {
    return msgs.map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: typeof m.content === "string" ? [{ text: m.content }] : m.content.map(b => b.type === "image"
        ? { inlineData: { mimeType: b.source.media_type, data: b.source.data } } : { text: String(b.text || "") }),
    }));
  }
  const geminiText = ev => ((ev.candidates && ev.candidates[0] && ev.candidates[0].content && ev.candidates[0].content.parts) || [])
    .filter(p => typeof p.text === "string" && !p.thought).map(p => p.text).join("");
  async function callGemini(msgs, opts) {
    const gen = { temperature: 0.4, maxOutputTokens: 32000 }; if (opts.json) gen.responseMimeType = "application/json";
    if (opts.media === "medium") gen.mediaResolution = "MEDIA_RESOLUTION_MEDIUM";
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelOf("gemini")) + ":streamGenerateContent?alt=sse", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.keys.gemini },
      body: JSON.stringify({ contents: geminiContents(msgs), generationConfig: gen }),
    }).catch(() => { throw { code: "network" }; });
    if (res.status === 400) { const t = await res.text().catch(() => ""); throw { code: /API key/i.test(t) ? "bad_key" : "http_400" }; }
    if (!res.ok) throw httpErr(res.status);
    let text = "";
    await readSSE(res, ev => { const t = geminiText(ev); if (t) { text += t; if (opts.onText) opts.onText({ text }); } });
    return text;
  }

  /* ---------- OpenRouter (inicio de sesión con OAuth PKCE, o clave pegada) ---------- */
  function orMessages(msgs) {
    return msgs.map(m => ({
      role: m.role,
      content: typeof m.content === "string" ? m.content : m.content.map(b => b.type === "image"
        ? { type: "image_url", image_url: { url: "data:" + b.source.media_type + ";base64," + b.source.data } } : { type: "text", text: String(b.text || "") }),
    }));
  }
  async function callOpenRouter(msgs, opts) {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.keys.openrouter, "X-Title": "Estudiapp", "HTTP-Referer": location.protocol.startsWith("http") ? location.origin : "https://estudiapp.app" },
      body: JSON.stringify({ model: modelOf("openrouter") || "openrouter/auto", messages: orMessages(msgs), stream: true }),
    }).catch(() => { throw { code: "network" }; });
    if (!res.ok) throw httpErr(res.status);
    let text = "";
    await readSSE(res, ev => {
      if (ev.error) throw { code: ev.error.code === 429 ? "rate_limited" : "api_error" };
      const d = ev.choices && ev.choices[0] && ev.choices[0].delta && ev.choices[0].delta.content;
      if (d) { text += d; if (opts.onText) opts.onText({ text }); }
    });
    return text;
  }

  /* ---------- IA de Estudiapp (función "ai" de Supabase) ---------- */
  const srv = { state: "unknown", left: null, model: "", ping: null, age: "unknown", blocked: "" }; // state: unknown | ok | off · age: ok | minor | unknown · blocked: "" | account_required | email_unconfirmed
  const SB = () => window.__HUB_SB__;
  async function srvFetch(body) {
    const sb = SB(); if (!sb) throw { code: "not_granted" };
    const s = await sb.getSession(); if (!s || !s.access_token) throw { code: "no_session" };
    return fetch(sb.base + "/functions/v1/ai", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.access_token, apikey: sb.key },
      body: JSON.stringify(body),
    }).catch(() => { throw { code: "network" }; });
  }
  function pingServer(force) {
    if (srv.ping && !force) return srv.ping;
    return srv.ping = (async () => {
      try {
        const res = await srvFetch({ ping: true });
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.ok) { srv.state = "ok"; srv.left = d.left || null; srv.model = d.model || ""; if (d.age) srv.age = d.age; srv.blocked = d.blocked || ""; }
        else srv.state = "off";
      } catch (e) { srv.state = e && e.code === "network" ? "unknown" : "off"; }
      if (srv.state === "unknown") srv.ping = null; // sin conexión: se vuelve a probar más tarde
      return srv.state === "ok";
    })();
  }
  // La IA de Estudiapp es para mayores de 18 (condiciones de la API de Gemini). Quien no ha dicho su fecha de
  // nacimiento (cuentas de antes, Google, sin cuenta) la escribe una vez aquí; se guarda en su cuenta y el servidor la comprueba.
  function askBirth() {
    return new Promise(resolve => {
      const inp = h("input", { type: "date", autocomplete: "bday", "data-dp": "native", max: new Date().toISOString().slice(0, 10), "aria-label": "Fecha de nacimiento" });
      const msg = h("p", { class: "small", role: "status", "aria-live": "polite" });
      const ok = h("button", { class: "btn pri", type: "button" }, "Guardar");
      const close = v => { md.remove(); resolve(v); };
      const md = h("div", { class: "modal", onclick: e => { if (e.target === md) close(false); } },
        h("div", { class: "glass card stack", style: { maxWidth: "420px" } },
          h("h2", null, "¿Cuál es tu fecha de nacimiento?"),
          h("p", { class: "small muted" }, "La IA de Estudiapp es para mayores de 18 años. Solo te lo preguntamos una vez y se guarda en tu cuenta."),
          inp, msg,
          h("div", { class: "row", style: { gap: "8px", justifyContent: "flex-end" } },
            h("button", { class: "btn ghost", type: "button", onclick: () => close(false) }, "Ahora no"), ok)));
      ok.addEventListener("click", async () => {
        const years = window.__HUB_AGE__ ? window.__HUB_AGE__(inp.value) : null;
        if (years === null) { msg.textContent = "Escribe una fecha válida."; inp.focus(); return; }
        ok.disabled = true; msg.textContent = "Guardando…";
        try { await SB().setBirthDate(inp.value); }
        catch (e) { ok.disabled = false; msg.textContent = "No se pudo guardar. Revisa tu conexión y vuelve a probar."; return; }
        srv.age = years >= 18 ? "ok" : "minor";
        if (srv.age === "minor") apply();
        close(srv.age === "ok");
      });
      document.body.append(md); setTimeout(() => inp.focus(), 50);
    });
  }
  async function callServer(msgs, opts, retried) {
    const kind = typeof route === "function" && route().page === "nueva" ? "create" : "assist";
    const res = await srvFetch({ kind, messages: msgs, json: !!opts.json, stream: true, media: opts.media === "medium" ? "medium" : undefined });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      if (d.error === "age_required" && !retried) {
        if (await askBirth()) return callServer(msgs, opts, true);
        throw { code: srv.age === "minor" ? "age_restricted" : "age_cancel" };
      }
      if (d.error === "age_restricted") { srv.age = "minor"; apply(); throw { code: "age_restricted" }; }
      if (d.error === "account_required" || d.error === "email_unconfirmed") { srv.blocked = d.error; apply(); throw { code: d.error }; }
      if (d.error === "quota") throw { code: "quota", scope: d.scope, kind };
      if (d.error === "busy") throw { code: "busy" };
      if (d.error === "not_configured") { srv.state = "off"; throw { code: "not_granted" }; }
      throw { code: "http_" + res.status };
    }
    const n = +res.headers.get("X-Ai-Left");
    if (srv.left && isFinite(n)) srv.left[kind] = n;
    const reader = res.body.getReader(); const dec = new TextDecoder(); let text = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      text += dec.decode(value, { stream: true }); if (opts.onText) opts.onText({ text });
    }
    if (!text) throw { code: "api_error" };
    return text;
  }

  async function call(input, opts = {}) {
    const msgs = toMsgs(input), p = own();
    if (p === "openrouter") return callOpenRouter(msgs, opts);
    if (p === "gemini") return callGemini(msgs, opts);
    if (p === "anthropic") return callAnthropic(msgs, opts);
    if (srv.state === "ok") return callServer(msgs, opts);
    throw { code: "not_granted" };
  }
  function makeSample() {
    const s = (input, opts) => call(input, opts);
    s.json = (prompt, opts) => call(prompt + SYS_JSON, Object.assign({}, opts, { json: true })); // askJSON() lo parsea
    return s;
  }
  const available = () => !!own() || (srv.state === "ok" && srv.age !== "minor" && !srv.blocked);
  // espera a que la app haya arrancado (S existe y se ve la interfaz) antes de pintar
  const whenReady = fn => { const t = () => { const sh = document.getElementById("shell"); if (typeof S !== "undefined" && S && sh && !sh.hidden) fn(); else setTimeout(t, 200); }; t(); };
  function apply() { CAP.sample = available() ? makeSample() : null; if (typeof AI_NAME !== "undefined") AI_NAME = "la IA"; render(); }

  window.__HUB_BYOK__ = true;
  window.__HUB_AI__ = { status: () => ({ own: own(), server: srv.state, left: srv.left }), ping: pingServer };
  window.claude = {
    use: async name => {
      if (name !== "sample") return null;
      if (typeof AI_NAME !== "undefined") AI_NAME = "la IA";
      if (!own()) await pingServer();
      return available() ? makeSample() : null;
    },
  };
  // si al arrancar no había conexión, se vuelve a mirar al recuperarla
  window.addEventListener("online", () => { if (!own() && srv.state !== "ok") pingServer(true).then(ok => { if (ok) whenReady(apply); }); });

  /* ---------- vuelta del inicio de sesión de OpenRouter (?code=…&state=estudiapp-or) ---------- */
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const canOAuth = () => /^https?:$/.test(location.protocol) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  async function startOpenRouter() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    try { sessionStorage.setItem("estudiapp-or-verifier", verifier); } catch (e) { }
    const back = location.origin + location.pathname;
    location.href = "https://openrouter.ai/auth?" + new URLSearchParams({ callback_url: back, code_challenge: challenge, code_challenge_method: "S256", state: "estudiapp-or", key_label: "Estudiapp" });
  }
  const qs = new URLSearchParams(location.search);
  if (qs.get("state") === "estudiapp-or" && qs.get("code")) {
    const code = qs.get("code"); let verifier = ""; try { verifier = sessionStorage.getItem("estudiapp-or-verifier") || ""; sessionStorage.removeItem("estudiapp-or-verifier"); } catch (e) { }
    history.replaceState(null, "", location.pathname + "#ajustes");
    if (verifier) {
      fetch("https://openrouter.ai/api/v1/auth/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }) })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(d => { if (!d.key) throw 0; cfg.keys.openrouter = d.key; cfg.prov = "openrouter"; save(); whenReady(() => { apply(); toast("OpenRouter conectado"); }); })
        .catch(() => whenReady(() => toast("No se pudo conectar con OpenRouter. Inténtalo otra vez.")));
    }
  }

  /* ---------- lista de modelos de OpenRouter (gratis primero) ---------- */
  let orModels = null;
  function loadOrModels() {
    if (orModels) return orModels;
    return orModels = fetch("https://openrouter.ai/api/v1/models").then(r => r.json()).then(d => {
      const all = (d && d.data) || [];
      const free = all.filter(m => /:free$/.test(m.id)).sort((a, b) => (/gemini|deepseek|llama-3\.3-70b|qwen/.test(b.id) ? 1 : 0) - (/gemini|deepseek|llama-3\.3-70b|qwen/.test(a.id) ? 1 : 0)).slice(0, 15);
      const paid = all.filter(m => /^(google\/gemini-[0-9.]+-flash(-lite)?|anthropic\/claude-(sonnet|haiku)-[0-9-]+|openai\/gpt-[0-9.]+(-mini)?|deepseek\/deepseek-chat)$/.test(m.id)).slice(0, 12);
      PROV.openrouter.models = [...free.map(m => [m.id, (m.name || m.id).replace(/\s*\(free\)$/i, "") + " · gratis"]), ...paid.map(m => [m.id, m.name || m.id])];
      return PROV.openrouter.models;
    }).catch(() => { orModels = null; return []; });
  }

  /* ---------- tarjeta en Ajustes ---------- */
  const OPTIONS = [["", "IA de Estudiapp (gratis)"], ["openrouter", "Tu cuenta de OpenRouter"], ["gemini", "Tu clave de Gemini (gratis)"], ["anthropic", "Tu clave de Claude (Anthropic)"]];
  let pick = null; // proveedor que se está viendo en la tarjeta (sin guardar todavía)
  function statusText() {
    const p = own();
    if (p) return "Ahora usas " + PROV[p].name + (modelOf(p) ? " · " + modelOf(p) : "") + ".";
    if (srv.state === "ok" && srv.age === "minor") return "La IA de Estudiapp no está disponible para menores de 18 años.";
    if (srv.state === "ok" && srv.blocked) return claudeErr({ code: srv.blocked });
    if (srv.state === "ok") {
      const l = srv.left || {};
      return "Ahora usas la IA de Estudiapp. Hoy te quedan " + (l.create ?? "?") + " usos para crear asignaturas y " + (l.assist ?? "?") + " para corregir y explicar. Si conectas tu propia IA no tienes ese límite.";
    }
    if (srv.state === "unknown") return "Comprobando la IA de Estudiapp…";
    return "La IA de Estudiapp no está disponible ahora. Conecta tu propia IA para corregir y generar preguntas.";
  }
  function card() {
    if (pick === null) pick = own();
    const msg = h("p", { class: "small muted" });
    const sel = h("select", { "aria-label": "Qué IA usar" }, OPTIONS.map(([k, l]) => h("option", { value: k, selected: pick === k }, l)));
    sel.addEventListener("change", () => { pick = sel.value; render(); });
    const body = h("div", { class: "stack" });
    if (!pick) {
      if (srv.age === "minor") body.append(h("p", { class: "small muted" }, "La IA de Estudiapp es solo para mayores de 18 años. Todo lo demás funciona igual, también crear asignaturas sin IA y las que comparte tu grupo."));
      else body.append(h("p", { class: "small muted" }, "La IA de Estudiapp tiene un límite diario por persona y necesita una cuenta con el correo confirmado. Con tu propia IA no tienes ese límite, y conectarla es gratis y tarda un minuto."),
        h("div", { class: "row", style: { gap: "8px", flexWrap: "wrap" } },
          h("button", { class: "btn pri", type: "button", onclick: () => { pick = "openrouter"; render(); } }, "Conectar OpenRouter (gratis)"),
          h("button", { class: "btn", type: "button", onclick: () => { pick = "gemini"; render(); } }, "Usar una clave de Gemini (gratis)")));
      if (srv.age !== "minor") body.append(h("p", { class: "small muted" }, "Usa el plan gratuito de Google Gemini: Google puede usar lo que envías para mejorar sus productos. No incluyas datos personales ni información sensible."));
      if (own()) body.append(h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { cfg.prov = ""; save(); pick = ""; apply(); toast("Usando la IA de Estudiapp"); } }, "Usar la IA de Estudiapp")));
    } else {
      const key = h("input", { type: "password", value: cfg.keys[pick] || "", autocomplete: "off", "aria-label": "Clave de " + PROV[pick].name, placeholder: { openrouter: "sk-or-… (opcional si inicias sesión)", gemini: "AIza…", anthropic: "sk-ant-…" }[pick], style: { flex: 1 } });
      const model = h("select", { "aria-label": "Modelo" }, (PROV[pick].models.length ? PROV[pick].models : [[modelOf(pick) || "", modelOf(pick) || "Cargando modelos…"]]).map(([id, lab]) => h("option", { value: id, selected: modelOf(pick) === id }, lab)));
      if (pick === "openrouter" && !PROV.openrouter.models.length) loadOrModels().then(list => { if (list.length) render(); });
      const link = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text);
      const steps = (...li) => h("ol", { class: "small", style: { margin: 0, paddingLeft: "1.3em", display: "grid", gap: "4px" } }, li.map(x => h("li", null, x)));
      const help = {
        openrouter: h("div", { class: "stack" },
          canOAuth()
            ? steps("Pulsa «Conectar con OpenRouter».", "Entra o crea tu cuenta (vale con Google) y pulsa «Authorize».", "Vuelves aquí ya conectado. Elige un modelo marcado «gratis».")
            : steps(h("span", null, "Abre ", link("https://openrouter.ai/settings/keys", "openrouter.ai/settings/keys"), " y entra o crea tu cuenta (vale con Google)."),
                    "Pulsa «Create API Key», llámala Estudiapp y créala.",
                    "Copia la clave (empieza por sk-or-), pégala aquí, elige un modelo marcado «gratis» y pulsa «Guardar» y «Probar»."),
          h("p", { class: "small muted" }, "Los modelos «gratis» no cuestan nada (OpenRouter pone un límite diario). Los demás se pagan con tu saldo de OpenRouter.")),
        gemini: h("div", { class: "stack" },
          steps(h("span", null, "Abre ", link("https://aistudio.google.com/apikey", "Google AI Studio"), " y entra con tu cuenta de Google."),
                "Pulsa «Create API key». Si te pregunta por un proyecto, acepta el que te propone.",
                "Copia la clave (empieza por AIza), pégala aquí y pulsa «Guardar» y «Probar»."),
          h("p", { class: "small muted" }, "Es gratis y no pide tarjeta. En la capa gratuita Google puede usar lo que envías para mejorar sus modelos: no incluyas datos personales.")),
        anthropic: h("p", { class: "small muted" }, "Usa la API de Anthropic con tu clave. Pagas tú el uso según tu cuenta de API."),
      }[pick];
      const store = () => { cfg.keys[pick] = key.value.trim(); if (model.value) cfg.models[pick] = model.value; cfg.prov = cfg.keys[pick] ? pick : (cfg.prov === pick ? "" : cfg.prov); save(); };
      body.append(help);
      if (pick === "openrouter" && canOAuth()) body.append(h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => { if (model.value) { cfg.models.openrouter = model.value; save(); } startOpenRouter(); } }, cfg.keys.openrouter ? "Volver a conectar con OpenRouter" : "Conectar con OpenRouter")));
      body.append(h("div", { class: "row" }, key, model),
        h("div", { class: "row" },
          h("button", { class: "btn", onclick: () => { store(); apply(); toast(cfg.keys[pick] ? "Guardado: usarás " + PROV[pick].name : "Clave borrada"); } }, "Guardar"),
          h("button", { class: "btn ghost", onclick: async () => {
            store(); if (!cfg.keys[pick]) { msg.textContent = "Pega primero una clave" + (pick === "openrouter" ? " o pulsa «Conectar»." : "."); return; }
            msg.textContent = "Probando…";
            try { await call("Responde solo: ok"); msg.textContent = "Funciona ✓"; apply(); }
            catch (e) { msg.textContent = e.code === "bad_key" ? "Clave no válida." : e.code === "network" ? "Sin conexión con la API." : e.code === "no_credit" ? "Ese modelo es de pago y no tienes saldo. Elige uno «gratis»." : e.code === "rate_limited" ? "Límite alcanzado por ahora. Prueba en un rato u otro modelo." : "No funcionó (" + e.code + ")."; }
          } }, "Probar"),
          cfg.keys[pick] ? h("button", { class: "btn ghost", onclick: () => { delete cfg.keys[pick]; if (cfg.prov === pick) cfg.prov = ""; save(); apply(); toast("Desconectado"); } }, "Desconectar") : null));
    }
    return h("section", { class: "glass card stack", id: "ai-card" },
      h("h3", null, "Inteligencia artificial"),
      h("p", { class: "small" }, statusText()),
      h("div", { class: "spread" }, h("span", null, "Qué IA usar"), sel),
      body, msg);
  }
  /* ---------- al entrar por primera vez: invitar a conectar una IA propia ---------- */
  // Una sola vez por dispositivo (localStorage "hub-ai-intro"), después de la bienvenida y solo si no hay IA propia.
  function openSetup(p) { pick = p; if (location.hash !== "#ajustes") location.hash = "ajustes"; else render(); setTimeout(() => { const c = document.getElementById("ai-card"); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" }); }, 150); }
  function aiIntro() {
    try { if (own() || localStorage.getItem("hub-ai-intro")) return; localStorage.setItem("hub-ai-intro", "1"); } catch (e) { return; }
    const close = () => md.remove();
    const go = p => { close(); if (p === "openrouter" && canOAuth()) startOpenRouter(); else openSetup(p); };
    const md = h("div", { class: "modal", onclick: e => { if (e.target === md) close(); } },
      h("div", { class: "glass card stack", style: { maxWidth: "460px" } },
        h("h2", null, "Conecta tu propia IA gratis"),
        h("p", { class: "small" }, "Estudiapp usa IA para crear asignaturas con tus apuntes, corregir tus respuestas y explicarte lo que falles. Con tu propia IA lo tienes sin límite diario, y es gratis."),
        h("p", { class: "small muted" }, "OpenRouter: entras con tu cuenta y listo, sin copiar nada. Gemini: copias una clave de Google AI Studio. Las dos son gratis y la clave se queda solo en este dispositivo."),
        h("div", { class: "stack", style: { gap: "8px" } },
          h("button", { class: "btn pri", type: "button", onclick: () => go("openrouter") }, "Conectar OpenRouter (gratis)"),
          h("button", { class: "btn", type: "button", onclick: () => go("gemini") }, "Usar una clave de Gemini (gratis)"),
          h("button", { class: "btn ghost", type: "button", onclick: close }, "Ahora no")),
        h("p", { class: "small muted" }, "Puedes hacerlo cuando quieras en Ajustes → Inteligencia artificial. Sin IA propia puedes usar la IA de Estudiapp con un límite diario, o crear asignaturas sin IA.")));
    document.body.append(md);
  }
  whenReady(() => {
    if (window.__HUB_WELCOME_PENDING__) window.addEventListener("estudiapp:entered", () => setTimeout(aiIntro, 1500), { once: true });
    else setTimeout(aiIntro, 1500);
  });
  window.__HUB_AI_SETUP__ = openSetup;

  // envolvemos render() cuando ya existen todas las capas (este archivo va antes de main.js)
  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    if ((location.hash.replace("#", "") || "inicio") === "ajustes") {
      const v = document.getElementById("view"); if (v) v.append(card());
      if (!own() && srv.state === "ok") pingServer(true).then(() => { const c = document.getElementById("ai-card"); if (c) c.replaceWith(card()); });
    } else pick = null;
    return r;
  };
  const baseErr = claudeErr;
  claudeErr = function (e) {
    const c = e && e.code;
    if (c === "not_granted" || c === "no_session") return "La IA no está disponible ahora. Conecta tu propia IA en Ajustes, o compara con la solución y autoevalúate.";
    if (c === "quota") return e.scope === "global"
      ? "La IA gratuita de Estudiapp ha llegado a su límite de hoy. Conecta tu propia IA en Ajustes (OpenRouter o Gemini son gratis) o vuelve mañana."
      : "Has gastado los usos de hoy de la IA de Estudiapp para " + (e.kind === "create" ? "crear asignaturas" : "corregir y explicar") + ". Conecta tu propia IA en Ajustes (OpenRouter o Gemini son gratis) o vuelve mañana.";
    if (c === "account_required") return "La IA de Estudiapp necesita una cuenta (gratis). Crea una en Ajustes → Cuenta y sincronización, o conecta tu propia IA (OpenRouter o Gemini son gratis).";
    if (c === "email_unconfirmed") return "Confirma tu correo para usar la IA de Estudiapp: abre el enlace que te enviamos al crear la cuenta. Mientras, puedes conectar tu propia IA en Ajustes.";
    if (c === "age_restricted") return "La IA de Estudiapp es solo para mayores de 18 años. Puedes seguir usando todo lo demás, y comparar con la solución para autoevaluarte.";
    if (c === "age_cancel") return "Para usar la IA de Estudiapp necesitamos saber que tienes 18 años o más.";
    if (c === "busy") return "La IA está muy ocupada ahora mismo. Espera un minuto y vuelve a intentarlo.";
    if (c === "bad_key") return "Tu clave de IA no es válida o ha caducado. Revísala en Ajustes.";
    if (c === "no_credit") return "Ese modelo es de pago y tu cuenta no tiene saldo. Elige un modelo gratis en Ajustes.";
    if (c === "network") return "No hay conexión con la IA. Revisa tu internet.";
    if (c === "refusal") return "El modelo no quiso responder a esta petición.";
    return baseErr(e);
  };
})();
