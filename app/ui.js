/* ===== Estudiapp · interfaz: armazón, panel, estadísticas, logros, biblioteca, ajustes ===== */
"use strict";
const IC = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7"/>',
  repeat: '<path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 3 15-4 1z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.6 1.6 0 0 0 20.9 9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 2z"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  spark: '<path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  crown: '<path d="M3 7l4 4 5-7 5 7 4-4-2 12H5z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  rocket: '<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 15l-3-3c1-4 4-8 11-9-1 7-5 10-9 11zM14 7.5a1.5 1.5 0 1 0 0 .1"/>',
  pen: '<path d="M4 20h4L20 8l-4-4L4 16zM14 6l4 4"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  gem: '<path d="M6 3h12l4 6-10 12L2 9zM2 9h20M12 21 8 9l4-6 4 6z"/>',
  grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  cards: '<path d="M7 4h11a2 2 0 0 1 2 2v12M4 8h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.3-1.4M17.7 6.3l1.4-1.4"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  claude: '<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  note: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
  alert: '<path d="M12 3 2 20h20zM12 10v4M12 17v.5"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
};
IC.plus = '<path d="M12 5v14M5 12h14"/>';
const icon = (n, extra) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.8"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.innerHTML = IC[n] || IC.spark; if (extra) s.setAttribute("style", extra); return s; };

function ring(pct, color, size = 76, stroke = 8, label) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const w = h("div", { class: "ring", style: { width: size + "px", height: size + "px" } });
  w.innerHTML = `<svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--stroke-2)" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - clamp(pct, 0, 100) / 100)}" style="transition:stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)"/></svg>`;
  w.append(h("b", { style: size < 50 ? { fontSize: "11px" } : null }, label != null ? label : Math.round(pct) + "%"));
  return w;
}
// Ajustes → Tus datos → Importar: lo pegado en el cuadro o, si está vacío, un archivo .json / .txt con la copia
function importProgress(ta) {
  const apply = txt => {
    let n; try { n = JSON.parse(String(txt || "").trim()); } catch (e) { n = null; }
    // solo una copia de progreso de verdad sustituye al progreso: antes se validaba solo v === 1, que también llevan
    // las copias de Apuntes, y una de ellas dejaba la cuenta a 0 XP
    const obj = x => !!x && typeof x === "object" && !Array.isArray(x);
    if (obj(n) && (n.app === "estudiapp-apuntes" || Array.isArray(n.notebooks))) {
      toast("Eso es una copia de Apuntes, no de progreso. Impórtala desde Apuntes.", 4200); return;
    }
    if (!obj(n) || n.v !== 1 || n.app || !obj(n.days) || typeof n.xp !== "number" || !isFinite(n.xp) || n.xp < 0) {
      // un banco de asignatura no es una copia de progreso: se importa desde Asignaturas
      toast(obj(n) && (n.temas || n.test) ? "Eso es una asignatura, no una copia de progreso. Impórtala desde Asignaturas → «Importar banco (.json)»." : "Esa copia no es válida", 4200);
      return;
    }
    const b = blank();
    for (const k of ["tests", "flash", "written", "ex", "gen", "ach", "flags", "plan", "settings"]) if (k in n && !obj(n[k])) n[k] = b[k];
    if ("sims" in n && !Array.isArray(n.sims)) n.sims = [];
    S = Object.assign(b, n); S.settings = Object.assign(blank().settings, S.settings); S.updatedAt = S.epoch = Date.now(); persist(); render(); toast("Progreso importado");
  };
  if (ta.value.trim()) return apply(ta.value);
  const f = h("input", { type: "file", accept: ".json,.txt,application/json,text/plain", style: { display: "none" } });
  f.addEventListener("change", async () => { const file = f.files && f.files[0]; f.remove(); if (file) apply(await file.text()); });
  document.body.append(f); f.click();
}
function toast(html, ms = 2600) {
  const t = h("div", { class: "toast glass", html }); $("#toasts").append(t);
  setTimeout(() => t.remove(), ms);
}
function floatXP(txt, x, y) { const f = h("div", { class: "xpfloat", text: txt, style: { left: (x - 20) + "px", top: (y - 30) + "px" } }); document.body.append(f); setTimeout(() => f.remove(), 1200); }
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = h("div", { class: "confetti" }); const cols = ["#ffd60a", "#ff9f0a", "#14b8a6", "#8b5cf6", "#3b82f6", "#ec4899", "#f97316"];
  for (let i = 0; i < 90; i++) c.append(h("i", { style: { left: Math.random() * 100 + "vw", background: cols[i % cols.length], animationDelay: Math.random() * .6 + "s", transform: "rotate(" + Math.random() * 360 + "deg)" } }));
  document.body.append(c); setTimeout(() => c.remove(), 3200);
}
function levelUp(L) {
  confetti(); document.querySelectorAll(".modal.lv").forEach(m => m.remove());
  const m = h("div", { class: "modal lv", onclick: e => { if (e.target === m) m.remove(); } },
    h("div", { class: "glass stack", style: { alignItems: "center" } },
      h("div", { class: "lvl", style: { flex: "none" } }, h("div", { class: "badge", style: { width: "84px", height: "84px", fontSize: "34px", borderRadius: "26px" } }, String(L))),
      h("h2", null, "¡Nivel " + L + "!"),
      h("p", { class: "muted" }, "Ahora eres " + titleOf(L) + ". Sigue así: cada nivel cuesta un poco más."),
      h("button", { class: "btn gold", onclick: () => m.remove() }, "Seguir")));
  document.body.append(m);
}
function achToast(a) { confetti(); const t = h("div", { class: "toast glass" }, h("div", { class: "ach got", style: { padding: 0 } }, h("div", { class: "ic" }, icon(a.ic))), h("div", null, h("div", { class: "tiny muted" }, "Logro desbloqueado · +100 XP"), h("b", { style: { color: "var(--ink)" } }, a.t))); $("#toasts").append(t); setTimeout(() => t.remove(), 4200); renderTop(); }

/* ---------- armazón ---------- */
const NAV = [["inicio", "Inicio", "home"], ["plan", "Plan de estudio", "calendar"], ["repaso", "Repaso", "repeat"], ["errores", "Cuaderno de errores", "alert"], ["stats", "Estadísticas", "chart"], ["logros", "Logros", "trophy"], ["biblioteca", "Biblioteca", "library"], ["ajustes", "Ajustes", "gear"]];
const MOBILE0 = [["inicio", "Inicio", "home"], ["plan", "Plan", "calendar"], ["asignaturas", "Asignaturas", "book"], ["repaso", "Repaso", "repeat"], ["mas", "Más", "more"]];
let MOBILE = MOBILE0.slice(); // la barra inferior: 4 accesos que elige el usuario + "Más"

/* ---------- menú personalizable (orden, ocultos y barra inferior; se guarda en este dispositivo) ---------- */
// todo lo que puede ir en la barra inferior: los menús de ui.js y los que añaden otras capas (Foco, Apuntes, Grupos…)
const NAV_ALL = () => [["inicio", "Inicio", "home"], ["asignaturas", "Asignaturas", "book"], ...NAV.slice(1, -1), ["apuntes", "Apuntes", "notebook"], ["foco", "Foco", "clock"], ["grupos", "Grupos", "chat"], ["clasificacion", "Clasificación", "crown"]].filter((n, i, a) => IC[n[2]] && a.findIndex(m => m[0] === n[0]) === i);
const SHORT = { plan: "Plan", errores: "Errores", stats: "Estadísticas", clasificacion: "Ranking" };
const NOHIDE = ["inicio", "ajustes"];
function menuPrefs() {
  let m = {}; try { m = JSON.parse(localStorage.getItem("hub-menu") || "{}") || {}; } catch (e) { }
  const arr = v => Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 60) : null;
  return { tools: arr(m.tools), subj: arr(m.subj), hidden: arr(m.hidden) || [], bar: arr(m.bar) && m.bar.length === 4 ? m.bar : null };
}
function saveMenuPrefs(m) { try { localStorage.setItem("hub-menu", JSON.stringify(m)); } catch (e) { } }
const navId = a => (a.getAttribute("href") || "").slice(1);
let MENU_EDIT = false;
// coloca los enlaces de la barra lateral en el orden guardado; las capas que añaden menús la llaman después de añadirlos
function sortNav(nav) {
  nav = nav || $("#side .nav"); if (!nav) return;
  const labs = nav.querySelectorAll(":scope > .lab"); if (labs.length < 2) return;
  const m = menuPrefs(), [labS, labT] = labs;
  const place = (list, order, after) => {
    if (!order) return;
    const key = a => { const i = order.indexOf(navId(a)); return i < 0 ? 1e3 + list.indexOf(a) : i; };
    list.slice().sort((a, b) => key(a) - key(b)).reduce((prev, a) => { if (prev.nextElementSibling !== a) prev.after(a); return a; }, after);
  };
  place(navGroup(labS, labT), m.subj, labS); place(navGroup(labT, null), m.tools, labT);
  nav.querySelectorAll(":scope > a").forEach(a => a.classList.toggle("nav-off", m.hidden.includes(navId(a)) && !NOHIDE.includes(navId(a))));
  if (MENU_EDIT) decorateNav(nav);
}
function navGroup(from, to) { const out = []; for (let el = from.nextElementSibling; el && el !== to; el = el.nextElementSibling) if (el.tagName === "A") out.push(el); return out; }
function decorateNav(nav) {
  nav.classList.add("editing");
  nav.querySelectorAll(":scope > a").forEach(a => {
    if (a.querySelector(".nav-tools")) return;
    const id = navId(a), t = h("span", { class: "nav-tools" });
    if (!NOHIDE.includes(id)) {
      const eye = h("button", { type: "button", class: "nav-eye", "aria-label": "Mostrar u ocultar", title: "Mostrar u ocultar", onclick: e => { e.preventDefault(); e.stopPropagation(); eye.replaceChildren(icon(a.classList.toggle("nav-off") ? "eyeoff" : "eye")); saveNav(nav); } }, icon(a.classList.contains("nav-off") ? "eyeoff" : "eye"));
      t.append(eye);
    }
    if (id !== "inicio") t.append(h("span", { class: "nav-grip", "aria-hidden": "true" }, icon("grip")));
    a.append(t);
  });
  const side = nav.closest(".side"); if (!side) return;
  const old = side.querySelector(".nav-edit"); if (old) old.remove();
  if (!side.querySelector(".nav-editbar")) nav.after(h("div", { class: "nav-editbar" },
    h("p", { class: "tiny muted" }, "Arrastra el asa para ordenar, o mantén pulsado un menú y muévelo. El ojo lo oculta."),
    h("div", { class: "row" }, h("button", { class: "btn ghost sm", onclick: () => { saveMenuPrefs({ tools: null, subj: null, hidden: [], bar: menuPrefs().bar }); menuEdit(false, true); toast("Orden original"); } }, "Restablecer"),
      h("button", { class: "btn pri sm", onclick: () => menuEdit(false) }, "Listo"))));
}
// guarda el orden y los ocultos tal como están ahora en la barra lateral
function saveNav(nav) {
  nav = nav || $("#side .nav"); if (!nav) return;
  const [labS, labT] = nav.querySelectorAll(":scope > .lab"), m = menuPrefs();
  if (labS && labT) { m.subj = navGroup(labS, labT).map(navId); m.tools = navGroup(labT, null).map(navId); }
  m.hidden = [...nav.querySelectorAll(":scope > a.nav-off")].map(navId);
  saveMenuPrefs(m);
}
function menuEdit(on, skipSave) {
  const nav = $("#side .nav");
  if (!on && MENU_EDIT && nav && !skipSave) saveNav(nav);
  // entrar no vuelve a pintar la barra: el menú que tienes bajo el dedo sigue siendo el mismo y lo puedes mover sin soltar
  if (on && !MENU_EDIT && nav) { MENU_EDIT = true; decorateNav(nav); return; }
  MENU_EDIT = on; render();
}
/* Ordenar la barra lateral, pensado primero para el dedo y el lápiz (tablet) y que también va con ratón.
   Igual en la web y en la app de Android: solo cambia el motor de la vibración (navHaptic, que pone native.js).
   - Mantén pulsado un menú: entra en el modo edición y ese menú se levanta; sin soltar, arrástralo.
   - En el modo edición: el asa ⠿ lo mueve al momento; el resto del menú se mueve con una pulsación corta,
     así deslizar el dedo sigue desplazando la barra. Con ratón basta con arrastrar.
   - Los demás se apartan deslizándose; cerca del borde de la barra, la barra se desplaza sola.
   - Cada cambio se guarda al soltar. */
(() => {
  const HOLD = 420, HOLD_EDIT = 200, SLOP = 8, EDGE = 64, MAXV = 16;
  let lp = null, drag = null, raf = 0, swallowUntil = 0;
  const now = () => performance.now();
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
  const buzz = k => { try { if (typeof window.navHaptic === "function") window.navHaptic(k); else if (navigator.vibrate) navigator.vibrate(k === "lift" ? 14 : k === "tick" ? 4 : 8); } catch (e) { } };
  const groupOf = a => {
    const [labS, labT] = a.parentElement.querySelectorAll(":scope > .lab");
    return labT && labT.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING ? navGroup(labT, null) : navGroup(labS, labT);
  };
  // mientras hay un menú levantado (o a punto), el dedo no desplaza la barra. Va en #side y no en document para
  // que el resto de la app siga desplazándose sin esperar a JavaScript.
  const side0 = document.getElementById("side");
  if (side0) side0.addEventListener("touchmove", e => { if (drag) e.preventDefault(); }, { passive: false });

  function lift(a, id, y) {
    lp = null;
    const nav = a.parentElement; if (!nav || !nav.classList.contains("editing")) return;
    drag = { a, id, y, dy: y - a.getBoundingClientRect().top, mouse: false };
    a.classList.add("nav-drag"); nav.classList.add("dragging");
    a.style.transition = "none"; // el que llevas no se anima nunca (si no, va con retraso); solo se apartan los demás
    try { a.setPointerCapture(id); } catch (e) { }
    swallowUntil = Infinity; buzz("lift");
    place(); if (!raf) raf = requestAnimationFrame(tick);
  }
  function place() {
    const a = drag.a, nav = a.parentElement, grp = groupOf(a);
    const navTop = nav.getBoundingClientRect().top, hh = a.offsetHeight;
    // posición deseada (sin contar animaciones: offsetTop no incluye transform), sin salir de su grupo
    const lo = grp[0].offsetTop, last = grp[grp.length - 1], hi = last.offsetTop + last.offsetHeight - hh;
    const top = Math.max(lo - 6, Math.min(hi + 6, drag.y - drag.dy - navTop)), mid = top + hh / 2;
    let target = null, before = false;
    for (const b of grp) {
      if (b === a) continue; const c = b.offsetTop + b.offsetHeight / 2;
      if (b.offsetTop < a.offsetTop && mid < c) { target = b; before = true; break; }
      if (b.offsetTop > a.offsetTop && mid > c) { target = b; before = false; }
    }
    if (target) {
      const others = grp.filter(b => b !== a), was = new Map(others.map(b => [b, b.getBoundingClientRect().top]));
      if (before) target.before(a); else target.after(a);
      buzz("tick");
      if (!calm()) others.forEach(b => {
        const d = was.get(b) - b.getBoundingClientRect().top; if (!d) return;
        b.style.transition = "none"; b.style.transform = "translateY(" + d + "px)"; void b.offsetWidth;
        b.style.transition = "transform .24s cubic-bezier(.2,.8,.2,1)"; b.style.transform = "";
        clearTimeout(b._navT); b._navT = setTimeout(() => { if (!drag || drag.a !== b) b.style.transition = ""; }, 260);
      });
    }
    a.style.transform = "translateY(" + (top - a.offsetTop) + "px)" + (calm() ? "" : " scale(1.03)");
  }
  // cerca del borde de arriba o de abajo de la barra, la barra se desplaza sola (más rápido cuanto más cerca)
  function tick() {
    raf = 0; if (!drag) return;
    const side = drag.a.closest(".side");
    if (side && side.scrollHeight > side.clientHeight + 1) {
      const r = side.getBoundingClientRect(), bar = side.querySelector(".nav-editbar");
      const bottom = bar ? Math.min(r.bottom, bar.getBoundingClientRect().top) : r.bottom;
      let v = 0;
      if (drag.y < r.top + EDGE) v = -MAXV * Math.min(1, (r.top + EDGE - drag.y) / EDGE);
      else if (drag.y > bottom - EDGE) v = MAXV * Math.min(1, (drag.y - bottom + EDGE) / EDGE);
      const st = side.scrollTop; if (v) { side.scrollTop = st + v; if (side.scrollTop !== st) place(); }
    }
    raf = requestAnimationFrame(tick);
  }
  function drop() {
    const a = drag.a, nav = a.parentElement; drag = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    a.style.transition = calm() ? "none" : "transform .24s cubic-bezier(.2,.8,.2,1)"; a.style.transform = "";
    setTimeout(() => { a.classList.remove("nav-drag"); a.style.transition = ""; }, calm() ? 0 : 240);
    if (nav) { nav.classList.remove("dragging"); saveNav(nav); }
    swallowUntil = now() + 400; buzz("drop");
  }

  document.addEventListener("pointerdown", e => {
    const a = e.target instanceof Element && e.target.closest("#side .nav > a"); if (!a || e.button > 0 || drag) return;
    const id = navId(a), mouse = e.pointerType === "mouse";
    if (!MENU_EDIT) {
      // pulsación larga: modo edición y, salvo Inicio (que va siempre arriba), el menú queda levantado
      lp = { a, id: e.pointerId, x: e.clientX, y: e.clientY, y0: e.clientY, t: setTimeout(() => {
        const p = lp; lp = null; if (!p) return;
        swallowUntil = Infinity; menuEdit(true);
        if (id !== "inicio" && a.isConnected) lift(a, p.id, p.y); else buzz("lift");
      }, HOLD) };
      return;
    }
    if (e.target.closest(".nav-eye") || id === "inicio") return;
    if (mouse) { e.preventDefault(); lp = { a, id: e.pointerId, x: e.clientX, y: e.clientY, y0: e.clientY, mouse: true }; return; }
    if (e.target.closest(".nav-grip")) { lift(a, e.pointerId, e.clientY); return; }
    lp = { a, id: e.pointerId, x: e.clientX, y: e.clientY, y0: e.clientY, t: setTimeout(() => { const p = lp; lp = null; if (p && a.isConnected) lift(a, p.id, p.y); }, HOLD_EDIT) };
  }, true);
  document.addEventListener("pointermove", e => {
    if (lp && e.pointerId === lp.id) {
      lp.y = e.clientY;
      if (Math.hypot(e.clientX - lp.x, e.clientY - lp.y0) > (lp.mouse ? 3 : SLOP)) {
        if (lp.mouse) lift(lp.a, lp.id, e.clientY); else { clearTimeout(lp.t); lp = null; } // con el dedo, moverse antes de tiempo es desplazar
      }
    }
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY; place();
  }, true);
  const end = e => {
    if (lp && e.pointerId === lp.id) { clearTimeout(lp.t); lp = null; }
    if (drag && e.pointerId === drag.id) drop();
    else if (swallowUntil === Infinity) swallowUntil = now() + 400; // pulsación larga sobre Inicio: sin nada levantado
  };
  document.addEventListener("pointerup", end, true); document.addEventListener("pointercancel", end, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && drag) drop(); });
  document.addEventListener("click", e => {
    const a = e.target instanceof Element && e.target.closest("#side .nav > a"); if (!a) return;
    if (MENU_EDIT || now() < swallowUntil) { e.preventDefault(); if (!e.target.closest(".nav-eye")) e.stopPropagation(); }
  }, true);
  document.addEventListener("contextmenu", e => { if (e.target instanceof Element && e.target.closest("#side .nav > a") && (MENU_EDIT || lp || now() < swallowUntil)) e.preventDefault(); }, true);
})();
// barra inferior (móvil): elegir los 4 accesos
function barModal() {
  const all = NAV_ALL().filter(n => n[0] !== "ajustes"); let pick = MOBILE.filter(m => m[0] !== "mas").map(m => m[0]);
  const list = h("div", { class: "bar-pick" }), save = h("button", { class: "btn pri" }, "Guardar");
  const paint = () => {
    list.replaceChildren(...all.map(([id, lab, ic]) => { const i = pick.indexOf(id); return h("button", { type: "button", class: "bar-it" + (i >= 0 ? " on" : ""), onclick: () => { if (i >= 0) pick.splice(i, 1); else if (pick.length < 4) pick.push(id); else toast("Quita uno antes: caben 4"); paint(); } }, icon(ic), h("span", null, lab), h("b", { class: "bar-n" }, i >= 0 ? String(i + 1) : "")); }));
    save.disabled = pick.length !== 4;
  };
  save.addEventListener("click", () => { const m = menuPrefs(); m.bar = pick.slice(); saveMenuPrefs(m); md.remove(); render(); toast("Barra guardada"); });
  const md = h("div", { class: "modal", onclick: e => { if (e.target === md) md.remove(); } }, h("div", { class: "glass card stack bar-modal" }, h("h2", null, "Barra inferior"), h("p", { class: "small muted" }, "Elige 4 accesos en el orden en que quieres verlos. «Más» siempre va al final."), list,
    h("div", { class: "row", style: { justifyContent: "space-between" } }, h("button", { class: "btn ghost", onclick: () => { pick = MOBILE0.slice(0, 4).map(m => m[0]); paint(); } }, "Restablecer"), save)));
  paint(); document.body.append(md);
}
function mobileItems() {
  const bar = menuPrefs().bar, all = NAV_ALL(); if (!bar) return MOBILE0.slice();
  const items = bar.map(id => all.find(n => n[0] === id)).filter(Boolean).map(([id, lab, ic]) => [id, SHORT[id] || lab, ic]);
  return items.length === 4 ? [...items, MOBILE0[4]] : MOBILE0.slice();
}
function renderSide() {
  const side = $("#side"); if (!side) return; side.innerHTML = "";
  side.append(h("div", { class: "brand" }, h("div", { class: "logo" }), h("div", null, h("b", null, "Estudiapp"))));
  const nav = h("nav", { class: "nav" });
  const R = route();
  nav.append(link(NAV[0]));
  nav.append(h("div", { class: "lab" }, "Asignaturas"));
  SIDS.forEach(sid => {
    const d = SUBJ[sid]; const m = subjMastery(sid);
    nav.append(h("a", { href: "#" + sid, class: R.page === sid || R.page === "chuleta-" + sid ? "on" : "" }, h("span", { class: "dot", style: { background: SUBJ_META[sid].color } }), h("span", null, d.corto), h("span", { class: "pct" }, m + "%")));
  });
  // siempre a mano, tengas una asignatura o diez (no es un enlace: así no entra en ordenar ni ocultar menús)
  nav.append(h("button", { type: "button", class: "nav-add" + (R.page === "nueva" ? " on" : ""), onclick: () => go("nueva") }, icon("plus"), "Nueva asignatura"));
  nav.append(h("div", { class: "lab" }, "Tu progreso"));
  NAV.slice(1).forEach(n => nav.append(link(n)));
  side.append(nav);
  if (!MENU_EDIT) side.append(h("button", { class: "nav-edit", onclick: () => menuEdit(true), title: "También puedes mantener pulsado un menú" }, icon("pen"), "Editar menú"));
  sortNav(nav);
  function link([id, lab, ic]) {
    const due = id === "repaso" ? dueCount() : 0;
    return h("a", { href: "#" + id, class: R.page === id ? "on" : "" }, icon(ic), lab, due ? h("span", { class: "pct pill warn" }, String(due)) : null);
  }
  MOBILE = mobileItems();
  const mb = $("#mobilebar"); mb.querySelectorAll(":scope > a").forEach(x => x.remove()); // solo los enlaces: glassnav.js mantiene viva su lente entre renders
  MOBILE.forEach(([id, lab, ic]) =>
    mb.append(h("a", { href: "#" + id, class: R.page === id || (id === "asignaturas" && (SIDS.includes(R.page) || R.page.startsWith("chuleta-"))) || (id === "mas" && moreItems().some(n => n[0] === R.page)) ? "on" : "" }, icon(ic), lab)));
}
const TKEY = "hub-theme";
function getTheme() { try { return localStorage.getItem(TKEY) || "auto"; } catch (e) { return "auto"; } }
function isDarkNow() { const t = getTheme(); return t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches); }
function syncThemeMeta() {
  try {
    const col = isDarkNow() ? "#06080d" : "#eef1f7";
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", col));
  } catch (e) { }
}
function setTheme(t) {
  if (t === "light" || t === "dark") { document.documentElement.dataset.theme = t; try { localStorage.setItem(TKEY, t); } catch (e) { } }
  else { delete document.documentElement.dataset.theme; try { localStorage.removeItem(TKEY); } catch (e) { } }
  syncThemeMeta();
  renderTop();
}
try {
  syncThemeMeta();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (getTheme() === "auto") { syncThemeMeta(); renderTop(); }
  });
} catch (e) { }
const IKEY = "hub-icon";
function getIcon() { try { const v = localStorage.getItem(IKEY); return v === "dark" || v === "light" || v === "clear" || v === "quartz" ? v : "light"; } catch (e) { return "light"; } }
function applyFavicon(id) {
  try {
    if (id === "quartz") { // Cuarzo no tiene logo dibujado: la pestaña usa su imagen de vista previa
      let link = document.querySelector('link[rel="icon"]');
      if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.append(link); }
      link.type = "image/png"; link.href = "icons/icon-quartz-preview.png";
      return;
    }
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--logo-" + id).trim();
    const m = raw.match(/url\(["']?([^"')]+)["']?\)/);
    if (!m) return;
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.append(link); }
    link.type = /^data:image\/png|\.png$/.test(m[1]) ? "image/png" : "image/svg+xml"; link.href = m[1];
  } catch (e) { }
}
// Cuarzo usa una imagen (icons/icon-quartz-preview.png): está en la app de Android, en Windows y en la web, no en el
// archivo único que se abre desde el disco ni en el artefacto de Claude
function hasQuartz() { return !!window.__HUB_APP_ICON__ || /^(https?|tauri):$/.test(location.protocol) || location.hostname === "tauri.localhost"; }
function setIcon(id) {
  const v = id === "dark" || id === "clear" || (id === "quartz" && hasQuartz()) ? id : "light";
  document.documentElement.dataset.icon = v === "quartz" ? "clear" : v;
  try { localStorage.setItem(IKEY, v); } catch (e) { }
  applyFavicon(v);
  // app de Android: también el icono del escritorio (platform/native.js); devuelve una promesa o nada
  return window.__HUB_APP_ICON__ ? window.__HUB_APP_ICON__(v) : null;
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => applyFavicon(getIcon() === "quartz" && !hasQuartz() ? "clear" : getIcon()), { once: true });
else applyFavicon(getIcon() === "quartz" && !hasQuartz() ? "clear" : getIcon());
let focus = null;
function renderTop() {
  const top = $("#top"); if (!top || !S) return; top.innerHTML = "";
  const L = levelOf(S.xp), a = xpForLevel(L), b = xpForLevel(L + 1);
  top.append(h("a", { href: "#inicio", class: "mbrand", title: "Estudiapp · Inicio", "aria-label": "Estudiapp" }, h("span", { class: "logo" })));
  top.append(h("div", { class: "lvl" }, h("div", { class: "badge", title: "Nivel" }, String(L)),
    h("div", { class: "meta" }, h("div", { class: "spread" }, h("b", null, titleOf(L) + " · nivel " + L), h("span", null, (S.xp - a) + " / " + (b - a) + " XP")), h("div", { class: "bar" }, h("i", { style: { width: (100 * (S.xp - a) / (b - a)) + "%" } })))));
  const st = streakInfo();
  top.append(h("span", { class: "chip fire", title: st.today ? "Racha activa hoy" : "Gana 20 XP hoy para mantener la racha" }, icon("flame", st.today ? "" : "opacity:.45"), st.cur + (st.cur === 1 ? " día" : " días")));
  const d = dayRec(); const g = S.settings.goal;
  const gr = ring(100 * d.xp / g, d.xp >= g ? "var(--green)" : "var(--gold2)", 34, 4, ""); gr.classList.add("ringmini");
  top.append(h("span", { class: "chip", title: "Objetivo diario de XP" }, gr, Math.round(d.xp) + "/" + g));
  const fbtn = h("button", { class: "chip", style: { cursor: "pointer" }, onclick: () => toggleFocus(top) }, icon("clock"), h("span", { class: "fclock" }, "Foco"));
  fbtn.id = "focusbtn"; top.append(fbtn); if (focus) setChipClock(fbtn, fmtClock(focus.end - Date.now()));
  const cl = { cloud: "Guardado en tu cuenta", local: "Guardado en este navegador", error: "Sin conexión: guardado local" }[CAP.cloud];
  if (typeof lsFail !== "undefined" && lsFail) top.append(h("span", { class: "chip", title: "Tu progreso no se está guardando en este dispositivo", style: { color: "var(--red)", cursor: "pointer" }, onclick: () => { if (typeof showSaveFail === "function") showSaveFail(); } }, icon("alert"), "Sin guardar"));
  top.append(h("span", { class: "chip sync hidem", title: cl }, icon("cloud", CAP.cloud === "cloud" ? "color:var(--green)" : "opacity:.6"), CAP.cloud === "cloud" ? "Sincronizado" : "Local"));
  const dark = isDarkNow();
  top.append(h("button", { class: "chip themebtn", style: { cursor: "pointer", padding: "6px 9px" }, title: dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro", "aria-label": dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro", onclick: () => { setTheme(dark ? "light" : "dark"); if (route().page === "ajustes") render(); } }, icon(dark ? "sun" : "moon")));
}
// el tiempo del chip de Foco: cifras de ancho fijo y un ancho mínimo que no encoge mientras dura la cuenta atrás
// (de 10:00 a 9:59 el chip ya no se mueve ni empuja a los de al lado)
function setChipClock(b, txt) {
  const s = b && b.lastChild; if (!s) return;
  if (s.textContent !== txt) s.textContent = txt;
  const n = Math.max(+(s.dataset.n || 0), [...txt].length); s.dataset.n = n; s.style.minWidth = (n - .4) + "ch";
}
const fmtClock = ms => { ms = Math.max(0, ms); const m = Math.floor(ms / 60e3), s = Math.floor(ms / 1e3) % 60; return m + ":" + String(s).padStart(2, "0"); };
function toggleFocus(top) {
  const old = $(".focuspop"); if (old) { old.remove(); return; }
  const p = h("div", { class: "focuspop glass stack" });
  if (focus) {
    p.append(h("b", null, "Sesión de foco en marcha"), h("div", { class: "big", style: { fontSize: "44px" } }, fmtClock(focus.end - Date.now())), h("p", { class: "small muted" }, "Al terminar: +" + focus.xp + " XP y los minutos cuentan en tus estadísticas."),
      h("button", { class: "btn", onclick: () => { focus = null; try { localStorage.removeItem("hub-focus"); } catch (e) { } p.remove(); renderTop(); } }, "Cancelar"));
  } else {
    p.append(h("b", null, "Modo foco"), h("p", { class: "small muted" }, "Elige una duración, cierra distracciones y estudia. Ganas XP al terminar."),
      h("div", { class: "row" }, [[25, 60], [50, 140], [90, 280]].map(([min, xp]) => h("button", { class: "btn sm", onclick: () => { focus = { end: Date.now() + min * 60e3, min, xp }; try { localStorage.setItem("hub-focus", JSON.stringify(focus)); } catch (e) { } p.remove(); renderTop(); } }, min + " min"))));
  }
  top.append(p);
}
setInterval(() => {
  if (!focus || !S) return;
  const b = $("#focusbtn"); if (b) setChipClock(b, fmtClock(focus.end - Date.now()));
  if (Date.now() >= focus.end) {
    const f = focus; focus = null; try { localStorage.removeItem("hub-focus"); } catch (e) { }
    S.focusSessions++; dayRec().min += f.min; questEvent("focus"); addXP(f.xp, "Sesión de foco de " + f.min + " min completada"); confetti();
  }
}, 1000);

/* ---------- router ---------- */
let view = { tab: {} };
const ROUTES = {};
function route() { const hs = location.hash.replace("#", "") || "inicio"; return { page: hs }; }
function render() {
  const R = route(); const v = $("#view"); v.innerHTML = "";
  const csid = R.page.startsWith("chuleta-") ? R.page.slice(8) : R.page;
  const col = SIDS.includes(csid) ? SUBJ_META[csid].color : null;
  const au = $("#aurora"); au.style.setProperty("--a1", col || "var(--sys)"); au.style.setProperty("--a2", col ? "color-mix(in srgb," + col + " 60%, var(--edya))" : "var(--edya)");
  ensureQuests();
  if (R.page === "inicio") renderHome(v);
  else if (R.page === "asignaturas") renderSubjects(v);
  else if (SIDS.includes(R.page)) renderSubject(v, R.page);
  else if (R.page === "repaso") renderReview(v);
  else if (R.page === "stats") renderStats(v);
  else if (R.page === "logros") renderAch(v);
  else if (R.page === "biblioteca") renderLib(v);
  else if (R.page === "ajustes") renderSettings(v);
  else if (R.page === "mas") renderMore(v);
  else if (R.page === "plan") renderPlan(v);
  else if (R.page === "errores") renderErrors(v);
  else if (R.page.startsWith("chuleta-") && SIDS.includes(R.page.slice(8))) renderCheat(v, R.page.slice(8));
  else if (ROUTES[R.page]) ROUTES[R.page](v);
  else renderHome(v);
  chromeQ = false; renderSide(); renderTop();
}
function go(page, tab, extra) { if (tab) view.tab[page] = tab; if (extra) Object.assign(view, extra); if (location.hash === "#" + page) render(); else location.hash = page; window.scrollTo({ top: 0 }); }

/* ---------- Inicio ---------- */
function greeting() { const hr = new Date().getHours(); return hr < 7 ? "Buenas noches" : hr < 14 ? "Buenos días" : hr < 21 ? "Buenas tardes" : "Buenas noches"; }
/* ---------- añadir asignaturas (importar banco .json) ---------- */
function importBankButton(label) {
  const inp = h("input", { type: "file", accept: ".json,application/json", hidden: true, "aria-label": "Archivo de asignatura" });
  inp.addEventListener("change", async () => {
    const f = inp.files && inp.files[0]; inp.value = ""; if (!f) return;
    if (f.size > 8e6) { toast("El archivo es demasiado grande (máximo 8 MB)."); return; }
    try {
      let raw; try { raw = JSON.parse(await f.text()); } catch (e) { throw "El archivo no es un JSON válido."; }
      const b = await importBank(raw);
      persist(["core"]); toast("Asignatura añadida: " + esc(b.nombre)); go(b.id);
    } catch (e) { toast(typeof e === "string" ? esc(e) : "No se pudo guardar la asignatura en este navegador."); }
  });
  return h("span", null, inp, h("button", { class: "btn", onclick: () => inp.click() }, icon("plus"), label || "Importar asignatura (.json)"));
}
/* ---------- exportar una asignatura (.json que acepta «Importar asignatura») ---------- */
async function saveJSONFile(name, text) {
  const blob = new Blob([text], { type: "application/json" });
  if (typeof window.__HUB_SAVE_FILE__ === "function") return window.__HUB_SAVE_FILE__(name, blob, "Guardar asignatura"); // Android (platform/native.js)
  if (window.showSaveFilePicker) {
    try {
      const fh = await showSaveFilePicker({ suggestedName: name, types: [{ description: "Asignatura de Estudiapp", accept: { "application/json": [".json"] } }] });
      const w = await fh.createWritable(); await w.write(blob); await w.close(); return true;
    } catch (e) { if (e && e.name === "AbortError") return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name, style: { display: "none" } }); document.body.append(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  return true;
}
function bankForExport(sid) {
  const d = SUBJ[sid]; if (!d) return null;
  const { shared, demo, ...b } = d;
  b.id = sid;
  b.meta = Object.assign({}, SUBJ_META[sid] || {}, b.meta || {});
  delete b.meta.file; delete b.meta.imported;
  const ex = S && S.settings && S.settings.exams && S.settings.exams[sid];
  if (ex && /^\d{4}-\d{2}-\d{2}$/.test(ex)) b.examen = ex;
  return b;
}
async function exportBank(sid) {
  const b = bankForExport(sid); if (!b) return;
  const name = String(b.nombre || sid).replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 80) || sid;
  try { if (await saveJSONFile(name + ".json", JSON.stringify(b))) toast("Asignatura exportada"); }
  catch (e) { toast("No se pudo exportar la asignatura."); }
}
function addSubjectCard(first) {
  return h("section", { class: "glass card stack" },
    h("h3", null, first ? "Crea tu primera asignatura" : "Añadir asignatura"),
    h("p", { class: "small muted" }, "Sube tus apuntes (PDF, diapositivas o Word) y Estudiapp prepara los temas, el test, las flashcards, las preguntas de desarrollo y los ejercicios. También puedes importar el banco (.json) que te pase un compañero. Se guarda en este dispositivo."),
    h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => go("nueva") }, icon("spark"), "Crear desde mis apuntes"), importBankButton("Importar banco (.json)")));
}
/* con asignaturas ya creadas: botón junto al título y una tarjeta «+» al final de la lista, para añadir la siguiente */
const newSubjectButton = () => h("button", { class: "btn pri", onclick: () => go("nueva") }, icon("plus"), "Nueva asignatura");
function addSubjectTile() {
  return h("section", { class: "card subj-add" },
    h("button", { type: "button", class: "subj-add-go", onclick: () => go("nueva") },
      h("span", { class: "subj-add-ic" }, icon("plus")), h("b", null, "Añadir asignatura"),
      h("span", { class: "small muted" }, "Sube sus apuntes (PDF, diapositivas o Word) y se preparan los temas y las preguntas.")),
    importBankButton("Importar banco (.json)"));
}
function renderEmptyHome(v) {
  v.append(h("section", { class: "glass card stack" },
    h("span", { class: "muted" }, greeting() + (userName() ? ", " + userName() : "")),
    h("h1", null, "Prepárate para tus exámenes."),
    h("p", { class: "muted" }, "Añade una asignatura con su fecha de examen y Estudiapp te prepara tests, flashcards, ejercicios, simulacros y un plan diario hasta el examen.")));
  v.append(addSubjectCard(true));
}
function renderHome(v) {
  if (!SIDS.length) return renderEmptyHome(v);
  const next = SIDS.map(s => ({ s, d: daysUntil(examDate(s)) })).filter(x => x.d != null && x.d >= 0).sort((a, b) => a.d - b.d);
  const recs = recommendations(4);
  const d = dayRec();
  const plan = todayPlan();
  const block = plan.blocks.find((b, i) => SUBJ[b.sid] && !plan.done.includes(i));
  const fallback = !block && !plan.blocks.length && !(S.plan.off || {})[todayKey()] ? recs[0] : null;
  const topic = block?.tema ? temaOf(block.sid, block.tema) : fallback?.t;
  const sid = block?.sid || fallback?.sid;
  const mastery = topic ? temaMastery(sid, topic.id) : null;
  const action = block?.act || fallback?.action;
  const diagnostic = action === "test" && mastery && !mastery.touched;
  const label = diagnostic ? "Test diagnóstico" : PLAN_ACT[action] || ({ written: "Respuestas escritas" })[action];
  const minutes = action === "test" ? diagnostic ? "5 min aprox." : "10 min aprox." :
    action === "sim" ? "Reserva el tiempo de tu examen" : action === "ej" || action === "written" ? "20 min aprox." : "10 min aprox.";
  const dl = sid ? daysUntil(examDate(sid)) : null;
  const reason = mastery && !mastery.touched ? "Sin evaluar" : mastery ? mastery.m + "% de dominio" : "";
  const context = [reason, dl === 0 ? "Examen hoy" : dl != null && dl > 0 ? "Examen en " + dl + (dl === 1 ? " día" : " días") : "", topic ? "Peso del tema " + (topic.peso || 2) + "/3" : ""].filter(Boolean).join(" · ");
  const missingDate = SIDS.some(s => !examDate(s));
  const left = h("section", { class: "glass card stack" },
    h("h1", null, "Sesión de hoy"),
    sid ? h("h2", null, label + " · " + (topic ? topic.titulo : SUBJ[sid].nombre)) : null,
    sid ? h("p", { class: "muted" }, [SUBJ[sid].corto, context, minutes].filter(Boolean).join(" · ")) : null,
    !sid ? h("p", { class: "muted" }, plan.blocks.length ? "Has completado el plan de hoy." : "Nada planificado para hoy.") : null,
    !next.length && missingDate ? h("a", { href: "#ajustes" }, "Añade la fecha de tu próximo examen") : null,
    h("div", { class: "row" },
      sid ? h("button", { class: "btn pri", onclick: () => block ? startBlock(block) : startRec(fallback) }, icon("play"), "Empezar") : null,
      h("a", { class: "btn", href: "#asignaturas" }, "Elegir otra actividad"),
      dueCount() ? h("a", { class: "btn", href: "#repaso" }, "Repaso del día (" + dueCount() + ")") : null),
    deadlinesOf().map(x => h("p", { class: "small muted" }, SUBJ[x.sid].corto + " · " + x.t + " · " + fmtDate(x.date) + (x.hora ? ", " + x.hora : ""))));
  const qs = S.quests.list.map(q => { const def = QUEST_POOL.find(x => x.id === q.id); return h("div", { class: "stack", style: { gap: "6px" } }, h("div", { class: "spread" }, h("span", { class: "small", style: { fontWeight: 600 } }, def.txt), q.done ? h("span", { class: "pill ok" }, icon("check", "width:14px;height:14px"), "+60") : h("span", { class: "tiny muted" }, q.p + "/" + def.goal)), h("div", { class: "mbar", style: { "--c": q.done ? "var(--green)" : "var(--gold2)" } }, h("i", { style: { width: (100 * q.p / def.goal) + "%" } }))); });
  const right = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h3", null, "Misiones de hoy"), h("span", { class: "tiny muted" }, "Se renuevan a medianoche")), ...qs,
    h("div", { class: "g3", style: { marginTop: "4px" } }, kpi(Math.round(d.xp), "XP hoy"), kpi(d.q ? Math.round(100 * d.ok / d.q) + "%" : "—", "acierto hoy"), kpi(Math.round(d.min), "min hoy")));
  v.append(left);
  v.append(h("div", { class: "spread subj-head" }, h("div", { class: "stack", style: { gap: "2px" } }, h("h2", null, "Tus asignaturas"), h("span", { class: "small muted" }, "Ordenadas por fecha de examen")), newSubjectButton()));
  const g = h("div", { class: "grid" });
  SIDS.slice().sort((a, b) => (daysUntil(examDate(a)) ?? 999) - (daysUntil(examDate(b)) ?? 999)).forEach(sid => g.append(subjCard(sid)));
  g.append(addSubjectTile());
  v.append(g, todayPlanCard(), right);

  const recBox = h("section", { class: "glass card stack" }, h("h3", null, "Otras actividades recomendadas"), h("p", { class: "small muted" }, "Cruza lo que menos dominas, lo que más pesa en el examen y lo que antes llega."));
  recs.forEach(r => recBox.append(h("div", { class: "spread inset", style: { padding: "12px 14px", "--c": SUBJ_META[r.sid].color } },
    h("div", { class: "row", style: { gap: "12px", flex: "1" } }, r.touched ? ring(r.m, SUBJ_META[r.sid].color, 44, 5) : h("span", { class: "tiny muted" }, "— Sin evaluar"), h("div", null, h("b", null, r.t.titulo), h("div", { class: "tiny muted" }, SUBJ[r.sid].corto + (r.dl == null ? " · Sin fecha" : r.dl === 0 ? " · Examen hoy" : " · examen en " + r.dl + (r.dl === 1 ? " día" : " días")) + " · peso " + "●".repeat(r.t.peso || 2)))),
    h("button", { class: "btn sm", onclick: () => startRec(r) }, r.action === "test" && !r.touched ? "Test diagnóstico" : { test: "Test del tema", ej: "Ejercicio", flash: "Flashcards", written: "Respuestas escritas", leer: "Leer tema" }[r.action], icon("arrow")))));
  const week = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h3", null, "Últimas 15 semanas"), h("a", { href: "#stats", class: "small" }, "Ver estadísticas")), heatmap(15), h("div", { class: "g3" }, kpi(S.totalAnswered, "preguntas"), kpi(S.totalAnswered ? Math.round(100 * S.totalCorrect / S.totalAnswered) + "%" : "—", "acierto global"), kpi(Object.values(S.ex).filter(r => r.solved).length, "ejercicios")));
  v.append(h("div", { class: "g2" }, recBox, week));
}
function startRec(r) {
  if (r.action === "test") go(r.sid, "test", { pendingTest: { sid: r.sid, tema: r.t.id, n: r.touched ? 10 : 5 } });
  else if (r.action === "flash") go(r.sid, "flash", { flashTema: r.t.id });
  else if (r.action === "ej") go(r.sid, "ej", { exFilter: { tema: r.t.id } });
  else if (r.action === "written") go(r.sid, "escritas");
  else startBlock({ sid: r.sid, tema: r.t.id, act: "leer" });
}
const kpi = (val, lab) => h("div", { class: "kpi" }, h("b", null, String(val)), h("span", null, lab));
function subjCard(sid) {
  const d = SUBJ[sid], m = subjMastery(sid), dl = daysUntil(examDate(sid)), acc = subjAccuracy(sid);
  const touched = d.temas.some(t => temaMastery(sid, t.id).touched); const st = statusOf(m, touched);
  return h("a", { class: "glass card subj", href: "#" + sid, style: { "--c": SUBJ_META[sid].color } },
    h("div", { class: "spread", style: { alignItems: "flex-start" } }, h("div", { class: "stack", style: { gap: "4px" } }, h("span", { class: "tag" }, d.corto), h("h3", null, d.nombre), h("span", { class: "statuslab", style: { color: st.col } }, st.lab)), ring(m, SUBJ_META[sid].color, 76, 8, touched ? null : "—")),
    h("div", { class: "row small" }, h("span", { class: "pill" + (dl != null && dl <= 7 ? " bad" : dl != null && dl <= 21 ? " warn" : "") }, icon("clock", "width:14px;height:14px"), dl == null ? "Sin fecha" : dl < 0 ? "Examen pasado" : dl === 0 ? "¡Hoy!" : dl + " días"), h("span", { class: "muted tiny" }, fmtDate(examDate(sid))), deadlinesOf(sid).slice(0, 1).map(x => h("span", { class: "pill " + (x.dl <= 7 ? "bad" : "warn"), title: x.t }, icon("flag", "width:14px;height:14px"), "Entrega " + (x.dl === 0 ? "hoy" : "en " + x.dl + " d"))), h("span", { class: "muted tiny", style: { marginLeft: "auto" } }, acc.a ? Math.round(acc.p * 100) + "% acierto" : d.test.length + " preguntas")),
    h("div", { class: "mbar" }, h("i", { style: { width: m + "%" } })));
}
function renderSubjects(v) {
  if (!SIDS.length) { v.append(h("h1", null, "Asignaturas"), addSubjectCard(true)); return; }
  v.append(h("div", { class: "spread subj-head" }, h("h1", null, "Asignaturas"), newSubjectButton()));
  const g = h("div", { class: "grid" }); SIDS.forEach(s => g.append(subjCard(s))); g.append(addSubjectTile()); v.append(g);
}
const moreItems = () => [["asignaturas", "Asignaturas", "book"], ...NAV].filter(n => !MOBILE.some(m => m[0] === n[0]));
function renderMore(v) { v.append(h("div", { class: "spread" }, h("h1", null, "Más"), h("button", { class: "btn ghost sm", onclick: barModal }, icon("pen"), "Personalizar barra"))); const g = h("div", { class: "grid" }); moreItems().forEach(([id, lab, ic]) => g.append(h("a", { class: "glass card row", href: "#" + id, style: { textDecoration: "none", color: "inherit" } }, icon(ic, "width:26px;height:26px"), h("h3", null, lab)))); v.append(g); }

function heatmap(weeks) {
  const box = h("div", { class: "heat" }); const d = new Date(); d.setHours(0, 0, 0, 0);
  const start = new Date(d); start.setDate(start.getDate() - (weeks * 7 - 1) - ((d.getDay() + 6) % 7 - 6 + 7) % 7);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  for (let t = new Date(start); t <= d; t.setDate(t.getDate() + 1)) {
    const k = todayKey(t); const x = (S.days[k] || {}).xp || 0;
    const l = x === 0 ? 0 : x < 50 ? 1 : x < 150 ? 2 : x < 300 ? 3 : 4;
    box.append(h("i", { "data-l": l, title: dateFmt(t) + ": " + Math.round(x) + " XP" }));
  }
  box.style.setProperty("--cols", Math.ceil(box.children.length / 7));
  // si no caben todas las semanas ni con las casillas al mínimo (9 px), se ocultan las más antiguas enteras
  if (window.ResizeObserver) new ResizeObserver(() => {
    const cells = [...box.children], cols = Math.ceil(cells.length / 7), fit = Math.max(1, Math.floor((box.clientWidth + 4) / 13));
    const hide = Math.max(0, cols - fit) * 7; cells.forEach((c, i) => { c.hidden = i < hide; });
  }).observe(box);
  return box;
}

/* ---------- Estadísticas ---------- */
function renderStats(v) {
  v.append(h("h1", null, "Estadísticas"));
  const mins = Object.values(S.days).reduce((a, d) => a + (d.min || 0), 0);
  const solved = Object.values(S.ex).filter(r => r.solved).length; const totalEx = SIDS.reduce((a, s) => a + SUBJ[s].ejercicios.length, 0);
  v.append(h("div", { class: "glass card" }, h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" } },
    kpi(S.xp.toLocaleString("es-ES"), "XP total"), kpi(S.totalAnswered, "preguntas respondidas"), kpi(S.totalAnswered ? Math.round(100 * S.totalCorrect / S.totalAnswered) + "%" : "—", "acierto global"),
    kpi(solved + "/" + totalEx, "ejercicios resueltos"), kpi(Math.round(mins / 60 * 10) / 10 + " h", "tiempo de estudio"), kpi(S.bestStreak + " d", "mejor racha"), kpi(S.bestCombo, "mejor combo"), kpi(S.flashReviews, "repasos de flashcards"))));
  // Últimos 7 días (hoy a la derecha), cada uno contra tu media de ese día de la semana.
  // La media sale de las 8 semanas anteriores, sin contar las que son de antes de tu primer día con XP.
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const xpOf = t => (S.days[todayKey(t)] || {}).xp || 0;
  const firstK = Object.keys(S.days).filter(k => (S.days[k].xp || 0) > 0).sort()[0];
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const t = new Date(d); t.setDate(d.getDate() - i);
    const past = []; for (let w = 1; w <= 8; w++) { const u = new Date(t); u.setDate(t.getDate() - 7 * w); if (firstK && todayKey(u) >= firstK) past.push(xpOf(u)); }
    week.push({ t, x: xpOf(t), avg: past.length ? past.reduce((a, b) => a + b, 0) / past.length : null, today: i === 0 });
  }
  const mx = Math.max(50, ...week.map(w => Math.max(w.x, w.avg || 0))) * 1.08;
  const bars = h("div", { class: "vbars wk" });
  const labs = h("div", { class: "wk-labs tiny muted" });
  week.forEach(w => {
    const tip = dateFmt(w.t, { weekday: "long", day: "numeric", month: "numeric" }) + ": " + Math.round(w.x) + " XP" + (w.avg != null ? " · media " + Math.round(w.avg) + " XP" : "");
    bars.append(h("div", { class: (w.today ? "today " : "") + (w.avg != null && w.x >= w.avg && w.x > 0 ? "up" : ""), title: tip },
      h("i", { style: { height: (100 * w.x / mx) + "%" } }),
      w.avg != null && w.avg > 0 ? h("span", { class: "wk-avg", style: { bottom: (100 * w.avg / mx) + "%" } }) : null));
    labs.append(h("span", { class: w.today ? "on" : "" }, w.today ? "Hoy" : dateFmt(w.t, { weekday: "short" }).replace(".", "")));
  });
  const tot = week.reduce((a, w) => a + w.x, 0), totAvg = week.every(w => w.avg != null) ? week.reduce((a, w) => a + w.avg, 0) : null;
  const diff = totAvg ? Math.round(100 * (tot - totAvg) / totAvg) : null, pct = Math.abs(diff);
  v.append(h("div", { class: "g2" },
    h("section", { class: "glass card stack" },
      h("div", { class: "spread" }, h("h3", null, "Últimos 7 días"), h("span", { class: "tiny muted" }, Math.round(tot) + " XP" + (diff != null && totAvg >= 1 ? " · " + (diff >= 0 ? pct + "% por encima de tu media" : pct + "% por debajo de tu media") : ""))),
      bars, labs,
      h("p", { class: "tiny muted row", style: { gap: "8px" } }, h("span", { class: "wk-key" }), "Tu media de ese día de la semana (últimas 8 semanas)")),
    h("section", { class: "glass card stack" }, h("h3", null, "Constancia"), heatmap(20), h("p", { class: "small muted" }, "Cada casilla es un día; cuanto más verde, más XP. La racha se mantiene con 20 XP al día."))));
  // por asignatura
  const tb = h("table", { class: "t stack-t" }, h("thead", null, h("tr", null, h("th", null, "Asignatura"), h("th", null, "Dominio"), h("th", { class: "n hidem" }, "Acierto"), h("th", { class: "n hidem" }, "Cobertura"), h("th", { class: "n" }, "Examen"), h("th", { class: "n" }, "Previsión"))));
  const body = h("tbody");
  SIDS.forEach(sid => {
    const m = subjMastery(sid), acc = subjAccuracy(sid); const tot = testsOf(sid).filter(x => !x.gen).length; const seen = testsOf(sid).filter(x => !x.gen && S.tests[x.key]).length; const dl = daysUntil(examDate(sid));
    body.append(h("tr", null, h("td", null, h("a", { href: "#" + sid, style: { color: SUBJ_META[sid].color, fontWeight: 700, textDecoration: "none" } }, SUBJ[sid].corto)),
      h("td", null, h("div", { class: "row", style: { gap: "8px", flexWrap: "nowrap" } }, h("div", { class: "mbar", style: { width: "90px", "--c": SUBJ_META[sid].color } }, h("i", { style: { width: m + "%" } })), m + "%")),
      h("td", { class: "n hidem" }, acc.a ? Math.round(acc.p * 100) + "%" : "—"), h("td", { class: "n hidem" }, Math.round(100 * seen / Math.max(1, tot)) + "%"), h("td", { class: "n" }, dl == null ? "—" : dl < 0 ? "pasado" : dl + " d"),
      h("td", { class: "n" }, m ? (m / 10).toFixed(1) : "—")));
  });
  tb.append(body);
  v.append(h("section", { class: "glass card stack" }, h("h3", null, "Por asignatura"), h("div", { class: "scroll" }, tb), h("p", { class: "tiny muted" }, "Previsión: estimación orientativa de nota (dominio ÷ 10). Cobertura: preguntas del banco que ya has respondido al menos una vez.")));
  // necesita trabajo vs pulido
  const all = []; SIDS.forEach(sid => SUBJ[sid].temas.forEach(t => { const r = temaMastery(sid, t.id); all.push({ sid, t, ...r }); }));
  const weak = all.filter(x => x.m < 70).sort((a, b) => (a.m - b.m) || ((b.t.peso || 2) - (a.t.peso || 2))).slice(0, 12);
  const strong = all.filter(x => x.m >= 70).sort((a, b) => b.m - a.m).slice(0, 12);
  const list = (arr, empty) => arr.length ? arr.map(x => { const st = statusOf(x.m, x.touched); return h("a", { href: "#" + x.sid, onclick: () => { view.tab[x.sid] = "temas"; view.openTema = x.sid + ":" + x.t.id; }, class: "spread inset", style: { padding: "10px 12px", textDecoration: "none", color: "inherit" } }, h("div", null, h("b", { class: "small" }, x.t.titulo), h("div", { class: "tiny", style: { color: SUBJ_META[x.sid].color } }, SUBJ[x.sid].corto + " · " + st.lab)), h("b", { style: { color: st.col } }, x.m + "%")); }) : [h("p", { class: "small muted" }, empty)];
  v.append(h("div", { class: "g2" }, h("section", { class: "glass card stack" }, h("h3", null, "Necesita trabajo"), ...list(weak, "Nada por debajo del 70 %. Brutal.")), h("section", { class: "glass card stack" }, h("h3", null, "Ya pulido (≥ 70 %)"), ...list(strong, "Todavía ningún tema. Empieza por las prioridades del inicio."))));
  // por dificultad
  const dif = [1, 2, 3].map(dv => { let a = 0, c = 0; for (const k in S.tests) { const q = getTest(k); if (q && (q.dif || 2) === dv) { a += S.tests[k].a; c += S.tests[k].c; } } return [dv, a, c]; });
  v.append(h("section", { class: "glass card stack" }, h("h3", null, "Acierto por dificultad"), ...dif.map(([dv, a, c]) => h("div", { class: "row" }, h("span", { style: { width: "90px" }, class: "small" }, ["Fácil", "Media", "Difícil"][dv - 1]), h("div", { class: "mbar", style: { flex: 1, "--c": ["var(--green)", "var(--amber)", "var(--red)"][dv - 1] } }, h("i", { style: { width: (a ? 100 * c / a : 0) + "%" } })), h("span", { class: "small n", style: { width: "110px", textAlign: "right" } }, a ? Math.round(100 * c / a) + "% de " + a : "sin datos")))));
  if (S.sims.length) v.append(h("section", { class: "glass card stack" }, h("h3", null, "Simulacros"), ...S.sims.filter(s => s && SUBJ[s.sid]).slice(-10).reverse().map(s => h("div", { class: "spread inset", style: { padding: "10px 12px" } }, h("span", null, h("b", { style: { color: SUBJ_META[s.sid].color } }, SUBJ[s.sid].corto), " · " + new Date(s.at).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })), h("b", { style: { color: typeof s.nota !== "number" || !isFinite(s.nota) ? "var(--muted)" : s.nota >= 5 ? "var(--green)" : "var(--red)" } }, simNota(s))))));
}

/* ---------- Logros ---------- */
function renderAch(v) {
  const got = ACH.filter(a => S.ach[a.id]).length;
  v.append(h("div", { class: "spread" }, h("h1", null, "Logros"), h("span", { class: "pill gold" }, got + " / " + ACH.length)));
  const g = h("div", { class: "grid" });
  ACH.slice().sort((a, b) => (!!S.ach[b.id]) - (!!S.ach[a.id])).forEach(a => g.append(h("div", { class: "glass ach" + (S.ach[a.id] ? " got" : "") }, h("div", { class: "ic" }, icon(a.ic)), h("div", null, h("b", null, a.t), h("div", { class: "small muted" }, a.d), S.ach[a.id] ? h("div", { class: "tiny muted" }, new Date(S.ach[a.id]).toLocaleDateString("es-ES")) : null))));
  v.append(g);
  const L = levelOf(S.xp);
  v.append(h("section", { class: "glass card stack" }, h("h3", null, "Rangos"), h("div", { class: "row" }, TITLES.map(([lv, t]) => h("span", { class: "pill" + (L >= lv ? " gold" : "") }, "Nv " + lv + " · " + t)))));
}

/* ---------- Biblioteca ---------- */
// Importar enlaces (.json): una lista [{ sid, sec, name, fn, u }] con los archivos de cada asignatura (p. ej. los PDFs
// del campus virtual). Se guarda en S.settings.library, así viaja con el progreso a la nube; se reemplazan los que ya tuvieran el mismo enlace.
function importLibButton() {
  const f = h("input", { type: "file", accept: ".json,application/json", style: { display: "none" } });
  f.addEventListener("change", async () => {
    const file = f.files && f.files[0]; f.value = ""; if (!file) return;
    let d; try { d = JSON.parse(await file.text()); } catch (e) { d = null; }
    const str = (x, n) => typeof x === "string" ? x.slice(0, n) : "";
    const items = (Array.isArray(d) ? d : []).map(x => x && typeof x === "object" ? { sid: str(x.sid, 40), sec: str(x.sec, 120), name: str(x.name, 200), fn: str(x.fn || x.name, 200), u: str(x.u, 1000) } : null)
      .filter(x => x && x.fn && /^https:\/\//.test(x.u)).slice(0, 3000);
    if (!items.length) { toast(Array.isArray(d) ? "Ese archivo no tiene enlaces válidos" : (d && (d.temas || d.test)) ? "Eso es una asignatura: impórtala desde Asignaturas → «Importar banco (.json)»." : "Ese archivo no es una lista de enlaces", 4200); return; }
    const urls = new Set(items.map(x => x.u));
    S.settings.library = userLib().filter(x => !urls.has(x.u)).concat(items).slice(-3000);
    persist(); mergeLib(); render(); toast(items.length + " enlaces importados");
  });
  return h("button", { class: "btn", onclick: () => f.click() }, icon("plus"), "Importar enlaces (.json)", f);
}
function renderLib(v) {
  v.append(h("h1", null, "Biblioteca"));
  if (!_libP) {
    v.append(h("p", { class: "muted" }, "Cargando biblioteca…"));
    ensureLib().then(() => { if (route().page === "biblioteca") render(); });
    return;
  }
  mergeLib();
  const mine = userLib().length;
  v.append(h("div", { class: "row" }, importLibButton(),
    mine ? h("button", { class: "btn ghost", onclick: e => { const b = e.currentTarget; if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "¿Quitar los " + mine + " enlaces importados?"; return; } S.settings.library = []; persist(); mergeLib(); render(); toast("Enlaces quitados"); } }, "Quitar los importados") : null));
  v.append(h("p", { class: "muted" }, LIB.length ? (WS.profile.libraryNote ? WS.profile.libraryNote.replace("{n}", LIB.length) : "Los archivos originales de tus asignaturas (" + LIB.length + "). El enlace abre cada uno en su sitio.") : "Aquí aparecerán los archivos originales de tus asignaturas cuando los añadas."));
  const q = h("input", { type: "search", placeholder: "Buscar por nombre o sección…", "aria-label": "Buscar en la biblioteca", style: { width: "100%" } });
  const sel = h("select", { "aria-label": "Asignatura" }, h("option", { value: "" }, "Todas"), SIDS.map(s => h("option", { value: s }, SUBJ[s].corto)), LIB.some(f => !SUBJ[f.sid]) ? h("option", { value: "~" }, "Otras") : null);
  const list = h("div", { class: "stack" });
  const draw = () => {
    list.innerHTML = ""; const term = q.value.toLowerCase().trim();
    const items = LIB.filter(f => (!sel.value || f.sid === sel.value || (sel.value === "~" && !SUBJ[f.sid])) && (!term || (f.fn + " " + f.sec + " " + f.name).toLowerCase().includes(term)));
    const groups = {}; items.forEach(f => { const k = f.sid + "||" + f.sec; (groups[k] = groups[k] || []).push(f); });
    Object.keys(groups).sort().forEach(k => {
      const [sid, sec] = k.split("||");
      const det = h("details", { class: "glass card box", open: term ? true : null }, h("summary", null, h("span", null, h("span", { class: "tiny", style: { color: SUBJ_META[sid] ? SUBJ_META[sid].color : "var(--muted)", fontWeight: 700 } }, (SUBJ[sid] ? SUBJ[sid].corto : sid) + " "), sec || "General"), h("span", { class: "pill" }, String(groups[k].length))));
      const ul = h("div", { class: "stack", style: { gap: "6px", marginTop: "12px" } });
      groups[k].forEach(f => { const ext = (f.fn.split(".").pop() || "").toUpperCase().slice(0, 4); ul.append(h("div", { class: "spread inset", style: { padding: "8px 12px" } }, h("div", { class: "row", style: { gap: "10px", flexWrap: "nowrap" } }, h("span", { class: "pill", style: { minWidth: "48px", justifyContent: "center" } }, ext), h("span", { class: "small" }, f.fn)), /^https:\/\//.test(f.u) ? h("a", { class: "btn sm ghost", href: f.u, target: "_blank", rel: "noopener" }, "Abrir") : null)); });
      det.append(ul); list.append(det);
    });
    if (!items.length) list.append(h("div", { class: "glass card empty muted" }, "Nada coincide con la búsqueda."));
  };
  q.addEventListener("input", draw); sel.addEventListener("change", draw);
  v.append(h("div", { class: "row" }, h("div", { style: { flex: "1 1 260px" } }, q), sel), list); draw();
}

/* ---------- Ajustes ---------- */
function renderSettings(v) {
  v.append(h("h1", null, "Ajustes"));
  const ex = h("section", { class: "glass card stack" }, h("h3", null, "Fechas de examen y entregas"), h("p", { class: "small muted" }, "Mueven las cuentas atrás, las prioridades y el plan. Las de serie salen del material de cada asignatura (1ª convocatoria). Marca una entrega como hecha para que deje de avisarte."));
  // fila de fecha: icono con el color de la asignatura · título y detalle · selector de fecha (misma rejilla para todas)
  const dateRow = (col, ic, title, sub, inp, extra) => { const r = h("div", { class: "dl-row" }, h("span", { class: "dl-ic" }, ic), h("div", { class: "dl-txt" }, h("b", null, title), h("div", { class: "dl-sub" }, h("span", { class: "tiny muted" }, sub), extra || null)), h("div", { class: "dl-date" }, inp)); r.style.setProperty("--c", col); return r; };
  ex.append(h("div", { class: "dl-head" }, "Exámenes"));
  SIDS.forEach(sid => { const inp = h("input", { type: "date", value: examDate(sid), "aria-label": "Examen de " + SUBJ[sid].nombre }); inp.addEventListener("change", () => { S.settings.exams[sid] = inp.value; persist(["core"]); toast("Fecha guardada"); }); ex.append(dateRow(SUBJ_META[sid].color, h("span", { class: "dl-dot" }), SUBJ[sid].nombre, SUBJ[sid].corto + " · examen final", inp)); });
  const goal = h("select", { "aria-label": "Objetivo diario" }, [50, 100, 150, 250, 400, 600].map(n => h("option", { value: n, selected: S.settings.goal === n }, n + " XP")));
  goal.addEventListener("change", () => { S.settings.goal = +goal.value; persist(["core"]); renderTop(); });
  const strict = h("select", { "aria-label": "Exigencia de " + aiName() }, [["suave", "Suave"], ["normal", "Como el profesor"], ["estricto", "Estricto"]].map(([k, l]) => h("option", { value: k, selected: S.settings.strict === k }, l)));
  strict.addEventListener("change", () => { S.settings.strict = strict.value; persist(["core"]); });
  const hours = h("select", { "aria-label": "Horas de estudio al día" }, [2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h("option", { value: n, selected: (S.settings.hours || 5) === n }, n + " h")));
  hours.addEventListener("change", () => { S.settings.hours = +hours.value; delete S.plan.days[todayKey()]; persist(["core"]); toast("Plan recalculado"); });
  if (DEADLINES.length) ex.append(h("div", { class: "dl-head" }, "Entregas"));
  DEADLINES.forEach(dl => { const inp = h("input", { type: "date", value: deadlineDate(dl), "aria-label": dl.t }); inp.addEventListener("change", () => { S.settings.deadlines[dl.id] = inp.value; persist(["core"]); toast("Fecha guardada"); });
    const isDone = !!(S.settings.doneDl || {})[dl.id];
    const done = h("input", { type: "checkbox", checked: isDone, "aria-label": "Entregada" });
    const row = dateRow(SUBJ_META[dl.sid].color, icon("flag"), dl.t, SUBJ[dl.sid] ? SUBJ[dl.sid].corto + " · entrega" : "Entrega", inp, h("label", { class: "dl-done" }, done, h("span", null, "Entregada")));
    row.classList.toggle("done", isDone);
    done.addEventListener("change", () => { (S.settings.doneDl = S.settings.doneDl || {})[dl.id] = done.checked; row.classList.toggle("done", done.checked); persist(["core"]); });
    ex.append(row); });
  const curTheme = getTheme();
  const themeSeg = h("div", { class: "row", role: "radiogroup", "aria-label": "Tema", style: { gap: "6px", flexWrap: "wrap" } },
    [["auto", "Dispositivo", "monitor"], ["light", "Claro", "sun"], ["dark", "Oscuro", "moon"]].map(([k, l, ic]) => {
      const active = curTheme === k;
      return h("button", {
        type: "button",
        class: "btn sm" + (active ? "" : " ghost"),
        role: "radio",
        "aria-checked": active ? "true" : "false",
        style: active ? { background: "var(--blue)", color: "#fff", borderColor: "transparent" } : null,
        onclick: () => { setTheme(k); render(); }
      }, icon(ic, "width:14px;height:14px"), l);
    }));
  const curIcon = getIcon() === "quartz" && !hasQuartz() ? "clear" : getIcon();
  const iconPick = h("div", { class: "icon-pick", role: "radiogroup", "aria-label": "Icono de la app" },
    [["light", "Claro"], ["clear", "Cristal"], ["dark", "Oscuro"], ...(hasQuartz() ? [["quartz", "Cuarzo"]] : [])].map(([id, lab]) => {
      const btn = h("button", {
        type: "button",
        class: "icon-opt" + (curIcon === id ? " on" : ""),
        role: "radio",
        "aria-checked": curIcon === id ? "true" : "false",
        "aria-label": "Icono " + lab,
        title: lab,
        onclick: () => {
          const native = setIcon(id);
          iconPick.querySelectorAll(".icon-opt").forEach(b => {
            const on = b === btn;
            b.classList.toggle("on", on);
            b.setAttribute("aria-checked", on ? "true" : "false");
          });
          if (native) native.then(changed => toast(changed ? "Icono cambiado a " + lab + ". Lo verás en el escritorio al salir de la app" : "Icono cambiado a " + lab));
          else toast("Icono cambiado a " + lab);
        }
      }, h("span", { class: "icon-prev", "data-v": id }), h("span", { class: "tiny muted" }, lab));
      return btn;
    }));
  const pref = h("section", { class: "glass card stack" }, h("h3", null, "Estudio"), h("div", { class: "spread", "data-setting": "theme" }, h("span", null, "Tema"), themeSeg), h("div", { class: "stack", style: { gap: "10px" } }, h("span", null, "Icono de la app"), iconPick), h("div", { class: "spread" }, h("span", null, "Objetivo diario"), goal), h("div", { class: "spread" }, h("span", null, "Horas de estudio al día (plan)"), hours), h("div", { class: "spread" }, h("span", null, "Exigencia al corregir con " + aiName()), strict),
    h("p", { class: "small muted" }, CAP.sample ? "Corrección con " + aiName() + " disponible." : "Corrección con " + aiName() + " no disponible en esta vista: podrás comparar con la solución y autoevaluarte."));
  // dentro de Claude la nube es la cuenta de Claude; fuera (web, escritorio, Android) es la cuenta de Estudiapp (Supabase)
  const au = window.__HUB_AUTH__ && window.__HUB_AUTH__.state ? window.__HUB_AUTH__.state() : null;
  const cloudTxt = !au ? "Tu progreso se guarda en tu cuenta de Claude (privado, solo tú lo ves) y en este dispositivo."
    : au.signedIn ? "Tu progreso se guarda en tu cuenta de Estudiapp (privado, solo tú lo ves) y se sincroniza entre tus dispositivos."
    : "Sin cuenta, tu progreso solo lo puedes usar en este dispositivo (con conexión se guarda también una copia anónima en el servidor). Crea una cuenta para no perderlo y usarlo en el móvil, el ordenador y la web.";
  const st = h("p", { class: "small muted" }, { cloud: cloudTxt, local: au ? cloudTxt : "Tu progreso se guarda en este dispositivo.", error: "No se pudo conectar con la nube; se guarda en este dispositivo." }[CAP.cloud]);
  const ta = h("textarea", { rows: 4, placeholder: "Pega aquí una copia de progreso, o déjalo vacío y pulsa Importar para elegir un archivo…", "aria-label": "Importar progreso" });
  let confirmReset = false; const rb = h("button", { class: "btn", style: { color: "var(--red)" } }, "Borrar todo el progreso…");
  rb.addEventListener("click", () => { if (!confirmReset) { confirmReset = true; rb.textContent = "Pulsa otra vez para borrar XP, respuestas y logros"; return; } S = Object.assign(blank(), { epoch: Date.now() }); persist(); render(); toast("Progreso reiniciado"); });
  const data = h("section", { class: "glass card stack" }, h("h3", null, "Tus datos"), st,
    h("div", { class: "row" }, h("button", { class: "btn", onclick: async e => { try { await navigator.clipboard.writeText(JSON.stringify(S)); e.target.textContent = "Copiado"; } catch (er) { ta.value = JSON.stringify(S); ta.select(); e.target.textContent = "Cópialo del cuadro"; } } }, "Copiar copia de seguridad"),
      h("button", { class: "btn", onclick: () => importProgress(ta) }, "Importar")), ta, rb);
  const subs = h("section", { class: "glass card stack" }, h("h3", null, "Asignaturas"));
  if (!SIDS.length) subs.append(h("p", { class: "small muted" }, "Aún no tienes asignaturas."));
  SIDS.forEach(sid => {
    const row = h("div", { class: "spread", style: { flexWrap: "nowrap", gap: "10px" } }, h("span", { style: { flexGrow: 1, minWidth: 0 } }, h("span", { class: "dot", style: { display: "inline-block", width: "10px", height: "10px", marginRight: "8px", background: SUBJ_META[sid].color } }), h("span", { "data-no-i18n": "1" }, SUBJ[sid].nombre)));
    const exp = h("button", { class: "btn ghost sm", title: "Guardar un .json para importarla en otro dispositivo o pasársela a alguien", onclick: () => exportBank(sid) }, "Exportar");
    const acts = h("span", { class: "row", style: { gap: "6px", flexWrap: "nowrap", flexShrink: 0 } }, exp);
    row.append(acts);
    if (IMPORTED.has(sid)) {
      let sure = false; const del = h("button", { class: "btn sm", style: { color: "var(--red)" } }, "Quitar");
      del.addEventListener("click", async () => {
        if (!sure) { sure = true; del.textContent = "Pulsa otra vez para quitarla"; return; }
        try { await deleteImported(sid); persist(["core"]); render(); toast("Asignatura quitada. Tu progreso en ella se conserva por si la vuelves a importar."); } catch (e) { toast("No se pudo quitar."); }
      });
      acts.append(del);
    } else acts.append(h("span", { class: "tiny muted" }, "Incluida"));
    subs.append(row);
  });
  subs.append(h("div", { class: "row" }, importBankButton("Importar otra (.json)")));
  const menu = h("section", { class: "glass card stack" }, h("h3", null, "Menú"),
    h("p", { class: "small muted" }, "Ordena y oculta los menús de la barra lateral (o mantén pulsado uno de ellos), y elige los 4 accesos de la barra inferior del móvil."),
    h("div", { class: "row", style: { flexWrap: "wrap" } },
      h("button", { class: "btn sm hidem", onclick: () => { menuEdit(true); scrollTo({ top: 0, behavior: "smooth" }); } }, icon("pen"), "Editar menú lateral"),
      h("button", { class: "btn sm", onclick: barModal }, "Barra inferior"),
      h("button", { class: "btn ghost sm", onclick: () => { saveMenuPrefs({ tools: null, subj: null, hidden: [], bar: null }); render(); toast("Menú restablecido"); } }, "Restablecer orden")));
  v.append(h("div", { class: "g2" }, ex, h("div", { class: "stack" }, pref, menu, subs, data)));
}
function dueCount() {
  if (!S) return 0; let n = 0;
  SIDS.forEach(sid => { flashOf(sid).forEach(x => { const r = S.flash[x.key]; if (r && r.due <= Date.now() && !isFlagged(x.key)) n++; }); });
  for (const k in S.tests) if (!S.tests[k].lastOk && !isFlagged(k) && getTest(k)) n++;
  return n;
}

/* ---------- sin arrastre de enlaces (en todas partes) ni menú contextual en táctil (la selección la regula index.html) ---------- */
{
  const touchy = () => matchMedia("(hover:none),(pointer:coarse)").matches;
  const TEXT = "input,textarea,select,[contenteditable],.q,.statement,.exp,.hint,.codeblock,.cheatlist,.src,.grade,.msg,.lg-bubble,details.box>.stack";
  // arrastrar un enlace o una imagen de la interfaz no hace nada (en escritorio salía una cajita con el enlace)
  document.addEventListener("dragstart", e => { const t = e.target instanceof Element ? e.target : e.target && e.target.parentElement; if (t && t.closest("a,img,svg") && !t.closest(TEXT)) e.preventDefault(); }, true);
  document.addEventListener("contextmenu", e => {
    if (!touchy()) return;
    const t = e.target.closest ? e.target : e.target.parentElement;
    if (t && t.closest(TEXT) && !t.closest(".opt,.btn,a")) return; // en el contenido se deja copiar
    e.preventDefault();
  }, true);
}

// Tooltips propios: con ratón, los `title` se ven con el estilo de la app en vez del recuadro del sistema (Windows).
// El title se quita solo mientras el puntero está encima (para que el sistema no saque el suyo) y vuelve al salir,
// así los lectores de pantalla y los textos traducidos siguen igual.
{
  let tipEl = null, cur = null, timer = 0;
  const hide = () => {
    clearTimeout(timer);
    if (cur && cur.dataset.tip != null) { cur.setAttribute("title", cur.dataset.tip); delete cur.dataset.tip; }
    cur = null; if (tipEl) tipEl.classList.remove("show");
  };
  const show = () => {
    if (!cur || !cur.isConnected) return hide();
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tip"; tipEl.setAttribute("aria-hidden", "true"); document.body.append(tipEl); }
    tipEl.textContent = cur.dataset.tip;
    const r = cur.getBoundingClientRect(), w = tipEl.offsetWidth, ht = tipEl.offsetHeight, vw = innerWidth;
    let top = r.bottom + 8; if (top + ht > innerHeight - 6) top = r.top - ht - 8;
    tipEl.style.left = Math.max(6, Math.min(vw - w - 6, r.left + r.width / 2 - w / 2)) + "px"; tipEl.style.top = Math.max(6, top) + "px";
    tipEl.classList.add("show");
  };
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const t = e.target.closest && e.target.closest("[title]");
    if (!t || t === cur) return;
    hide(); const s = t.getAttribute("title"); if (!s) return;
    cur = t; t.dataset.tip = s; t.removeAttribute("title");
    timer = setTimeout(show, 350);
  });
  document.addEventListener("pointerout", e => { if (cur && !cur.contains(e.relatedTarget)) hide(); });
  ["pointerdown", "scroll", "keydown", "blur"].forEach(ev => addEventListener(ev, hide, true));
  // si algo vuelve a pintar el elemento mientras se ve el tooltip, el render nuevo ya trae su title
  new MutationObserver(() => { if (cur && !cur.isConnected) hide(); }).observe(document.body, { childList: true, subtree: true });
}

/* ---------- Diálogos (.modal): rol de diálogo, foco dentro, Tab no se escapa, Esc cierra y el foco vuelve a donde estaba ---------- */
{
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const stack = []; // [{ m, back }] del más antiguo al de arriba
  let seq = 0;
  const top = () => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].m.isConnected) return stack[i].m; return null; };
  const focusables = m => [...m.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length && !el.closest("[hidden], [inert]"));
  function opened(m) {
    if (stack.some(x => x.m === m)) return;
    const card = m.firstElementChild;
    if (card) {
      if (!card.hasAttribute("role")) { card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); }
      const t = card.querySelector("h1, h2, h3");
      if (t && !card.hasAttribute("aria-label") && !card.hasAttribute("aria-labelledby")) { t.id = t.id || "md-t" + (++seq); card.setAttribute("aria-labelledby", t.id); }
      if (!card.hasAttribute("tabindex")) card.setAttribute("tabindex", "-1");
    }
    stack.push({ m, back: document.activeElement });
    // los diálogos que enfocan su campo lo hacen a los 50 ms; si nadie lo ha hecho, el foco va al propio diálogo
    // (no a su primer botón, para que un Enter no confirme nada sin querer)
    setTimeout(() => { if (m.isConnected && !m.contains(document.activeElement) && card) card.focus({ preventScroll: true }); }, 60);
  }
  function closed(m) {
    const i = stack.findIndex(x => x.m === m); if (i < 0) return;
    const { back } = stack.splice(i, 1)[0];
    const a = document.activeElement;
    if (back && back.isConnected && back.focus && (!a || a === document.body || !a.isConnected) && !top()) back.focus({ preventScroll: true });
  }
  new MutationObserver(recs => recs.forEach(r => {
    r.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains("modal")) opened(n); });
    r.removedNodes.forEach(n => { if (n.nodeType === 1 && n.classList.contains("modal")) closed(n); });
  })).observe(document.body, { childList: true });
  // en window (después de document): los desplegables de select.js se cierran antes con su propio Esc
  addEventListener("keydown", e => {
    const m = top(); if (!m || e.defaultPrevented) return;
    if (e.key === "Escape") {
      // igual que pulsar fuera: cada diálogo decide si se puede cerrar (los obligatorios o los que están guardando no reaccionan)
      e.preventDefault(); m.click(); return;
    }
    if (e.key !== "Tab") return;
    const f = focusables(m);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!m.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && (a === first || a === m.firstElementChild)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  });
}
