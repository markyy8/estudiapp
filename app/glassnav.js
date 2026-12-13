/* ===== Estudiapp · barra inferior de cristal líquido (móvil) =====
   - Barra y selector ("lente") de cristal con refracción real en Chromium (Android, Chrome)
     mediante un mapa de desplazamiento SVG en backdrop-filter; en Safari/iOS cae a desenfoque.
   - La lente se arrastra a los lados para elegir menú; al soltar se ajusta y navega.
   - Las páginas entran desde el lado del que vienen.
   - Deslizar a izquierda/derecha en cualquier parte de la pantalla cambia de menú.
   Envuelve render() (patrón de capas). Se carga justo antes de main.js. Estilos en glassnav.css. */
"use strict";
{
  const root = document.documentElement;
  const mobile = matchMedia("(max-width: 860px)");
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => RM.matches || root.dataset.motion === "off";
  const UA = navigator.userAgent;
  const refractOK = /Chrome\/|Chromium|EdgA?\//.test(UA) && !/iPhone|iPad|iPod|FxiOS|CriOS/.test(UA);
  if (refractOK) root.classList.add("lg-refract");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const LIFT = 1.1; // igual que .lg-lens.lift en glassnav.css

  /* ---------- a qué pestaña de la barra pertenece cada página ---------- */
  const tabs = () => (typeof MOBILE !== "undefined" ? MOBILE.map(m => m[0]) : ["inicio", "asignaturas", "repaso", "mas"]);
  function tabOf(page) {
    const t = tabs(); if (t.includes(page)) return t.indexOf(page);
    if ((typeof SIDS !== "undefined" && SIDS.includes(page)) || /^chuleta-/.test(page) || page === "nueva") return t.indexOf("asignaturas");
    return t.indexOf("mas");
  }

  /* ---------- mapas de desplazamiento para la refracción ---------- */
  // Rojo = desplazamiento en X, verde = en Y (128 = nada). Solo se curva el borde, como un cristal grueso.
  const maps = {};
  function dispMap(w, hgt, r, band) {
    const key = [w, hgt, r, band].join("x"); if (maps[key]) return maps[key];
    // calcular el mapa píxel a píxel cuesta decenas de ms en una tablet en cada arranque: se guarda entre sesiones
    const LK = "hub-lgmap-v1:" + key;
    try { const c = localStorage.getItem(LK); if (c) return maps[key] = c; } catch (e) { }
    const c = document.createElement("canvas"); c.width = w; c.height = hgt; const g = c.getContext("2d"); const img = g.createImageData(w, hgt); const d = img.data;
    // distancia con signo al borde de un rectángulo redondeado (< 0 dentro)
    const sdf = (x, y) => { const qx = Math.abs(x - w / 2) - (w / 2 - r), qy = Math.abs(y - hgt / 2) - (hgt / 2 - r); return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r; };
    for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
      const px = x + .5, py = y + .5, dist = sdf(px, py);
      const t = clamp(1 + dist / band, 0, 1); // 0 lejos del borde, 1 en el borde
      let nx = 0, ny = 0;
      if (t > 0) {
        let gx = sdf(px + 1, py) - sdf(px - 1, py), gy = sdf(px, py + 1) - sdf(px, py - 1); const L = Math.hypot(gx, gy) || 1;
        const k = t * t * t; nx = -gx / L * k; ny = -gy / L * k; // se toma la imagen de más adentro, como un cristal grueso
      }
      const i = (y * w + x) * 4; d[i] = 128 + nx * 127; d[i + 1] = 128 + ny * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); maps[key] = c.toDataURL();
    try {
      const old = Object.keys(localStorage).filter(k => k.startsWith("hub-lgmap-")); // solo los últimos tamaños usados
      if (old.length >= 8) old.slice(0, old.length - 7).forEach(k => localStorage.removeItem(k));
      localStorage.setItem(LK, maps[key]);
    } catch (e) { }
    return maps[key];
  }
  const NS = "http://www.w3.org/2000/svg";
  let defs = null;
  function filterFor(id, w, hgt, r, band, scale) {
    if (!refractOK) return;
    if (!defs) { defs = document.createElementNS(NS, "svg"); defs.setAttribute("width", "0"); defs.setAttribute("height", "0"); defs.setAttribute("aria-hidden", "true"); defs.style.position = "absolute"; document.body.append(defs); }
    w = Math.max(8, Math.round(w)); hgt = Math.max(8, Math.round(hgt));
    let f = defs.querySelector("#" + id);
    if (f && f.dataset.k === [w, hgt, r, band, scale].join()) return;
    if (!f) { f = document.createElementNS(NS, "filter"); f.id = id; defs.append(f); }
    f.dataset.k = [w, hgt, r, band, scale].join();
    f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", w); f.setAttribute("height", hgt);
    f.setAttribute("filterUnits", "userSpaceOnUse"); f.setAttribute("color-interpolation-filters", "sRGB");
    f.innerHTML = `<feImage href="${dispMap(w, hgt, r, band)}" x="0" y="0" width="${w}" height="${hgt}" result="m" preserveAspectRatio="none"/>
      <feDisplacementMap in="SourceGraphic" in2="m" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feColorMatrix in="d" type="saturate" values="1.6"/>`;
  }

  /* ---------- lente ---------- */
  let lensX = null, dragging = false;
  function geo(bar) {
    const items = [...bar.querySelectorAll(":scope > a")];
    const br = bar.getBoundingClientRect();
    return { items, br, cells: items.map(a => { const r = a.getBoundingClientRect(); return { x: r.left - br.left, w: r.width, c: r.left - br.left + r.width / 2 }; }) };
  }
  function placeLens(bar, x, w, opts = {}) {
    const lens = bar.querySelector(".lg-lens"); if (!lens) return;
    // al pasar de movimiento instantáneo (arrastre/swipe) a transición CSS, forzamos reflow para que Chromium anime el deslizamiento
    const wasInstant = lens.style.transition === "none";
    if (opts.instant) lens.style.transition = "none";
    else if (wasInstant) { lens.style.transition = ""; void lens.offsetWidth; }
    else lens.style.transition = "";
    lens.style.width = w + "px";
    // nunca más allá del borde de la barra, contando lo que crece al levantarla y al estirarse
    const sx = (lens.classList.contains("lift") && !calm() ? LIFT : 1) * (opts.squish ? opts.squish[0] : 1), grow = w * (sx - 1) / 2, pad = 3;
    x = clamp(x, pad + grow, Math.max(pad + grow, bar.clientWidth - pad - w - grow));
    // la posición va en "translate" y la escala en "transform": así la escala no desplaza la lente
    lens.style.translate = x + "px 0";
    lens.style.transform = opts.squish ? `scale(${opts.squish[0]}, ${opts.squish[1]})` : "";
    lensX = x; if (opts.instant) magnify(bar, x + w / 2, w);
  }
  // centros de los enlaces de la barra: se miden una vez por tamaño de barra, no en cada fotograma ni en cada
  // movimiento del dedo (leer offsetLeft justo después de pintar la página nueva obligaba a recalcular su layout entero)
  let ctrs = null;
  const centers = bar => {
    const links = bar.querySelectorAll(":scope > a");
    if (!ctrs || ctrs.n !== links.length || ctrs.links[0] !== links[0] || ctrs.links[ctrs.n - 1] !== links[links.length - 1])
      ctrs = { n: links.length, links: [...links], c: [...links].map(a => a.offsetLeft + a.offsetWidth / 2) };
    return ctrs;
  };
  function magnify(bar, cx, w) {
    const m = centers(bar);
    m.links.forEach((a, i) => {
      const k = clamp(1 - Math.abs(m.c[i] - cx) / (w * .9), 0, 1).toFixed(3);
      if (a._lgk !== k) { a._lgk = k; a.style.setProperty("--lg-k", k); }
    });
  }
  // posición actual de la lente sin getComputedStyle (translate depende del layout: leerlo en cada fotograma obligaba
  // a recalcular la página mientras entraba). Se busca su transición CSS una vez y luego solo se lee su progreso.
  function lensTrack(lens) {
    let a = null, from = 0, to = 0;
    try {
      a = lens.getAnimations().find(t => t.transitionProperty === "translate") || null;
      if (a) { const kf = a.effect.getKeyframes(); from = parseFloat(kf[0].translate); to = parseFloat(kf[kf.length - 1].translate); if (!isFinite(from) || !isFinite(to)) a = null; }
    } catch (e) { a = null; }
    return () => {
      if (a) { const p = a.effect.getComputedTiming().progress; if (p != null) return from + (to - from) * p; a = null; }
      return parseFloat(lens.style.translate) || 0;
    };
  }
  // mientras la lente se desliza sola (transición CSS), los iconos siguen su posición real fotograma a fotograma
  let trackRaf = 0;
  function track(bar) {
    cancelAnimationFrame(trackRaf);
    const lens = bar.querySelector(".lg-lens"); if (!lens) return;
    let still = 0, last = null; const t0 = performance.now();
    // ancho de la lente: el que se le ha puesto (style.width), sin medir
    const w = parseFloat(lens.style.width) || lens.offsetWidth, pos = lensTrack(lens);
    const step = () => {
      if (!lens.isConnected || dragging) return;
      const x = pos();
      magnify(bar, x + w / 2, w);
      still = last != null && Math.abs(x - last) < .3 ? still + 1 : 0; last = x;
      if (still < 4 && performance.now() - t0 < 1500) trackRaf = requestAnimationFrame(step);
    };
    step(); // ya en este fotograma: los enlaces recién creados no se quedan un instante sin aumento
  }
  function build() {
    const bar = $("#mobilebar"); if (!bar) return;
    bar.classList.add("lg-bar");
    let lens = bar.querySelector(".lg-lens");
    if (!lens) { lens = document.createElement("span"); lens.className = "lg-lens"; lens.setAttribute("aria-hidden", "true"); bar.prepend(lens); lensX = null; }
    else if (bar.firstElementChild !== lens) bar.prepend(lens);
    if (!mobile.matches) return;
    const g = geo(bar); if (!g.items.length) return;
    const idx = clamp(tabOf(route().page), 0, g.items.length - 1);
    const cell = g.cells[idx]; const w = cell.w - 4, target = cell.x + 2;
    filterFor("lg-bar-f", g.br.width, g.br.height, 28, 16, 34);
    filterFor("lg-lens-f", w, g.br.height - 12, 20, 14, 46);
    if (dragging) { magnify(bar, lensX + w / 2, w); return; }
    // la lente es siempre el mismo elemento: si ya va hacia aquí no se toca; si no, la transición sale desde donde se ve ahora
    if (lensX == null || calm()) placeLens(bar, target, w, { instant: true });
    else if (Math.abs(lensX - target) > .5 || lens.style.transition === "none") { placeLens(bar, target, w); track(bar); }
    else track(bar);
  }

  /* ---------- arrastrar la lente / tocar la barra ---------- */
  let pd = null;
  document.addEventListener("pointerdown", e => {
    const bar = e.target instanceof Element && e.target.closest("#mobilebar"); if (!bar || !mobile.matches) return;
    const g = geo(bar); const lens = bar.querySelector(".lg-lens");
    if (!g.cells.length) return;
    const w = g.cells[0].w - 4, px = e.clientX - g.br.left;
    const curX = lensX ?? (g.cells[0].x + 2);
    // si tocas encima de la lente actual, arrastra desde ahí; si tocas otra pestaña y arrastras, sigue a tu dedo
    const onLens = px >= curX - 8 && px <= curX + w + 8;
    const lx0 = onLens ? curX : clamp(px - w / 2, g.cells[0].x + 2, g.cells[g.cells.length - 1].x + 2);
    pd = { id: e.pointerId, x0: e.clientX, t0: performance.now(), lx0, g, bar, lens, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    try { bar.setPointerCapture(e.pointerId); } catch (er) { } lens && lens.classList.add("lift");
  });
  document.addEventListener("pointermove", e => {
    if (!pd || e.pointerId !== pd.id) return;
    const dx = e.clientX - pd.x0; if (!pd.moved && Math.abs(dx) < 6) return;
    pd.moved = true; dragging = true;
    const now = performance.now(); pd.v = (e.clientX - pd.lastX) / Math.max(1, now - pd.lastT); pd.lastX = e.clientX; pd.lastT = now;
    const w = pd.g.cells[0].w - 4, min = pd.g.cells[0].x + 2, max = pd.g.cells[pd.g.cells.length - 1].x + 2;
    const x = clamp(pd.lx0 + dx, min, max); // topes: el centro de la lente no pasa del primer ni del último menú
    const s = clamp(Math.abs(pd.v) * .18, 0, .22);
    placeLens(pd.bar, x, w, { instant: true, squish: calm() ? null : [1 + s, 1 - s * .6] });
  });
  function endDrag(e, cancel) {
    if (!pd || (e && e.pointerId !== pd.id)) return;
    const p = pd; pd = null; dragging = false; p.lens && p.lens.classList.remove("lift");
    const cx = p.moved ? (lensX + p.g.cells[0].w / 2) : (e.clientX - p.g.br.left);
    let best = 0, bd = 1e9; p.g.cells.forEach((c, i) => { const d = Math.abs(c.c - cx); if (d < bd) { bd = d; best = i; } });
    if (cancel) best = clamp(tabOf(route().page), 0, p.g.cells.length - 1);
    const c = p.g.cells[best]; placeLens(p.bar, c.x + 2, c.w - 4); track(p.bar);
    const id = tabs()[best];
    if (!cancel && id && tabOf(route().page) !== best) setTimeout(() => go(id), calm() ? 0 : 140);
    else if (!cancel && id && !p.moved && route().page !== id) go(id); // p. ej. desde una asignatura vuelve a "Asignaturas"
  }
  document.addEventListener("pointerup", e => endDrag(e, false));
  document.addEventListener("pointercancel", e => endDrag(e, true));
  // los enlaces de la barra los maneja el puntero; con teclado (detail 0) siguen funcionando normal
  document.addEventListener("click", e => { const a = e.target instanceof Element && e.target.closest("#mobilebar a"); if (a && e.detail !== 0 && mobile.matches) e.preventDefault(); }, true);

  /* ---------- deslizar en cualquier parte para cambiar de menú ---------- */
  const NOSWIPE = "input, textarea, select, button.dd, .dd-menu, .dp-pop, .editor, .fdock, #mobilebar, .modal, [contenteditable], .heat, .vbars, .tabs, pre, .codeblock, table, .noswipe";
  function scrollsX(el) {
    for (; el && el !== document.body; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 2) { const o = getComputedStyle(el).overflowX; if (o === "auto" || o === "scroll") return true; }
    }
    return false;
  }
  let sw = null;
  document.addEventListener("touchstart", e => {
    if (!mobile.matches || e.touches.length !== 1) { sw = null; return; }
    const t = e.touches[0], el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest(NOSWIPE) || scrollsX(el) || t.clientX < 14 || t.clientX > innerWidth - 14 || (getSelection && String(getSelection()).length)) { sw = null; return; }
    sw = { x0: t.clientX, y0: t.clientY, t0: performance.now(), on: false, dead: false, idx: tabOf(route().page) };
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!sw || sw.dead) return;
    const t = e.touches[0], dx = t.clientX - sw.x0, dy = t.clientY - sw.y0;
    if (!sw.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw.dead = true; return; } // scroll vertical
      if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      sw.on = true; document.body.classList.add("lg-swiping");
    }
    e.preventDefault();
    const n = tabs().length, nextI = sw.idx + (dx < 0 ? 1 : -1), edge = nextI < 0 || nextI >= n;
    sw.dx = edge ? dx * .18 : dx;
    const v = $("#view"); if (v && !calm()) { v.style.transition = "none"; v.style.transform = `translateX(${sw.dx * .45}px)`; v.style.opacity = String(1 - Math.min(.45, Math.abs(sw.dx) / innerWidth * .8)); }
    // la lente avanza hacia el menú de destino mientras deslizas
    const bar = $("#mobilebar"); if (bar && lensX != null) { const g = geo(bar), c = g.cells[clamp(sw.idx, 0, n - 1)]; const p = clamp(-sw.dx / (innerWidth * .5), -1, 1); placeLens(bar, c.x + 2 + p * c.w, c.w - 4, { instant: true }); }
  }, { passive: false });
  function swEnd() {
    if (!sw) return; const s = sw; sw = null; document.body.classList.remove("lg-swiping");
    if (!s.on) return;
    const dt = performance.now() - s.t0, dx = s.dx || 0, n = tabs().length, nextI = s.idx + (dx < 0 ? 1 : -1);
    const commit = nextI >= 0 && nextI < n && (Math.abs(dx) > innerWidth * .28 || (Math.abs(dx) > 50 && Math.abs(dx) / dt > .45));
    const v = $("#view");
    const bar = $("#mobilebar");
    if (commit) {
      // la lente sigue su camino sin pararse hasta el menú de destino (antes esperaba a que cargase la página)
      if (bar) { const g = geo(bar), c = g.cells[nextI]; if (c) { placeLens(bar, c.x + 2, c.w - 4); track(bar); } }
      if (v && !calm()) { v.style.transition = "transform .09s ease-in, opacity .09s ease-in"; v.style.transform = `translateX(${dx < 0 ? -60 : 60}px)`; v.style.opacity = "0"; }
      setTimeout(() => { if (v) { v.style.transition = ""; v.style.transform = ""; v.style.opacity = ""; } go(tabs()[nextI]); }, calm() ? 0 : 85);
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (er) { }
    } else {
      if (v) { v.style.transition = "transform .45s cubic-bezier(.3,1.4,.4,1), opacity .3s"; v.style.transform = ""; v.style.opacity = ""; setTimeout(() => { v.style.transition = ""; }, 460); }
      build();
    }
  }
  document.addEventListener("touchend", swEnd, { passive: true });
  document.addEventListener("touchcancel", swEnd, { passive: true });

  /* ---------- escritorio: barra lateral y barra superior de cristal líquido ---------- */
  // La barra lateral y la superior son cristal con refracción en el borde (Chromium: Chrome, Edge y la app
  // de Windows, que usa WebView2). El indicador que motion.js desliza bajo el menú activo se convierte en
  // una lente de cristal que se desliza suave, sin rebote, al mismo ritmo que entra la página nueva.
  let deskT = 0, deskIdx = null;
  const sideLinks = () => [...document.querySelectorAll("#side .nav > a")];
  function deskIndex(page) {
    const p = /^chuleta-/.test(page) ? page.slice(8) : page;
    return sideLinks().findIndex(a => a.getAttribute("href") === "#" + p);
  }
  function deskDir() {
    const i = deskIndex(route().page), prev = deskIdx; deskIdx = i < 0 ? prev : i;
    return i < 0 || prev == null || i === prev ? "" : i > prev ? "d" : "u";
  }
  function desk() {
    if (mobile.matches) return;
    const side = $("#side"), top = $("#top");
    if (side) side.classList.add("lg-side");
    if (top) top.classList.add("lg-top");
    if (side && side.offsetWidth) filterFor("lg-side-f", side.offsetWidth, side.offsetHeight, 22, 14, 30);
    if (top && top.offsetWidth) filterFor("lg-top-f", top.offsetWidth, top.offsetHeight, 22, 12, 26);
    const lens = $("#side .nav > .mo-ind"); if (lens) lens.classList.add("lg-dlens");
  }
  // Alt + ↑ / ↓: menú anterior / siguiente de la barra lateral
  document.addEventListener("keydown", e => {
    if (mobile.matches || !e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
    const links = sideLinks(); if (!links.length) return;
    const i = deskIndex(route().page), n = links.length;
    const j = i < 0 ? 0 : (i + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
    e.preventDefault(); go(links[j].getAttribute("href").slice(1));
  });

  /* ---------- entrar desde el lado correcto ---------- */
  let lastTab = null, dirT = 0;
  const baseRender = render;
  render = function () {
    const v = $("#view"), t = tabOf(route().page);
    if (v) {
      const dir = !mobile.matches ? deskDir() : lastTab == null || t === lastTab ? "" : t > lastTab ? "r" : "l";
      if (dir) { v.dataset.dir = dir; clearTimeout(dirT); dirT = setTimeout(() => { delete v.dataset.dir; }, 1400); }
    }
    lastTab = t;
    baseRender.apply(this, arguments);
    queueMicrotask(build); // mide la barra cuando el render ya ha terminado de escribir: un solo cálculo de layout
    queueMicrotask(desk); // después de que motion.js coloque el indicador de la barra lateral
  };
  addEventListener("resize", () => { lensX = null; ctrs = null; build(); clearTimeout(deskT); deskT = setTimeout(desk, 150); });
  mobile.addEventListener && mobile.addEventListener("change", () => { lensX = null; ctrs = null; build(); });
}
