/* ===== Estudiapp · capa nativa de Android (solo en el APK) =====
   mobile/prepare_www.py inyecta este archivo (y capacitor.js) en la app de Android. En la web no se carga.
   - Botón Atrás de Android: cierra ventanas y menús, vuelve atrás y en Inicio minimiza.
   - Zonas seguras (barra de estado y de gestos) y ajustes de fluidez para móvil.
   - Vibración al tocar botones, al acertar y al subir de nivel.
   - Recordatorios: plan del día, exámenes, entregas y racha (notificaciones locales).
   - Modo foco: pantalla encendida y aviso al terminar aunque la app esté cerrada.
   - Compartir chuletas y guardar la copia de Apuntes, accesos directos del icono y guardado al pasar a segundo plano.
   - Actualizaciones en vivo: la capa web se actualiza sola al abrir la app (docs/UPDATES.md).
   - Icono de la app en el escritorio de Android: el que eliges en Ajustes (Claro, Oscuro, Cristal) se aplica al
     salir de la app (plugin nativo AppIcon de mobile/native, alias del launcher de mobile/patch_android.py).
   - Avisos push de Firebase (solo si el APK se compiló con google-services.json).
   - Permisos en su momento: notificaciones al entrar en la app (después de la bienvenida / el inicio de
     sesión) y "Alarmas y recordatorios" (alarmas exactas) solo la primera vez que se abre Foco. */
"use strict";
(() => {
  const Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return;
  const reg = (window.capacitorExports && capacitorExports.registerPlugin) || Cap.registerPlugin;
  const plug = n => { try { return (Cap.Plugins && Cap.Plugins[n]) || (reg && Cap.isPluginAvailable(n) ? reg(n) : null); } catch (e) { return null; } };
  const App = plug("App"), Haptics = plug("Haptics"), LN = plug("LocalNotifications"), Awake = plug("KeepAwake"), Share = plug("Share");
  const FS = plug("Filesystem");
  // Avisos y menús del sistema no pasan por el DOM: se traducen aquí (platform/i18n.js) si el idioma es inglés
  const tx = o => {
    const T = window.__i18n, en = typeof window.getLang === "function" && window.getLang() === "en";
    if (!T || !en || !o) return o;
    const out = Object.assign({}, o);
    for (const k of ["title", "body", "text", "dialogTitle"]) if (typeof out[k] === "string") out[k] = T.translate(out[k]);
    return out;
  };
  const txList = o => Object.assign({}, o, { notifications: (o.notifications || []).map(tx) });
  // menú de compartir nativo para las invitaciones a grupos (league.js usa navigator.share si no está)
  if (Share) window.__HUB_SHARE__ = o => Share.share(tx({ title: o.title, text: o.text, url: o.url, dialogTitle: "Invitar al grupo" }))
    .catch(e => { if (!/cancel/i.test(String(e && (e.message || e)))) throw e; });
  // Guardar archivos (copia de Apuntes): se escriben en la caché y se abre "Compartir" para guardarlos donde quieras.
  // Los APK anteriores a este plugin no lo tienen: entonces notes.js cae a la descarga normal.
  if (FS && Share) window.__HUB_SAVE_FILE__ = async (name, blob, title) => {
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    const { uri } = await FS.writeFile({ path: name, data, directory: "CACHE" });
    try { await Share.share(tx({ title: name, files: [uri], dialogTitle: title || "Guardar copia de tus apuntes" })); }
    catch (e) { if (/cancel/i.test(String(e && (e.message || e)))) return false; throw e; }
    return true;
  };
  // Icono del launcher: ui.js llama a esto al elegir icono en Ajustes. Los APK sin el plugin no lo tienen y solo
  // cambia el favicon. Al abrir se sincroniza con lo guardado (p. ej. si el icono se eligió en otra versión).
  const AppIcon = Cap.isPluginAvailable && Cap.isPluginAvailable("AppIcon") ? plug("AppIcon") : null;
  if (AppIcon) {
    window.__HUB_APP_ICON__ = id => AppIcon.set({ name: id }).then(r => !!(r && r.changed)).catch(() => false);
    try { const v = localStorage.getItem("hub-icon"); if (v === "light" || v === "dark" || v === "clear" || v === "quartz") window.__HUB_APP_ICON__(v); } catch (e) { }
  }
  // Portapapeles para «Pegar» en el menú de la hoja de Apuntes (el WebView no deja usar navigator.clipboard.read).
  // Plugin nativo NbClipboard (mobile/native/ClipboardReadPlugin.java); los APK sin él usan la API del navegador.
  if (Cap.isPluginAvailable && Cap.isPluginAvailable("NbClipboard")) { const Clip = plug("NbClipboard"); if (Clip) window.__HUB_CLIP_READ__ = () => Clip.read(); }
  const Upd = plug("CapacitorUpdater"), Push = window.__HUB_FCM__ ? plug("PushNotifications") : null;
  const quiet = p => { if (p && p.catch) p.catch(() => { }); return p; };
  const root = document.documentElement;
  root.classList.add("native");

  /* ---------- zonas seguras y fluidez ---------- */
  const st = document.createElement("style");
  st.textContent = `
:root{--sat:max(env(safe-area-inset-top,0px),var(--safe-area-inset-top,0px));--sab:max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px));
  --sal:max(env(safe-area-inset-left,0px),var(--safe-area-inset-left,0px));--sar:max(env(safe-area-inset-right,0px),var(--safe-area-inset-right,0px))}
html.native body{padding-top:var(--sat);padding-left:var(--sal);padding-right:var(--sar);overscroll-behavior-y:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
html.native .top{top:calc(18px + var(--sat))}
html.native .side{top:calc(18px + var(--sat));height:calc(100vh - 36px - var(--sat) - var(--sab))}
@media (min-width:861px){html.native:not(.nb-split) .main{padding-bottom:calc(40px + var(--sab))}}
html.native .btn,html.native .chip,html.native .opt{-webkit-user-select:none;user-select:none;touch-action:manipulation}
html.native .mobilebar a{-webkit-user-select:none;user-select:none;touch-action:none}
html.native .modal{padding-top:calc(20px + var(--sat));padding-bottom:calc(20px + var(--sab))}
html.native .btn:active,html.native .opt:active,html.native .mobilebar a:active,html.native .chip:active{transform:scale(.97);transition:transform .08s}
@media (max-width:860px){
  html.native .top{top:calc(8px + var(--sat))}
  html.native .mobilebar{bottom:calc(10px + var(--sab))}
  html.native .mobilebar:not(.lg-bar){left:calc(10px + var(--sal));right:calc(10px + var(--sar))}
  html.native .main{padding-bottom:calc(96px + var(--sab))}
  html.native .toasts{bottom:calc(90px + var(--sab))}
  html.native .top,html.native .mobilebar{-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%)}
}
@media (max-width:599px){
  html.native .mobilebar.lg-bar{left:calc(12px + var(--sal));right:calc(12px + var(--sar))}
}
/* el desenfoque de fondo es lo más caro de pintar en un móvil o una tablet (también en horizontal, con la barra
   lateral): se queda en las piezas fijas y las tarjetas que se desplazan usan un cristal opaco */
html.native .main .glass:not(.top){-webkit-backdrop-filter:none;backdrop-filter:none;background:light-dark(rgba(255,255,255,.86),rgba(20,24,35,.9))}
html.native .main .glass.card{background-image:none}
/* en el escritorio de Android Cristal lleva fondo degradado y Cuarzo una piedra de cuarzo rosa opaca (los launchers
   rellenan de negro lo transparente); la vista previa de Cuarzo es el mismo icono (scripts/make_android_icons.py) */
html.native .icon-prev[data-v=quartz]{background:#f2d6e2 url(icons/icon-quartz-preview.png) center/cover no-repeat}
html.native .icon-prev[data-v=clear]{background:var(--logo-clear) center/cover no-repeat,linear-gradient(135deg,#38bdf8,#6366f1,#a855f7)}
.nt-share{margin-left:auto}`;
  document.head.append(st);

  /* ---------- vibración ---------- */
  const buzz = (fn, arg) => { if (Haptics) quiet(Haptics[fn](arg)); };
  document.addEventListener("click", e => {
    if (e.target.closest && e.target.closest("button,.btn,.mobilebar a,.side a,[role=option],.opt,.chip")) buzz("impact", { style: "LIGHT" });
  }, true);
  // ordenar la barra lateral (ui.js): levantar, pasar por cada hueco y soltar. Misma mecánica que en la web,
  // solo cambia el motor: aquí los Haptics nativos en vez de navigator.vibrate.
  if (Haptics) window.navHaptic = k => k === "tick" ? quiet(Haptics.selectionChanged && Haptics.selectionChanged()) : buzz("impact", { style: k === "lift" ? "MEDIUM" : "LIGHT" });
  const wrap = (name, fn) => {
    const orig = window[name]; if (typeof orig !== "function") return;
    window[name] = function () { try { fn.apply(this, arguments); } catch (e) { } return orig.apply(this, arguments); };
  };

  /* ---------- botón Atrás ---------- */
  if (App) App.addListener("backButton", ({ canGoBack }) => {
    const wl = document.getElementById("welcome");
    if (wl) {
      const ev = new Event("wl-back", { cancelable: true });
      wl.dispatchEvent(ev);
      if (!ev.defaultPrevented) quiet(App.minimizeApp().catch(() => App.exitApp()));
      return;
    }
    const modal = [...document.querySelectorAll(".modal")].pop();
    if (modal) { modal.remove(); return; }
    const pop = document.querySelector(".focuspop");
    if (pop) { pop.remove(); return; }
    if (document.querySelector("[aria-expanded=true].open, button.open")) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); document.body.click(); return;
    }
    if (window.__HUB_BACK__ && window.__HUB_BACK__()) return; // panel de estudio junto al cuaderno (notes.js)
    const page = location.hash.replace("#", "") || "inicio";
    if (page !== "inicio") { if (canGoBack) history.back(); else location.hash = "inicio"; return; }
    quiet(App.minimizeApp().catch(() => App.exitApp()));
  });

  /* ---------- accesos directos del icono y enlaces estudiapp:// ---------- */
  const openUrl = url => {
    // vuelta del acceso con Google: estudiapp://auth#access_token=… (supabase.js guarda la sesión y recarga)
    if (/^estudiapp:\/\/auth\b/.test(url || "")) { if (window.__HUB_AUTH__) window.__HUB_AUTH__.handleUrl(url); return; }
    // invitación a un grupo: estudiapp://join/CODIGO (botón "Abrir en la app" de la página /i/CODIGO)
    const j = /^estudiapp:\/\/join\/([A-Za-z0-9]{4,8})/.exec(url || "");
    if (j) { try { localStorage.setItem("estudiapp-join", j[1].toUpperCase()); } catch (e) { } if (window.__HUB_JOIN__) window.__HUB_JOIN__(j[1]); return; }
    const m = /^estudiapp:\/\/(?:open\/)?([\w-]+)/.exec(url || ""); if (m) location.hash = m[1];
  };
  if (App) {
    App.addListener("appUrlOpen", e => openUrl(e.url));
    quiet(App.getLaunchUrl().then(r => r && openUrl(r.url)));
  }

  /* ---------- recordatorios ---------- */
  const ID = { plan: 1000, exam: 2000, dl: 3000, streak: 4000, focus: 5000 };
  const NDEF = { on: true, hour: 19, exams: true, streak: true, awake: true };
  const ns = () => { S.settings.notif = Object.assign({}, NDEF, S.settings.notif || {}); return S.settings.notif; };
  const at = (date, hh, mm = 0) => { const d = new Date(date); d.setHours(hh, mm, 0, 0); return d; };
  const fromKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const ACT = { leer: "leer", test: "tests", ej: "ejercicios", flash: "tarjetas", sim: "simulacro" };
  if (LN) {
    quiet(LN.createChannel({ id: "estudio", name: "Recordatorios de estudio", description: "Plan del día, exámenes, entregas y racha", importance: 4, vibration: true }));
    quiet(LN.createChannel({ id: "foco", name: "Modo foco", description: "Aviso al terminar una sesión de foco", importance: 5, vibration: true }));
    LN.addListener("localNotificationActionPerformed", a => { const p = a && a.notification && a.notification.extra && a.notification.extra.page; if (p) location.hash = p; });
  }
  function buildReminders() {
    const n = ns(), now = Date.now(), list = [];
    const add = (id, when, title, body, page) => { if (when.getTime() > now + 30e3) list.push({ id, title, body, schedule: { at: when, allowWhileIdle: true }, isExactNotification: false, channelId: "estudio", smallIcon: "ic_stat_estudiapp", extra: { page } }); };
    // plan: un aviso por día con lo que toca (los próximos 14 días)
    let days = []; try { days = typeof planDays === "function" ? planDays().slice(0, 14) : []; } catch (e) { }
    days.forEach(d => {
      if (d.off) return;
      const hrs = d.blocks.reduce((a, b) => a + b.h, 0);
      const ex = d.exams.length ? "Hoy tienes examen de " + d.exams.map(s => SUBJ[s].corto || SUBJ[s].nombre).join(" y ") + ". " : "";
      if (!hrs && !ex) return;
      const what = d.blocks.slice(0, 3).map(b => (SUBJ[b.sid].corto || SUBJ[b.sid].nombre) + " (" + (ACT[b.act] || b.act) + ")").join(", ");
      add(ID.plan + d.d, at(d.date, n.hour), d.d === 0 ? "Tu plan de hoy" : "Plan de estudio", ex + (hrs ? hrs + " h: " + what + (d.blocks.length > 3 ? "…" : "") : "Repaso ligero y a descansar."), "plan");
    });
    if (n.exams) {
      SIDS.forEach((sid, i) => {
        const k = examDate(sid); if (!k) return; const day = fromKey(k), name = SUBJ[sid].nombre;
        [[7, "Queda una semana"], [3, "Quedan 3 días"], [1, "Es mañana"]].forEach(([b, t], j) => {
          const d = new Date(day); d.setDate(d.getDate() - b);
          add(ID.exam + i * 10 + j, at(d, 9), t + ": examen de " + name, b === 1 ? "Haz un simulacro y repasa la chuleta del último día." : "Mira tu plan y practica lo que menos dominas.", b === 1 ? "chuleta-" + sid : sid);
        });
      });
      (typeof DEADLINES !== "undefined" ? DEADLINES : []).forEach((x, i) => {
        if ((S.settings.doneDl || {})[x.id]) return; const k = deadlineDate(x); if (!k) return; const day = fromKey(k);
        [[2, "En 2 días"], [1, "Mañana"], [0, "Hoy"]].forEach(([b, t], j) => {
          const d = new Date(day); d.setDate(d.getDate() - b);
          add(ID.dl + i * 10 + j, at(d, b ? 10 : 8), t + ": " + x.t, (x.hora ? "Hasta las " + x.hora + ". " : "") + x.d, "plan");
        });
      });
    }
    if (n.streak) {
      const si = streakInfo();
      if (si.cur > 0 && !si.today) add(ID.streak, at(new Date(), 21), "Tu racha de " + si.cur + (si.cur === 1 ? " día" : " días") + " está en juego", "Gana 20 XP hoy para no perderla: un test rápido basta.", "repaso");
    }
    return list;
  }
  let schedTimer = null;
  async function reschedule() {
    if (!LN || !S) return;
    try {
      const pend = await LN.getPending();
      const ours = (pend.notifications || []).filter(x => x.id >= 1000 && x.id < 5000).map(x => ({ id: x.id }));
      if (ours.length) await LN.cancel({ notifications: ours });
      if (!ns().on) return;
      const perm = await LN.checkPermissions(); if (perm.display !== "granted") return;
      const list = buildReminders();
      if (list.length) await LN.schedule(txList({ notifications: list.slice(0, 60) }));
    } catch (e) { }
  }
  const soon = () => { clearTimeout(schedTimer); schedTimer = setTimeout(reschedule, 6000); };
  async function askPermission() {
    if (!LN) return false;
    try { let p = await LN.checkPermissions(); if (p.display !== "granted") p = await LN.requestPermissions(); return p.display === "granted"; } catch (e) { return false; }
  }

  /* ---------- alarmas exactas (Android 12+): solo para el aviso del Pomodoro ----------
     Los recordatorios del plan no necesitan ser exactos (isExactNotification:false, así no abren nada).
     El aviso de fin de sesión sí: el permiso "Alarmas y recordatorios" se explica y se pide la primera vez
     que se abre Foco, nunca al arrancar. Si no se concede, el aviso llega igual pero puede retrasarse. */
  let exactOk = false;
  const canExact = !!(LN && LN.checkExactNotificationSetting);
  async function checkExact() {
    if (!canExact) { exactOk = false; return false; }
    try { exactOk = (await LN.checkExactNotificationSetting()).exact_alarm === "granted"; } catch (e) { exactOk = false; }
    return exactOk;
  }
  async function askExact() {
    if (!canExact) return false;
    try { await LN.changeExactNotificationSetting(); } catch (e) { }
    const ok = await checkExact(); lastFocus = undefined; syncFocus(); return ok;
  }
  const ALARM_KEY = "estudiapp-alarm-asked";
  let alarmBusy = false;
  async function maybeAskExactOnFoco() {
    if (!canExact || alarmBusy || localStorage.getItem(ALARM_KEY)) return;
    alarmBusy = true;
    try {
      if (await checkExact()) { localStorage.setItem(ALARM_KEY, "1"); return; }
      localStorage.setItem(ALARM_KEY, "1");
      const close = () => box.remove();
      const box = h("div", { class: "modal", onclick: e => { if (e.target === box) close(); } },
        h("div", { class: "glass stack", role: "dialog", "aria-modal": "true", "aria-labelledby": "nt-alarm-t" },
          h("div", { style: { width: "56px", height: "56px", borderRadius: "18px", margin: "0 auto", display: "grid", placeItems: "center", color: "#1b1300", background: "linear-gradient(150deg,var(--gold1),var(--gold2))" } }, icon("clock", "width:28px;height:28px")),
          h("h2", { id: "nt-alarm-t" }, "Avisos puntuales en Foco"),
          h("p", { class: "small muted" }, "Para avisarte justo cuando acabe cada sesión o descanso, aunque la app esté cerrada, Android necesita el permiso «Alarmas y recordatorios»."),
          h("p", { class: "small muted" }, "Al pulsar Permitir se abre un ajuste del sistema: activa Estudiapp y vuelve atrás."),
          h("div", { class: "stack", style: { gap: "8px" } },
            h("button", { class: "btn pri", onclick: async () => { close(); if (await askExact()) toast("Listo: los avisos de Foco llegarán a su hora"); } }, "Permitir"),
            h("button", { class: "btn ghost", onclick: close }, "Ahora no"))));
      document.body.append(box);
    } finally { alarmBusy = false; }
  }

  /* ---------- modo foco: pantalla encendida + aviso al terminar ---------- */
  let lastFocus = null;
  // aviso del sistema al terminar la sesión de foco y también al terminar un descanso del Pomodoro
  // (con la app cerrada o la pantalla bloqueada el JS no corre: solo suena lo que ya está programado)
  function syncFocus() {
    const f = typeof focus !== "undefined" ? focus : null;
    const ph = typeof window.__HUB_PHASE__ === "function" ? window.__HUB_PHASE__() : null;
    const brk = !f && ph && ph.phase !== "focus" ? ph : null;
    const key = f ? "f" + f.end : brk ? "b" + brk.end : null;
    if (key === lastFocus) return; lastFocus = key;
    if (LN) quiet(LN.cancel({ notifications: [{ id: ID.focus }] }));
    const at = end => ({ schedule: { at: new Date(end), allowWhileIdle: true }, isExactNotification: exactOk, channelId: "foco", smallIcon: "ic_stat_estudiapp", extra: { page: "foco" } });
    if (f && f.end > Date.now()) {
      if (Awake && ns().awake) quiet(Awake.keepAwake());
      if (LN) quiet(LN.schedule(txList({ notifications: [Object.assign({ id: ID.focus, title: "¡Sesión de foco completada!", body: f.min + " min de estudio. Vuelve para cobrar tus " + f.xp + " XP." }, at(f.end))] })));
    } else {
      if (Awake) quiet(Awake.allowSleep());
      if (LN && brk && brk.end > Date.now()) quiet(LN.schedule(txList({ notifications: [Object.assign({ id: ID.focus, title: "Descanso terminado", body: "Vuelve a Estudiapp para empezar la siguiente ronda de foco." }, at(brk.end))] })));
    }
  }

  /* ---------- actualizaciones en vivo (capa web) ---------- */
  // Cada build de main publica la capa web (HTML, JS, CSS, datos) en Supabase Storage. Al abrir la app se
  // descarga en segundo plano y se aplica la próxima vez que se abre (o al pulsar "Actualizar ahora").
  // Solo llega a APKs con la misma parte nativa (minBuild); si cambia, hay que instalar el APK nuevo.
  // Variante de Google Play (mobile/prepare_www.py --play, solo en el AAB): Play instala las versiones nuevas, así que
  // ni se descargan actualizaciones en vivo ni se ofrece nunca un APK externo (política de Play; un APK firmado con
  // otra clave ni siquiera se instalaría encima). El APK de descarga directa conserva su canal.
  const PLAY = window.__HUB_STORE__ === "play";
  const UPD_URL = window.__HUB_UPDATES__ || "https://mklpuylhzbnfzervpnej.supabase.co/storage/v1/object/public/app-updates/android-estudiapp/latest.json";
  const buildOf = v => { const m = /(\d+)$/.exec(String(v || "")); return m ? +m[1] : 0; };
  let liveBusy = false, liveLast = 0;
  // en cuanto la app ha cargado su estado avisamos de que esta capa web funciona; si no llega en 10 s,
  // el plugin vuelve a la versión anterior (así una actualización rota no deja la app en blanco)
  // (señal: main.js marca __HUB_FIRST_RENDER__ cuando el primer render() termina sin lanzar un error; antes bastaba
  // con que existiera S, que se asigna justo antes, y una versión cuyo primer render fallaba quedaba confirmada)
  if (Upd) { const ready = setInterval(() => { if (window.__HUB_FIRST_RENDER__) { clearInterval(ready); quiet(Upd.notifyAppReady()); } }, 200); }
  // aviso fijo: motion.js hace salir todos los avisos a los 2,6 s; este se queda hasta que se pulsa
  const stick = document.createElement("style");
  stick.textContent = ".toast.sticky.mo-out{animation:none!important}.toast.sticky::after{display:none!important}.toast.sticky .btn{white-space:nowrap;flex:none}.toast.sticky{max-width:500px}";
  document.head.append(stick);
  function liveToast(b) {
    if (typeof h !== "function" || !$("#toasts") || $("#toasts .nt-upd")) return;
    const t = h("div", { class: "toast glass sticky nt-upd" }, h("span", null, "Hay una versión nueva de Estudiapp. Se aplicará al volver a abrir la app."),
      h("button", { class: "btn sm", onclick: () => {
        try { if (typeof flushLocal === "function") flushLocal(); } catch (e) { } // solo si hay cambios sin guardar (core.js)
        t.remove(); quiet(Upd.set({ id: b.id }));
      } }, "Actualizar ahora"));
    $("#toasts").append(t); setTimeout(() => t.remove(), 20000);
  }
  const APK_FALLBACK = "https://github.com/markyy8/Estudiapp/releases/download/android-latest/estudiapp.apk";
  const APK_DISMISS_KEY = "estudiapp-apk-dismissed";
  let apkPending = null;
  function apkToast(m) {
    if (PLAY) return;
    apkPending = m;
    const minB = String(m.minBuild || m.build || "");
    try { if (localStorage.getItem(APK_DISMISS_KEY) === minB) return; } catch (e) { }
    if (typeof h !== "function" || !$("#toasts") || $("#toasts .nt-upd")) return;
    const url = m.apkUrl || APK_FALLBACK;
    const t = h("div", { class: "toast glass sticky nt-upd" },
      h("span", null, "Hay una nueva versión de Estudiapp que requiere reinstalar el APK (tu progreso no se pierde)."),
      h("a", { class: "btn pri sm", href: url, target: "_blank", rel: "noopener", onclick: () => t.remove() }, "Descargar APK"),
      h("button", { class: "btn sm ghost", onclick: () => { try { localStorage.setItem(APK_DISMISS_KEY, minB); } catch (e) { } t.remove(); } }, "Luego"));
    $("#toasts").append(t);
  }
  async function checkLive() {
    if (PLAY || !Upd || !App || liveBusy || Date.now() - liveLast < 30 * 60e3) return;
    liveBusy = true; liveLast = Date.now();
    try {
      const native = buildOf((await App.getInfo()).build);
      const cur = await Upd.current();
      const running = cur.bundle && cur.bundle.id !== "builtin" ? buildOf(cur.bundle.version) : native;
      const r = await fetch(UPD_URL + "?t=" + Date.now(), { cache: "no-store" }); if (!r.ok) return;
      const m = await r.json();
      if (!m || !m.url || !(m.build > native)) return;
      if (native < (m.minBuild || 0)) { apkToast(m); return; }
      if (!(m.build > running)) return;
      const version = "1.0." + m.build;
      const have = ((await Upd.list()).bundles || []).find(b => b.version === version && b.status === "success");
      const b = have || await Upd.download({ url: m.url, version, checksum: m.checksum });
      await Upd.next({ id: b.id });
      liveToast(b);
    } catch (e) { } finally { liveBusy = false; }
  }

  /* ---------- avisos push (Firebase Cloud Messaging) ---------- */
  // Se envían desde la consola de Firebase (Messaging → Nueva campaña) a todos los que tienen la app.
  const ps = () => { S.settings.push = Object.assign({ on: true }, S.settings.push || {}); return S.settings.push; };
  let pushOn = false;
  async function syncPush() {
    if (!Push) return;
    try {
      if (ps().on) {
        let p = await Push.checkPermissions();
        if (p.receive !== "granted" && !localStorage.getItem("estudiapp-push-asked")) { localStorage.setItem("estudiapp-push-asked", "1"); p = await Push.requestPermissions(); }
        if (p.receive !== "granted") return;
        if (!pushOn) { await Push.register(); pushOn = true; }
      } else if (pushOn) { await Push.unregister(); pushOn = false; }
    } catch (e) { }
  }
  if (Push) {
    quiet(Push.createChannel({ id: "avisos", name: "Novedades de Estudiapp", description: "Avisos que envía el equipo de Estudiapp", importance: 4, vibration: true }));
    const go = d => { const p = d && (d.page || d.link); if (p) openUrl(String(p).startsWith("estudiapp://") ? p : "estudiapp://open/" + p); };
    Push.addListener("pushNotificationActionPerformed", a => go(a && a.notification && a.notification.data));
    // con la app abierta Android no enseña el aviso: lo mostramos como mensaje dentro de la app
    Push.addListener("pushNotificationReceived", n => {
      if (typeof toast !== "function" || !n) return;
      toast("<b>" + esc(n.title || "Estudiapp") + "</b> " + esc(n.body || ""), 6000);
    });
  }

  /* ---------- Ajustes: sección de la app ---------- */
  function settingsCard() {
    const n = ns();
    const box = h("section", { class: "glass card stack", id: "nt-settings" }, h("h3", null, "App del móvil"),
      h("p", { class: "small muted" }, "Avisos en el móvil con tu plan del día, los exámenes, las entregas y la racha. Funcionan aunque la app esté cerrada."));
    const row = (label, el) => h("div", { class: "spread" }, h("span", null, label), el);
    const check = (key, after) => { const c = h("input", { type: "checkbox", checked: !!n[key] }); c.addEventListener("change", async () => { n[key] = c.checked; if (key === "on" && c.checked && !(await askPermission())) toast("Activa las notificaciones de Estudiapp en los ajustes de Android"); persist(["core"]); soon(); after && after(); }); return c; };
    const hour = h("select", { "aria-label": "Hora del aviso del plan" }, [7, 8, 9, 10, 12, 14, 16, 17, 18, 19, 20, 21, 22].map(x => h("option", { value: x, selected: n.hour === x }, x + ":00")));
    hour.addEventListener("change", () => { n.hour = +hour.value; persist(["core"]); soon(); toast("Aviso del plan a las " + n.hour + ":00"); });
    box.append(row("Recordatorios", check("on")), row("Aviso del plan de estudio", hour), row("Exámenes y entregas", check("exams")), row("Aviso si la racha está en juego (21:00)", check("streak")),
      row("Pantalla encendida en modo foco", check("awake", () => { lastFocus = undefined; syncFocus(); })));
    if (Push) {
      const pc = h("input", { type: "checkbox", checked: !!ps().on });
      pc.addEventListener("change", () => { ps().on = pc.checked; persist(["core"]); if (pc.checked) localStorage.removeItem("estudiapp-push-asked"); syncPush(); });
      box.append(row("Novedades de Estudiapp", pc));
    }
    if (canExact) {
      const ex = h("button", { class: "btn sm", onclick: async () => { if (await askExact()) { ex.textContent = "Permitido ✓"; ex.disabled = true; } else toast("Sin el permiso, el aviso de Foco puede llegar con algo de retraso"); } }, "Permitir");
      checkExact().then(ok => { if (ok) { ex.textContent = "Permitido ✓"; ex.disabled = true; } });
      box.append(row("Avisos puntuales en Foco (alarmas y recordatorios)", ex));
    }
    if (apkPending && !PLAY) {
      box.append(h("div", { class: "spread inset", style: { padding: "10px 12px" } },
        h("span", { class: "small" }, "Nueva versión de la app disponible (requiere reinstalar el APK; tu progreso se conserva)."),
        h("a", { class: "btn pri sm", href: apkPending.apkUrl || APK_FALLBACK, target: "_blank", rel: "noopener" }, "Descargar APK")));
    }
    if (LN) box.append(h("div", { class: "row" }, h("button", { class: "btn sm", onclick: async () => {
      if (!(await askPermission())) { toast("Activa las notificaciones de Estudiapp en los ajustes de Android"); return; }
      quiet(LN.schedule(txList({ notifications: [{ id: 4999, title: "Así se verán tus avisos", body: "Estudiapp te recordará el plan, los exámenes y la racha.", schedule: { at: new Date(Date.now() + 3000) }, isExactNotification: false, channelId: "estudio", smallIcon: "ic_stat_estudiapp", extra: { page: "plan" } }] })));
      toast("Aviso de prueba en 3 segundos");
    } }, icon("bell"), "Probar un aviso")));
    return box;
  }

  /* ---------- compartir chuleta ---------- */
  function shareButton(sid) {
    return h("button", { class: "btn sm nt-share", onclick: () => {
      const secs = [...document.querySelectorAll("#view section")].map(x => x.innerText.trim());
      const text = secs.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n\n— Estudiapp";
      quiet(Share.share(tx({ title: "Chuleta de " + SUBJ[sid].nombre, text: text.slice(0, 60000), dialogTitle: "Compartir chuleta" })));
    } }, icon("share"), "Compartir");
  }

  /* ---------- enganches con la app (cuando ya está cargada) ---------- */
  function hook() {
    if (typeof IC === "object") {
      IC.bell = IC.bell || '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/>';
      IC.share = IC.share || '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>';
    }
    wrap("confetti", () => buzz("notification", { type: "SUCCESS" }));
    wrap("levelUp", () => buzz("impact", { style: "HEAVY" }));
    const origSettings = window.renderSettings;
    if (typeof origSettings === "function") window.renderSettings = function (v) { const r = origSettings.apply(this, arguments); try { v.append(settingsCard()); } catch (e) { } return r; };
    const origRender = window.render;
    if (typeof origRender === "function") window.render = function () {
      const r = origRender.apply(this, arguments);
      try {
        const pg = location.hash.replace("#", "");
        if (pg === "foco") setTimeout(maybeAskExactOnFoco, 500);
        if (Share && pg.startsWith("chuleta-") && SUBJ[pg.slice(8)]) { const bar = $("#view .spread.noprint") || $("#view h1").parentElement; if (bar && !$("#view .nt-share")) bar.append(shareButton(pg.slice(8))); }
      } catch (e) { }
      return r;
    };
    // hashchange se enganchó a la función original en main.js: volvemos a engancharlo a la nueva
    if (origRender && window.render !== origRender) { window.removeEventListener("hashchange", origRender); window.addEventListener("hashchange", window.render); }
    const origPersist = window.persist;
    if (typeof origPersist === "function") window.persist = function () { const r = origPersist.apply(this, arguments); soon(); return r; };
  }
  const waitBoot = setInterval(() => {
    if (typeof S === "undefined" || !S || !document.getElementById("shell") || document.getElementById("shell").hidden) return;
    clearInterval(waitBoot);
    hook(); soon(); syncFocus(); setInterval(syncFocus, 1000);
    setTimeout(checkLive, 3000);
    checkExact();
    // notificaciones: se piden al entrar en la app, no encima de la bienvenida (welcome.js). Una sola vez;
    // luego se gestionan en Ajustes. La de recordatorios y la de push son el mismo permiso en Android 13+.
    const askOnEntry = () => {
      if (ns().on && !localStorage.getItem("estudiapp-notif-asked")) {
        localStorage.setItem("estudiapp-notif-asked", "1");
        setTimeout(() => askPermission().then(ok => { if (ok) soon(); if (Push) syncPush(); }), 1200);
      } else if (Push) setTimeout(syncPush, 3000);
    };
    if (window.__HUB_WELCOME_PENDING__) window.addEventListener("estudiapp:entered", askOnEntry, { once: true });
    else askOnEntry();
    if (location.hash === "#ajustes") render();
  }, 120);

  /* ---------- segundo plano ---------- */
  if (App) {
    App.addListener("pause", () => {
      try { if (typeof flushLocal === "function") flushLocal(); } catch (e) { } // solo si hay cambios sin guardar (core.js)
      reschedule();
    });
    App.addListener("resume", () => { if (typeof S !== "undefined" && S) { soon(); checkExact(); syncFocus(); checkLive(); } });
  }
})();
