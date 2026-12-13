/* ===== Estudiapp · desplegables con el estilo de la app =====
   Cada <select> se queda en el DOM (oculto) para que la lógica existente siga igual:
   al elegir, se cambia select.value y se lanza "change"/"input". Estilos en select.css. */
"use strict";
{
  let open = null; // { sel, btn, menu, items, idx }
  const label = sel => { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ""; };
  const chev = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>';

  function enhance(sel) {
    if (sel.dataset.dd || sel.multiple || sel.size > 1) return;
    sel.dataset.dd = "1";
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "dd"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
    if (sel.getAttribute("aria-label")) btn.setAttribute("aria-label", sel.getAttribute("aria-label"));
    if (sel.style.cssText) btn.style.cssText = sel.style.cssText;
    btn.innerHTML = '<span class="dd-v"></span><span class="dd-c">' + chev + "</span>";
    const sync = () => { btn.querySelector(".dd-v").textContent = label(sel); btn.disabled = sel.disabled; };
    sync(); sel._ddSync = sync;
    sel.addEventListener("change", sync);
    btn.addEventListener("click", e => { e.stopPropagation(); if (open && open.sel === sel) close(); else show(sel, btn); });
    btn.addEventListener("keydown", e => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) && !(open && open.sel === sel)) { e.preventDefault(); show(sel, btn); }
    });
    sel.classList.add("dd-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    sel.after(btn);
  }

  function show(sel, btn) {
    close(); sel._ddSync && sel._ddSync();
    const menu = document.createElement("div"); menu.className = "dd-menu glass"; menu.setAttribute("role", "listbox");
    const items = [];
    const add = (o, inGroup) => {
      const it = document.createElement("div"); it.className = "dd-opt" + (inGroup ? " in" : "") + (o.selected ? " on" : "") + (o.disabled ? " off" : "");
      it.setAttribute("role", "option"); it.setAttribute("aria-selected", String(o.selected));
      it.innerHTML = '<span class="dd-t"></span><span class="dd-k">' + tick + "</span>"; it.querySelector(".dd-t").textContent = o.textContent;
      if (!o.disabled) { it.addEventListener("click", e => { e.stopPropagation(); pick(sel, o.index); }); it.addEventListener("pointermove", () => focusItem(items.indexOf(it))); items.push(it); it._i = o.index; }
      menu.append(it);
    };
    [...sel.children].forEach(c => {
      if (c.tagName === "OPTGROUP") { const g = document.createElement("div"); g.className = "dd-grp"; g.textContent = c.label; menu.append(g); [...c.children].forEach(o => add(o, true)); }
      else if (c.tagName === "OPTION") add(c, false);
    });
    document.body.append(menu);
    // posición: debajo del botón, o encima si no cabe
    const r = btn.getBoundingClientRect(), mh = Math.min(menu.scrollHeight, 340);
    const below = innerHeight - r.bottom - 12, up = below < Math.min(mh, 220) && r.top > below;
    menu.style.minWidth = r.width + "px"; menu.style.maxHeight = Math.max(160, Math.min(340, (up ? r.top : below) - 12)) + "px";
    menu.style.left = Math.min(r.left, innerWidth - Math.max(r.width, menu.offsetWidth) - 10) + "px";
    if (up) { menu.style.bottom = (innerHeight - r.top + 6) + "px"; menu.classList.add("up"); } else menu.style.top = (r.bottom + 6) + "px";
    btn.classList.add("open"); btn.setAttribute("aria-expanded", "true");
    open = { sel, btn, menu, items, idx: -1, typed: "", tt: 0 };
    const cur = items.findIndex(it => it._i === sel.selectedIndex); focusItem(cur >= 0 ? cur : 0, true);
  }
  function focusItem(i, center) {
    if (!open || !open.items.length) return; i = Math.max(0, Math.min(open.items.length - 1, i));
    open.items.forEach((it, k) => it.classList.toggle("hi", k === i)); open.idx = i;
    const it = open.items[i], m = open.menu;
    if (center) m.scrollTop = it.offsetTop - m.clientHeight / 2 + it.offsetHeight / 2;
    else if (it.offsetTop < m.scrollTop) m.scrollTop = it.offsetTop - 6; else if (it.offsetTop + it.offsetHeight > m.scrollTop + m.clientHeight) m.scrollTop = it.offsetTop + it.offsetHeight - m.clientHeight + 6;
  }
  function pick(sel, index) {
    const btn = open && open.btn; close(true);
    if (sel.selectedIndex !== index) { sel.selectedIndex = index; sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
    sel._ddSync && sel._ddSync();
    if (btn && btn.isConnected) btn.focus({ preventScroll: true });
  }
  function close(refocus) {
    if (!open) return; const o = open; open = null;
    o.btn.classList.remove("open"); o.btn.setAttribute("aria-expanded", "false");
    o.menu.classList.add("bye"); setTimeout(() => o.menu.remove(), 140);
    if (refocus === "kbd" && o.btn.isConnected) o.btn.focus({ preventScroll: true });
  }

  document.addEventListener("keydown", e => {
    if (!open) return;
    const k = e.key; e.stopPropagation();
    if (k === "Escape" || k === "Tab") { if (k === "Escape") e.preventDefault(); close("kbd"); return; }
    if (k === "ArrowDown") { e.preventDefault(); focusItem(open.idx + 1); }
    else if (k === "ArrowUp") { e.preventDefault(); focusItem(open.idx - 1); }
    else if (k === "Home") { e.preventDefault(); focusItem(0); }
    else if (k === "End") { e.preventDefault(); focusItem(open.items.length - 1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); e.stopPropagation(); const it = open.items[open.idx]; if (it) pick(open.sel, it._i); }
    else if (k.length === 1) { // escribir para saltar
      clearTimeout(open.tt); open.typed += k.toLowerCase(); open.tt = setTimeout(() => { if (open) open.typed = ""; }, 700);
      const j = open.items.findIndex(it => it.textContent.toLowerCase().startsWith(open.typed)); if (j >= 0) focusItem(j);
    }
  }, true);
  document.addEventListener("click", e => { if (open && !open.menu.contains(e.target)) close(); });
  addEventListener("resize", () => close());
  addEventListener("scroll", e => { if (open && !open.menu.contains(e.target)) close(); }, true);
  addEventListener("hashchange", () => close());

  const scans = window.__HUB_UI_SCANS__ = window.__HUB_UI_SCANS__ || [];
  scans.push({ sel: "select", fn: enhance, onMut: () => { if (open && !open.btn.isConnected) close(); } });
  document.querySelectorAll("select").forEach(enhance);
}

/* ===== selector de fecha con el estilo de la app =====
   Igual que los desplegables: el <input type="date"> sigue ahí (oculto) y recibe value + "change". */
{
  const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIA = ["L", "M", "X", "J", "V", "S", "D"];
  const pad = n => String(n).padStart(2, "0");
  const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const cal = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  const arr = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="' + (d < 0 ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6") + '"/></svg>';
  const today0 = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  const rel = d => { if (!d) return ""; const n = Math.round((d - today0()) / 864e5); return n === 0 ? "hoy" : n === 1 ? "mañana" : n === -1 ? "ayer" : n > 0 ? "en " + n + " días" : "hace " + (-n) + " días"; };
  let open = null;

  // fechas importantes para marcar en el calendario
  function marks() {
    const m = {};
    try {
      if (typeof SIDS !== "undefined" && typeof S !== "undefined" && S) {
        SIDS.forEach(sid => { const k = examDate(sid); if (k) (m[k] = m[k] || []).push({ c: SUBJ_META[sid].color, t: "Examen " + SUBJ[sid].corto }); });
        if (typeof DEADLINES !== "undefined") DEADLINES.forEach(dl => { const k = deadlineDate(dl); if (k) (m[k] = m[k] || []).push({ c: SUBJ_META[dl.sid].color, t: dl.t, ring: true }); });
      }
    } catch (e) { }
    return m;
  }

  function enhance(inp) {
    if (inp.dataset.dp) return; inp.dataset.dp = "1";
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "dp";
    btn.setAttribute("aria-haspopup", "dialog"); if (inp.getAttribute("aria-label")) btn.setAttribute("aria-label", inp.getAttribute("aria-label"));
    if (inp.style.cssText) btn.style.cssText = inp.style.cssText;
    btn.innerHTML = '<span class="dp-ic">' + cal + '</span><span class="dp-txt"><b></b><small></small></span>';
    const sync = () => {
      const d = parse(inp.value);
      btn.querySelector("b").textContent = d ? d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "Sin fecha";
      const r = rel(d); const sm = btn.querySelector("small"); sm.textContent = r; sm.hidden = !r;
      const n = d ? Math.round((d - today0()) / 864e5) : null;
      btn.dataset.when = n == null ? "" : n < 0 ? "past" : n <= 7 ? "soon" : n <= 21 ? "mid" : "far";
      btn.disabled = inp.disabled;
    };
    sync(); inp._dpSync = sync; inp.addEventListener("change", sync);
    btn.addEventListener("click", e => { e.stopPropagation(); if (open && open.inp === inp) close(); else show(inp, btn); });
    inp.classList.add("dd-native"); inp.tabIndex = -1; inp.setAttribute("aria-hidden", "true");
    inp.after(btn);
  }

  function show(inp, btn) {
    close();
    const sel = parse(inp.value), base = sel || today0();
    const pop = document.createElement("div"); pop.className = "dp-pop glass"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Elegir fecha");
    pop.addEventListener("click", e => e.stopPropagation());
    document.body.append(pop);
    open = { inp, btn, pop, y: base.getFullYear(), m: base.getMonth(), sel, focus: new Date(base), mk: marks() };
    draw(0);
    const r = btn.getBoundingClientRect(), ph = pop.offsetHeight, pw = pop.offsetWidth;
    const up = innerHeight - r.bottom < ph + 16 && r.top > ph + 16;
    pop.style.left = Math.max(10, Math.min(r.right - pw, innerWidth - pw - 10)) + "px";
    pop.style.top = Math.max(10, Math.min(up ? r.top - ph - 8 : r.bottom + 8, innerHeight - ph - 10)) + "px"; // nunca fuera de la pantalla if (up) pop.classList.add("up");
    btn.classList.add("open");
  }
  function draw(dir) {
    const o = open; if (!o) return;
    const first = new Date(o.y, o.m, 1), lead = (first.getDay() + 6) % 7, days = new Date(o.y, o.m + 1, 0).getDate();
    const t0 = iso(today0()), sk = o.sel ? iso(o.sel) : "", fk = iso(o.focus);
    let grid = "";
    for (let i = 0; i < lead; i++) grid += "<span></span>";
    for (let d = 1; d <= days; d++) {
      const k = o.y + "-" + pad(o.m + 1) + "-" + pad(d), mk = o.mk[k] || [];
      const cls = ["dp-d", k === t0 ? "today" : "", k === sk ? "on" : "", k === fk ? "hi" : "", ((lead + d - 1) % 7) >= 5 ? "we" : ""].join(" ");
      grid += `<button type="button" class="${cls}" data-k="${k}" style="--i:${d}" title="${mk.map(x => x.t).join(" · ").replace(/"/g, "&quot;")}">${d}${mk.length ? '<i class="dp-dots">' + mk.slice(0, 3).map(x => `<em style="background:${x.c}"></em>`).join("") + "</i>" : ""}</button>`;
    }
    o.pop.innerHTML = `<div class="dp-head"><button type="button" class="dp-nav" data-n="-1" aria-label="Mes anterior">${arr(-1)}</button><b>${MES[o.m]} <span>${o.y}</span></b><button type="button" class="dp-nav" data-n="1" aria-label="Mes siguiente">${arr(1)}</button></div>
      <div class="dp-wk">${DIA.map(x => "<span>" + x + "</span>").join("")}</div>
      <div class="dp-grid ${dir ? (dir > 0 ? "fwd" : "back") : ""}">${grid}</div>
      <div class="dp-foot"><button type="button" class="btn sm ghost" data-q="today">Hoy</button><span class="tiny muted">${o.sel ? o.sel.toLocaleDateString("es-ES", { day: "numeric", month: "long" }) + " · " + rel(o.sel) : ""}</span></div>`;
    o.pop.querySelectorAll(".dp-nav").forEach(b => b.onclick = () => month(+b.dataset.n));
    o.pop.querySelectorAll(".dp-d").forEach(b => b.onclick = () => pick(b.dataset.k));
    o.pop.querySelector('[data-q=today]').onclick = () => pick(iso(today0()));
  }
  function month(n) { const o = open; const d = new Date(o.y, o.m + n, 1); o.y = d.getFullYear(); o.m = d.getMonth(); o.focus = new Date(o.y, o.m, Math.min(o.focus.getDate(), new Date(o.y, o.m + 1, 0).getDate())); draw(n); }
  function pick(k) {
    const o = open; if (!o) return; const inp = o.inp, btn = o.btn;
    const cell = o.pop.querySelector(`[data-k="${k}"]`); if (cell) cell.classList.add("pick");
    setTimeout(() => {
      close();
      if (inp.value !== k) { inp.value = k; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true })); }
      inp._dpSync && inp._dpSync();
      if (btn.isConnected) { btn.classList.remove("dp-flash"); void btn.offsetWidth; btn.classList.add("dp-flash"); btn.focus({ preventScroll: true }); }
    }, 160);
  }
  function close() { if (!open) return; const o = open; open = null; o.btn.classList.remove("open"); o.pop.classList.add("bye"); setTimeout(() => o.pop.remove(), 150); }

  document.addEventListener("keydown", e => {
    if (!open) return; e.stopPropagation();
    const o = open, k = e.key, mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
    if (k === "Escape") { e.preventDefault(); const b = o.btn; close(); b.focus(); }
    else if (mv) { e.preventDefault(); o.focus.setDate(o.focus.getDate() + mv); const ch = o.focus.getMonth() !== o.m || o.focus.getFullYear() !== o.y; const dir = o.focus > new Date(o.y, o.m, 1) ? 1 : -1; o.y = o.focus.getFullYear(); o.m = o.focus.getMonth(); draw(ch ? dir : 0); }
    else if (k === "PageUp" || k === "PageDown") { e.preventDefault(); month(k === "PageUp" ? -1 : 1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(iso(o.focus)); }
  }, true);
  document.addEventListener("click", () => close());
  addEventListener("resize", () => close());
  addEventListener("hashchange", () => close());
  addEventListener("scroll", e => { if (open && !open.pop.contains(e.target)) close(); }, true);

  const scans = window.__HUB_UI_SCANS__ = window.__HUB_UI_SCANS__ || [];
  scans.push({ sel: "input[type=date]", fn: enhance, onMut: () => { if (open && !open.btn.isConnected) close(); } });
  document.querySelectorAll("input[type=date]").forEach(enhance);
}

/* ===== campos de contraseña: botón para ver/ocultar ===== */
{
  const eye = on => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (on ? "" : '<path d="M4 4l16 16"/>') + "</svg>";
  function enhance(inp) {
    if (inp.dataset.pw || !inp.parentNode) return; inp.dataset.pw = "1";
    const wrap = document.createElement("span"); wrap.className = "pw-wrap";
    if (inp.style.cssText) { wrap.style.cssText = inp.style.cssText; inp.style.cssText = ""; }
    if (!wrap.style.minWidth) wrap.style.minWidth = "200px"; if (!wrap.style.flex) wrap.style.flex = "1 1 200px";
    const b = document.createElement("button"); b.type = "button"; b.className = "pw-eye"; b.setAttribute("aria-label", "Mostrar u ocultar"); b.innerHTML = eye(false);
    b.addEventListener("click", () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.innerHTML = eye(show); inp.focus(); });
    inp.replaceWith(wrap); wrap.append(inp, b);
  }
  const scans = window.__HUB_UI_SCANS__ = window.__HUB_UI_SCANS__ || [];
  scans.push({ sel: "input[type=password]", fn: enhance });
  document.querySelectorAll("input[type=password]").forEach(enhance);
  const allSel = scans.map(s => s.sel).join(",");
  const runNode = n => {
    if (n.matches && n.matches(allSel)) {
      for (const s of scans) if (n.matches(s.sel)) s.fn(n);
    } else if (n.querySelectorAll) {
      const found = n.querySelectorAll(allSel);
      for (let i = 0; i < found.length; i++) {
        const el = found[i];
        for (const s of scans) if (el.matches(s.sel)) s.fn(el);
      }
    }
  };
  new MutationObserver(ms => {
    for (const m of ms) {
      for (let i = 0; i < m.addedNodes.length; i++) {
        const n = m.addedNodes[i];
        if (n.nodeType === 1) runNode(n);
      }
    }
    for (const s of scans) if (s.onMut) s.onMut();
  }).observe(document.documentElement, { childList: true, subtree: true });
}
