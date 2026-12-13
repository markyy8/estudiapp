/* ===== Estudiapp · capa de movimiento =====
   Envuelve render() y renderTop() para animar lo que cambia, sin tocar la lógica de la app.
   Se carga después de ui.js/practice.js y antes de main.js. Estilos en motion.css. */
"use strict";
{
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const MKEY = "hub-motion";
  const root = document.documentElement;
  try { if (localStorage.getItem(MKEY) === "off") root.dataset.motion = "off"; } catch (e) { }
  const calm = () => RM.matches || root.dataset.motion === "off";
  // modo fluido: lo decide un script en <head> antes de pintar (Android, ≤ 4 núcleos o ≤ 4 GB) salvo que se elija en Ajustes
  const PKEY = "hub-perf";
  function applyPerf() {
    let p = null; try { p = localStorage.getItem(PKEY); } catch (e) { }
    const n = navigator, auto = /Android/i.test(n.userAgent) || (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory || 8) <= 4;
    if (p === "lite" || (p !== "full" && auto)) root.dataset.perf = "lite"; else delete root.dataset.perf;
  }
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const raf2 = fn => requestAnimationFrame(() => requestAnimationFrame(fn));

  let last = { page: null, tab: null, sig: null, exp: false, xp: null, xpPct: null };
  const ind = {}; // posiciones previas de los indicadores deslizantes

  /* ---------- utilidades de animación ---------- */
  // groups: [[elementos, base, paso], ...]. No se mide nada al pintar: cada bloque nace oculto (mo-wait) y un
  // IntersectionObserver dice cuáles se ven en cuanto el navegador hace el layout que iba a hacer de todos modos.
  // Antes se leía la posición de cada bloque justo después de crear la página (un layout forzado entero) y luego
  // la animación obligaba a repetirlo; en un móvil eso eran ~60-70 ms por cambio de página.
  const grp = new WeakMap();
  function enterMany(groups) {
    groups.forEach(([els, base = 0, step = 40]) => {
      const g = { base, step, k: 0 };
      [...els].forEach(el => {
        if (!(el instanceof HTMLElement)) return;
        io.unobserve(el); settled.delete(el); el.classList.remove("mo-in"); el.classList.add("mo-wait"); grp.set(el, g); first.observe(el);
      });
    });
  }
  function enter(els, base = 0, step = 40) { enterMany([[els, base, step]]); }
  // al acabar una animación de entrada hay que quitarle la clase, y cada vez que se quita el navegador recalcula el
  // layout (el elemento deja de tener transform). Con la entrada escalonada eso eran ~10 layouts por página: ahora se
  // quitan todas juntas un momento después de que acabe la última (un solo layout, sin cambio visible: la animación
  // termina en su estado final).
  const settled = new Map(); let settleT = 0;
  function settle(el, cls) {
    el.addEventListener("animationend", function done(e) {
      if (e.target !== el) return; el.removeEventListener("animationend", done);
      if (!el.classList.contains(cls)) return;
      settled.set(el, cls); clearTimeout(settleT); settleT = setTimeout(flushSettled, 160);
    });
  }
  function flushSettled() {
    settled.forEach((cls, el) => { el.classList.remove(cls); if (cls === "mo-in") el.style.removeProperty("--d"); else el.style.removeProperty("--gd"); });
    settled.clear();
  }
  function play(el, d) {
    settled.delete(el);
    el.classList.remove("mo-wait");
    el.style.setProperty("--d", d + "ms");
    el.classList.add("mo-in");
    settle(el, "mo-in");
  }
  // barras que crecen: con transform (lo mueve la GPU) en vez de animar width/height, que obligaba a recalcular el
  // layout de la página en cada fotograma durante un segundo
  function grow(el, cls, d) {
    settled.delete(el);
    if (el.classList.contains(cls)) { el.classList.remove(cls); void el.offsetWidth; }
    el.style.setProperty("--gd", d + "ms"); el.classList.add(cls); settle(el, cls);
  }
  // primera vez: lo que se ve (o queda a 40 px) entra escalonado; lo de más abajo espera a que llegues con el scroll
  const first = new IntersectionObserver(es => es.forEach(e => {
    const el = e.target; first.unobserve(el); const g = grp.get(el); grp.delete(el);
    if (!g || !el.isConnected) return;
    if (e.isIntersecting) play(el, g.base + Math.min(g.k++, 7) * g.step); else io.observe(el);
  }), { rootMargin: "0px 0px 40px 0px" });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; const el = e.target; io.unobserve(el);
    play(el, 0); liven(el);
  }), { rootMargin: "0px" });
  // sin margen negativo: con "-8%" lo último de una página (p. ej. el botón de «Nueva asignatura») nunca llegaba a
  // cruzar la línea porque ya no se podía bajar más, y se quedaba invisible (opacity 0) aunque se podía pulsar

  function once(el, cls) {
    if (!el) return;
    // reiniciar la animación solo hace falta si ya la tenía; forzar el layout en cada render (casi siempre son
    // elementos recién creados) costaba un recálculo de toda la página por respuesta
    if (el.classList.contains(cls)) { el.classList.remove(cls); void el.offsetWidth; }
    el.classList.add(cls);
    el.addEventListener("animationend", function done(e) { if (e.target !== el) return; el.classList.remove(cls); el.removeEventListener("animationend", done); });
  }

  // contadores que suben, anillos que se llenan, barras que crecen
  function countUp(el, dur = 900) {
    if (el.dataset.moCounted) return; el.dataset.moCounted = "1";
    const txt = el.textContent; const m = txt.match(/^([^\d]*?)(\d[\d.,]*)(.*)$/s); if (!m) return;
    const raw = m[2]; let val, dec = 0, fmt;
    if (/^\d{1,3}(\.\d{3})+$/.test(raw)) { val = +raw.replace(/\./g, ""); fmt = v => Math.round(v).toLocaleString("es-ES"); }
    else if (/^\d+[.,]\d+$/.test(raw)) { dec = raw.split(/[.,]/)[1].length; const sep = raw.includes(",") ? "," : "."; val = parseFloat(raw.replace(",", ".")); fmt = v => v.toFixed(dec).replace(".", sep); }
    else if (/^\d+$/.test(raw)) { val = +raw; fmt = v => String(Math.round(v)); }
    else return;
    if (!val) return;
    const t0 = performance.now(); let shown = "", tw = 0;
    // cada cambio de texto obliga a recalcular el layout: se escribe como mucho a ~30 fps y solo si el número cambia
    const tick = now => {
      const p = Math.max(0, Math.min(1, (now - t0) / dur)), e = 1 - Math.pow(1 - p, 4);
      const s = m[1] + fmt(val * e) + m[3];
      if (s !== shown && (now - tw >= 30 || p >= 1)) { el.textContent = s; shown = s; tw = now; }
      if (p < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = txt;
    };
    el.textContent = m[1] + fmt(0) + m[3]; requestAnimationFrame(tick);
  }
  function liven(scope, delay = 0) {
    if (!scope) return;
    scope.querySelectorAll(".ring").forEach(r => {
      const c = r.querySelector("svg circle:nth-of-type(2)"); if (!c || c.dataset.moDone) return; c.dataset.moDone = "1";
      const target = c.getAttribute("stroke-dashoffset"), full = c.getAttribute("stroke-dasharray");
      c.style.transition = "none"; c.style.strokeDashoffset = full;
      setTimeout(() => raf2(() => { c.style.transition = "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)"; c.style.strokeDashoffset = target; }), delay);
      const b = r.querySelector("b"); if (b) setTimeout(() => countUp(b, 1100), delay);
    });
    scope.querySelectorAll(".kpi b, .big, .grade .score").forEach(b => setTimeout(() => countUp(b), delay));
    scope.querySelectorAll(".mbar i").forEach(i => {
      if (i.dataset.moDone) return; i.dataset.moDone = "1";
      grow(i, "mo-growx", delay + 80);
    });
    scope.querySelectorAll(".vbars").forEach(vb => [...vb.querySelectorAll("i")].forEach((i, k) => grow(i, "mo-growy", delay + k * 18)));
    // el mapa de actividad aparece con un barrido de izquierda a derecha sobre el bloque entero (una sola animación),
    // no con cientos de casillas animadas cada una por su lado
    scope.querySelectorAll(".heat").forEach(hm => { if (hm.classList.contains("mo-heat")) return; hm.classList.add("mo-heat"); setTimeout(() => hm.classList.remove("mo-heat"), 1400); });
  }

  // indicador que se desliza bajo la pestaña / enlace activo
  // ui.js rehace la barra lateral y las pestañas en cada render, así que el indicador es un elemento nuevo cada vez.
  // Antes de rehacerlas se apunta dónde se ve ahora mismo (aunque vaya a mitad de camino) y el nuevo sale de ahí:
  // si cambias de pantalla mientras se mueve, o algo vuelve a pintar la página, sigue su camino sin saltar.
  const live = {};
  // cada fila de pestañas lleva su propio indicador (en Grupos hay dos: la de grupos y la de Chat, Clasificación...)
  const boxes = () => [["nav", $("#side .nav")], ...[...document.querySelectorAll("#view .tabs")].map((b, i) => ["tabs" + i + ":" + b.querySelectorAll(":scope > button, :scope > a").length, b])];
  function snapIndicators() {
    boxes().forEach(([k, box]) => {
      const el = box && box.querySelector(":scope > .mo-ind"); if (!el) return;
      const cs = getComputedStyle(el); if (cs.transform === "none" || !el.offsetWidth) return;
      const m = new DOMMatrixReadOnly(cs.transform);
      live[k] = { x: m.m41, y: m.m42, w: parseFloat(cs.width), h: parseFloat(cs.height) };
    });
  }
  function placeIndicators() {
    const seen = boxes(); Object.keys(ind).forEach(k => { if (!seen.some(([j]) => j === k)) delete ind[k]; });
    seen.forEach(([k, box]) => {
      if (!box) { delete ind[k]; return; }
      const on = box.querySelector(":scope > .on"); if (!on) { delete ind[k]; return; }
      box.classList.add("has-ind");
      box.querySelectorAll(":scope > .mo-ind").forEach(x => x.remove()); const el = document.createElement("span"); el.className = "mo-ind"; box.prepend(el);
      const now = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
      const prev = ind[k] && ind[k].page === (k !== "nav" ? last.page : "*") ? (live[k] || ind[k]) : null; delete live[k];
      const set = p => { el.style.transform = `translate(${p.x}px,${p.y}px)`; el.style.width = p.w + "px"; el.style.height = p.h + "px"; el.style.left = "0"; el.style.top = "0"; };
      if (prev && !calm()) { el.style.transition = "none"; set(prev); void el.offsetWidth; el.style.transition = ""; set(now); }
      else set(now);
      ind[k] = Object.assign(now, { page: k !== "nav" ? last.page : "*" });
      // en una tablet en horizontal la barra lateral no cabe entera: si el menú activo queda fuera, se desliza hasta él
      if (k === "nav") { const side = box.closest(".side"); if (side && side.scrollHeight > side.clientHeight + 2) { const st = side.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.top < st.top + 8 || r.bottom > st.bottom - 8) on.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }
    });
  }

  // chispas al acertar
  function burst(el, color) {
    const r = el.getBoundingClientRect(); const cx = r.left + r.width * .12, cy = r.top + r.height / 2;
    const cols = [color, "#ffd60a", "#ff9f0a", "#ffffff"];
    for (let i = 0; i < 18; i++) {
      const a = Math.PI * 2 * i / 18 + Math.random() * .3, d = 40 + Math.random() * 60;
      const s = document.createElement("i"); s.className = "mo-spark";
      s.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--sc:${cols[i % cols.length]}`;
      document.body.append(s); setTimeout(() => s.remove(), 900);
    }
  }
  function flashBg(color, x, y) {
    const f = document.createElement("div"); f.className = "mo-flashbg";
    f.style.background = `radial-gradient(circle at ${x}px ${y}px, color-mix(in srgb, ${color} 45%, transparent), transparent 55%)`;
    document.body.append(f); setTimeout(() => f.remove(), 800);
  }

  /* ---------- envoltorio de render() ---------- */
  // renderSide() rehace la barra lateral entera: se conserva su scroll (en una tablet en horizontal no cabe y saltaba
  // arriba al cambiar de pantalla). Dentro de render() el scroll se repone cuando las demás capas ya han añadido sus
  // menús (Foco, Apuntes, Clasificación, Grupos); si se llama sola (al ganar XP) esos menús se conservan aquí.
  let inRender = false, sideSt = null;
  const restoreSide = () => { const side = $("#side"); if (side && sideSt) side.scrollTop = sideSt; sideSt = null; };
  const baseSide = renderSide;
  renderSide = function () {
    const side = $("#side"), oldNav = side && side.querySelector(".nav");
    if (side && sideSt == null) sideSt = side.scrollTop;
    const extras = !inRender && oldNav ? [...oldNav.querySelectorAll(":scope > a")].map(a => [a, a.previousElementSibling && a.previousElementSibling.getAttribute("href")]) : [];
    if (!inRender) snapIndicators(); // dentro de render() ya se hizo antes de reconstruir la vista
    const r = baseSide.apply(this, arguments);
    if (inRender) return r;
    const nav = side && side.querySelector(".nav");
    if (nav) extras.forEach(([a, prevHref]) => {
      const href = a.getAttribute("href"); if (!href || nav.querySelector(`:scope > a[href="${href}"]`)) return;
      const prev = prevHref && nav.querySelector(`:scope > a[href="${prevHref}"]`); prev ? prev.after(a) : nav.append(a);
    });
    restoreSide();
    if (!calm()) placeIndicators();
    return r;
  };

  const baseRender = render;
  render = function () {
    const R = route(); const page = R.page;
    const tab = (typeof SIDS !== "undefined" && SIDS.includes(page)) ? (view.tab[page] || "temas") : "";
    // todo lo que se mide va antes de tocar el DOM: leerlo a mitad del render obligaba a calcular el layout de la página nueva dos veces
    const sd = $("#side"); if (sd && sideSt == null) sideSt = sd.scrollTop;
    snapIndicators();
    inRender = true; try { baseRender.apply(this, arguments); } finally { inRender = false; }
    queueMicrotask(restoreSide); // antes que placeIndicators: el indicador mira si el menú activo se ve
    const v = $("#view"); if (!v) return;
    const pageChanged = page !== last.page, tabChanged = !pageChanged && tab !== last.tab;
    last.page = page; last.tab = tab;
    if (page === "ajustes") settingsCard(v);
    if (!calm()) queueMicrotask(placeIndicators); // después de que otros envoltorios añadan enlaces
    react(v, pageChanged, tabChanged);
  };
  // practice.js rehace solo la tarjeta de la pregunta al responder o pasar: mismas animaciones que con render()
  document.addEventListener("hub:patch", () => { const v = $("#view"); if (v) react(v, false, false); });
  function react(v, pageChanged, tabChanged) {
    const q = v.querySelector(".q, .flash .face");
    const sig = q ? q.innerHTML.slice(0, 200) : (v.querySelector(".opts") ? "opts" : "none:" + v.childElementCount);
    const hasExp = !!v.querySelector(".exp"), hasBack = !!v.querySelector(".flash .back");
    if (calm()) { last.sig = sig; last.exp = hasExp; last.back = hasBack; return; }
    if (pageChanged) {
      enterMany([[v.children], ...[...v.querySelectorAll(":scope > .grid, :scope > .g2, :scope > .g3, :scope > .hero, :scope > div > .grid, :scope > .stack, :scope > .fc-grid")].map(g => [g.children, 80, 45])]);
      liven(v, 150);
    } else if (tabChanged) {
      const panel = v.lastElementChild; if (panel) { enter(panel.children, 0, 35); liven(panel, 100); }
    } else if (sig !== last.sig) {
      // nueva pregunta / tarjeta / pantalla de resultados dentro de la misma pestaña
      const card = q ? q.closest("section, .flash") : null;
      if (card) { once(card, "mo-slide"); liven(card); }
      else { const panel = v.lastElementChild; if (panel) { enter(panel.children, 0, 35); liven(panel, 80); } }
    } else if (hasBack && !last.back) {
      once(v.querySelector(".flash"), "mo-flip");
    }
    if (hasExp && !last.exp && sig === last.sig) {
      const right = v.querySelector(".opt.right"), wrong = v.querySelector(".opt.wrong");
      // en el siguiente fotograma: medir aquí obligaba a calcular el layout a mitad del render y otra vez al pintar
      requestAnimationFrame(() => {
        if (right && !wrong && right.isConnected) { burst(right, "var(--green)"); const r = right.getBoundingClientRect(); flashBg("var(--green)", r.left + r.width / 2, r.top + r.height / 2); }
        else if (wrong && wrong.isConnected) { const r = wrong.getBoundingClientRect(); flashBg("var(--red)", r.left + r.width / 2, r.top + r.height / 2); }
      });
    }
    last.sig = sig; last.exp = hasExp; last.back = hasBack;
  }

  /* ---------- envoltorio de renderTop(): la XP sube con animación ---------- */
  const baseTop = renderTop; let xpAnim = null;
  renderTop = function () {
    baseTop.apply(this, arguments);
    if (!S) return;
    const xp = S.xp;
    if (!calm() && last.xp != null && xp > last.xp && !xpAnim) {
      // se espera un fotograma: render() suele reconstruir la barra justo después
      xpAnim = { from: last.xpPct };
      requestAnimationFrame(() => {
        const a = xpAnim; xpAnim = null; const bar = $("#top .bar i"); if (!bar) return;
        const w = bar.style.width;
        if (a.from != null && parseFloat(a.from) <= parseFloat(w)) { bar.style.transition = "none"; bar.style.width = a.from; raf2(() => { bar.style.transition = "width 1s cubic-bezier(.2,.8,.2,1)"; bar.style.width = w; }); }
        once($("#top .lvl .badge"), "mo-bump");
        const chips = $("#top").querySelectorAll(".chip"); once(chips[1], "mo-bump");
        last.xpPct = w;
      });
    }
    const bar = $("#top .bar i");
    if (bar && !xpAnim) last.xpPct = bar.style.width;
    last.xp = xp;
  };

  /* ---------- toasts que salen deslizando ---------- */
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
    if (!(n instanceof HTMLElement) || !n.classList.contains("toast")) return;
    const life = n.querySelector(".ach") ? 4200 : 2600;
    n.style.setProperty("--life", (life - 360) + "ms");
    setTimeout(() => { if (n.isConnected && !calm()) n.classList.add("mo-out"); }, life - 360);
  }))).observe(document.getElementById("toasts"), { childList: true });

  /* ---------- puntero: foco de luz, inclinación, aurora y ondas ---------- */
  let pend = null;
  document.addEventListener("pointermove", e => {
    if (calm() || !fine.matches) return;
    if (pend) { pend = e; return; } pend = e;
    requestAnimationFrame(() => {
      const ev = pend; pend = null;
      const t = ev.target instanceof Element ? ev.target : null;
      const lit = t && t.closest(".glass.card, .opt, .inset");
      if (lit) { const r = lit.getBoundingClientRect(); lit.style.setProperty("--mx", (ev.clientX - r.left) + "px"); lit.style.setProperty("--my", (ev.clientY - r.top) + "px"); }
      const sub = t && t.closest(".subj");
      if (sub) { const r = sub.getBoundingClientRect(); const px = (ev.clientX - r.left) / r.width - .5, py = (ev.clientY - r.top) / r.height - .5; sub.style.transform = `perspective(900px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateY(-4px)`; }
      const au = $("#aurora"); if (au) au.style.transform = `translate(${((ev.clientX / innerWidth) - .5) * -36}px, ${((ev.clientY / innerHeight) - .5) * -36}px)`;
    });
  }, { passive: true });
  document.addEventListener("pointerout", e => { const s = e.target instanceof Element && e.target.closest(".subj"); if (s && !s.contains(e.relatedTarget)) s.style.transform = ""; }, { passive: true });
  document.addEventListener("pointerdown", e => {
    if (calm()) return;
    const t = e.target instanceof Element && e.target.closest("button, a, .flash, [role=button], summary");
    if (!t || t.disabled || t.closest("#mobilebar")) return; // la barra de cristal tiene su propia respuesta
    const cs = getComputedStyle(t); const c = cs.getPropertyValue("--c").trim();
    const r = document.createElement("i"); r.className = "mo-ripple"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; if (c) r.style.setProperty("--rc", c);
    document.body.append(r); setTimeout(() => r.remove(), 600);
  }, { passive: true });

  /* ---------- barra superior que se compacta al bajar ---------- */
  let scT = false, scIdle = 0;
  addEventListener("scroll", () => {
    if (!root.classList.contains("mo-scrolling")) root.classList.add("mo-scrolling");
    clearTimeout(scIdle); scIdle = setTimeout(() => root.classList.remove("mo-scrolling"), 180);
  }, { passive: true });
  // Con margen (entra a 80 px, sale a 24 px): al compactarse la barra la página encoge unos px y el navegador
  // corrige el scroll; con un único umbral eso la hacía saltar sin parar entre compacta y normal.
  addEventListener("scroll", () => { if (scT) return; scT = true; requestAnimationFrame(() => {
    scT = false; const t = $("#top"); if (!t) return;
    const on = t.classList.contains("mo-scrolled");
    const want = calm() ? false : on ? scrollY > 24 : scrollY > 80;
    if (want !== on) t.classList.toggle("mo-scrolled", want);
  }); }, { passive: true });

  /* ---------- botones principales magnéticos ---------- */
  document.addEventListener("pointermove", e => {
    if (calm() || !fine.matches) return;
    const b = e.target instanceof Element && e.target.closest(".btn.pri, .btn.gold, .btn.claude");
    document.querySelectorAll(".btn.mo-mag").forEach(x => { if (x !== b) { x.classList.remove("mo-mag"); x.style.transform = ""; } });
    if (!b || b.disabled || b.classList.contains("nb-crop-ok")) return; // el de recortar crece en vez de seguir al cursor
    const r = b.getBoundingClientRect(); const dx = (e.clientX - r.left - r.width / 2) / r.width, dy = (e.clientY - r.top - r.height / 2) / r.height;
    b.classList.add("mo-mag"); b.style.transform = `translate(${(dx * 6).toFixed(1)}px, ${(dy * 4 - 1).toFixed(1)}px)`;
  }, { passive: true });

  /* ---------- casillas: color de la asignatura y chispas al marcar ---------- */
  const tintCb = root => (root.querySelectorAll ? root.querySelectorAll("input[type=checkbox]") : []).forEach(cb => { if (cb.style.accentColor && !cb.style.getPropertyValue("--cb")) cb.style.setProperty("--cb", cb.style.accentColor); });
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && tintCb(n)))).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("change", e => {
    const cb = e.target; if (calm() || !(cb instanceof HTMLInputElement) || cb.type !== "checkbox" || !cb.checked) return;
    const r = cb.getBoundingClientRect(); const col = getComputedStyle(cb).getPropertyValue("--cb").trim() || "var(--green)";
    const fake = { getBoundingClientRect: () => ({ left: r.left - r.width * .4, top: r.top, width: r.width * 4, height: r.height }) };
    burst(fake, col);
  }, true);

  /* ---------- toasts: barra de vida ---------- */
  /* ---------- Ajustes › Animaciones ---------- */
  function settingsCard(v) {
    if (v.querySelector("#mo-settings")) return;
    const on = root.dataset.motion !== "off", lite = root.dataset.perf === "lite";
    let pm = "auto"; try { pm = localStorage.getItem(PKEY) || "auto"; } catch (e) { }
    const sec = document.createElement("section"); sec.className = "glass card stack"; sec.id = "mo-settings";
    sec.innerHTML = `<div class="spread"><h3>Animaciones</h3><span class="pill ${on ? "ok" : ""}">${on ? "Completas" : "Reducidas"}</span></div>
      <p class="small muted">Transiciones entre páginas, tarjetas que reaccionan al ratón, contadores y efectos al acertar. ${RM.matches ? "Tu sistema pide movimiento reducido, así que ahora mismo están apagadas." : ""}</p>
      <div class="row"><button class="btn sm ${on ? "pri" : ""}" data-m="on">Completas</button><button class="btn sm ${on ? "" : "pri"}" data-m="off">Reducidas</button></div>
      <div class="spread" style="margin-top:6px"><h3>Rendimiento</h3><span class="pill ${lite ? "ok" : ""}">${lite ? "Fluido" : "Máxima calidad"}</span></div>
      <p class="small muted">En modo fluido las tarjetas usan cristal opaco en vez de desenfocar el fondo y se paran los adornos que no acaban nunca. Va mucho más suave en tablets y móviles modestos. En automático se activa solo en Android y en equipos con poca potencia.</p>
      <div class="row"><button class="btn sm ${pm === "auto" ? "pri" : ""}" data-p="auto">Automático</button><button class="btn sm ${pm === "lite" ? "pri" : ""}" data-p="lite">Fluido</button><button class="btn sm ${pm === "full" ? "pri" : ""}" data-p="full">Máxima calidad</button></div>`;
    sec.addEventListener("click", e => {
      const pb = e.target.closest("[data-p]");
      if (pb) { try { if (pb.dataset.p === "auto") localStorage.removeItem(PKEY); else localStorage.setItem(PKEY, pb.dataset.p); } catch (er) { } applyPerf(); sec.remove(); settingsCard(v); return; }
      const b = e.target.closest("[data-m]"); if (!b) return;
      if (b.dataset.m === "off") { root.dataset.motion = "off"; try { localStorage.setItem(MKEY, "off"); } catch (er) { } }
      else { delete root.dataset.motion; try { localStorage.removeItem(MKEY); } catch (er) { } }
      sec.remove(); settingsCard(v);
    });
    v.append(sec);
  }
}
