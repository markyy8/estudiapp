/* ===== Estudiapp · Foco: pomodoros configurables, sonidos ambientales y reloj flotante =====
   Página #foco + mini reloj en una esquina. Reutiliza la variable global `focus` de ui.js para
   que la recompensa de XP, los minutos y las misiones sigan funcionando igual.
   Se carga después de practice.js y antes de motion.js. Estilos en focus.css. */
"use strict";
{
  const PKEY = "hub-pomo";
  const PRESETS = {
    pomo: { n: "Pomodoro", d: "25 · 5 · largo 15", focus: 25, short: 5, long: 15, every: 4 },
    medio: { n: "50 / 10", d: "50 · 10 · largo 20", focus: 50, short: 10, long: 20, every: 3 },
    deep: { n: "Profundo", d: "90 · 20 · largo 30", focus: 90, short: 20, long: 30, every: 2 },
  };
  const PH = { focus: "Foco", short: "Descanso corto", long: "Descanso largo" };
  const PHC = { focus: "var(--gold2)", short: "var(--green)", long: "var(--sys)" };
  const blankP = () => ({ cfg: { preset: "pomo", focus: 25, short: 5, long: 15, every: 4, auto: true, chime: true, showMiniTimer: true }, run: null, mix: {}, master: .7, dock: "bl", today: { k: "", n: 0 } });
  let P = blankP();
  try { const s = JSON.parse(localStorage.getItem(PKEY) || "null"); if (s) P = Object.assign(blankP(), s, { cfg: Object.assign(blankP().cfg, s.cfg || {}) }); } catch (e) { }
  const save = () => { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch (e) { } };
  const xpFor = min => min < 5 ? 0 : Math.round(min * 2.6);
  const fmt = ms => { ms = Math.max(0, ms); const t = Math.ceil(ms / 1e3), hh = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (hh ? hh + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };

  /* ---------- iconos extra ---------- */
  Object.assign(IC, {
    pause: '<path d="M8 5v14M16 5v14"/>',
    skip: '<path d="M5 5v14l10-7zM19 5v14"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    vol: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
    rain: '<path d="M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19 7a4 4 0 0 1-1 8"/><path d="M8 18l-1 3M12 17l-1 4M16 18l-1 3"/>',
    tree: '<path d="M12 2 5 12h4l-4 6h14l-4-6h4zM12 18v4"/>',
    cup: '<path d="M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zM17 10h2a2 2 0 0 1 0 4h-2M8 2v3M12 2v3"/>',
    car: '<path d="M3 16v-4l2-5h14l2 5v4zM3 16v2h3v-2M18 16v2h3v-2M7 13h.01M17 13h.01"/>',
    wave: '<path d="M2 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0M2 18c2-3 4-3 6 0s4 3 6 0 4-3 6 0M2 6c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
    noise: '<path d="M2 12h2l2-6 3 12 3-9 3 6 2-3h5"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/>',
  });

  /* ======================= motor de sonido (Web Audio) ======================= */
  let ctx = null, masterG = null; const bufs = {}; const live = {};
  function AC() {
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); masterG = ctx.createGain(); masterG.gain.value = P.master; masterG.connect(ctx.destination); }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function noiseBuf(type) {
    if (bufs[type]) return bufs[type];
    const len = ctx.sampleRate * 6, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === "white") d[i] = w * .5;
        else if (type === "pink") { b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926; }
        else { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
      }
    }
    return bufs[type] = b;
  }
  function src(type, out) { const s = ctx.createBufferSource(); s.buffer = noiseBuf(type); s.loop = true; s.loopStart = Math.random(); s.connect(out); s.start(0, Math.random() * 5); return s; }
  const filt = (type, f, q, out) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; n.connect(out); return n; };
  const gain = (v, out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(out); return g; };
  function lfo(rate, depth, param) { const o = ctx.createOscillator(); o.frequency.value = rate; const g = ctx.createGain(); g.gain.value = depth; o.connect(g); g.connect(param); o.start(); return o; }
  const rnd = (a, b) => a + Math.random() * (b - a);
  // ráfaga corta de ruido filtrado (gotas, chasquidos, clics)
  function blip(out, t, f, q, amp, dur, type = "white") {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf(type);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(out); s.start(t, Math.random() * 5); s.stop(t + dur + .05);
  }
  function tone(out, t, f, amp, dur, glideTo, type = "sine") {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur * .8);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .05);
  }
  // bucle de eventos aleatorios que se detiene al parar el sonido
  function every(h, min, max, fn) { const loop = () => { if (h.dead) return; try { fn(ctx.currentTime + .05); } catch (e) { } h.timers.push(setTimeout(loop, rnd(min, max))); }; h.timers.push(setTimeout(loop, rnd(0, max))); }

  const SOUNDS = {
    rain: { n: "Lluvia", ic: "rain", build(out, hd) {
      src("pink", filt("lowpass", 7000, .5, filt("highpass", 500, .5, gain(.55, out))));
      src("brown", filt("lowpass", 900, .7, gain(.5, out)));
      const dr = gain(1, out); every(hd, 25, 90, t => blip(dr, t, rnd(2500, 7000), rnd(3, 8), rnd(.04, .16), rnd(.02, .06)));
    } },
    storm: { n: "Tormenta", ic: "bolt", build(out, hd) {
      src("pink", filt("lowpass", 5000, .5, gain(.75, out)));
      const rum = gain(.0001, out); src("brown", filt("lowpass", 160, 1, rum));
      every(hd, 9000, 22000, t => { const g = rum.gain; g.cancelScheduledValues(t); g.setValueAtTime(.05, t); g.linearRampToValueAtTime(rnd(1.2, 2), t + rnd(.1, .6)); g.exponentialRampToValueAtTime(.05, t + rnd(4, 8)); });
    } },
    forest: { n: "Bosque", ic: "tree", build(out, hd) {
      const w = gain(.35, out); const bp = filt("bandpass", 450, .6, w); src("brown", bp); lfo(.07, .25, w.gain); lfo(.05, 200, bp.frequency);
      const lv = gain(.06, out); src("pink", filt("highpass", 3500, .7, lv)); lfo(.17, .05, lv.gain);
      const birds = gain(.9, out);
      every(hd, 1800, 7000, t => { const base = rnd(2200, 4200), n = Math.floor(rnd(2, 7)), sp = rnd(.07, .16), k = rnd(.8, 1.3); for (let i = 0; i < n; i++) tone(birds, t + i * sp, base * (i % 2 ? k : 1), rnd(.03, .07), rnd(.06, .12), base * rnd(1.1, 1.5)); });
    } },
    cafe: { n: "Cafetería", ic: "cup", build(out, hd) {
      src("brown", filt("lowpass", 400, .7, gain(.25, out)));
      for (let i = 0; i < 5; i++) {
        const g = gain(.0001, out); const bp = filt("bandpass", rnd(300, 1100), rnd(1.5, 3), g); src(i % 2 ? "pink" : "brown", bp);
        every(hd, 120, 420, t => { g.gain.setTargetAtTime(Math.random() < .35 ? .02 : rnd(.08, .3), t, .05); bp.frequency.setTargetAtTime(rnd(280, 1200), t, .1); });
      }
      const cl = gain(1, out); every(hd, 2500, 9000, t => { const f = rnd(2400, 4200); tone(cl, t, f, rnd(.015, .04), .5); tone(cl, t, f * 2.76, .012, .3); if (Math.random() < .5) tone(cl, t + rnd(.08, .2), f * 1.06, .02, .4); });
    } },
    traffic: { n: "Tráfico", ic: "car", build(out, hd) {
      src("brown", filt("lowpass", 260, .7, gain(.55, out)));
      every(hd, 2500, 8000, t => {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf("brown");
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; const g = ctx.createGain(); const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const dur = rnd(3.5, 7), peak = rnd(.6, 1.4), dir = Math.random() < .5 ? -1 : 1;
        lp.frequency.setValueAtTime(180, t); lp.frequency.linearRampToValueAtTime(rnd(900, 1600), t + dur / 2); lp.frequency.linearRampToValueAtTime(180, t + dur);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur / 2); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        s.connect(lp); lp.connect(g);
        if (pn) { pn.pan.setValueAtTime(-dir, t); pn.pan.linearRampToValueAtTime(dir, t + dur); g.connect(pn); pn.connect(out); } else g.connect(out);
        s.start(t, Math.random() * 5); s.stop(t + dur + .1);
      });
    } },
    ocean: { n: "Olas", ic: "wave", build(out, hd) {
      const g = gain(.4, out); const lp = filt("lowpass", 700, .5, g); src("pink", lp); src("brown", filt("lowpass", 300, .5, gain(.3, out)));
      lfo(.09, .35, g.gain); lfo(.09, 500, lp.frequency);
    } },
    fire: { n: "Chimenea", ic: "flame", build(out, hd) {
      src("brown", filt("lowpass", 500, .7, gain(.45, out)));
      const cr = gain(1, out); every(hd, 30, 260, t => blip(cr, t, rnd(1500, 5000), rnd(1, 4), rnd(.05, .35) * (Math.random() < .12 ? 2.5 : 1), rnd(.005, .03)));
    } },
    brown: { n: "Ruido marrón", ic: "noise", build(out) { src("brown", filt("lowpass", 1200, .5, gain(.6, out))); } },
  };
  /* grabaciones reales: si la build define window.__HUB_SOUNDS__ (platform/ambient.js), cada sonido
     es un archivo que se repite con un fundido cruzado; si no está o falla la descarga, se sintetiza */
  const files = {};
  function loadFile(id) {
    const R = window.__HUB_SOUNDS__;
    return files[id] || (files[id] = fetch(R.base + id + R.ext)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((ok, ko) => ctx.decodeAudioData(ab, ok, ko)))
      .catch(e => { delete files[id]; throw e; }));
  }
  const curve = up => { const c = new Float32Array(64); for (let i = 0; i < 64; i++) { const x = i / 63 * Math.PI / 2; c[i] = up ? Math.sin(x) : Math.cos(x); } return c; };
  const FIN = curve(true), FOUT = curve(false);
  // el archivo dura loop + xf segundos: cada copia empieza `loop` s después de la anterior y se
  // solapan `xf` s con fundido de igual potencia, así no hay corte aunque el códec añada relleno
  function playLoop(buf, m, out, hd) {
    const L = m.loop, X = m.xf; let next = ctx.currentTime + .05, first = true;
    const one = t => {
      const s = ctx.createBufferSource(); s.buffer = buf; const g = ctx.createGain(); s.connect(g); g.connect(out);
      if (!first) g.gain.setValueCurveAtTime(FIN, t, X);
      g.gain.setValueCurveAtTime(FOUT, t + L, X);
      s.start(t, 0, L + X); hd.srcs.push(s);
      s.onended = () => { g.disconnect(); const i = hd.srcs.indexOf(s); if (i >= 0) hd.srcs.splice(i, 1); };
      first = false;
    };
    const pump = () => { if (hd.dead) return; while (next < ctx.currentTime + Math.max(L, 20) + 2) { one(next); next += L; } };
    pump(); hd.timers.push(setInterval(pump, 2000));
  }
  function soundOn(id) {
    AC(); if (live[id]) return;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(masterG);
    const hd = { timers: [], srcs: [], dead: false, out };
    live[id] = hd;
    const fade = () => out.gain.setTargetAtTime(P.mix[id] ?? .6, ctx.currentTime, .6);
    const synth = () => { if (hd.dead) return; try { SOUNDS[id].build(out, hd); } catch (e) { console.warn(e); } fade(); };
    const R = window.__HUB_SOUNDS__, m = R && R.loops && R.loops[id];
    if (!m || !window.fetch) return synth();
    loadFile(id).then(buf => { if (hd.dead) return; playLoop(buf, m, out, hd); fade(); })
      .catch(e => { console.warn("sonido " + id + ": uso la versión sintetizada", e); synth(); });
  }
  function soundOff(id) {
    const hd = live[id]; if (!hd) return; delete live[id]; hd.dead = true; hd.timers.forEach(clearTimeout);
    hd.out.gain.setTargetAtTime(0, ctx.currentTime, .25);
    setTimeout(() => { hd.srcs.forEach(s => { try { s.stop(); } catch (e) { } }); hd.out.disconnect(); if (!live[id]) delete files[id]; }, 1500);
  }
  const anyLive = () => Object.keys(live).length > 0;
  function setVol(id, v) { P.mix[id] = v; save(); if (live[id]) live[id].out.gain.setTargetAtTime(v, ctx.currentTime, .1); }
  function setMaster(v) { P.master = v; save(); if (masterG) masterG.gain.setTargetAtTime(v, ctx.currentTime, .1); }
  let muted = false;
  function toggleMute() { if (!ctx) return; muted = !muted; masterG.gain.setTargetAtTime(muted ? 0 : P.master, ctx.currentTime, .15); paint(); }
  function chime(kind) {
    if (!P.cfg.chime) return; AC(); const t = ctx.currentTime + .05; const g = ctx.createGain(); g.gain.value = .5; g.connect(ctx.destination);
    (kind === "focus" ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25]).forEach((f, i) => { tone(g, t + i * .22, f, .25, 1.6); tone(g, t + i * .22, f * 2, .06, 1.1); });
  }

  /* ======================= motor del pomodoro ======================= */
  const phaseMin = ph => P.cfg[ph];
  const now = () => Date.now();
  const leftMs = () => !P.run ? phaseMin("focus") * 60e3 : P.run.paused ? P.run.left : P.run.end - now();
  function setGlobal(end, min) { focus = { end, min, xp: xpFor(min) }; try { localStorage.setItem("hub-focus", JSON.stringify(focus)); } catch (e) { } }
  // native.js lee la fase en marcha para programar el aviso del sistema también al acabar un descanso
  window.__HUB_PHASE__ = () => P.run && !P.run.paused && P.run.end ? { end: P.run.end, phase: P.run.phase, min: P.run.min } : null;
  function clearGlobal() { focus = null; try { localStorage.removeItem("hub-focus"); } catch (e) { } }
  function begin(ph, startPaused) {
    const r = P.run; const min = phaseMin(ph); r.phase = ph; r.min = min; r.dur = min * 60e3;
    if (startPaused) { r.paused = true; r.left = r.dur; r.end = null; }
    else { r.paused = false; r.end = now() + r.dur; if (ph === "focus") setGlobal(r.end, min); }
    save(); paint(true);
  }
  function start() { AC(); if (!P.run) { P.run = { phase: "focus", round: 1 }; begin("focus"); } else if (P.run.paused) resume(); }
  function pause() { const r = P.run; if (!r || r.paused) return; r.left = r.end - now(); r.paused = true; if (r.phase === "focus") clearGlobal(); save(); paint(true); }
  function resume() { const r = P.run; if (!r || !r.paused) return; AC(); r.end = now() + r.left; r.paused = false; if (r.phase === "focus") setGlobal(r.end, r.min); save(); paint(true); }
  function toggle() { if (!P.run || P.run.paused) start(); else pause(); }
  function stop() { if (P.run && P.run.phase === "focus") clearGlobal(); P.run = null; save(); paint(true); }
  function next(completed) {
    const r = P.run; if (!r) return;
    if (r.phase === "focus") {
      if (completed) { const k = todayKey(); if (P.today.k !== k) P.today = { k, n: 0 }; P.today.n++; }
      begin(r.round % P.cfg.every === 0 ? "long" : "short", !P.cfg.auto);
    } else { r.round++; begin("focus", !P.cfg.auto); }
  }
  function skip() { const r = P.run; if (!r) return; if (r.phase === "focus") clearGlobal(); next(false); }
  function tick() {
    const r = P.run;
    if (!r && !anyLive() && !document.getElementById("fc-time")) return;
    if (r && !r.paused && now() >= r.end) {
      if (r.phase === "focus") {
        // ui.js da la XP al llegar a focus.end y pone focus = null; esperamos a que lo haga
        const handled = !focus || focus.end !== r.end;
        if (handled || now() > r.end + 4000) {
          if (!handled) clearGlobal();
          chime("break"); toast("<b>¡Pomodoro completado!</b> Toca descansar " + phaseMin(r.round % P.cfg.every === 0 ? "long" : "short") + " min.", 4200); next(true);
        }
      } else { chime("focus"); toast("Descanso terminado. <b>A por la siguiente ronda.</b>", 4200); next(true); }
    }
    paint();
  }
  setInterval(tick, 500);
  window.__nbFocusPaint = () => paint(); // notes.js, al rehacer la barra del cuaderno

  /* ======================= mini reloj flotante ======================= */
  const DOCKS = ["tl", "tr", "bl", "br"];
  let dock = null;
  function buildDock() {
    dock = h("div", { class: "fdock glass", id: "fdock", inert: "", "data-pos": P.dock, role: "region", "aria-label": "Temporizador de foco" });
    dock.innerHTML = `<button class="fd-ring" data-a="open" title="Abrir Foco"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="none" stroke="var(--stroke-2)" stroke-width="4"/><circle class="fd-arc" cx="24" cy="24" r="20" fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray="125.66" stroke-dashoffset="0"/></svg></button>
      <div class="fd-txt" data-a="drag"><span class="fd-ph"></span><b class="fd-time"></b></div>
      <div class="fd-btns"><button class="fd-b" data-a="toggle" title="Pausar / seguir"></button><button class="fd-b" data-a="skip" title="Saltar fase"></button><button class="fd-b" data-a="mute" title="Silenciar sonidos"></button><button class="fd-b" data-a="open" title="Abrir Foco"></button></div>`;
    const hideLabel = "Ocultar minitemporizador";
    dock.querySelector(".fd-btns").append(h("button", {
      class: "fd-b", type: "button", "data-a": "hide", title: hideLabel, "aria-label": hideLabel
    }, icon("x")));
    dock._ph = dock.querySelector(".fd-ph");
    dock._time = dock.querySelector(".fd-time");
    dock._arc = dock.querySelector(".fd-arc");
    dock._tb = dock.querySelector('[data-a=toggle]');
    dock._sk = dock.querySelector('[data-a=skip]');
    dock._mb = dock.querySelector('[data-a=mute]');
    dock._sk.append(icon("skip")); dock.querySelector('.fd-btns [data-a=open]').append(icon("expand"));
    dock.addEventListener("click", e => {
      if (dragMoved) return;
      // tocar cualquier parte que no sea un botón (texto, fondo) abre Foco, igual que el anillo
      const b = e.target.closest("[data-a]"); if (!b && e.target.closest(".fd-btns")) return; const a = b && b.dataset.a !== "drag" ? b.dataset.a : "open";
      ({ toggle, skip, mute: toggleMute, open: () => go("foco"), hide: hideDock })[a]?.();
    });
    // arrastrar y soltar en cualquier sitio: se queda donde lo dejas (P.dockXY, en fracciones del hueco
    // libre para que aguante giros y cambios de tamaño). Sin dockXY usa la esquina de P.dock (data-pos).
    let sx, sy, ox, oy, dragging = false, dragMoved = false;
    dock.addEventListener("pointerdown", e => {
      if (e.target.closest(".fd-btns, .fd-ring")) return;
      dragging = true; dragMoved = false; sx = e.clientX; sy = e.clientY; const r = dock.getBoundingClientRect(); ox = r.left; oy = r.top;
      dock.setPointerCapture(e.pointerId);
    });
    dock.addEventListener("pointermove", e => {
      if (!dragging) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true; if (!dragMoved) return;
      dock.classList.add("dragging"); dock.style.transition = "none";
      dock.style.left = (ox + dx) + "px"; dock.style.top = (oy + dy) + "px"; dock.style.right = "auto"; dock.style.bottom = "auto";
    });
    const drop = () => {
      if (!dragging) return; dragging = false; dock.classList.remove("dragging");
      if (!dragMoved) return;
      const b = bounds(), r = dock.getBoundingClientRect();
      const fx = b.w > 0 ? (r.left - b.x0) / b.w : 0, fy = b.h > 0 ? (r.top - b.y0) / b.h : 0;
      P.dockXY = { x: Math.max(0, Math.min(1, fx)), y: Math.max(0, Math.min(1, fy)) }; save();
      dock.style.transition = "";
      // si se ha soltado medio fuera de la pantalla, vuelve dentro con suavidad
      placeDock(true);
      setTimeout(() => dragMoved = false, 0);
    };
    dock.addEventListener("pointerup", drop);
    dock.addEventListener("pointercancel", drop);
    addEventListener("resize", () => placeDock(false));
    document.body.append(dock);
    requestAnimationFrame(() => placeDock(false));
  }

  function hideDock() {
    P.cfg.showMiniTimer = false;
    save();
    if (dock.contains(document.activeElement)) $("#focusbtn")?.focus();
    paint(true);
  }

  // hueco donde puede estar el reloj: la ventana menos un margen y, en móvil, sin tapar la barra de abajo
  function bounds() {
    const M = 8, w = dock.offsetWidth, hh = dock.offsetHeight;
    let bottom = innerHeight;
    const mb = document.getElementById("mobilebar");
    if (mb && mb.getClientRects().length && getComputedStyle(mb).display !== "none") { const t = mb.getBoundingClientRect().top; if (t > innerHeight / 2) bottom = t; }
    return { x0: M, y0: M, w: Math.max(0, innerWidth - w - 2 * M), h: Math.max(0, bottom - hh - 2 * M) };
  }
  function placeDock(animate) {
    if (!dock || !P.dockXY || dock.classList.contains("dragging")) return;
    const b = bounds();
    if (animate) { dock.style.transition = "left .28s cubic-bezier(.2,1,.3,1),top .28s cubic-bezier(.2,1,.3,1),opacity .35s,transform .45s cubic-bezier(.2,1.3,.4,1)"; setTimeout(() => { if (!dock.classList.contains("dragging")) dock.style.transition = ""; }, 320); }
    dock.style.left = Math.round(b.x0 + P.dockXY.x * b.w) + "px"; dock.style.top = Math.round(b.y0 + P.dockXY.y * b.h) + "px";
    dock.style.right = "auto"; dock.style.bottom = "auto";
  }

  /* ======================= pintar (sin re-render) ======================= */
  const baseTitle = document.title;
  let lastSig = "";
  function paint(force) {
    if (!S) return;
    const r = P.run, ms = leftMs(), ph = r ? r.phase : "focus", dur = r ? r.dur : phaseMin("focus") * 60e3;
    const pct = Math.max(0, Math.min(1, 1 - ms / dur)); const running = r && !r.paused;
    document.title = r ? fmt(ms) + " · " + (r.paused ? "En pausa" : PH[ph]) + " — Estudiapp" : baseTitle;
    // página Foco
    const big = $("#fc-time"); if (big) {
      big.textContent = fmt(ms);
      const arc = $("#fc-arc"); if (arc) { arc.style.strokeDashoffset = (arc.dataset.c * (1 - pct)).toFixed(1); arc.style.stroke = PHC[ph]; }
      const sig = (r ? ph + r.paused + r.round : "idle") + P.today.n;
      if (force || sig !== lastSig) { lastSig = sig; const fp = $("#fc-root"); if (fp) fillTimer(fp); }
    }
    // mini reloj
    if (!dock && document.getElementById("shell") && !document.getElementById("shell").hidden) buildDock();
    if (dock) {
      const show = P.cfg.showMiniTimer && (!!r || anyLive()) && route().page !== "foco";
      const wasShown = dock.classList.contains("on");
      if (show !== wasShown) {
        dock.classList.toggle("on", show);
        dock.inert = !show;
      }
      dock.classList.toggle("run", show && !!running);
      if (show) {
        dock.style.setProperty("--pc", PHC[ph]);
        dock._ph.textContent = r ? (r.paused ? "En pausa · " : "") + PH[ph] + (ph === "focus" ? " · ronda " + r.round : "") : "Sonido ambiente";
        dock._time.textContent = r ? fmt(ms) : Object.keys(live).map(k => SOUNDS[k].n).join(" + ");
        dock._arc.style.strokeDashoffset = (125.66 * (1 - (r ? pct : 0))).toFixed(1);
        dock._arc.style.stroke = PHC[ph];
        dock._tb.hidden = !r; const want = running ? "pause" : "play"; if (dock._tb.dataset.ic !== want) { dock._tb.dataset.ic = want; dock._tb.innerHTML = ""; dock._tb.append(icon(want)); }
        dock._sk.hidden = !r;
        dock._mb.hidden = !anyLive(); const mw = muted ? "mute" : "vol"; if (dock._mb.dataset.ic !== mw) { dock._mb.dataset.ic = mw; dock._mb.innerHTML = ""; dock._mb.append(icon(mw)); }
        if (!wasShown) placeDock(false);
      }
    }
    // cuaderno abierto: tapa la barra superior y el mini reloj, así que el tiempo va en la barra del cuaderno, junto al
    // título (notes.js deja el hueco .nb-fslot): siempre a la vista y nunca encima de la hoja ni bajo la mano.
    const slot = document.querySelector(".nb-ed .nb-fslot");
    if (slot) nbChip(slot, r, ms, ph, pct);
    const chip = $("#focusbtn"); if (chip && r && r.phase !== "focus") setChipClock(chip, (r.paused ? "" : "☕ ") + fmt(ms));
    else if (chip && r && r.paused) setChipClock(chip, fmt(ms));
  }

  /* ======================= Foco dentro del cuaderno ======================= */
  // Botón en la barra del cuaderno: con un pomodoro en marcha, anillo del color de la fase y el tiempo; sin él, un reloj.
  // Tocarlo abre un panelito para pausar, saltar, terminar o empezar uno sin salir del cuaderno.
  let fpop = null;
  function nbChip(slot, r, ms, ph, pct) {
    let b = slot.firstChild; const kind = r ? "run" : "idle";
    if (!b || b.dataset.k !== kind) {
      slot.innerHTML = "";
      b = r ? h("button", { type: "button", class: "nb-ftm", "data-k": "run", onclick: () => nbPop(b) }, h("i", { class: "nb-fring" }), h("span", { class: "nb-ft" }))
        : h("button", { type: "button", class: "nb-tb", "data-k": "idle", title: "Foco: empezar un pomodoro", "aria-label": "Foco: empezar un pomodoro", onclick: () => nbPop(b) }, icon("clock"));
      slot.append(b);
    }
    if (r) {
      const lab = r.paused ? "Foco en pausa" : ph === "focus" ? "Tiempo de foco" : "Descanso";
      if (b.title !== lab) { b.title = lab; b.setAttribute("aria-label", lab + ": " + fmt(ms)); }
      b.style.setProperty("--pc", PHC[ph]); b.style.setProperty("--p", (pct * 100).toFixed(1) + "%");
      b.classList.toggle("paused", !!r.paused); b.classList.toggle("brk", ph !== "focus"); b.classList.toggle("last", !r.paused && ms < 60e3);
      const txt = fmt(ms); if (b.lastChild.textContent !== txt) b.lastChild.textContent = txt;
    }
    if (fpop) { if (!fpop.isConnected) nbPopClose(); else { const t = fpop.querySelector(".nb-fbig"); if (t) t.textContent = fmt(ms); if ((fpop.dataset.k || "") !== (r ? ph + r.paused + r.round : "idle")) fillPop(); } }
  }
  const fpopOut = e => { if (fpop && !fpop.contains(e.target) && !(e.target instanceof Element && e.target.closest(".nb-fslot"))) nbPopClose(); };
  function nbPopClose() { if (!fpop) return; fpop.remove(); fpop = null; document.removeEventListener("pointerdown", fpopOut, true); }
  function nbPop(btn) {
    if (fpop) { nbPopClose(); return; }
    const ed = btn.closest(".nb-ed"); if (!ed) return;
    fpop = h("div", { class: "nb-pop glass nb-fpop", role: "dialog", "aria-label": "Foco" });
    fillPop(); ed.append(fpop);
    const r = btn.getBoundingClientRect(), rr = ed.getBoundingClientRect();
    fpop.style.top = (r.bottom - rr.top + 8) + "px"; fpop.style.left = Math.max(8, Math.min(rr.width - fpop.offsetWidth - 8, r.left - rr.left - 16)) + "px";
    setTimeout(() => { if (fpop) document.addEventListener("pointerdown", fpopOut, true); }, 0);
  }
  function fillPop() {
    const r = P.run; fpop.innerHTML = ""; fpop.dataset.k = r ? r.phase + r.paused + r.round : "idle";
    const more = h("button", { class: "linkbtn small", onclick: () => { nbPopClose(); if (window.openNbSplit) openNbSplit("foco"); else go("foco"); } }, "Sonidos y ajustes de Foco");
    if (r) {
      fpop.append(
        h("span", { class: "small muted", style: { color: PHC[r.phase] } }, (r.paused ? "En pausa · " : "") + PH[r.phase] + (r.phase === "focus" ? " · ronda " + r.round : "")),
        h("div", { class: "nb-fbig" }, fmt(leftMs())),
        h("div", { class: "row nb-frow" },
          h("button", { class: "btn sm pri", onclick: () => { toggle(); } }, icon(r.paused ? "play" : "pause"), r.paused ? "Seguir" : "Pausar"),
          h("button", { class: "btn sm", onclick: () => { skip(); } }, icon("skip"), r.phase === "focus" ? "Descanso" : "Foco"),
          h("button", { class: "btn sm ghost", onclick: () => { stop(); nbPopClose(); } }, "Terminar")),
        more);
    } else {
      const opts = Object.entries(PRESETS).map(([k, x]) => [k, x.focus + " min", x]);
      if (P.cfg.preset === "custom") opts.unshift(["custom", "Mi ajuste: " + P.cfg.focus + " min", null]);
      fpop.append(h("b", null, "Empezar un pomodoro"),
        h("div", { class: "row nb-frow" }, opts.map(([k, lab, x]) => h("button", { class: "btn sm" + (P.cfg.preset === k ? " pri" : ""), title: x ? x.n + " · " + x.d : null, onclick: () => {
          if (x) Object.assign(P.cfg, { preset: k, focus: x.focus, short: x.short, long: x.long, every: x.every });
          start(); nbPopClose(); toast("Foco en marcha: " + P.cfg.focus + " min", 1400);
        } }, lab))),
        h("span", { class: "tiny muted" }, "El tiempo queda en esta barra y suena un aviso al acabar."),
        more);
    }
  }

  /* ======================= página Foco ======================= */
  function fillTimer(root) {
    const r = P.run, ph = r ? r.phase : "focus";
    const ctl = root.querySelector("#fc-ctl"); ctl.innerHTML = "";
    const running = r && !r.paused;
    ctl.append(...[
      h("button", { class: "btn " + (running ? "" : "gold"), style: { minWidth: "150px" }, onclick: toggle }, icon(running ? "pause" : "play"), running ? "Pausar" : r ? "Seguir" : "Empezar"),
      r ? h("button", { class: "btn", onclick: skip, title: "Saltar a la siguiente fase" }, icon("skip"), ph === "focus" ? "Saltar" : "Saltar descanso") : null,
      r ? h("button", { class: "btn ghost", onclick: stop, title: "Reiniciar" }, icon("reset"), "Reiniciar") : null].filter(Boolean));
    root.querySelectorAll("[data-ph]").forEach(p => p.classList.toggle("on", p.dataset.ph === ph));
    const dots = root.querySelector("#fc-dots"); dots.innerHTML = "";
    const round = r ? r.round : 1, inCycle = ((round - 1) % P.cfg.every) + 1;
    for (let i = 1; i <= P.cfg.every; i++) dots.append(h("i", { class: i < inCycle || (i === inCycle && ph !== "focus") ? "ok" : i === inCycle ? "cur" : "" }));
    root.querySelector("#fc-sub").textContent = r ? (r.paused ? "En pausa · " : "") + "Ronda " + round + " · " + (ph === "focus" ? "+" + xpFor(r.min) + " XP al terminar" : "levántate, bebe agua, mira lejos") : phaseMin("focus") + " min de foco · +" + xpFor(phaseMin("focus")) + " XP";
    root.classList.toggle("running", !!running); root.style.setProperty("--pc", PHC[ph]);
    const st = root.querySelector("#fc-today"); if (st) { const k = todayKey(); st.textContent = String(P.today.k === k ? P.today.n : 0); }
  }
  function stepper(label, key, min, max, step, unit) {
    const val = h("b", { class: "fc-val" }, P.cfg[key] + (unit ? " " + unit : ""));
    const set = d => { P.cfg[key] = Math.max(min, Math.min(max, P.cfg[key] + d)); P.cfg.preset = "custom"; save(); val.textContent = P.cfg[key] + (unit ? " " + unit : ""); document.querySelectorAll(".fc-preset").forEach(b => b.classList.toggle("on", false)); paint(true); };
    return h("div", { class: "spread fc-step" }, h("span", null, label), h("div", { class: "row", style: { gap: "6px", flexWrap: "nowrap" } }, h("button", { class: "btn sm", "aria-label": "Menos", onclick: () => set(-step) }, "−"), val, h("button", { class: "btn sm", "aria-label": "Más", onclick: () => set(step) }, "+")));
  }
  function toggleRow(label, key, desc) {
    const b = h("button", { class: "fc-sw" + (P.cfg[key] ? " on" : ""), role: "switch", "aria-checked": String(!!P.cfg[key]), "aria-label": label, onclick: () => { P.cfg[key] = !P.cfg[key]; save(); b.classList.toggle("on", P.cfg[key]); b.setAttribute("aria-checked", String(P.cfg[key])); } }, h("i"));
    return h("div", { class: "spread fc-step" }, h("div", null, h("span", null, label), desc ? h("div", { class: "tiny muted" }, desc) : null), b);
  }
  function renderFocus(v) {
    const root = h("section", { class: "glass card fc-timer", id: "fc-root" });
    const C = 2 * Math.PI * 128;
    root.innerHTML = `<div class="fc-phases"><span data-ph="focus">Foco</span><span data-ph="short">Descanso</span><span data-ph="long">Descanso largo</span></div>
      <div class="fc-dial"><svg viewBox="0 0 280 280">
        <circle cx="140" cy="140" r="128" fill="none" stroke="var(--stroke-2)" stroke-width="12"/>
        <circle id="fc-arc" data-c="${C.toFixed(1)}" cx="140" cy="140" r="128" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}"/></svg>
        <div class="fc-center"><b id="fc-time"></b><span id="fc-sub" class="small muted"></span><div class="progressdots" id="fc-dots"></div></div></div>
      <div class="row" id="fc-ctl" style="justify-content:center"></div>`;
    const cfg = h("section", { class: "glass card stack" }, h("div", { class: "spread" }, h("h3", null, "Tu pomodoro"), h("span", { class: "tiny muted" }, "Los cambios se aplican a la siguiente fase")),
      h("div", { class: "fc-presets" }, Object.entries(PRESETS).map(([k, p]) => h("button", { class: "fc-preset" + (P.cfg.preset === k ? " on" : ""), onclick: () => { Object.assign(P.cfg, { preset: k, focus: p.focus, short: p.short, long: p.long, every: p.every }); save(); render(); } }, h("b", null, p.n), h("span", { class: "tiny muted" }, p.d)))),
      stepper("Foco", "focus", 5, 180, 5, "min"), stepper("Descanso corto", "short", 1, 30, 1, "min"), stepper("Descanso largo", "long", 5, 60, 5, "min"), stepper("Rondas hasta el largo", "every", 1, 8, 1, ""),
      toggleRow("Empezar la siguiente fase solo", "auto", "Si lo apagas, el reloj espera a que pulses Seguir"), toggleRow("Campanita al cambiar de fase", "chime"));
    cfg.append(toggleRow("Mostrar minitemporizador", "showMiniTimer", "Muestra el reloj flotante al salir de Foco"));
    v.append(h("h1", null, "Foco"));
    v.append(h("div", { class: "fc-grid" }, root, cfg));

    // mezclador de sonidos
    const tiles = h("div", { class: "fc-mix" });
    Object.entries(SOUNDS).forEach(([id, s]) => {
      const on = !!live[id];
      const range = h("input", { type: "range", min: "0", max: "1", step: "0.01", value: String(P.mix[id] ?? .6), "aria-label": "Volumen de " + s.n });
      range.addEventListener("input", () => setVol(id, +range.value));
      const tile = h("div", { class: "fc-tile inset" + (on ? " on" : "") },
        h("button", { class: "fc-tbtn", "aria-pressed": String(on), onclick: () => { if (live[id]) soundOff(id); else soundOn(id); tile.classList.toggle("on", !!live[id]); tile.querySelector(".fc-tbtn").setAttribute("aria-pressed", String(!!live[id])); paint(); } },
          h("span", { class: "fc-ic" }, icon(s.ic)), h("b", null, s.n), h("span", { class: "fc-eq", "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("i"))),
        range);
      tiles.append(tile);
    });
    const mr = h("input", { type: "range", min: "0", max: "1", step: "0.01", value: String(P.master), "aria-label": "Volumen general", style: { width: "160px" } });
    mr.addEventListener("input", () => setMaster(+mr.value));
    v.append(h("section", { class: "glass card stack" },
      h("div", { class: "spread" }, h("div", null, h("h3", null, "Sonido ambiente"), h("p", { class: "small muted" }, (window.__HUB_SOUNDS__ ? "Grabaciones reales en bucle. Mezcla varias a la vez; siguen sonando aunque cambies de página." : "Mezcla varios a la vez. Se generan en directo, sin descargar nada, y siguen sonando aunque cambies de página."))),
        h("div", { class: "row" }, icon("vol", "width:18px;height:18px;opacity:.7"), mr, h("button", { class: "btn sm ghost", onclick: () => { Object.keys(live).forEach(soundOff); render(); } }, "Parar todo"))),
      tiles));

    const k = todayKey(), d = dayRec();
    v.append(h("section", { class: "glass card" }, h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" } },
      h("div", { class: "kpi" }, h("b", { id: "fc-today" }, String(P.today.k === k ? P.today.n : 0)), h("span", null, "pomodoros hoy")),
      kpi(Math.round(d.min), "min de estudio hoy"), kpi(S.focusSessions, "sesiones de foco en total"), kpi(xpFor(P.cfg.focus), "XP por pomodoro"))));
    fillTimer(root); lastSig = ""; paint(true);
  }

  /* ======================= enganche con la app ======================= */
  toggleFocus = () => go("foco"); // el chip "Foco" de la barra superior abre la página
  ROUTES.foco = renderFocus;
  const baseRender = render;
  render = function () {
    baseRender.apply(this, arguments);
    const page = route().page;
    const nav = $("#side .nav");
    if (nav && !nav.querySelector('a[href="#foco"]')) {
      const a = h("a", { href: "#foco", class: page === "foco" ? "on" : "" }, icon("clock"), "Foco", P.run ? h("span", { class: "pct pill " + (P.run.paused ? "" : "gold") }, "●") : null);
      const rep = nav.querySelector('a[href="#repaso"]'); rep ? rep.after(a) : nav.append(a);
      if (page === "foco") nav.querySelectorAll(":scope > a.on").forEach(x => { if (x !== a) x.classList.remove("on"); });
    }
    if (nav && typeof sortNav === "function") sortNav(nav); // orden elegido en "Editar menú"
    const v = $("#view");
    if (page === "mas" && v && !v.querySelector('a[href="#foco"]')) { const g = v.querySelector(".grid"); if (g) g.prepend(h("a", { class: "glass card row", href: "#foco", style: { textDecoration: "none", color: "inherit" } }, icon("clock", "width:26px;height:26px"), h("h3", null, "Foco"))); }
    paint(true);
  };
  document.addEventListener("keydown", e => {
    if (route().page !== "foco" || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) return;
    if (e.key === " ") { e.preventDefault(); toggle(); }
  });
}
