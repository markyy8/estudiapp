/* ===== Estudiapp · capa de escritorio (solo en la app de Windows) =====
   desktop/prepare_www.py la inyecta antes de main.js; app/ no cambia.
   - Marca <html class="desktop-app"> para los estilos propios de la app.
   - Los enlaces a otras webs se abren en el navegador del sistema, no dentro de la ventana.
   - Actualizaciones: la app descarga sola la versión nueva al abrirse (src-tauri/src/main.rs) y aquí
     se ofrece reiniciar para aplicarla; si no, se instala al cerrar la app. Ver docs/UPDATES.md. */
"use strict";
{
  const T = window.__TAURI__;
  document.documentElement.classList.add("desktop-app");
  const external = u => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) && x.origin !== location.origin ? x.href : null; } catch (e) { return null; } };
  const openOut = url => { if (T && T.opener && T.opener.openUrl) T.opener.openUrl(url).catch(() => { }); };
  document.addEventListener("click", e => {
    const a = e.target instanceof Element && e.target.closest("a[href]"); if (!a) return;
    const url = external(a.getAttribute("href")); if (!url) return;
    e.preventDefault(); openOut(url);
  }, true);
  const baseOpen = window.open;
  window.open = function (u, ...rest) {
    const url = u && external(String(u));
    if (url) { openOut(url); return null; }
    return baseOpen.call(window, u, ...rest);
  };

  /* ---------- barra superior personalizada (ventana sin marco, estilo Claude Desktop) ---------- */
  const style = document.createElement("style");
  style.textContent = `
:root.desktop-app{--dk-bar:34px}
.dk-bar{position:fixed;top:0;left:0;right:0;height:var(--dk-bar);z-index:9999;display:flex;align-items:stretch;justify-content:flex-end;user-select:none;-webkit-user-select:none;background:transparent}
.dk-drag{flex:1;height:100%;-webkit-app-region:drag}
.dk-btns{display:flex;align-items:stretch;flex:none}
.dk-btn{width:46px;height:100%;border:0;background:transparent;color:var(--ink);opacity:.72;display:grid;place-items:center;cursor:pointer;padding:0;transition:background .12s,color .12s,opacity .12s}
.dk-btn:hover{background:var(--glass-2);opacity:1}
.dk-btn:active{background:var(--glass-3)}
.dk-btn.close:hover{background:#e81123;color:#fff;opacity:1}
.dk-btn.close:active{background:#c50f1f;color:#fff;opacity:1}
.dk-btn svg{width:11px;height:11px;display:block}
html.desktop-app .shell{padding-top:calc(var(--dk-bar) + 8px)}
html.desktop-app .side{top:calc(var(--dk-bar) + 8px);height:calc(100vh - var(--dk-bar) - 26px)}
html.desktop-app .top{top:calc(var(--dk-bar) + 8px)}
html.desktop-app .wl{padding-top:max(calc(var(--dk-bar) + 16px),env(safe-area-inset-top,0px))}
html.desktop-app .nb-ed{top:var(--dk-bar)}
html.desktop-app .modal{padding-top:calc(var(--dk-bar) + 16px)}
.toast.sticky.mo-out{animation:none!important}.toast.sticky::after{display:none!important}.toast.sticky .btn{white-space:nowrap;flex:none}.toast.sticky{max-width:500px}`;
  document.head.append(style);

  function mountTitlebar() {
    if (document.getElementById("dk-titlebar") || !document.body) return;
    const win = T && T.window && T.window.getCurrentWindow ? T.window.getCurrentWindow() : null;
    const bar = document.createElement("div");
    bar.id = "dk-titlebar";
    bar.className = "dk-bar";
    const drag = document.createElement("div");
    drag.className = "dk-drag";
    drag.setAttribute("data-tauri-drag-region", "");
    drag.addEventListener("mousedown", e => {
      if (!win || e.button !== 0) return;
      if (e.detail === 2) win.toggleMaximize().catch(() => { });
      else win.startDragging().catch(() => { });
    });
    const mkBtn = (cls, label, svg, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "dk-btn " + cls; b.setAttribute("aria-label", label); b.title = label;
      b.innerHTML = svg;
      b.addEventListener("click", fn);
      return b;
    };
    const IC_MIN = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M1.5 6h9"/></svg>';
    const IC_MAX = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="8" height="8" rx="1"/></svg>';
    const IC_RES = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="3.5" width="6.5" height="6.5" rx=".8"/><path d="M3.8 3.5V2.3a.8.8 0 0 1 .8-.8h5.1a.8.8 0 0 1 .8.8v5.1a.8.8 0 0 1-.8.8H8.5"/></svg>';
    const IC_CLS = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"><path d="M2.2 2.2 9.8 9.8M9.8 2.2 2.2 9.8"/></svg>';
    const btns = document.createElement("div");
    btns.className = "dk-btns";
    const bMin = mkBtn("min", "Minimizar", IC_MIN, () => win && win.minimize().catch(() => { }));
    const bMax = mkBtn("max", "Maximizar", IC_MAX, () => win && win.toggleMaximize().catch(() => { }));
    const bCls = mkBtn("close", "Cerrar", IC_CLS, () => win && win.close().catch(() => { }));
    btns.append(bMin, bMax, bCls);
    bar.append(drag, btns);
    document.body.append(bar);
    const syncMax = () => {
      if (!win || !win.isMaximized) return;
      win.isMaximized().then(m => {
        bMax.innerHTML = m ? IC_RES : IC_MAX;
        bMax.title = m ? "Restaurar" : "Maximizar";
        bMax.setAttribute("aria-label", bMax.title);
      }).catch(() => { });
    };
    syncMax();
    addEventListener("resize", syncMax);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountTitlebar, { once: true });
  else mountTitlebar();

  /* ---------- actualización descargada: ofrecer reiniciar ---------- */
  // aviso fijo: motion.js hace salir todos los avisos a los 2,6 s; este se queda hasta que se pulsa
  const updateReady = version => {
    if (typeof h !== "function" || !document.getElementById("toasts")) { setTimeout(() => updateReady(version), 1000); return; }
    if (document.querySelector("#toasts .dk-upd")) return;
    const restart = h("button", { class: "btn sm", onclick: () => {
      try { if (typeof flushLocal === "function") flushLocal(); } catch (e) { } // solo si hay cambios sin guardar (core.js)
      restart.disabled = true; restart.textContent = "Actualizando…";
      T.core.invoke("install_update").catch(() => { t.remove(); if (typeof toast === "function") toast("No se pudo instalar la actualización. Se intentará al cerrar la app."); });
    } }, "Reiniciar ahora");
    const later = h("button", { class: "btn sm ghost", onclick: () => t.remove() }, "Luego");
    const t = h("div", { class: "toast glass sticky dk-upd" },
      h("span", null, "Estudiapp " + version + " está lista. Se instalará al cerrar la app."), restart, later);
    document.getElementById("toasts").append(t);
  };
  if (T && T.event && T.event.listen) T.event.listen("update-ready", e => updateReady(String(e.payload || ""))).catch(() => { });
  if (T && T.core && T.core.invoke) T.core.invoke("pending_update").then(v => v && updateReady(String(v))).catch(() => { });
}
