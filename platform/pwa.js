/* ===== Estudiapp · app instalable (PWA) =====
   Registra el service worker (solo en http/https) y añade "Instalar la app" en Ajustes
   cuando el navegador lo permite. Lo inyecta scripts/build.py en la versión web. */
"use strict";
(function () {
  /* zonas seguras: con viewport-fit=cover el contenido llega bajo la barra de inicio del iPhone y,
     en horizontal, bajo la muesca; env() vale 0 donde no las hay */
  const st = document.createElement("style");
  st.textContent = `
html.pwa body{padding-top:env(safe-area-inset-top,0px);padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)}
html.pwa .top{top:calc(18px + env(safe-area-inset-top,0px))}
html.pwa .modal{padding-top:calc(20px + env(safe-area-inset-top,0px));padding-bottom:calc(20px + env(safe-area-inset-bottom,0px))}
html.pwa.standalone body{overscroll-behavior-y:none;-webkit-tap-highlight-color:transparent}
html.pwa.standalone .btn,html.pwa.standalone .mobilebar a,html.pwa.standalone .chip,html.pwa.standalone .opt{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation}
@media (max-width:860px){
  html.pwa .top{top:calc(8px + env(safe-area-inset-top,0px))}
  html.pwa .mobilebar{bottom:calc(10px + env(safe-area-inset-bottom,0px));left:calc(10px + env(safe-area-inset-left,0px));right:calc(10px + env(safe-area-inset-right,0px))}
  html.pwa .main{padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))}
  html.pwa .toasts{bottom:calc(90px + env(safe-area-inset-bottom,0px))}
}`;
  document.head.append(st);
  // aviso fijo (motion.js hace salir todos los avisos a los 2,6 s)
  st.textContent += ".toast.sticky.mo-out{animation:none!important}.toast.sticky::after{display:none!important}.toast.sticky .btn{white-space:nowrap;flex:none}.toast.sticky{max-width:500px}";
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  document.documentElement.classList.add("pwa");
  if (standalone()) document.documentElement.classList.add("standalone");
  if (!/^https?:$/.test(location.protocol)) return;
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then(watchUpdates).catch(() => { });
  }
  /* Versiones nuevas en la web. El service worker sirve la app desde su caché (cache-first), así que al abrirla
     tras publicar algo se ve todavía la versión anterior mientras la nueva se instala de fondo; sin esto, la
     nueva solo aparecía al cerrar del todo y volver a abrir (y una pestaña o app instalada que se queda abierta
     días no la veía nunca). Ahora: se busca versión nueva al abrir y cada vez que vuelves a la app, y cuando
     está lista se recarga sola si acabas de abrirla, o se avisa con un botón para no cortarte a mitad de algo.
     En las apps de Android y Windows las actualizaciones van por su propio camino (native.js, desktop.js). */
  function watchUpdates(reg) {
    const Cap = window.Capacitor;
    if ((Cap && Cap.isNativePlatform && Cap.isNativePlatform()) || window.__TAURI__) return;
    const sw = navigator.serviceWorker;
    const hadController = !!sw.controller; // la primera visita no tiene versión anterior que sustituir
    const openedAt = Date.now();
    let lastCheck = openedAt, reloading = false;
    const reload = () => {
      if (reloading) return; reloading = true;
      try { if (typeof flushLocal === "function") flushLocal(); } catch (e) { } // guarda lo pendiente (core.js)
      location.reload();
    };
    const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
    const readyToast = () => {
      if (typeof h !== "function" || !document.getElementById("toasts")) { setTimeout(readyToast, 1000); return; }
      if (document.querySelector("#toasts .pwa-upd")) return;
      const t = h("div", { class: "toast glass sticky pwa-upd" },
        h("span", null, "Nueva versión lista"),
        h("button", { class: "btn sm", onclick: reload }, "Recargar"),
        h("button", { class: "btn sm ghost", onclick: () => t.remove() }, "Luego"));
      document.getElementById("toasts").append(t);
    };
    sw.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      // recién abierta y sin escribir nada: recargar no corta nada y así se ve directamente la versión nueva
      if (Date.now() - openedAt < 15000 && !typing()) reload(); else readyToast();
    });
    // una pestaña o app instalada abierta mucho tiempo: buscar versión nueva al volver a ella (como mucho cada 10 min)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck < 600000) return;
      lastCheck = Date.now(); reg.update().catch(() => { });
    });
  }
  /* Safari borra los datos de una web que no se abre en 7 días; una app añadida a la pantalla de inicio
     no tiene ese límite. Pedimos almacenamiento persistente donde el navegador lo permite. */
  if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => { });
  let prompt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; if (location.hash === "#ajustes" && typeof S !== "undefined" && S) render(); });
  window.addEventListener("appinstalled", () => { prompt = null; toast("App instalada"); });
  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    if ((location.hash.replace("#", "") || "inicio") !== "ajustes" || standalone()) return r;
    const v = document.getElementById("view"); if (!v) return r;
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // el iPad se presenta como Mac
    v.append(h("section", { class: "glass card stack" },
      h("h3", null, "Instalar la app"),
      h("p", { class: "small muted" }, prompt ? "Instálala en este dispositivo: se abre en su propia ventana y funciona sin conexión."
        : ios ? "En iPhone o iPad: pulsa Compartir (el cuadrado con la flecha) y luego «Añadir a pantalla de inicio». Instalada, se abre a pantalla completa, funciona sin conexión y tu progreso no caduca."
        : "Usa el menú del navegador: «Instalar Estudiapp» (Chrome, Edge) o «Añadir a pantalla de inicio» (Android)."),
      prompt ? h("div", { class: "row" }, h("button", { class: "btn", onclick: async () => { prompt.prompt(); await prompt.userChoice.catch(() => { }); prompt = null; render(); } }, "Instalar")) : null));
    return r;
  };
})();
