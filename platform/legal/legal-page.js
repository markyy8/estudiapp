/* Estudiapp · páginas legales: muestra un idioma (?l=en, #en o el idioma del navegador; por defecto español). */
(function () {
  var d = document.documentElement, q = location.search + location.hash;
  var en = /[?&#]l=en\b|#en\b/.test(q) || (!/[?&#]l=es\b|#es\b/.test(q) && /^en\b/i.test(navigator.language || ""));
  function show(l) { d.className += " js"; d.setAttribute("data-show", l); d.lang = l; }
  show(en ? "en" : "es");
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    // los enlaces entre páginas legales conservan el idioma que se está viendo
    var href = a.getAttribute("href");
    if (/^(privacidad|terminos|borrar-cuenta)$/.test(href)) { a.setAttribute("href", href + "?l=" + d.getAttribute("data-show")); return; }
    if (!a.hasAttribute("data-switch")) return;
    e.preventDefault(); var l = a.getAttribute("data-switch");
    d.setAttribute("data-show", l); d.lang = l; history.replaceState(null, "", "?l=" + l); scrollTo(0, 0);
  });
})();
