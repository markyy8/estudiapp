/* ===== Estudiapp · privacidad y condiciones =====
   Fuera de Claude (web, Android, Windows, archivo único) añade al final de Ajustes una tarjeta con la
   política de privacidad, los términos de uso y el contacto. Las páginas son estáticas
   (platform/legal/, copiadas a la raíz de la web por scripts/build.py) y se abren siempre en la web
   pública, también desde el APK y la app de Windows, para que haya una sola versión. */
"use strict";
(function () {
  const SUPPORT = "hola@estudiapp.dev";
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const SITE = (window.__HUB_SITE__ || (location.protocol === "https:" && !/(^|\.)localhost$|^127\./.test(location.hostname) && !native
    ? location.origin + location.pathname.replace(/[^/]*$/, "") : "https://estudiapp.dev/")).replace(/\/*$/, "/");
  const lang = () => (typeof window.getLang === "function" && window.getLang() === "en" ? "?l=en" : "");
  window.ESTUDIAPP_LEGAL = { site: SITE, support: SUPPORT, url: page => SITE + page + lang() };

  function card() {
    const link = (page, label) => h("a", { class: "btn sm", href: SITE + page + lang(), target: "_blank", rel: "noopener" }, label);
    return h("section", { class: "glass card stack", "data-setting": "legal" },
      h("h3", null, "Privacidad y condiciones"),
      h("p", { class: "small muted" }, "Qué datos guarda Estudiapp, con quién los comparte, las normas de los grupos y el chat, y cómo contactar."),
      h("div", { class: "row", style: { gap: "8px", flexWrap: "wrap" } },
        link("privacidad", "Política de privacidad"),
        link("terminos", "Términos de uso"),
        /@/.test(SUPPORT) && !/\[\[/.test(SUPPORT) ? h("a", { class: "btn sm ghost", href: "mailto:" + SUPPORT }, "Escribir a soporte") : null));
  }

  const base = window.renderSettings;
  if (typeof base === "function") window.renderSettings = function (v) {
    const r = base.apply(this, arguments);
    try { if (v && !v.querySelector('[data-setting="legal"]')) v.append(card()); } catch (e) { }
    return r;
  };
})();
