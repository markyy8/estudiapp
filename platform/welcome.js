/* ===== Estudiapp · pantalla de bienvenida (solo fuera de Claude) =====
   La primera vez que se abre la app: "Bienvenido a Estudiapp", crear cuenta, continuar con Google,
   iniciar sesión o entrar sin cuenta. Usa window.__HUB_AUTH__ de supabase.js, así que build.py la
   inyecta justo después. Sale una vez por dispositivo (localStorage "estudiapp-onboarded") y vuelve
   a salir al cerrar sesión.
   - Mientras está abierta, window.__HUB_WELCOME_PENDING__ = true: supabase.js no crea la sesión anónima
     y native.js no pide permisos. Al entrar se lanza el evento "estudiapp:entered".
   - La app arranca debajo mientras tanto, así que al entrar ya está cargada. */
"use strict";
(() => {
  const A = window.__HUB_AUTH__;
  if (!A || typeof h !== "function") return;
  const KEY = "estudiapp-onboarded";
  const mark = () => { try { localStorage.setItem(KEY, "1"); } catch (e) { } };
  let seen = false; try { seen = !!localStorage.getItem(KEY); } catch (e) { seen = true; }
  if (A.state().signedIn) { mark(); return; }
  if (seen) return;
  window.__HUB_WELCOME_PENDING__ = true;

  /* ---------- estilos ---------- */
  const css = document.createElement("style");
  css.textContent = `
.wl{position:fixed;inset:0;z-index:100;background:var(--bg);overflow-y:auto;overscroll-behavior:contain;display:flex;
  padding:max(24px,env(safe-area-inset-top,0px)) 20px max(24px,env(safe-area-inset-bottom,0px))}
.wl .aurora{position:fixed}
.wl-panel{position:relative;z-index:1;margin:auto;width:min(440px,100%);padding:34px 30px 26px;display:flex;flex-direction:column;gap:22px}
.wl-hero{display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px}
.wl-logo{width:88px;height:88px;filter:drop-shadow(0 12px 28px color-mix(in srgb,var(--edya) 35%,transparent))}
.wl-hero h1{font-size:clamp(28px,7vw,34px);margin-top:6px}
.wl-hero h1 span{background:linear-gradient(100deg,var(--sys),var(--edya) 55%,var(--so));-webkit-background-clip:text;background-clip:text;color:transparent}
.wl-hero p{color:var(--muted);font-size:15.5px;max-width:34ch}
.wl-feats{display:flex;flex-direction:column;gap:10px;margin:0;padding:0;list-style:none}
.wl-feats li{display:flex;align-items:center;gap:13px;padding:11px 13px;border-radius:16px;background:var(--glass-2);border:1px solid var(--stroke-2)}
.wl-feats .ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.wl-feats .ic svg{width:20px;height:20px}
.wl-feats b{display:block;font-size:14.5px;line-height:1.25}
.wl-feats span{display:block;font-size:13px;color:var(--muted);line-height:1.35;margin-top:2px}
.wl-acts{display:flex;flex-direction:column;gap:10px}
.wl-acts .btn{width:100%;min-height:50px;border-radius:15px;font-size:16px}
.wl .btn.google{background:light-dark(#fff,#f2f4f8);color:#1f1f1f;border-color:light-dark(rgba(15,23,42,.14),transparent);box-shadow:0 2px 10px rgba(0,0,0,.08)}
.wl .btn.google:hover{background:light-dark(#f7f8fa,#fff)}
.wl .btn.google svg{width:20px;height:20px}
.wl-link{background:none;border:0;padding:6px;color:var(--muted);font-size:14px;font-weight:550;cursor:pointer;text-decoration:underline;text-underline-offset:3px;align-self:center}
.wl-link:hover{color:var(--ink)}
.wl-foot{text-align:center;font-size:12.5px;color:var(--faint);line-height:1.45}
.wl-legal{margin-top:-4px}.wl-legal a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.wl-top{display:flex;align-items:center;gap:8px;margin:-8px 0 -6px -8px}
.wl-back{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:none;border:0;cursor:pointer;color:var(--ink)}
.wl-back:hover{background:var(--glass-2)}
.wl-back svg{width:22px;height:22px;transform:scaleX(-1)}
.wl-head h2{font-size:26px;letter-spacing:-.03em}
.wl-head p{color:var(--muted);font-size:14.5px;margin-top:6px}
.wl form{display:flex;flex-direction:column;gap:12px}
.wl label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--muted)}
.wl input{width:100%;background:var(--glass-2);border:1px solid var(--stroke-2);border-radius:14px;padding:12px 14px;font-size:16px;min-height:50px;color:var(--ink)}
.wl input:focus{outline:none;border-color:color-mix(in srgb,var(--blue) 60%,transparent);box-shadow:0 0 0 4px color-mix(in srgb,var(--blue) 18%,transparent)}
.wl .pw-wrap{flex:none!important;min-width:0!important;width:100%}
.wl-msg{font-size:13.5px;min-height:1px;line-height:1.45}
.wl-invite{padding:12px 14px;border-radius:14px;font-size:14px;line-height:1.4;text-align:center;background:color-mix(in srgb,var(--edya) 16%,transparent);border:1px solid color-mix(in srgb,var(--edya) 40%,transparent)}
.wl-msg.err{color:var(--red)}.wl-msg.ok{color:var(--green)}
.wl-or{display:flex;align-items:center;gap:12px;color:var(--faint);font-size:12.5px;font-weight:600}
.wl-or::before,.wl-or::after{content:"";flex:1;height:1px;background:var(--stroke-2)}
.wl-mail{width:64px;height:64px;border-radius:20px;display:grid;place-items:center;margin:4px auto 0;color:#fff;background:linear-gradient(150deg,var(--sys),var(--edya))}
.wl-mail svg{width:30px;height:30px}
.wl .center{text-align:center}
/* móvil: pantalla completa, sin tarjeta, botones abajo como en una app */
@media (max-width:560px){
  .wl{padding-left:max(20px,env(safe-area-inset-left,0px));padding-right:max(20px,env(safe-area-inset-right,0px))}
  .wl-panel.glass{background:none;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;padding:8px 2px 2px;min-height:100%;margin:0 auto;gap:18px}
  .wl-logo{width:76px;height:76px}
  .wl-hero{gap:10px}.wl-hero p{font-size:15px}
  .wl-feats{gap:8px}.wl-feats li{padding:10px 12px}
  .wl-acts{gap:9px}
  .wl-panel[data-step=intro] .wl-hero{margin-top:auto}
  .wl-panel[data-step=intro] .wl-acts{margin-top:auto}
}
@media (max-height:640px) and (max-width:560px){.wl-feats span{display:none}.wl-logo{width:70px;height:70px}}
@media (prefers-reduced-motion:no-preference){
  .wl-panel>*{animation:wl-in .5s cubic-bezier(.2,.8,.2,1) both}
  .wl-panel>*:nth-child(2){animation-delay:.06s}.wl-panel>*:nth-child(3){animation-delay:.12s}
  .wl-panel>*:nth-child(4){animation-delay:.18s}.wl-panel>*:nth-child(5){animation-delay:.24s}
  .wl-logo{animation:wl-pop .7s cubic-bezier(.2,1.4,.3,1) both}
  .wl.out{animation:wl-out .38s ease both}
}
:root[data-motion=off] .wl *, :root[data-motion=off] .wl{animation:none!important}
@keyframes wl-in{from{opacity:0;transform:translateY(14px)}}
@keyframes wl-pop{from{opacity:0;transform:scale(.7)}}
@keyframes wl-out{to{opacity:0;transform:scale(1.03)}}`;
  document.head.append(css);

  /* ---------- piezas ---------- */
  const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
  const svg = html => { const d = document.createElement("span"); d.innerHTML = html; return d.firstChild; };

  const root = h("div", { class: "wl", id: "welcome", role: "dialog", "aria-modal": "true", "aria-label": "Bienvenido a Estudiapp" },
    h("div", { class: "aurora", "aria-hidden": "true" }, h("i"), h("i"), h("i")));
  const panel = h("div", { class: "wl-panel glass" });
  root.append(panel);
  let google = null; // null = aún no se sabe, se enseña el botón
  A.googleEnabled().then(ok => { google = ok; if (ok === false) root.querySelectorAll(".google,.wl-or").forEach(x => x.remove()); });
  let email = "", step = "intro";
  // enlace de invitación (/i/CODIGO → ?join=CODIGO): league.js une al grupo en cuanto hay sesión
  let invited = false; try { invited = !!localStorage.getItem("estudiapp-join") || /[?&]join=/.test(location.search); } catch (e) { }

  const googleBtn = () => google === false ? null : h("button", { type: "button", class: "btn google", onclick: () => A.google() }, svg(G_LOGO), "Continuar con Google");
  // privacidad y términos: páginas estáticas de la web pública (platform/legal/), también desde el APK y Windows
  const LEGAL = (window.__HUB_SITE__ || (location.protocol === "https:" && !/(^|\.)localhost$|^127\./.test(location.hostname) && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
    ? location.origin + location.pathname.replace(/[^/]*$/, "") : "https://estudiapp.dev/")).replace(/\/*$/, "/");
  const lang = () => { try { return typeof window.getLang === "function" ? window.getLang() : localStorage.getItem("hub-lang"); } catch (e) { return ""; } };
  const legalLink = (page, label) => h("a", { href: LEGAL + page + (lang() === "en" ? "?l=en" : ""), target: "_blank", rel: "noopener" }, label);
  const consent = () => h("p", { class: "wl-foot wl-legal" }, "Al continuar aceptas los ", legalLink("terminos", "Términos de uso"), " y la ", legalLink("privacidad", "Política de privacidad"), ". Para mayores de 16 años.");
  const back = to => h("div", { class: "wl-top" }, h("button", { type: "button", class: "wl-back", "aria-label": "Atrás", onclick: () => show(to) }, icon("arrow")));

  function show(next, opts = {}) {
    step = next; root.dataset.step = next; panel.dataset.step = next;
    panel.replaceChildren(...VIEWS[next](opts).filter(x => x != null && x !== false));   // replaceChildren escribiría "null"
    const f = panel.querySelector("input"); if (f && matchMedia("(hover:hover)").matches) setTimeout(() => f.focus(), 60);
    root.scrollTop = 0;
  }

  /* ---------- entrar en la app ---------- */
  function enter(msg) {
    mark();
    window.__HUB_WELCOME_PENDING__ = false;
    window.dispatchEvent(new Event("estudiapp:entered"));
    const done = () => { root.remove(); css.remove(); if (msg && typeof toast === "function") setTimeout(() => toast(msg, 4200), 400); };
    const anim = matchMedia("(prefers-reduced-motion:no-preference)").matches && document.documentElement.dataset.motion !== "off";
    if (anim) { root.classList.add("out"); setTimeout(done, 380); } else done();
  }

  /* ---------- formularios ---------- */
  // el ojo para ver la contraseña lo pone select.js en todos los campos de contraseña de la app
  // al crear la cuenta la contraseña tiene que ser segura (supabase.js: __HUB_PW__) y se ve qué falta mientras escribes
  function passField(isNew) {
    const inp = h("input", { type: "password", name: "password", autocomplete: isNew ? "new-password" : "current-password", minlength: isNew ? "8" : null, required: true, placeholder: isNew ? "Mínimo 8 caracteres" : "Tu contraseña" });
    const rules = isNew ? window.__HUB_PW__.checklist(inp) : null;
    return { inp, rules, el: h("label", null, "Contraseña", inp, rules) };
  }
  const mailField = () => h("input", { type: "email", name: "email", autocomplete: "email", inputmode: "email", required: true, placeholder: "tu@correo.com", value: email });

  function authForm(kind) {
    const mailInp = mailField(), pass = passField(kind !== "login");
    // fecha de nacimiento al crear la cuenta: la app es para mayores de 16 y la IA de Estudiapp para mayores de 18
    const birthInp = kind === "signup" ? h("input", { type: "date", name: "bday", autocomplete: "bday", "data-dp": "native", required: true, max: new Date().toISOString().slice(0, 10) }) : null;
    const msg = h("p", { class: "wl-msg", role: "status", "aria-live": "polite" });
    const submit = h("button", { type: "submit", class: "btn pri" }, kind === "login" ? "Iniciar sesión" : "Crear cuenta");
    const say = (t, cls) => { msg.textContent = t; msg.className = "wl-msg " + (cls || ""); };
    const form = h("form", { novalidate: true, onsubmit: async e => {
      e.preventDefault();
      email = mailInp.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say("Escribe un correo válido.", "err"); mailInp.focus(); return; }
      if (!pass.inp.value) { say("Escribe tu contraseña.", "err"); pass.inp.focus(); return; }
      if (pass.rules && !window.__HUB_PW__.ok(pass.inp.value)) { pass.rules.flag(); say("La contraseña no cumple los requisitos.", "err"); pass.inp.focus(); return; }
      const age = birthInp ? window.__HUB_AGE__(birthInp.value) : null;
      if (birthInp && age === null) { say("Escribe tu fecha de nacimiento.", "err"); birthInp.focus(); return; }
      if (birthInp && age < 16) { say("Estudiapp es para mayores de 16 años.", "err"); birthInp.focus(); return; }
      submit.disabled = true; say(kind === "login" ? "Iniciando sesión…" : "Creando tu cuenta…");
      try {
        if (kind === "login") { await A.signIn(email, pass.inp.value); return; } // recarga la app
        const wasAnon = A.state().anon;
        const r = await A.createAccount(email, pass.inp.value, birthInp ? birthInp.value : null);
        if (r && r.reload) { mark(); location.reload(); return; }
        if (r && r.needsConfirm) {
          if (wasAnon) { enter("Te hemos enviado un correo para confirmar tu cuenta."); return; }
          show("sent"); return;
        }
        enter("¡Cuenta creada! Ya puedes empezar.");
      } catch (err) {
        say(A.errorText(err), "err"); submit.disabled = false;
      }
    } }, h("label", null, "Correo electrónico", mailInp), pass.el,
      birthInp ? h("label", null, "Fecha de nacimiento", birthInp) : null,
      birthInp ? h("p", { class: "wl-foot", style: { textAlign: "left", marginTop: "-6px" } }, "Para mayores de 16 años. La IA de Estudiapp solo está disponible a partir de los 18.") : null,
      msg, h("div", { class: "wl-acts" }, submit));
    return form;
  }

  /* ---------- pantallas ---------- */
  const VIEWS = {
    intro() {
      const err = A.takeError();
      return [
        h("div", { class: "wl-hero" },
          h("div", { class: "logo wl-logo", role: "img", "aria-label": "Estudiapp" }),
          h("h1", null, "Bienvenido a ", h("span", null, "Estudiapp")),
          h("p", null, "Estudia para tu examen con tus propios apuntes, con un plan hasta el día del examen.")),
        invited ? h("p", { class: "wl-invite" }, h("b", null, "¡Te han invitado a un grupo!"), " Entra como prefieras y te unimos al momento.") : null,
        h("ul", { class: "wl-feats" },
          [["target", "var(--sys)", "Tests, tarjetas y simulacros", "Preguntas sacadas de tus apuntes, con la fuente de cada una."],
           ["calendar", "var(--edya)", "Un plan hasta el examen", "Qué estudiar cada día según lo que menos dominas."],
           ["trophy", "var(--p3)", "Foco, racha y tu grupo", "Pomodoro, XP y una clasificación con tus compañeros."]]
            .map(([ic, c, t, d]) => h("li", null, h("div", { class: "ic", style: { background: c } }, icon(ic)), h("div", null, h("b", null, t), h("span", null, d))))),
        h("div", { class: "wl-acts" },
          err ? h("p", { class: "wl-msg err center" }, "No se pudo entrar con Google: " + err) : null,
          h("button", { type: "button", class: "btn pri", onclick: () => show("signup") }, "Crear cuenta"),
          googleBtn(),
          h("button", { type: "button", class: "btn", onclick: () => show("login") }, "Ya tengo cuenta · Iniciar sesión"),
          h("button", { type: "button", class: "wl-link", onclick: () => enter() }, "Entrar sin cuenta")),
        h("p", { class: "wl-foot" }, "Sin cuenta, tu progreso solo lo puedes usar en este dispositivo (con conexión se guarda también una copia anónima en el servidor). Con cuenta se sincroniza entre el móvil, el ordenador y la web."),
        consent(),
      ];
    },
    signup() {
      const g = googleBtn();
      return [back("intro"),
        h("div", { class: "wl-head" }, h("h2", null, "Crea tu cuenta"), h("p", null, "Guarda tu progreso y úsalo en todos tus dispositivos.")),
        authForm("signup"),
        g ? h("div", { class: "wl-or" }, "o") : null, g ? h("div", { class: "wl-acts" }, g) : null,
        h("button", { type: "button", class: "wl-link", onclick: () => show("login") }, "¿Ya tienes cuenta? Inicia sesión"),
        consent()];
    },
    login() {
      const g = googleBtn();
      return [back("intro"),
        h("div", { class: "wl-head" }, h("h2", null, "Inicia sesión"), h("p", null, "Recupera tu progreso, tu racha y tus grupos.")),
        authForm("login"),
        h("button", { type: "button", class: "wl-link", style: { marginTop: "-8px" }, onclick: () => show("reset") }, "¿Has olvidado la contraseña?"),
        g ? h("div", { class: "wl-or" }, "o") : null, g ? h("div", { class: "wl-acts" }, g) : null,
        h("button", { type: "button", class: "wl-link", onclick: () => show("signup") }, "¿No tienes cuenta? Créala")];
    },
    reset() {
      const mailInp = mailField(), msg = h("p", { class: "wl-msg", role: "status", "aria-live": "polite" });
      const btn = h("button", { type: "submit", class: "btn pri" }, "Enviar enlace");
      const form = h("form", { novalidate: true, onsubmit: async e => {
        e.preventDefault(); email = mailInp.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Escribe un correo válido."; msg.className = "wl-msg err"; return; }
        btn.disabled = true; msg.textContent = "Enviando…"; msg.className = "wl-msg";
        try { await A.recover(email); msg.textContent = "Listo. Si ese correo tiene cuenta, te llegará un enlace para cambiar la contraseña."; msg.className = "wl-msg ok"; }
        catch (err) { msg.textContent = A.errorText(err); msg.className = "wl-msg err"; btn.disabled = false; }
      } }, h("label", null, "Correo electrónico", mailInp), msg, h("div", { class: "wl-acts" }, btn));
      return [back("login"),
        h("div", { class: "wl-head" }, h("h2", null, "Cambiar contraseña"), h("p", null, "Te enviamos un enlace al correo para elegir una nueva.")),
        form];
    },
    sent() {
      return [
        h("div", { class: "wl-mail" }, svg(MAIL)),
        h("div", { class: "wl-head center" }, h("h2", null, "Revisa tu correo"),
          h("p", null, "Te hemos enviado un enlace a ", h("b", { style: { color: "var(--ink)" } }, email), ". Ábrelo para activar tu cuenta y luego inicia sesión aquí.")),
        h("div", { class: "wl-acts" },
          h("button", { type: "button", class: "btn pri", onclick: () => show("login") }, "Ya la he activado · Iniciar sesión"),
          h("button", { type: "button", class: "wl-link", onclick: () => enter() }, "Entrar mientras tanto")),
        h("p", { class: "wl-foot" }, "¿No llega? Mira en spam o promociones."),
      ];
    },
  };

  // botón Atrás de Android (native.js): vuelve a la pantalla anterior; en la primera, nada que hacer aquí
  root.addEventListener("wl-back", e => {
    const prev = { signup: "intro", login: "intro", reset: "login", sent: "intro" }[step];
    if (prev) { show(prev); e.preventDefault(); }
  });

  show("intro");
  document.body.append(root);
})();
