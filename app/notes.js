/* ===== Estudiapp · Apuntes: cuadernos y PDF para escribir a mano =====
   Rutas: #apuntes (biblioteca por asignatura) y #apuntes/<id> (editor a pantalla completa).
   - Todo se guarda en este dispositivo (IndexedDB "estudiapp-notes": "nb" = cuadernos, "blob" = PDF originales);
     nada va al servidor. Copia de seguridad: exportar / importar un .json (incluye los PDF).
   - Los trazos se guardan como líneas (x, y, presión en unidades de página: 1000 de ancho; el alto
     depende de la página, 1414 en A4), no como imágenes: ocupan poco y se ven nítidos con zoom.
   - PDF: cada página del PDF es una página del cuaderno (pages[i].pdf = nº de página) y se dibuja
     debajo de la tinta con pdf.js. Al importar se guarda su texto (pages[i].pt) para generar preguntas.
   - Cuadros de texto (pages[i].x) para escribir con teclado. Zoom con dos dedos, Ctrl + rueda o los botones.
   - Exportar como PDF: cada página se pinta en un lienzo y se guarda como imagen en un PDF propio.
   - Lápiz: si se detecta un lápiz, el dedo desplaza y la palma se ignora mientras escribes.
     Sin lápiz, un dedo escribe y dos desplazan (se puede cambiar en el menú del cuaderno).
   - Solo se dibujan las páginas que están en pantalla, para no gastar memoria en tablets modestas.
   Envuelve render() (patrón de capas). El editor vive en <body>, fuera de #view, así que un render()
   cualquiera no lo borra. Estilos en notes.css. */
"use strict";
{
  const PW = 1000, PH = 1414;                 // ancho de página en unidades; alto de una página A4
  const PAPERS = [["blank", "Lisa"], ["lines", "Rayas"], ["grid", "Cuadros"], ["dots", "Puntos"]];
  // [id, nombre, color, oscuro]: 8 claros y 8 oscuros (dos filas en el selector)
  const BGS = [["white", "Blanco", "#ffffff"], ["cream", "Crema", "#f6f0e1"], ["yellow", "Amarillo", "#fbf3c6"], ["mint", "Menta", "#e3f2e8"],
    ["sky", "Cielo", "#e4eef9"], ["lilac", "Lila", "#ece8f8"], ["rose", "Rosa", "#f8e6ea"], ["gray", "Gris", "#eceef1"],
    ["dark", "Oscuro", "#1d2028", 1], ["black", "Negro", "#0e0f12", 1], ["graphite", "Grafito", "#2a2d33", 1], ["coffee", "Café", "#2b241e", 1],
    ["forest", "Pizarra", "#1d3029", 1], ["navy", "Azul noche", "#16213a", 1], ["plum", "Ciruela", "#2a1f35", 1], ["wine", "Granate", "#331c22", 1]];
  const INK = { light: ["#1d1d1f", "#1f5fd6", "#d4342c", "#16884a"], dark: ["#f1f2f4", "#72adff", "#ff6b63", "#4fd477"] };
  const HL = ["#ffd60a", "#5be37a", "#ff6fb1", "#6cc4ff"];
  const PEN_W = [2.2, 3.6, 6], NIB_W = [2.8, 4.4, 7.5], HL_W = [16, 26, 38], TX_Z = [17, 23, 32];
  const IMP = "#ff8a00", IMP_W = 30;          // marcador "Importante / examen"
  const MAXPX = 2000;                          // ancho máximo de un lienzo en píxeles (memoria con zoom)
  const bgHex = bg => (BGS.find(b => b[0] === bg) || BGS[0])[2];
  const isDark = bg => !!(BGS.find(b => b[0] === bg) || [])[3];
  /* ajustes del papel (nb.ps): g = separación 0-2, t = grosor 0-2, m = márgenes. Todo en unidades de página (ancho 1000). */
  const GAPS = { lines: [32, 42, 54], grid: [30, 40, 52], dots: [22, 30, 40] };
  const psSane = ps => { ps = ps && typeof ps === "object" ? ps : {}; const i = v => [0, 1, 2].includes(v) ? v : 1; return { g: i(ps.g), t: i(ps.t), m: !!ps.m }; };
  function paperSpec(nb) {
    const ps = psSane(nb.ps), paper = nb.paper, dk = isDark(nb.bg), gap = (GAPS[paper] || GAPS.lines)[ps.g];
    const sp = { paper, gap, lw: [1, 1.6, 2.6][ps.t], r: [1.6, 2.2, 3.1][ps.t], mt: 0, mb: 0, mx: 0, off: 0, red: ps.m && paper === "lines",
      line: dk ? "rgba(255,255,255," + [.07, .1, .17][ps.t] + ")" : "rgba(52,86,140," + [.13, .2, .32][ps.t] + ")",
      dot: dk ? "rgba(255,255,255," + [.16, .24, .36][ps.t] + ")" : "rgba(52,86,140," + [.26, .38, .55][ps.t] + ")",
      redc: dk ? "rgba(255,120,110,.32)" : "rgba(214,52,44,.38)" };
    if (paper === "lines") { sp.off = 98; sp.mt = 98 - gap; }
    else if (ps.m) { const inner = Math.floor(900 / gap) * gap; sp.mx = (PW - inner) / 2; sp.mt = 70; sp.mb = 50; }
    else if (paper === "grid") sp.off = gap / 2;
    return sp;
  }
  // c: índice de la paleta (0-3, cambia con el papel oscuro) o un color propio "#rrggbb"
  const inkOf = (c, bg) => typeof c === "string" ? c : INK[isDark(bg) ? "dark" : "light"][c] || INK.light[0];
  const colorOf = (st, bg) => st.k === "imp" ? IMP : st.k === "hl" ? (typeof st.c === "string" ? st.c : HL[st.c] || HL[0]) : inkOf(st.c, bg);
  const MAXCOL = 10;                           // colores en la barra contando los 4 de serie
  const ERASE_W = [8, 18, 36];                 // tamaños rápidos de la goma (unidades de página)
  const PEN_K = ["pen", "nib"];                // utensilios de escritura
  const cOk = c => typeof c === "string" ? /^#[0-9a-f]{6}$/i.test(c) : true;
  const cSane = c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : num(c | 0, 0, 3, 0);
  const under = st => st.k === "hl" || st.k === "imp"; // se pintan debajo de la tinta
  const phOf = pg => (pg && pg.h) || PH;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const TXFONT = '"Inter",-apple-system,"Segoe UI",system-ui,sans-serif';
  // cuadros de texto: interlineado (l = el de las rayas del papel, si se escribió encima) y dónde cae la línea base
  // de la primera línea, medido desde arriba del cuadro (Inter: ascendente .969, descendente .242 em)
  const lhOf = t => t.l || t.z * 1.35;
  const baseOf = t => lhOf(t) / 2 + .3633 * t.z;

  Object.assign(IC, {
    paste: '<path d="M9 4h6v3H9zM9 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-3M9 12h6M9 16h4"/>',
    sizes: '<path d="M4 7h16" stroke-width="1.2"/><path d="M4 12h16" stroke-width="2.4"/><path d="M4 17.5h16" stroke-width="3.8"/>',
    notebook: '<path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M3 7h3M3 12h3M3 17h3M10 8h6M10 12h6"/>',
    highlighter: '<path d="m9 15 7-7-3-3-7 7v3zM6 15l-3 5h6l1-2M13 5l3-3 4 4-3 3"/>',
    eraser: '<path d="M8 20h12M5 15l9-9a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H9l-4-4a1 1 0 0 1 0-1z"/><path d="m10 10 6 6"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    lasso: '<path d="M7 14.5C4.6 13.4 3 11.6 3 9.5 3 6 7 3 12 3s9 3 9 6.5S17 16 12 16c-1.2 0-2.3-.2-3.3-.5" stroke-dasharray="2.6 2.4"/><path d="M8.7 15.5c-.9 1.8-.4 3.6 1.3 4.5"/><circle cx="7.6" cy="14.9" r="1.6"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c1.3 0 2-.9 2-2 0-.6-.3-1-.6-1.4-.3-.4-.6-.8-.6-1.4 0-1.1.9-2 2-2h2.2A4 4 0 0 0 21 10.2C21 6.2 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
    dropper: '<path d="m14 7 3 3M5 19l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L9 18z"/><path d="m15 4 1.5-1.5a2.1 2.1 0 0 1 3 3L18 7"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    minus: '<path d="M5 12h14"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    dots3: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.7-2.3L3 15.5a1.6 1.6 0 0 1 2.4-2.1L8 16"/>',
    type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    nib: '<path d="M12 3 7 10l2.5 9h5L17 10z"/><path d="M12 3v8M10.6 12.4a1.6 1.6 0 1 0 2.8 0"/><path d="M9 21h6"/>',
    ballpen: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/><path d="m14.5 5.5 3 3"/>',
    pdf: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M8.5 13.5h7M8.5 17h5"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    move: '<path d="M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-2-2-5 5"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5M20 3.5v5h-5"/>',
    slides: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.5 8h1M5.5 12h1M5.5 16h1"/>',
    split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M6 8.5h3M6 12h3M15 9l2 2-2 2"/>',
    swap: '<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    cut: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.2 16 18 4M15.8 16 6 4"/>',
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
  });

  /* ---------- almacenamiento (IndexedDB) ---------- */
  let dbp = null;
  const openDB = () => dbp || (dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open("estudiapp-notes", 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("nb")) d.createObjectStore("nb", { keyPath: "id" }); if (!d.objectStoreNames.contains("blob")) d.createObjectStore("blob"); };
      // si se borra la base (eliminar cuenta, aquí o en otra ventana), se cierra para no bloquear el borrado
      r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; res(db); }; r.onerror = () => rej(r.error); r.onblocked = () => rej("blocked");
    } catch (e) { rej(e); }
  }).catch(e => { dbp = null; throw e; }));
  const tx = (store, mode, fn) => openDB().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode); const r = fn(t.objectStore(store)); let out;
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error);
  }));
  // Cada página se guarda como texto JSON ("pj"): copiar unas cadenas a IndexedDB es casi gratis, mientras que copiar
  // miles de trazos número a número bloqueaba la app al guardar. El editor solo vuelve a convertir las páginas que cambian.
  // Los registros antiguos (con "pages") se siguen leyendo igual.
  const encNB = (nb, pj) => { const o = Object.assign({}, nb); delete o.pages; o.pj = pj || nb.pages.map(pg => JSON.stringify(pg)); return o; };
  const decNB = r => { if (!r || !Array.isArray(r.pj)) return r; const o = Object.assign({}, r); try { o.pages = r.pj.map(x => JSON.parse(x)); } catch (e) { o.pages = []; } delete o.pj; return o; };
  const NB = {
    all: () => tx("nb", "readonly", s => s.getAll()).then(l => (l || []).map(decNB)),
    get: id => tx("nb", "readonly", s => s.get(id)).then(decNB),
    put: (nb, pj) => tx("nb", "readwrite", s => s.put(encNB(nb, pj))),
    putMany: list => tx("nb", "readwrite", s => { list.forEach(nb => s.put(encNB(nb))); }),
    del: id => NB.get(id).catch(() => null).then(nb => {
      const ids = [];
      if (nb && Array.isArray(nb.pages)) nb.pages.forEach(pg => (pg.im || []).forEach(im => im && im.id && ids.push(im.id)));
      return tx("nb", "readwrite", s => s.delete(id)).then(() => Promise.all([BLOB.del(id), ...ids.map(BLOB.del)]));
    }),
  };
  const BLOB = {
    get: id => tx("blob", "readonly", s => s.get(id)).then(b => b || null),
    put: (id, b) => tx("blob", "readwrite", s => s.put(b, id)),
    del: id => tx("blob", "readwrite", s => s.delete(id)).catch(() => { }),
  };
  window.NOTES_DB = NB; // para el paso siguiente (preguntas desde apuntes)
  let LIST = null, listErr = false, loading = null;
  function loadList() {
    if (loading) return loading;
    return loading = NB.all().then(l => { LIST = l; listErr = false; }).catch(() => { LIST = []; listErr = true; }).finally(() => { loading = null; });
  }
  const askPersist = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { } };
  function blankNB(o) {
    const now = Date.now();
    return Object.assign({ id: "nb" + uid(), v: 1, kind: "notebook", title: "Apuntes", sid: null, paper: "lines", bg: "white", created: now, updated: now, pages: [{ s: [] }] }, o || {});
  }
  const num = (v, a, b, d) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d;
  function sanePage(pg) {
    pg = pg && typeof pg === "object" ? pg : {};
    const out = { s: (Array.isArray(pg.s) ? pg.s : []).filter(st => st && Array.isArray(st.p) && st.p.length >= 3 && st.p.length % 3 === 0 && st.p.every(Number.isFinite))
      .map(st => ({ k: ["hl", "imp", "nib"].includes(st.k) ? st.k : "pen", c: cSane(st.c), w: num(st.w, .5, 60, 3), p: st.p })) };
    if (pg.h) out.h = num(pg.h, 200, 6000, PH);
    if (pg.pdf) out.pdf = Math.max(1, pg.pdf | 0);
    if (typeof pg.pt === "string") out.pt = pg.pt.slice(0, 30000);
    if (Array.isArray(pg.x)) out.x = pg.x.filter(t => t && typeof t.v === "string").map(t => ({ x: num(t.x, 0, PW, 40), y: num(t.y, 0, 6000, 40), w: num(t.w, 60, PW, 400), v: t.v.slice(0, 8000), c: cSane(t.c), z: num(t.z, 8, 90, 23), ...(Number.isFinite(+t.l) && +t.l > 0 ? { l: num(t.l, 8, 140, 30) } : {}) }));
    if (Array.isArray(pg.im)) out.im = pg.im.filter(m => m && typeof m.id === "string").map(m => ({ id: m.id.slice(0, 64), x: num(m.x, 0, PW, 80), y: num(m.y, 0, 6000, 80), w: num(m.w, 40, PW, 420), h: num(m.h, 40, 6000, 300), ...(typeof m.r === "number" && isFinite(m.r) && m.r > 0 && m.r < 360 ? { r: Math.round(m.r * 10) / 10 } : {}), ...(okCrop(m.c) ? { c: m.c.map(Number) } : {}) }));
    return out;
  }
  function sane(nb) {
    if (!nb || typeof nb !== "object" || typeof nb.id !== "string" || !Array.isArray(nb.pages)) return null;
    const out = blankNB({ id: nb.id, kind: nb.kind === "pdf" ? "pdf" : "notebook", title: String(nb.title || "Apuntes").slice(0, 120), sid: typeof nb.sid === "string" ? nb.sid : null,
      paper: PAPERS.some(p => p[0] === nb.paper) ? nb.paper : "lines", bg: BGS.some(b => b[0] === nb.bg) ? nb.bg : "white", ps: psSane(nb.ps),
      created: +nb.created || Date.now(), updated: +nb.updated || Date.now() });
    if (typeof nb.thumb === "string" && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(nb.thumb) && nb.thumb.length < 400000) out.thumb = nb.thumb;
    out.pages = nb.pages.map(sanePage);
    if (!out.pages.length) out.pages.push({ s: [] });
    return out;
  }

  /* ---------- archivos: guardar y abrir ---------- */
  const TYPES = { json: { description: "Copia de Estudiapp", accept: { "application/json": [".json"] } }, pdf: { description: "PDF", accept: { "application/pdf": [".pdf"] } } };
  async function saveFile(name, blob, kind) {
    if (typeof window.__HUB_SAVE_FILE__ === "function") return window.__HUB_SAVE_FILE__(name, blob); // Android (platform/native.js)
    if (window.showSaveFilePicker) {
      try {
        const fh = await showSaveFilePicker({ suggestedName: name, types: [TYPES[kind] || TYPES.json] });
        const w = await fh.createWritable(); await w.write(blob); await w.close(); return true;
      } catch (e) { if (e && e.name === "AbortError") return false; }
    }
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: name, style: { display: "none" } }); document.body.append(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
    return true;
  }
  const pickFile = (accept, many, capture) => new Promise(res => {
    const inp = h("input", { type: "file", accept, multiple: !!many, capture: capture || null, style: { display: "none" } });
    inp.addEventListener("change", () => { const l = [...(inp.files || [])]; res(many ? l : l[0] || null); inp.remove(); });
    document.body.append(inp); inp.click();
  });
  const b64of = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const blobOf = (b64, type) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
  // Cuadernos con todo lo que necesitan: el PDF original (si es un PDF) y cada imagen insertada
  const okCrop = c => Array.isArray(c) && c.length === 4 && c.every(v => typeof v === "number" && v >= 0 && v <= 1) && c[2] > .01 && c[3] > .01 && c[0] + c[2] <= 1.0001 && c[1] + c[3] <= 1.0001;
  const needOf = nb => { const out = []; const seen = new Set(); if (nb.kind === "pdf") { out.push([nb.id, "pdf"]); seen.add(nb.id); } for (const pg of nb.pages || []) for (const im of (pg.im || [])) if (im && im.id && !seen.has(im.id)) { seen.add(im.id); out.push([im.id, "img"]); } return out; };
  const missLine = (title, miss) => h("li", null, h("b", { "data-no-i18n": "" }, title), ": ",
    miss.pdf ? h("span", null, "falta el PDF original") : null, miss.pdf && miss.imgs ? " · " : null,
    miss.imgs ? h("span", null, miss.imgs === 1 ? "falta 1 imagen" : "faltan " + miss.imgs + " imágenes") : null);
  // pregunta con botones; resuelve con la clave elegida (o null si se cierra)
  const ask = (title, body, btns) => new Promise(res => {
    let done = false; const end = v => { if (done) return; done = true; m.remove(); res(v); };
    const m = modal(title, ...body, h("div", { class: "row nb-mrow" }, btns.map(([k, t, pri]) => h("button", { class: "btn" + (pri ? " pri" : ""), onclick: () => end(k) }, t))));
    m.addEventListener("click", e => { if (e.target === m) end(null); });
    new MutationObserver((_, o) => { if (!m.isConnected) { o.disconnect(); end(null); } }).observe(document.body, { childList: true });
  });
  /* Copia de seguridad. Antes, si no se podía leer un PDF o una imagen, la copia salía sin él, decía «lista» y
     apuntaba la fecha de última copia; y al importar, un adjunto que faltaba o no se podía escribir se saltaba en
     silencio con «1 cuaderno importado». Ahora se avisa de lo que falta antes de seguir, la fecha solo se apunta
     con una copia completa, cada cuaderno se escribe con sus archivos en una sola transacción (o todo o nada) y
     volver a importar la misma versión recupera los archivos que falten en el dispositivo. */
  async function exportAll() {
    if (ED) await ED.flush();
    const list = (await NB.all()).map(nb => UNSAVED.has(nb.id) ? UNSAVED.get(nb.id).nb : nb);
    UNSAVED.forEach((u, id) => { if (!list.some(n => n.id === id)) list.push(u.nb); });
    if (!list.length) { toast("Aún no tienes cuadernos que guardar"); return; }
    const blobs = {}, lacking = [];
    for (const nb of list) {
      const miss = { pdf: false, imgs: 0 };
      for (const [id, k] of needOf(nb)) {
        if (blobs[id]) continue;
        let d = null; const b = await BLOB.get(id).catch(() => null);
        if (b) d = await b64of(b).catch(() => null);
        if (d == null) { if (k === "pdf") miss.pdf = true; else miss.imgs++; continue; }
        blobs[id] = k === "pdf" ? d : { t: b.type || "image/jpeg", d };
      }
      if (miss.pdf || miss.imgs) lacking.push([nb.title, miss]);
    }
    if (lacking.length) {
      const go = await ask("La copia saldría incompleta", [
        h("p", { class: "muted small" }, "No se pueden leer estos archivos en este dispositivo. Si sigues, la copia no los incluirá y no contará como copia completa."),
        h("ul", { class: "small" }, lacking.map(([t, m]) => missLine(t, m)))],
        [[null, "Cancelar"], ["go", "Exportar igualmente", true]]);
      if (go !== "go") return;
    }
    const blob = new Blob([JSON.stringify({ app: "estudiapp-apuntes", v: 1, at: Date.now(), notebooks: list, blobs })], { type: "application/json" });
    const ok = await saveFile("estudiapp-apuntes-" + todayKey() + ".json", blob, "json").catch(() => false);
    if (!ok) return;
    if (lacking.length) toast("Copia guardada, pero incompleta", 4200);
    else { lsSet("hub-nb-backup", Date.now()); toast("Copia de seguridad lista"); }
    render();
  }
  // escribe un cuaderno y sus archivos en una sola transacción: si falla algo (p. ej. falta espacio), no queda nada a medias
  const putTogether = (nb, files) => openDB().then(d => new Promise((res, rej) => {
    const t = d.transaction(["nb", "blob"], "readwrite");
    const bs = t.objectStore("blob"); files.forEach(([id, b]) => bs.put(b, id));
    if (nb) t.objectStore("nb").put(encNB(nb));
    t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error);
  }));
  async function importAll() {
    const f = await pickFile(".json,application/json"); if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch (e) { toast("Ese archivo no es una copia de tus apuntes"); return; }
    const list = (data && data.app === "estudiapp-apuntes" && Array.isArray(data.notebooks) ? data.notebooks : []).map(sane).filter(Boolean);
    if (!list.length) { toast("Ese archivo no es una copia de tus apuntes"); return; }
    const have = new Map((await NB.all()).map(n => [n.id, n]));
    const blobs = data.blobs && typeof data.blobs === "object" ? data.blobs : {};
    const fromCopy = (id, k) => {
      try {
        const e = blobs[id];
        if (k === "pdf") return typeof e === "string" && e ? blobOf(e, "application/pdf") : null;
        return e && typeof e.d === "string" && e.d ? blobOf(e.d, typeof e.t === "string" && /^image\//.test(e.t) ? e.t : "image/jpeg") : null;
      } catch (er) { return null; } // base64 roto
    };
    const plan = [];
    for (const n of list) {
      const local = have.get(n.id), newer = !local || local.updated < n.updated;
      const files = [], miss = { pdf: false, imgs: 0 };
      for (const [id, k] of needOf(n)) {
        const b = fromCopy(id, k);
        const here = !!(await BLOB.get(id).catch(() => null));
        if (b) { if (newer || !here) files.push([id, b]); }
        else if (!here) { if (k === "pdf") miss.pdf = true; else miss.imgs++; }
      }
      if (newer) plan.push({ nb: n, files, miss, partial: miss.pdf || miss.imgs > 0 });
      else if (files.length) plan.push({ nb: null, files, title: n.title }); // misma versión: solo se reparan los archivos que faltan aquí
    }
    const partial = plan.filter(p => p.partial);
    let takePartial = false;
    if (partial.length) {
      const c = await ask("A esta copia le faltan archivos", [
        h("p", { class: "muted small" }, "Estos cuadernos se pueden importar sin lo que falta (se conservan los trazos y el texto) o dejarse fuera. Los que tengas ya en este dispositivo no se tocan."),
        h("ul", { class: "small" }, partial.map(p => missLine(p.nb.title, p.miss)))],
        [[null, "Cancelar"], ["all", "Importar también estos"], ["ok", "Importar solo los completos", true]]);
      if (!c) return;
      takePartial = c === "all";
    }
    let full = 0, part = 0, fixed = 0, failed = 0, left = 0;
    for (const p of plan) {
      if (p.partial && !takePartial) { left++; continue; }
      try { await putTogether(p.nb, p.files); if (!p.nb) fixed++; else if (p.partial) part++; else full++; }
      catch (e) { failed++; }
    }
    askPersist(); await loadList();
    const got = full + part;
    if (got) toast(got === 1 ? "1 cuaderno importado" : got + " cuadernos importados");
    if (part) toast(part === 1 ? "1 de ellos sin algún archivo" : part + " de ellos sin algún archivo", 4200);
    if (fixed) toast(fixed === 1 ? "Recuperados los archivos que faltaban en 1 cuaderno" : "Recuperados los archivos que faltaban en " + fixed + " cuadernos", 4200);
    if (failed) toast(failed === 1 ? "No se pudo guardar 1 cuaderno. Puede que falte espacio: libéralo y vuelve a importar la copia." : "No se pudieron guardar " + failed + " cuadernos. Puede que falte espacio: libéralo y vuelve a importar la copia.", 6500);
    if (!got && !fixed && !failed) toast(left ? "No se importó nada: a los cuadernos nuevos de esa copia les faltan archivos" : "Ya tenías todo lo que hay en esa copia", 4200);
    render();
  }

  /* ---------- pdf.js (vendor/, con el CDN de respaldo) ---------- */
  const CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(); }; document.head.append(s); });
  let pdfP = null;
  const loadPdfLib = () => pdfP || (pdfP = (async () => {
    if (!window.pdfjsLib) { try { await loadScript("vendor/pdf.min.js"); } catch (e) { await loadScript(CDN + "pdf.min.js"); } }
    if (!window.pdfjsLib) throw 0;
    // con un servidor (web, Android, Windows) pdf.js trabaja en un hilo aparte y no congela la página
    if (!window.pdfjsWorker && !pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = /^file:/.test(location.protocol) || window.__HUB_STANDALONE__ ? CDN + "pdf.worker.min.js" : new URL("vendor/pdf.worker.min.js", location.href).href;
  })().catch(e => { pdfP = null; throw "No se pudo cargar el lector de PDF. Revisa tu conexión y vuelve a intentarlo."; }));
  const openPdf = async blob => { await loadPdfLib(); return pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; };

  async function importPdf(file) {
    if (!file) return;
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast("Eso no es un PDF"); return; }
    const prog = h("div", { class: "modal nb-modal" }, h("div", { class: "glass card stack" }, h("h2", null, "Abriendo PDF"), h("p", { class: "muted small" }, file.name), h("div", { class: "mbar" }, h("i", { style: { width: "4%" } }))));
    document.body.append(prog); const bar = prog.querySelector(".mbar i");
    try {
      const doc = await openPdf(file);
      const n = Math.min(doc.numPages, 600); const pages = [];
      let thumbURL = null;
      for (let i = 1; i <= n; i++) {
        const page = await doc.getPage(i); const vp = page.getViewport({ scale: 1 });
        const pg = { s: [], h: Math.round(PW * vp.height / vp.width), pdf: i };
        try { const tc = await page.getTextContent(); const t = tc.items.map(it => it.str + (it.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ").trim(); if (t) pg.pt = t.slice(0, 30000); } catch (e) { }
        if (i === 1) {
          const c = document.createElement("canvas"), sc = 320 / vp.width; c.width = 320; c.height = Math.round(vp.height * sc);
          const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
          try { await page.render({ canvasContext: g, viewport: page.getViewport({ scale: sc }) }).promise; thumbURL = c.toDataURL("image/jpeg", .72); } catch (e) { }
          c.width = c.height = 0;
        }
        page.cleanup(); pages.push(pg);
        bar.style.width = Math.round(4 + 92 * i / n) + "%";
      }
      doc.destroy();
      const sid = lsGet("hub-nb-sid", ""); const nb = blankNB({ kind: "pdf", title: file.name.replace(/\.pdf$/i, "").slice(0, 120) || "PDF", sid: SIDS.includes(sid) ? sid : null, paper: "blank", bg: "white", pages });
      if (thumbURL) nb.thumb = thumbURL;
      await BLOB.put(nb.id, file.slice(0, file.size, "application/pdf")); await NB.put(nb); askPersist();
      (LIST = LIST || []).push(nb); prog.remove();
      if (doc.numPages > n) toast("Solo se han abierto las primeras " + n + " páginas");
      location.hash = "apuntes/" + nb.id;
    } catch (e) {
      prog.remove(); toast(typeof e === "string" ? e : /password/i.test(String(e && (e.name || e.message))) ? "Ese PDF tiene contraseña" : "No se pudo abrir ese PDF");
    }
  }

  /* ---------- dibujo ---------- */
  // k = píxeles de lienzo por unidad de página
  /* ---------- gestos con el lápiz: formas, tachones ---------- */
  const ptsOf = p => { const o = []; for (let q = 0; q < p.length; q += 3) o.push([p[q], p[q + 1]]); return o; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const segDist = (pt, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L)) : 0; return Math.hypot(pt[0] - a[0] - t * dx, pt[1] - a[1] - t * dy); };
  function rdp(pts, eps) { // simplificación de Ramer–Douglas–Peucker
    if (pts.length < 3) return pts.slice();
    let md = 0, mi = 0; for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > md) { md = d; mi = i; } }
    if (md <= eps) return [pts[0], pts[pts.length - 1]];
    const a = rdp(pts.slice(0, mi + 1), eps), b = rdp(pts.slice(mi), eps); return a.slice(0, -1).concat(b);
  }
  // ¿qué forma quería dibujar? línea, triángulo, rectángulo/cuadrilátero, elipse/círculo o polilínea recta (o nada)
  function recognize(pts) {
    const n = pts.length; if (n < 5) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, L = 0;
    pts.forEach((q, i) => { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; if (i) L += dist(q, pts[i - 1]); });
    const w = x1 - x0, hh = y1 - y0, diag = Math.hypot(w, hh); if (diag < 14) return null;
    const A = pts[0], B = pts[n - 1], chord = dist(A, B);
    // línea: nada se aparta del segmento de extremo a extremo
    let dev = 0; pts.forEach(q => { dev = Math.max(dev, segDist(q, A, B)); });
    if (chord > .8 * L && dev < Math.max(4, .07 * chord)) {
      let a = A.slice(), b = B.slice(); const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, m = ((ang % 90) + 90) % 90;
      if (m < 6 || m > 84) { if (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])) { const y = (a[1] + b[1]) / 2; a[1] = b[1] = y; } else { const x = (a[0] + b[0]) / 2; a[0] = b[0] = x; } } // casi horizontal o vertical: recta del todo
      return { kind: "line", pts: [a, b], closed: false };
    }
    const closed = chord < Math.max(18, .22 * L) && L > 1.6 * diag;
    if (closed) {
      const ring = pts.concat([pts[0]]); let poly = rdp(ring, Math.max(5, .085 * diag));
      if (poly.length > 2 && dist(poly[0], poly[poly.length - 1]) < .2 * diag) poly = poly.slice(0, -1);
      // une esquinas casi en línea
      for (let changed = true; changed && poly.length > 3;) { changed = false; for (let i = 0; i < poly.length; i++) { const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length]; if (segDist(b, a, c) < .06 * diag) { poly.splice(i, 1); changed = true; break; } } }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = w / 2, ry = hh / 2;
      let err = 0; pts.forEach(q => { err += Math.abs(Math.hypot((q[0] - cx) / Math.max(1, rx), (q[1] - cy) / Math.max(1, ry)) - 1); }); err /= n;
      if ((poly.length === 3 || poly.length === 4) && !(err < .07)) {
        if (poly.length === 4) {
          const ok = poly.every((q, i) => { const r2 = poly[(i + 1) % 4], a = Math.abs(Math.atan2(r2[1] - q[1], r2[0] - q[0]) * 180 / Math.PI) % 90; return a < 14 || a > 76; });
          if (ok) return { kind: "rect", pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true };
        }
        return { kind: poly.length === 3 ? "triangle" : "quad", pts: poly, closed: true };
      }
      if (err < .14) {
        let Rx = rx, Ry = ry; if (Math.abs(rx - ry) / Math.max(rx, ry) < .18) Rx = Ry = (rx + ry) / 2;
        const N = Math.max(28, Math.round(Math.PI * (Rx + Ry) / 5)), o = [];
        for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2 - Math.PI / 2; o.push([cx + Rx * Math.cos(t), cy + Ry * Math.sin(t)]); }
        return { kind: Rx === Ry ? "circle" : "ellipse", pts: o, closed: false, smooth: true };
      }
      return null;
    }
    // abierta: tramos rectos (flecha, ángulo, zigzag de pocos tramos)
    const poly = rdp(pts, Math.max(4, .06 * diag));
    if (poly.length <= 4) { let e2 = 0; pts.forEach(q => { let m = 1e9; for (let i = 1; i < poly.length; i++) m = Math.min(m, segDist(q, poly[i - 1], poly[i])); e2 = Math.max(e2, m); }); if (e2 < Math.max(5, .08 * diag)) return { kind: "poly", pts: poly, closed: false }; }
    return null;
  }
  // puntos del trazo a partir de la forma: tramos rectos con puntos cada ~5 unidades (así el trazo pinta esquinas limpias)
  function shapePoints(sh, pr) {
    const v = sh.closed ? sh.pts.concat([sh.pts[0]]) : sh.pts, o = [];
    if (sh.smooth) { v.forEach(q => o.push(+q[0].toFixed(1), +q[1].toFixed(1), pr)); return o; }
    for (let i = 1; i < v.length; i++) {
      const a = v[i - 1], b = v[i], m = Math.max(1, Math.round(dist(a, b) / 5));
      for (let j = i === 1 ? 0 : 1; j <= m; j++) { const t = j / m; o.push(+(a[0] + (b[0] - a[0]) * t).toFixed(1), +(a[1] + (b[1] - a[1]) * t).toFixed(1), pr); }
    }
    return o;
  }
  // tachón: ida y vuelta muchas veces sobre una zona (≥ 4 cambios de sentido en el eje largo y mucho recorrido)
  // tachón: va y viene varias veces. Vale en zigzag a lo largo (ida y vuelta sobre la palabra) o de arriba abajo
  // mientras avanza (lo típico al tachar una palabra), aunque sea lento o con pocas pasadas.
  function isScribble(pts) {
    const n = pts.length; if (n < 10) return false;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, L = 0;
    pts.forEach((q, i) => { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; if (i) L += dist(q, pts[i - 1]); });
    const ext = [x1 - x0, y1 - y0], big = Math.max(ext[0], ext[1]); if (big < 10) return false;
    // vueltas en un eje: cuántas veces cambia de sentido recorriendo al menos f × la extensión en ese eje
    const revs = (ax, f) => {
      const thr = Math.max(3, f * ext[ax]); let dir = 0, e0 = pts[0][ax], rev = 0;
      for (let i = 1; i < n; i++) {
        const v = pts[i][ax];
        if (dir === 0) { if (v - e0 > thr) { dir = 1; e0 = v; } else if (e0 - v > thr) { dir = -1; e0 = v; } }
        else if (dir === 1) { if (v > e0) e0 = v; else if (e0 - v > thr) { rev++; dir = -1; e0 = v; } }
        else { if (v < e0) e0 = v; else if (v - e0 > thr) { rev++; dir = 1; e0 = v; } }
      }
      return rev;
    };
    const lng = ext[0] >= ext[1] ? 0 : 1, sht = 1 - lng;
    // ida y vuelta a lo largo: 3 cambios de sentido (4 pasadas) bastan
    if (revs(lng, .22) >= 3 && L > 2.4 * big) return true;
    // zigzag de arriba abajo mientras avanza: muchas pasadas casi de todo el alto, y bastante más tinta que una línea
    if (ext[sht] >= 8 && revs(sht, .55) >= 5 && L > 1.15 * (ext[0] + ext[1]) + 3 * ext[sht]) return true;
    return false;
  }
  // from/to: solo los tramos [from, to) (para pintar a trozos); tail: cerrar con el último tramo recto (por defecto si es el trazo entero)
  // trazos levantados por el lazo: la tinta de la página no los pinta (los pinta la capa de la selección)
  let HIDE = null;
  function drawStroke(g, st, k, bg, from, to, tail) {
    const p = st.p, n = p.length / 3; if (!n) return;
    if (HIDE && HIDE.has(st) && !(g.canvas && g.canvas.classList && g.canvas.classList.contains("nb-selc"))) return;
    g.lineCap = g.lineJoin = "round"; g.strokeStyle = g.fillStyle = colorOf(st, bg);
    if (under(st)) {
      g.globalAlpha = st.k === "imp" ? (isDark(bg) ? .4 : .3) : isDark(bg) ? .42 : .36; g.lineWidth = st.w * k;
      g.beginPath(); g.moveTo(p[0] * k, p[1] * k);
      if (n === 1) g.lineTo(p[0] * k + .1, p[1] * k);
      for (let i = 1; i < n - 1; i++) { const x = p[i * 3], y = p[i * 3 + 1]; g.quadraticCurveTo(x * k, y * k, (x + p[i * 3 + 3]) / 2 * k, (y + p[i * 3 + 4]) / 2 * k); }
      if (n > 1) g.lineTo(p[(n - 1) * 3] * k, p[(n - 1) * 3 + 1] * k);
      g.stroke(); g.globalAlpha = 1;
      if (st.k === "imp") { // insignia "!" al principio de la marca
        const r = 11 * k, x = p[0] * k, y = p[1] * k - st.w * k / 2 - r * .4;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = IMP; g.fill();
        g.fillStyle = "#fff"; g.font = "800 " + (15 * k) + "px " + TXFONT; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("!", x, y + k); g.textAlign = "start";
      }
      return;
    }
    // bolígrafo: grosor casi fijo; pluma: grosor según presión y dirección (plumín a 45°)
    const nib = st.k === "nib";
    const wAt = pr => Math.max(.7, st.w * k * (nib ? .55 + .7 * pr : .8 + .35 * pr));
    const dirF = i => { // media de los últimos tramos para que el grosor cambie suave
      let a = 0, c = 0;
      // |sin(θ − 45°)| = |dy − dx| / (√2 · L): lo mismo que con atan2 + sin, sin trigonometría (es lo más repetido al pintar)
      for (let j = Math.max(1, i - 2); j <= i; j++) { const dx = p[j * 3] - p[j * 3 - 3], dy = p[j * 3 + 1] - p[j * 3 - 2]; if (dx || dy) { a += Math.abs(dy - dx) / (Math.SQRT2 * Math.sqrt(dx * dx + dy * dy)); c++; } }
      return c ? .28 + 1.05 * a / c : 1;
    };
    if (n === 1) { g.beginPath(); g.arc(p[0] * k, p[1] * k, wAt(p[2]) / 2, 0, 7); g.fill(); return; }
    // tramos: del punto medio anterior al siguiente, curvando por el punto real (trazo suave, grosor por presión)
    const start = Math.max(1, from || 1);
    let px = p[(start - 1) * 3], py = p[(start - 1) * 3 + 1];
    let mx = start === 1 ? px : (p[(start - 2) * 3] + px) / 2, my = start === 1 ? py : (p[(start - 2) * 3 + 1] + py) / 2;
    let openW = -1; const end = to ? Math.min(n, to) : n, doTail = tail != null ? tail : !from;
    for (let i = start; i < end; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], nx = (px + x) / 2, ny = (py + y) / 2;
      const w = wAt((p[i * 3 + 2] + p[i * 3 - 1]) / 2) * (nib ? dirF(i) : 1);
      if (openW < 0 || Math.abs(w - openW) >= .35) {
        if (openW >= 0) g.stroke();
        g.lineWidth = openW = w;
        g.beginPath(); g.moveTo(mx * k, my * k);
      }
      g.quadraticCurveTo(px * k, py * k, nx * k, ny * k);
      mx = nx; my = ny; px = x; py = y;
    }
    if (doTail) {
      if (openW < 0) { g.lineWidth = wAt(p[(n - 1) * 3 + 2]); g.beginPath(); g.moveTo(mx * k, my * k); }
      g.lineTo(px * k, py * k); g.stroke();
    } else if (openW >= 0) g.stroke();
  }
  // subrayados debajo, tinta encima: el subrayador nunca tapa lo escrito
  function drawPage(g, page, k, bg) {
    page.s.forEach(st => { if (under(st)) drawStroke(g, st, k, bg); });
    page.s.forEach(st => { if (!under(st)) drawStroke(g, st, k, bg); });
  }
  // texto partido en líneas que caben en el ancho del cuadro (igual que en pantalla, aproximadamente)
  function wrapText(g, text, maxW) {
    const out = [];
    text.split("\n").forEach(par => {
      let line = "";
      par.split(/(\s+)/).forEach(w => {
        const t = line + w;
        if (line && g.measureText(t.trimEnd()).width > maxW) { out.push(line.trimEnd()); line = w.trimStart(); }
        else line = t;
      });
      out.push(line);
    });
    return out;
  }
  const imgUrlCache = new Map();
  function imgUrlFor(id) {
    if (!imgUrlCache.has(id)) imgUrlCache.set(id, BLOB.get(id).then(b => b ? URL.createObjectURL(b) : null).catch(() => null));
    return imgUrlCache.get(id);
  }
  async function drawImages(g, page, k) {
    if (!page.im || !page.im.length) return;
    for (const im of page.im) {
      try {
        const url = await imgUrlFor(im.id); if (!url) continue;
        const el = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
        const c = im.c || [0, 0, 1, 1], nw = el.naturalWidth, nh = el.naturalHeight;
        g.save(); g.translate((im.x + im.w / 2) * k, (im.y + im.h / 2) * k); if (im.r) g.rotate(im.r * Math.PI / 180);
        g.drawImage(el, c[0] * nw, c[1] * nh, c[2] * nw, c[3] * nh, -im.w / 2 * k, -im.h / 2 * k, im.w * k, im.h * k); g.restore();
      } catch (e) { }
    }
  }
  async function compressImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const el = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const maxDim = 1600, sc = Math.min(1, maxDim / Math.max(el.naturalWidth || 1, el.naturalHeight || 1));
      const w = Math.max(1, Math.round(el.naturalWidth * sc)), h = Math.max(1, Math.round(el.naturalHeight * sc));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(el, 0, 0, w, h);
      const isPng = /png|webp/i.test(file.type || "");
      const blob = await new Promise(r => c.toBlob(r, isPng ? "image/png" : "image/jpeg", .86));
      c.width = c.height = 0;
      return { blob: blob || file, w, h };
    } finally { URL.revokeObjectURL(url); }
  }
  function drawTexts(g, page, k, bg) {
    (page.x || []).forEach(t => {
      // misma línea base que el cuadro en pantalla (con "top" el texto exportado salía un poco más arriba)
      g.fillStyle = inkOf(t.c, bg); g.font = "500 " + (t.z * k) + "px " + TXFONT; g.textBaseline = "alphabetic";
      wrapText(g, t.v, t.w * k).forEach((ln, j) => g.fillText(ln, t.x * k, (t.y + baseOf(t) + j * lhOf(t)) * k));
    });
  }
  function paperStyle(el, nb, u) {
    el.dataset.paper = nb.paper; el.dataset.bg = nb.bg;
    el.style.setProperty("--u", String(u)); el.style.backgroundColor = bgHex(nb.bg);
    const sp = paperSpec(nb); el.classList.toggle("nb-red", sp.red); el.classList.toggle("nb-mg", !!sp.mx);
    [["g", sp.gap], ["lw", sp.lw], ["r", sp.r], ["mt", sp.mt], ["mb", sp.mb], ["mx", sp.mx], ["off", sp.off]].forEach(([k2, v]) => el.style.setProperty("--p" + k2, String(v)));
    el.style.setProperty("--line", sp.line); el.style.setProperty("--dot", sp.dot); el.style.setProperty("--redc", sp.redc);
  }
  // papel dibujado en un lienzo (para exportar a PDF)
  function drawPaper(g, nb, k, wpx, hpx) {
    g.fillStyle = bgHex(nb.bg); g.fillRect(0, 0, wpx, hpx);
    if (!GAPS[nb.paper]) return;
    const sp = paperSpec(nb), L = Math.max(1, sp.lw * k), G = sp.gap * k;
    const x0 = sp.mx * k, x1 = wpx - sp.mx * k, y0 = sp.mt * k, y1 = hpx - sp.mb * k;
    g.fillStyle = sp.line;
    if (nb.paper === "lines") for (let y = sp.off * k; y <= hpx; y += G) g.fillRect(0, y - L, wpx, L);
    if (nb.paper === "grid") {
      const o = sp.off * k;
      for (let y = y0 + o; y < y1; y += G) g.fillRect(x0, y, x1 - x0, L);
      for (let x = x0 + o; x < x1; x += G) g.fillRect(x, y0, L, y1 - y0);
      if (sp.mx) { g.fillRect(x1 - L, y0, L, y1 - y0); g.fillRect(x0, y1 - L, x1 - x0, L); }
    }
    if (nb.paper === "dots") { g.fillStyle = sp.dot; for (let y = y0 + G / 2; y < y1; y += G) for (let x = x0 + G / 2; x < x1; x += G) { g.beginPath(); g.arc(x, y, sp.r * k, 0, 7); g.fill(); } }
    if (sp.red) { g.fillStyle = sp.redc; g.fillRect(88 * k, 0, Math.max(1, 1.6 * k), hpx); }
  }
  const thumbIO = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const box = e.target; thumbIO.unobserve(box);
    const nb = box._nb; if (!nb || box._drawn) return; box._drawn = true;
    const pg = nb.pages[0] || { s: [] };
    const w = 150, k = w / PW, c = box._c; const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = w * dpr; c.height = Math.round(phOf(pg) * k * dpr);
    const g = c.getContext("2d"); g.scale(dpr, dpr); drawPage(g, pg, k, nb.bg); drawTexts(g, pg, k, nb.bg);
  }), { rootMargin: "200px 0px" });
  function thumb(nb) {
    const pg = nb.pages[0] || { s: [] };
    const w = 150, k = w / PW, c = h("canvas", { class: "nb-thumbc" });
    const box = h("div", { class: "nb-thumb nb-paper" + (nb.kind === "pdf" ? " pdf" : "") }, c); paperStyle(box, nb, k);
    if (nb.thumb && pg.pdf) box.style.backgroundImage = "url(" + nb.thumb + ")";
    if (nb.kind === "pdf") box.append(h("span", { class: "nb-badge" }, "PDF"));
    box._nb = nb; box._c = c; thumbIO.observe(box);
    return box;
  }

  /* ---------- exportar como PDF ---------- */
  // PDF mínimo: una imagen JPEG por página (fiel a lo que ves: papel o PDF, tinta y texto)
  async function exportPdf(nb, doc, onProg) {
    const enc = new TextEncoder(); const parts = []; const offs = []; let len = 0;
    const add = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; add(n + " 0 obj\n"); body.forEach(add); add("\nendobj\n"); };
    add("%PDF-1.4\n"); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
    const N = nb.pages.length, kids = [];
    for (let i = 0; i < N; i++) kids.push((3 + i * 3) + " 0 R");
    obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
    obj(2, ["<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + N + " >>"]);
    const WPX = 1240, k = WPX / PW;
    for (let i = 0; i < N; i++) {
      const pg = nb.pages[i], hu = phOf(pg), HPX = Math.round(hu * k);
      const c = document.createElement("canvas"); c.width = WPX; c.height = HPX; const g = c.getContext("2d");
      if (pg.pdf && doc) {
        g.fillStyle = "#fff"; g.fillRect(0, 0, WPX, HPX);
        try { const page = await doc.getPage(pg.pdf); const vp1 = page.getViewport({ scale: 1 }); await page.render({ canvasContext: g, viewport: page.getViewport({ scale: WPX / vp1.width }) }).promise; page.cleanup(); } catch (e) { }
      } else drawPaper(g, pg.pdf ? { paper: "blank", bg: "white" } : nb, k, WPX, HPX);
      await drawImages(g, pg, k);
      drawPage(g, pg, k, pg.pdf ? "white" : nb.bg); drawTexts(g, pg, k, pg.pdf ? "white" : nb.bg);
      const jpg = new Uint8Array(await (await new Promise(r => c.toBlob(r, "image/jpeg", .86))).arrayBuffer());
      c.width = c.height = 0;
      const pn = 3 + i * 3, W = 595.28, H = +(595.28 * hu / PW).toFixed(2);
      const content = "q " + W + " 0 0 " + H + " 0 0 cm /Im0 Do Q";
      obj(pn, ["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /Im0 " + (pn + 2) + " 0 R >> >> /Contents " + (pn + 1) + " 0 R >>"]);
      obj(pn + 1, ["<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream"]);
      obj(pn + 2, ["<< /Type /XObject /Subtype /Image /Width " + WPX + " /Height " + HPX + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n", jpg, "\nendstream"]);
      onProg && onProg((i + 1) / N);
      await new Promise(r => setTimeout(r, 0));
    }
    const total = 3 + N * 3, xref = len;
    add("xref\n0 " + total + "\n0000000000 65535 f \n");
    for (let n = 1; n < total; n++) add(String(offs[n]).padStart(10, "0") + " 00000 n \n");
    add("trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
  }

  /* ---------- "Lo importante": marcas de examen ---------- */
  // cada trazo del marcador es una zona (caja en unidades de página); las que se tocan se juntan
  function marksOf(nb) {
    const out = [];
    nb.pages.forEach((pg, pi) => {
      let boxes = [];
      pg.s.forEach(st => {
        if (st.k !== "imp") return;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (let q = 0; q < st.p.length; q += 3) { x0 = Math.min(x0, st.p[q]); x1 = Math.max(x1, st.p[q]); y0 = Math.min(y0, st.p[q + 1]); y1 = Math.max(y1, st.p[q + 1]); }
        const pad = st.w / 2 + 8; let b = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
        // una raya vertical en el margen marca las líneas de al lado: la zona ocupa todo el ancho
        if (b[2] - b[0] < 90 && b[3] - b[1] > 110) b = [0, b[1], PW, b[3]];
        boxes.push([Math.max(0, b[0]), Math.max(0, b[1]), Math.min(PW, b[2]), Math.min(phOf(pg), b[3])]);
      });
      for (let merged = true; merged;) {
        merged = false;
        for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) { boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; boxes.splice(j, 1); merged = true; break; }
        }
      }
      boxes.sort((a, b) => a[1] - b[1]).forEach(box => out.push({ nb, pi, pg, box }));
    });
    return out;
  }
  const docCache = new Map();
  const docFor = id => { if (!docCache.has(id)) docCache.set(id, BLOB.get(id).then(b => b ? openPdf(b) : null).catch(() => null)); return docCache.get(id); };
  const dropDocs = () => { docCache.forEach(p => p.then(d => { try { d && d.destroy(); } catch (e) { } })); docCache.clear(); };
  // texto del PDF y de los cuadros de texto dentro de una zona
  async function textIn(nb, pg, box) {
    const out = [];
    if (pg.pdf) {
      try {
        const doc = await docFor(nb.id);
        if (doc) {
          const page = await doc.getPage(pg.pdf), vp = page.getViewport({ scale: 1 }), s = PW / vp.width, tc = await page.getTextContent();
          for (const it of tc.items) {
            if (!it.str || !it.str.trim()) continue;
            const t = it.transform, [px, py] = vp.convertToViewportPoint(t[4], t[5]);
            const hh = Math.hypot(t[2], t[3]) * s, cx = px * s + (it.width || 0) * s / 2, cy = py * s - hh / 2;
            if (cx >= box[0] && cx <= box[2] && cy >= box[1] && cy <= box[3]) out.push(it.str);
          }
        }
      } catch (e) { }
    }
    (pg.x || []).forEach(t => { const y1 = t.y + lhOf(t) * Math.max(1, t.v.split("\n").length); if (t.x <= box[2] && t.x + t.w >= box[0] && t.y <= box[3] && y1 >= box[1]) out.push(t.v); });
    return out.join(" ").replace(/\s+/g, " ").trim();
  }
  const hasInkIn = (pg, box) => pg.s.some(st => st.k === "pen" && st.p.some((v, q) => q % 3 === 0 && v >= box[0] && v <= box[2] && st.p[q + 1] >= box[1] && st.p[q + 1] <= box[3]));
  // dibuja una zona de una página (PDF o papel, tinta y texto) en un lienzo
  async function paintRegion(nb, pg, box, maxW, maxH) {
    const bw = box[2] - box[0], bh = box[3] - box[1];
    const k = Math.min(maxW / bw, maxH ? maxH / bh : 9, 2);
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bw * k)); c.height = Math.max(1, Math.round(bh * k));
    const g = c.getContext("2d"); g.translate(-box[0] * k, -box[1] * k);
    const bg = pg.pdf ? "white" : nb.bg;
    if (pg.pdf) {
      g.fillStyle = "#fff"; g.fillRect(box[0] * k, box[1] * k, bw * k, bh * k);
      try {
        const doc = await docFor(nb.id), page = doc && await doc.getPage(pg.pdf);
        if (page) { const vp1 = page.getViewport({ scale: 1 }); await page.render({ canvasContext: g, viewport: page.getViewport({ scale: PW * k / vp1.width }) }).promise; }
      } catch (e) { }
    } else drawPaper(g, nb, k, PW * k, phOf(pg) * k);
    await drawImages(g, pg, k);
    drawPage(g, pg, k, bg); drawTexts(g, pg, k, bg);
    return c;
  }
  const jpeg64 = c => c.toDataURL("image/jpeg", .82).split(",")[1];
  function pageCanvas(nb, pg, w) { return paintRegion(nb, pg, [0, 0, PW, phOf(pg)], w); }

  /* ---------- preguntas desde tus apuntes ---------- */
  // fuentes: zonas importantes primero (con su texto, o su imagen si es letra a mano) y, si se pide, el resto de páginas
  async function gatherSources(nbs, onlyImp) {
    const secs = [], imgs = []; let chars = 0;
    const MAXC = 60000, MAXI = 8;
    for (const nb of nbs) for (const m of marksOf(nb)) {
      const text = await textIn(nb, m.pg, m.box), ink = hasInkIn(m.pg, m.box);
      const label = nb.title + ", pág. " + (m.pi + 1);
      if (text && chars < MAXC) { secs.push({ imp: true, label, text }); chars += text.length; }
      if (ink && imgs.length < MAXI) imgs.push({ imp: true, label, data: jpeg64(await paintRegion(nb, m.pg, m.box, 900, 700)) });
    }
    if (!onlyImp) for (const nb of nbs) for (let pi = 0; pi < nb.pages.length; pi++) {
      const pg = nb.pages[pi], label = nb.title + ", pág. " + (pi + 1);
      const text = [pg.pt || "", (pg.x || []).map(t => t.v).join("\n")].join("\n").trim();
      if (text && chars < MAXC) { const t = text.slice(0, MAXC - chars); secs.push({ imp: false, label, text: t }); chars += t.length; }
      else if (!text && pg.s.filter(st => st.k === "pen").length >= 5 && imgs.length < MAXI) imgs.push({ imp: false, label, data: jpeg64(await pageCanvas(nb, pg, 900)) });
    }
    return { secs, imgs };
  }
  const parseArr = txt => {
    if (Array.isArray(txt)) return txt; if (txt && typeof txt === "object") return txt.preguntas || [];
    const s = String(txt || ""), a = s.indexOf("["), b = s.lastIndexOf("]");
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { throw { code: "parse" }; }
  };
  async function genFromNotes(sid, nbs, onlyImp) {
    if (!CAP.sample) throw { code: "not_granted" };
    const temas = (SUBJ[sid] && SUBJ[sid].temas) || [];
    if (!temas.length) throw { msg: "Esta asignatura aún no tiene temas a los que añadir preguntas." };
    const { secs, imgs } = await gatherSources(nbs, onlyImp);
    if (!secs.length && !imgs.length) throw { msg: onlyImp ? "Aún no has marcado nada como importante en esta asignatura." : "No hay nada escrito en estos apuntes todavía." };
    const all = [...secs, ...imgs]; const N = Math.min(10, Math.max(5, all.length * 2));
    const anyImp = all.some(x => x.imp);
    const ref = (x, i) => "[" + (i + 1) + "] " + (x.imp ? "IMPORTANTE (el profesor dijo que entra en el examen) · " : "") + x.label;
    const prompt = `Eres profesor de "${SUBJ[sid].nombre}"${courseCtx()}. Abajo tienes los apuntes de un estudiante${imgs.length ? " (texto y fotos de partes escritas a mano)" : ""}, en secciones numeradas.${anyImp ? " Las secciones marcadas IMPORTANTE son lo que el profesor dijo que entra en el examen: al menos la mitad de las preguntas deben salir de ellas." : ""}
Genera ${N} preguntas NUEVAS de tipo test en español, estilo examen, basadas SOLO en estos apuntes: no inventes datos que no estén. Si algo escrito a mano no se lee, no preguntes por ello.
Temas de la asignatura (elige el id del más adecuado para cada pregunta): ${temas.map(t => t.id + " = " + t.titulo).join(" | ")}
Devuelve SOLO un array JSON de objetos {"tema": id del tema, "q": enunciado (texto plano, puedes usar <code>), "opts": [4 opciones], "ok": índice 0-3 de la correcta (varíalo), "exp": explicación breve, "dif": 1, 2 o 3, "ref": número de la sección de la que sale}.

${secs.map((x, i) => ref(x, i) + "\n" + x.text).join("\n\n")}`;
    let arr;
    if (imgs.length) {
      const content = [{ type: "text", text: prompt + "\n\nFotos:" }];
      imgs.forEach((x, j) => { content.push({ type: "text", text: ref(x, secs.length + j) }); content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: x.data } }); });
      content.push({ type: "text", text: "Responde únicamente con el JSON, sin texto alrededor ni bloques de código." });
      try { arr = parseArr(await CAP.sample([{ role: "user", content }])); }
      catch (e) { if (!secs.length || (e && e.code === "rate_limited")) throw e; arr = parseArr(await askJSON(prompt, "default")); } // sin imágenes si este entorno no las acepta
    } else arr = parseArr(await askJSON(prompt, "default"));
    const ids = temas.map(t => t.id);
    const ok = (Array.isArray(arr) ? arr : []).filter(q => q && q.q && Array.isArray(q.opts) && q.opts.length === 4 && q.ok >= 0 && q.ok < 4).map(q => {
      const src = all[(q.ref | 0) - 1];
      return { tema: ids.includes(q.tema) ? q.tema : ids[0], q: esc(String(q.q)).replace(/&lt;(\/?)code&gt;/g, "<$1code>"), opts: q.opts.map(String), ok: +q.ok, exp: esc(String(q.exp || "")),
        src: "Tus apuntes" + (src ? " · " + src.label + (src.imp ? " · ★ importante" : "") : ""), dif: Math.max(1, Math.min(3, +q.dif || 2)), notes: 1 };
    });
    if (!ok.length) throw { code: "parse" };
    ok.forEach(q => { const gk = sid + ":g" + q.tema; (S.gen[gk] = S.gen[gk] || []).push(q); });
    S.gens++; persist(["core", sid]); if (typeof checkAchievements === "function") checkAchievements();
    return ok.length;
  }
  async function runGen(btn, sid, nbs, onlyImp) {
    const lab = btn.lastChild, old = lab.textContent; btn.disabled = true; lab.textContent = "Generando…";
    try {
      if (ED) await ED.flush();
      const n = await genFromNotes(sid, nbs, onlyImp);
      toast("<b>" + n + " preguntas</b> nuevas en el test de " + esc(SUBJ[sid].corto || SUBJ[sid].nombre)); lab.textContent = "Añadidas ✓";
      return true;
    } catch (e) { toast(esc(e && e.msg ? e.msg : claudeErr(e))); btn.disabled = false; lab.textContent = old; return false; }
  }
  const genHint = () => h("p", { class: "tiny muted" }, "Para generar preguntas hace falta la IA: conéctala en Ajustes (OpenRouter o Gemini son gratis) o abre Estudiapp dentro de Claude.");

  function renderImp(v) {
    v.append(h("div", { class: "spread", style: { flexWrap: "wrap", gap: "12px" } }, h("h1", null, "Apuntes"), null), libTabs("imp"));
    if (!LIST) { v.append(h("p", { class: "muted" }, "Cargando…")); loadList().then(() => { if (route().page === "apuntes/importante") render(); }); return; }
    const items = LIST.flatMap(marksOf);
    if (!items.length) {
      v.append(h("div", { class: "glass card stack nb-empty" }, icon("star", "width:38px;height:38px;color:" + IMP), h("h3", null, "Marca lo que entra en el examen"),
        h("p", { class: "muted" }, "Cuando el profe diga “esto entra”, usa el marcador Importante (la estrella) en tu cuaderno o PDF. Aquí verás todo lo marcado por asignatura y podrás sacar preguntas de ello.")));
      return;
    }
    const groups = new Map(); [...SIDS, null].forEach(s => groups.set(s, []));
    items.forEach(m => groups.get(groups.has(m.nb.sid) ? m.nb.sid : null).push(m));
    const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target._fill && e.target._fill(); }), { rootMargin: "200px" });
    const used = [...groups].filter(([, l]) => l.length), f = curFilter(used);
    const chips = chipRow(used, f, items.length, k => { lsSet("hub-nb-filter", k); render(); });
    if (chips) v.append(h("div", { class: "nb-filter" }, chips));
    groups.forEach((list, sid) => {
      if (!list.length || (f !== "all" && fKey(sid) !== f)) return;
      const nbs = [...new Set(list.map(m => m.nb))];
      const gb = sid && CAP.sample ? h("button", { class: "btn claude sm" }, icon("spark"), h("span", null, "Generar preguntas de lo importante")) : null;
      if (gb) gb.addEventListener("click", () => runGen(gb, sid, nbs, true));
      v.append(h("div", { class: "nb-sec" }, h("span", { class: "dot", style: { background: sid ? SUBJ_META[sid].color : "var(--faint)" } }), h("h3", null, sid ? SUBJ[sid].nombre : "Sin asignatura"), h("span", { class: "muted small" }, String(list.length)), h("span", { style: { flex: 1 } }), gb));
      if (!sid) v.append(h("p", { class: "tiny muted" }, "Asigna una asignatura a estos cuadernos (botón ··· en Cuadernos) para sacar preguntas."));
      else if (!CAP.sample) v.append(genHint());
      const g = h("div", { class: "nb-impgrid" });
      list.forEach(m => {
        const pic = h("div", { class: "nb-imppic" }), txt = h("p", { class: "small nb-imptxt" });
        const card = h("a", { class: "glass nb-impcard", href: "#apuntes/" + m.nb.id + "/" + (m.pi + 1) }, pic, h("div", { class: "nb-impmeta" }, h("b", { "data-no-i18n": "1" }, m.nb.title), h("span", { class: "tiny muted" }, "pág. " + (m.pi + 1))), txt);
        card._fill = async () => {
          const c = await paintRegion(m.nb, m.pg, m.box, Math.min(560, (pic.clientWidth || 320) * Math.min(2, devicePixelRatio || 1)), 520); c.className = "nb-impc"; pic.append(c);
          const t = await textIn(m.nb, m.pg, m.box); if (t) txt.textContent = t.length > 220 ? t.slice(0, 220) + "…" : t;
        };
        io.observe(card); g.append(card);
      });
      v.append(g);
    });
  }
  function libTabs(on) {
    const n = LIST ? LIST.reduce((a, nb) => a + marksOf(nb).length, 0) : 0;
    return h("div", { class: "nb-tabs", role: "tablist" },
      h("a", { href: "#apuntes", class: on === "lib" ? "on" : "", role: "tab" }, icon("notebook"), "Cuadernos"),
      h("a", { href: "#apuntes/importante", class: on === "imp" ? "on" : "", role: "tab" }, icon("star"), "Lo importante", n ? h("span", { class: "nb-n" }, String(n)) : null));
  }

  /* ---------- biblioteca (#apuntes) ---------- */
  const subjName = sid => sid && SUBJ[sid] ? (SUBJ[sid].corto || SUBJ[sid].nombre) : "Sin asignatura";
  const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "ahora" : m < 60 ? "hace " + m + " min" : m < 1440 ? "hace " + Math.round(m / 60) + " h" : m < 2880 ? "ayer" : new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" }); };
  const pickPdf = () => pickFile("application/pdf,.pdf").then(importPdf);
  function renderLib(v) {
    const head = h("div", { class: "spread", style: { flexWrap: "wrap", gap: "12px" } }, h("h1", null, "Apuntes"),
      h("div", { class: "row" },
        h("button", { class: "btn ghost sm", onclick: backupModal }, icon("cloud"), "Copia de seguridad"),
        h("button", { class: "btn", onclick: pickPdf }, icon("pdf"), "Abrir PDF"),
        h("button", { class: "btn pri", onclick: () => newModal() }, icon("plus"), "Nuevo cuaderno")));
    v.append(head);
    if (LIST && !listErr) v.append(libTabs("lib"));
    if (!LIST) { v.append(h("p", { class: "muted" }, "Cargando tus cuadernos…")); loadList().then(() => { if (route().page === "apuntes") render(); }); return; }
    if (listErr) { v.append(h("div", { class: "glass card stack" }, h("h3", null, "No se pueden guardar apuntes aquí"), h("p", { class: "muted" }, "Este navegador no deja guardar datos (¿modo privado?). Abre Estudiapp en la app o en una ventana normal."))); return; }
    const last = lsGet("hub-nb-backup", 0), newest = LIST.reduce((a, n) => Math.max(a, n.updated), 0);
    v.append(h("p", { class: "small muted nb-local" }, icon("shield", "width:16px;height:16px"),
      "Tus apuntes se guardan solo en este dispositivo. ", last && last >= newest ? "Copia de seguridad al día." : h("a", { href: "javascript:void 0", onclick: exportAll }, LIST.length ? "Haz una copia de seguridad" : "")));
    if (!LIST.length) {
      v.append(h("div", { class: "glass card stack nb-empty" }, icon("notebook", "width:40px;height:40px;opacity:.7"), h("h3", null, "Tu primer cuaderno"),
        h("p", { class: "muted" }, "Escribe con el lápiz o el dedo, elige el papel y organízalo por asignatura. También puedes abrir el PDF de clase y escribir encima."),
        h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => newModal() }, icon("plus"), "Crear cuaderno"), h("button", { class: "btn", onclick: pickPdf }, icon("pdf"), "Abrir PDF")),
        h("p", { class: "tiny muted hidem" }, "También puedes arrastrar un PDF aquí.")));
      return;
    }
    const groups = new Map(); [...SIDS, null].forEach(s => groups.set(s, []));
    LIST.slice().sort((a, b) => b.updated - a.updated).forEach(n => groups.get(groups.has(n.sid) ? n.sid : null).push(n));
    const used = [...groups].filter(([, l]) => l.length);
    let f = curFilter(used);
    const body = h("div", { class: "nb-libbody" });
    const fill = () => {
      body.replaceChildren();
      const q = norm(NBQ.trim());
      if (q) { // búsqueda: todas las asignaturas, una sola cuadrícula
        const hits = LIST.filter(nb => norm(nb.title).includes(q) || norm(subjName(nb.sid)).includes(q)).sort((a, b) => b.updated - a.updated);
        if (f !== "all") body.append(h("p", { class: "tiny muted nb-none" }, "Buscando en todas las asignaturas"));
        body.append(hits.length ? gridOf(hits) : h("p", { class: "muted nb-none" }, "Ningún cuaderno se llama así."));
        return;
      }
      if (f !== "all") { const [sid, list] = used.find(([k]) => fKey(k) === f); body.append(secHead(sid, list.length), gridOf(list)); return; }
      if (LIST.length > 4 && used.length > 1) {
        const rec = LIST.slice().sort((a, b) => b.updated - a.updated).slice(0, 4);
        body.append(h("div", { class: "nb-sec" }, icon("clock", "width:17px;height:17px;opacity:.7"), h("h3", null, "Seguir donde lo dejaste")), h("div", { class: "nb-shelf nb-rec" }, rec.map(nb => card(nb, true))));
      }
      used.forEach(([sid, list]) => {
        const more = h("button", { class: "nb-all", onclick: () => setF(fKey(sid)) }, "Ver todo", icon("chev", "width:15px;height:15px"));
        body.append(secHead(sid, list.length, used.length > 1 ? more : null), used.length > 1 ? h("div", { class: "nb-shelf" }, list.map(nb => card(nb))) : gridOf(list));
      });
    };
    const setF = k => { f = k; lsSet("hub-nb-filter", k); chips && chips.querySelectorAll("button").forEach(b => { b.classList.toggle("on", b.dataset.k === k); b.setAttribute("aria-selected", String(b.dataset.k === k)); }); fill(); scrollTo({ top: 0, behavior: "smooth" }); };
    const chips = chipRow(used, f, LIST.length, setF);
    const search = LIST.length > 8 ? h("label", { class: "nb-search" }, icon("search", "width:17px;height:17px"),
      h("input", { type: "search", placeholder: "Buscar cuaderno…", "aria-label": "Buscar cuaderno", value: NBQ, oninput: e => { NBQ = e.target.value; fill(); } })) : null;
    if (chips || search) v.append(h("div", { class: "nb-filter" }, search, chips));
    v.append(body); fill();
  }
  /* filtro por asignatura (compartido entre Cuadernos y Lo importante, se recuerda en el dispositivo) */
  let NBQ = "";
  const fKey = sid => sid || "none";
  const norm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function curFilter(used) { const k = lsGet("hub-nb-filter", "all"); return used.some(([sid]) => fKey(sid) === k) ? k : "all"; }
  function chipRow(used, f, total, pick) {
    if (used.length < 2) return null;
    const b = (k, ...kids) => h("button", { class: f === k ? "on" : "", "data-k": k, role: "tab", "aria-selected": String(f === k), onclick: () => pick(k) }, ...kids);
    return h("div", { class: "nb-chips", role: "tablist", "aria-label": "Filtrar por asignatura" },
      b("all", "Todas", h("span", { class: "nb-cn" }, String(total))),
      used.map(([sid, list]) => b(fKey(sid), h("span", { class: "dot", style: { background: sid ? SUBJ_META[sid].color : "var(--faint)" } }), subjName(sid), h("span", { class: "nb-cn" }, String(list.length)))));
  }
  function secHead(sid, n, extra) {
    return h("div", { class: "nb-sec" }, h("span", { class: "dot", style: { background: sid ? SUBJ_META[sid].color : "var(--faint)" } }), h("h3", null, sid ? SUBJ[sid].nombre : "Sin asignatura"), h("span", { class: "muted small" }, String(n)), extra ? h("span", { style: { flex: 1 } }) : null, extra);
  }
  const gridOf = list => h("div", { class: "nb-grid" }, list.map(nb => card(nb)));
  function card(nb, withSubj) {
    return h("a", { class: "nb-card", href: "#apuntes/" + nb.id, title: nb.title },
      thumb(nb),
      h("div", { class: "nb-cardmeta" }, h("b", { "data-no-i18n": "1" }, nb.title),
        h("span", { class: "tiny muted" }, withSubj ? [h("i", { class: "nb-sdot", style: { background: nb.sid && SUBJ_META[nb.sid] ? SUBJ_META[nb.sid].color : "var(--faint)" } }), subjName(nb.sid) + " · " + ago(nb.updated)] : nb.pages.length + (nb.pages.length === 1 ? " página · " : " páginas · ") + ago(nb.updated)),
        h("button", { class: "nb-more", "aria-label": "Opciones del cuaderno", onclick: e => { e.preventDefault(); e.stopPropagation(); optsModal(nb); } }, icon("dots3"))));
  }
  // arrastrar PDF a la biblioteca (web y app de Windows)
  const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
  document.addEventListener("dragover", e => { if (route().page === "apuntes" && hasFiles(e)) { e.preventDefault(); document.documentElement.classList.add("nb-drop"); } });
  document.addEventListener("dragleave", e => { if (!e.relatedTarget) document.documentElement.classList.remove("nb-drop"); });
  document.addEventListener("drop", e => {
    document.documentElement.classList.remove("nb-drop");
    if (route().page !== "apuntes" || !hasFiles(e)) return;
    e.preventDefault(); const f = [...e.dataTransfer.files].find(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (f) importPdf(f); else toast("Arrastra un PDF");
  });

  function modal(title, ...body) {
    const m = h("div", { class: "modal nb-modal", onclick: e => { if (e.target === m) m.remove(); } },
      h("div", { class: "glass card stack" }, h("h2", null, title), ...body));
    document.body.append(m); return m;
  }
  function subjSelect(val) {
    const s = h("select", { class: "nb-in" }, h("option", { value: "" }, "Sin asignatura"), SIDS.map(sid => h("option", { value: sid }, SUBJ[sid].nombre)));
    s.value = val || ""; return s;
  }
  function choice(opts, val, onPick, mk) {
    const box = h("div", { class: "nb-choice", role: "radiogroup" });
    const paint = () => box.querySelectorAll("button").forEach(b => { const on = b.dataset.v === val; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    opts.forEach(o => box.append(h("button", { type: "button", role: "radio", "data-v": o[0], onclick: () => { val = o[0]; paint(); onPick(val); } }, mk(o), h("span", null, o[1]))));
    paint(); return box;
  }
  function paperPickers(state, onChange) {
    state.ps = psSane(state.ps);
    const sw = (o, cls, u) => { const d = h("i", { class: "nb-sw nb-paper" + (cls ? " " + cls : "") }); paperStyle(d, Object.assign({ ps: state.ps }, o), u || .055); return d; };
    let pBox, bBox;
    const prev = h("div", { class: "nb-pprev" });
    const opts = h("div", { class: "nb-popts" });
    const changed = () => { redraw(); onChange && onChange(); };
    const seg = (lab, key, names) => h("div", { class: "nb-segrow" }, h("span", { class: "small muted" }, lab),
      h("div", { class: "nb-seg", role: "radiogroup", "aria-label": lab }, names.map((n, i) => h("button", { type: "button", role: "radio", class: state.ps[key] === i ? "on" : "", "aria-checked": String(state.ps[key] === i), onclick: () => { state.ps[key] = i; changed(); } }, n))));
    function redraw() {
      pBox.querySelectorAll(".nb-sw").forEach((d, i) => paperStyle(d, { paper: PAPERS[i][0], bg: state.bg, ps: state.ps }, .055));
      prev.replaceChildren(sw({ paper: state.paper, bg: state.bg }, "big", .13));
      opts.replaceChildren();
      if (state.paper === "blank") { opts.append(h("p", { class: "tiny muted" }, "La hoja lisa no tiene ajustes. Elige rayas, cuadros o puntos para cambiar la separación y el grosor.")); return; }
      const dots = state.paper === "dots";
      opts.append(
        seg("Separación", "g", ["Estrecha", "Normal", "Amplia"]),
        seg(dots ? "Tamaño" : "Grosor", "t", dots ? ["Pequeño", "Normal", "Grande"] : ["Fino", "Normal", "Marcado"]),
        h("label", { class: "nb-chk" }, h("input", { type: "checkbox", checked: state.ps.m, onchange: e => { state.ps.m = e.target.checked; changed(); } }),
          h("span", { class: "small" }, state.paper === "lines" ? "Margen rojo a la izquierda" : "Dejar margen en los bordes")));
    }
    pBox = choice(PAPERS, state.paper, v => { state.paper = v; changed(); }, o => sw({ paper: o[0], bg: state.bg }));
    bBox = choice(BGS, state.bg, v => { state.bg = v; changed(); }, o => sw({ paper: "blank", bg: o[0] }, "dot"));
    bBox.classList.add("nb-bgs"); bBox.querySelectorAll("button").forEach((b, i) => { b.title = BGS[i][1]; b.setAttribute("aria-label", BGS[i][1]); });
    redraw();
    return [h("label", { class: "small muted" }, "Papel"), pBox, h("div", { class: "nb-pset" }, opts, prev), h("label", { class: "small muted" }, "Color"), bBox];
  }
  function newModal(sid) {
    const st = { paper: lsGet("hub-nb-paper", "lines"), bg: lsGet("hub-nb-bg", "white"), ps: lsGet("hub-nb-ps", null) };
    const name = h("input", { class: "nb-in", value: (document.documentElement.lang === "en" ? "Notes " : "Apuntes ") + new Date().toLocaleDateString("es-ES", { day: "numeric", month: "short" }), maxlength: 120, "aria-label": "Nombre del cuaderno" });
    const subj = subjSelect(sid || (route().page === "apuntes" ? lsGet("hub-nb-sid", "") : ""));
    const go1 = async () => {
      const nb = blankNB({ title: name.value.trim() || "Apuntes", sid: subj.value || null, paper: st.paper, bg: st.bg, ps: psSane(st.ps) });
      lsSet("hub-nb-paper", st.paper); lsSet("hub-nb-bg", st.bg); lsSet("hub-nb-ps", psSane(st.ps)); lsSet("hub-nb-sid", subj.value);
      try { await NB.put(nb); } catch (e) { toast("No se pudo crear el cuaderno"); return; }
      askPersist(); (LIST = LIST || []).push(nb); m.remove(); location.hash = "apuntes/" + nb.id;
    };
    name.addEventListener("keydown", e => { if (e.key === "Enter") go1(); });
    const m = modal("Nuevo cuaderno", h("label", { class: "small muted" }, "Nombre"), name, h("label", { class: "small muted" }, "Asignatura"), subj,
      ...paperPickers(st), h("div", { class: "row nb-mrow" }, h("button", { class: "btn ghost", onclick: () => m.remove() }, "Cancelar"), h("button", { class: "btn pri", onclick: go1 }, "Crear")));
    setTimeout(() => { name.focus(); name.select(); }, 50);
  }
  function optsModal(nb) {
    const name = h("input", { class: "nb-in", value: nb.title, maxlength: 120, "aria-label": "Nombre" });
    const subj = subjSelect(nb.sid);
    const save = async () => {
      nb.title = name.value.trim() || nb.title; nb.sid = subj.value || null; nb.updated = Date.now();
      await NB.put(nb).catch(() => toast("No se pudo guardar")); m.remove(); render();
    };
    const del = h("button", { class: "btn ghost nb-del", onclick: async () => {
      if (!del.classList.contains("sure")) { del.classList.add("sure"); del.lastChild.textContent = "Pulsa otra vez para borrarlo"; return; }
      await NB.del(nb.id).catch(() => { }); LIST = (LIST || []).filter(n => n.id !== nb.id); m.remove(); toast("Cuaderno eliminado"); render();
    } }, icon("x"), h("span", null, "Eliminar cuaderno"));
    name.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    const m = modal(nb.kind === "pdf" ? "PDF" : "Cuaderno", h("label", { class: "small muted" }, "Nombre"), name, h("label", { class: "small muted" }, "Asignatura"), subj,
      h("div", { class: "row nb-mrow" }, del, h("button", { class: "btn pri", onclick: save }, "Guardar")));
  }
  function backupModal() {
    const last = lsGet("hub-nb-backup", 0);
    const m = modal("Copia de seguridad",
      h("p", { class: "muted small" }, "Tus apuntes viven solo en este dispositivo. Si desinstalas la app o borras sus datos, se pierden. Guarda una copia en un archivo (incluye tus PDF) y, si hace falta, impórtala aquí o en otro dispositivo."),
      last ? h("p", { class: "tiny muted" }, "Última copia: " + new Date(last).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })) : null,
      h("div", { class: "row nb-mrow" }, h("button", { class: "btn", onclick: () => { m.remove(); importAll(); } }, "Importar copia"), h("button", { class: "btn pri", onclick: () => { m.remove(); exportAll(); } }, "Exportar copia")));
  }

  /* ---------- editor (#apuntes/<id>) ---------- */
  let ED = null;
  let INKCLIP = null; // trazos copiados con el lazo (selCopy), para pegarlos en cualquier cuaderno
  /* La hoja de respuesta de los ejercicios (inkPad, practice.js) también los recibe: se puede pegar en ella lo copiado
     (manteniéndola pulsada o con su botón «Del cuaderno»), arrastrar la selección del lazo hasta ella o mandarla con
     «A la hoja». Así se resuelve en el cuaderno y se pasa a limpio la hoja que corrige la IA. pw: ancho de la página. */
  const setInkClip = c => { INKCLIP = c; try { document.dispatchEvent(new CustomEvent("hub-inkclip")); } catch (e) { } };
  window.__HUB_INKCLIP__ = () => INKCLIP;
  // la hoja de respuesta que hay en pantalla (en el panel de estudio): la de debajo del punto o la primera que se ve
  const inkPadAt = (x, y) => { for (const el of document.elementsFromPoint(x, y)) if (el.__inkDrop) return el; return null; };
  const inkPadShown = () => {
    const all = [...document.querySelectorAll(".ipad-c")].filter(c => c.__inkAdd && c.offsetParent);
    return all.find(c => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }) || all[0] || null;
  };
  /* Si al cerrar un cuaderno no se puede guardar (p. ej. falta espacio), antes el editor se destruía y los cambios
     se perdían. Ahora la última versión se queda en memoria: se reintenta cada 20 s, se usa al volver a abrir el
     cuaderno y entra en «Exportar copia». Un aviso fijo lo explica hasta que se guarda. */
  const UNSAVED = new Map(); let unsavedT = 0;
  function keepUnsaved(nb, pj) {
    UNSAVED.set(nb.id, { nb, pj });
    if (!unsavedT) unsavedT = setInterval(retryUnsaved, 20000);
    unsavedBar();
  }
  async function retryUnsaved() {
    for (const [id, u] of [...UNSAVED]) {
      if (ED && ED.nb.id === id) { UNSAVED.delete(id); continue; } // el editor abierto ya guarda esa versión
      try { await NB.put(u.nb, u.pj); UNSAVED.delete(id); if (LIST) { const i = LIST.findIndex(n => n.id === id); if (i >= 0) LIST[i] = u.nb; else LIST.push(u.nb); } } catch (e) { }
    }
    if (!UNSAVED.size) { clearInterval(unsavedT); unsavedT = 0; const b = document.getElementById("nbsavefail"); if (b) { b.remove(); toast("Cuaderno guardado"); } }
    else unsavedBar();
  }
  function unsavedBar() {
    if (document.getElementById("nbsavefail")) return;
    document.body.append(h("div", { id: "nbsavefail", class: "glass", role: "alert", style: { position: "fixed", left: "12px", right: "12px", bottom: "calc(" + barGap() + "px + env(safe-area-inset-bottom, 0px))", zIndex: "9999", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px", border: "1px solid var(--red)", maxWidth: "560px", margin: "0 auto" } },
      h("b", null, "Un cuaderno no se ha podido guardar"),
      h("span", { class: "small" }, "Puede que falte espacio en este dispositivo. No cierres la app: se reintentará solo, o exporta una copia ahora."),
      h("div", { class: "row" }, h("button", { class: "btn sm pri", onclick: () => retryUnsaved() }, "Reintentar"), h("button", { class: "btn sm", onclick: () => exportAll() }, "Exportar copia"))));
  }
  const prefs = Object.assign({ tool: "pen", lastW: "pen", pc: 0, pw: 1, nw: 1, hc: 0, hw: 1, tz: 1, ew: 1, es: ERASE_W[1], em: "stroke", hm: "smart", gest: true, ll: true, cw: {}, custom: [], finger: null }, lsGet("hub-nb-tools", {}));
  prefs.custom = (Array.isArray(prefs.custom) ? prefs.custom : []).filter(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, MAXCOL - 4);
  if (!cOk(prefs.pc)) prefs.pc = 0;
  if (!cOk(prefs.hc)) prefs.hc = 0;
  // 5 colores favoritos por utensilio (tinta: bolígrafo, pluma y texto; subrayador) y los últimos usados.
  // Un número es un color de serie (0-3, se adapta al papel oscuro); "#rrggbb" es un color propio.
  const favOk = (l, n) => Array.isArray(l) && l.length === 5 && l.every(c => cOk(c) && (typeof c === "string" || (c >= 0 && c < n)));
  const FAV0 = { ink: [0, 1, 2, 3, prefs.custom[0] || "#7c3aed"], hl: [0, 1, 2, 3, "#c084fc"] };
  prefs.fav = prefs.fav && typeof prefs.fav === "object" ? prefs.fav : {};
  if (!favOk(prefs.fav.ink, 4)) prefs.fav.ink = FAV0.ink.slice();
  if (!favOk(prefs.fav.hl, 4)) prefs.fav.hl = FAV0.hl.slice();
  prefs.recent = prefs.recent && typeof prefs.recent === "object" ? prefs.recent : {};
  ["ink", "hl"].forEach(k => { prefs.recent[k] = (Array.isArray(prefs.recent[k]) ? prefs.recent[k] : []).filter(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8); });
  const savePrefs = () => lsSet("hub-nb-tools", prefs);
  if (!prefs.cw || typeof prefs.cw !== "object") prefs.cw = {};
  // grosor de cada herramienta: el elegido con el deslizador (prefs.cw) o uno de los 3 rápidos
  const W_RANGE = { pen: [.8, 12, .1], nib: [1, 14, .1], hl: [6, 60, 1], text: [10, 48, 1], imp: [10, 60, 1] };
  const wOf = t => { const c = prefs.cw[t]; if (typeof c === "number" && W_RANGE[t]) return c;
    return t === "imp" ? IMP_W : t === "hl" ? HL_W[prefs.hw] : t === "nib" ? NIB_W[prefs.nw] : t === "text" ? TX_Z[prefs.tz] : PEN_W[prefs.pw]; };
  let penSeen = lsGet("hub-nb-pen", false);
  const fingerDraws = () => prefs.finger == null ? !penSeen : prefs.finger;

  let opening = null;
  async function openEditor(id, pageNo) {
    if (ED && ED.nb.id === id) { if (pageNo) ED.goPage(pageNo); return; }
    if (opening === id) return;
    opening = id;
    if (ED) ED.close(true);
    let nb = UNSAVED.has(id) ? UNSAVED.get(id).nb : null; if (!nb) try { nb = await NB.get(id); } catch (e) { }
    opening = null;
    if (!route().page.startsWith("apuntes/" + id)) return;
    if (!nb) { toast("Ese cuaderno ya no existe"); location.hash = "apuntes"; return; }
    if (ED) ED.close(true);
    ED = makeEditor(sane(nb) || blankNB({ id }));
    if (pageNo) ED.goPage(pageNo);
  }

  function makeEditor(nb) {
    const root = h("div", { class: "nb-ed noswipe", role: "application", "aria-label": "Cuaderno " + nb.title });
    const rail = h("aside", { class: "nb-rail", "aria-label": "Páginas del cuaderno" });
    const scroll = h("div", { class: "nb-scroll" });
    const body = h("div", { class: "nb-body" }, rail, scroll);
    const pagesBox = h("div", { class: "nb-pages" });
    const counter = h("button", { class: "nb-count glass", type: "button", title: "Ver barra de páginas", "aria-label": "Ver barra de páginas", onclick: () => toggleRail() });
    const zl = h("span", { class: "nb-zl" }, "100 %");
    const zoomBox = h("div", { class: "nb-zoom glass" },
      h("button", { class: "nb-tb", "aria-label": "Alejar", onclick: () => zoomTo(z / 1.25) }, icon("minus")),
      h("button", { class: "nb-zlb", "aria-label": "Ajustar al ancho", title: "Ajustar al ancho", onclick: () => zoomTo(1) }, zl),
      h("button", { class: "nb-tb", "aria-label": "Acercar", onclick: () => zoomTo(z * 1.25) }, icon("plus")));
    scroll.append(pagesBox, h("div", { class: "nb-addpage" }, h("button", { class: "btn ghost sm", onclick: () => addPage() }, icon("plus"), "Añadir página")));
    const bar = h("div", { class: "nb-bar glass" });
    // los botones no roban el foco: así se puede cambiar el color o el tamaño del texto que escribes
    bar.addEventListener("pointerdown", e => { if (editing) e.preventDefault(); });
    root.append(body, bar, zoomBox, counter);
    const sy = window.scrollY; // al ocultar la app debajo se pierde el scroll: se recupera al salir
    document.body.append(root); document.documentElement.classList.add("nb-open");

    const undo = [], redo = [];
    let dirty = false, dirtySince = 0, saveT = 0, closed = false, base = 0, pw = 0, k = 1, z = 1, sv = null, ub = null, rb = null, pop = null, railOpen = false, selImg = null, cropping = null, imTap = null; // imTap: doble toque sobre una imagen = recortar
    let pdfDoc = null;
    const dpr = () => Math.min(2, devicePixelRatio || 1);
    const res = () => Math.min(dpr(), MAXPX / pw);   // resolución del lienzo (se limita con mucho zoom)
    const pages = []; // { el, pg, ink, pdfc, iml, tl, mounted }
    const inkPool = []; // lienzos libres para reutilizar (máx. 2)
    const hOf = P => Math.round(phOf(P.pg) * k);
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";

    /* --- guardar --- */
    // páginas ya convertidas a texto: solo se rehacen las que han cambiado (las visibles al tocar algo, o la indicada)
    const pjCache = new WeakMap(), pjDirty = new Set();
    const pjOf = pg => { let c = pjCache.get(pg); if (!c || pjDirty.has(pg)) { c = JSON.stringify(pg); pjCache.set(pg, c); } return c; };
    const flush = () => { clearTimeout(saveT); dirtySince = 0; if (!dirty) return Promise.resolve(); dirty = false; nb.updated = Date.now(); const copy = nb; const pj = nb.pages.map(pjOf); pjDirty.clear(); return NB.put(copy, pj).then(() => { if (sv && !dirty) sv.classList.remove("on"); if (LIST) { const i = LIST.findIndex(n => n.id === copy.id); if (i >= 0) LIST[i] = copy; else LIST.push(copy); } }).catch(() => { dirty = true; if (closed) keepUnsaved(copy, pj); else toast("No se pudo guardar el cuaderno"); }); };
    // guardado diferido: 4 s sin cambios (máx. 25 s escribiendo sin parar), nunca a mitad de trazo y en un hueco libre
    const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 2000 }) : f => setTimeout(f, 0);
    const schedule = () => {
      clearTimeout(saveT);
      if (!dirtySince) dirtySince = Date.now();
      const wait = Date.now() - dirtySince >= 25000 ? 400 : 4000;
      saveT = setTimeout(() => { if (cur.id != null) { schedule(); return; } idle(() => { if (cur.id != null) schedule(); else flush(); }); }, wait);
    };
    // en ratos libres, se convierten de antemano las páginas a texto: así el primer guardado no lo hace todo de golpe
    let pre = 0; const prep = () => { if (closed) return; while (pre < nb.pages.length && pjCache.has(nb.pages[pre])) pre++; if (pre >= nb.pages.length) return; if (cur.id == null) pjOf(nb.pages[pre]); idle(prep); };
    setTimeout(() => idle(prep), 1500);
    const touch = pg => { dirty = true; if (pg) pjDirty.add(pg); pages.forEach(P => { if (P.mounted || P === cur.P) pjDirty.add(P.pg); }); schedule(); if (sv) sv.classList.add("on"); if (ub) { ub.disabled = !undo.length; rb.disabled = !redo.length; } };

    /* --- páginas --- */
    function layout() {
      clearSel();
      const W = scroll.clientWidth; base = Math.max(240, Math.min(W - (W < 600 ? 16 : 48), 940)); pw = Math.round(base * z); k = pw / PW;
      zl.textContent = Math.round(z * 100) + " %";
      pages.forEach(P => { sizePage(P); if (P.mounted) mount(P, true); });
    }
    function sizePage(P) {
      const pdf = !!P.pg.pdf; P.el.classList.toggle("nb-paper", !pdf); P.el.classList.toggle("pdf", pdf);
      P.el.style.width = pw + "px"; P.el.style.height = hOf(P) + "px";
      if (pdf) { P.el.style.setProperty("--u", String(k)); P.el.style.backgroundColor = "#fff"; delete P.el.dataset.paper; P.el.dataset.bg = "white"; }
      else paperStyle(P.el, nb, k);
      paintImages(P); paintTexts(P);
    }
    function mkPage(pg) {
      const el = h("div", { class: "nb-page" }); const P = { el, pg, ink: null, pdfc: null, iml: h("div", { class: "nb-iml" }), tl: h("div", { class: "nb-tl" }), mounted: false };
      el.append(P.iml, P.tl); el._P = P; sizePage(P); io.observe(el); return P;
    }
    const bgOf = P => P.pg.pdf ? "white" : nb.bg;
    function mount(P, force, sync) {
      if (P.mounted && !force) { if (sync && P.job) P.job.run(Infinity); return; }
      if (!pages.includes(P)) return;
      const r = res(), H = hOf(P), Wpx = Math.round(pw * r), Hpx = Math.round(H * r);
      // reservar la memoria de un lienzo de página (~20 MB en una tablet) es lo más caro de montarla: se reutilizan
      // los lienzos de las páginas que salen de la vista y solo se redimensionan si cambia el tamaño
      if (!P.ink) { const j = inkPool.findIndex(c => c.width === Wpx && c.height === Hpx); P.ink = j >= 0 ? inkPool.splice(j, 1)[0] : inkPool.pop() || h("canvas", { class: "nb-ink" }); P.el.insertBefore(P.ink, P.el.querySelector(":scope > .nb-live, :scope > .nb-pred") || P.tl); }
      if (P.ink.width !== Wpx) P.ink.width = Wpx;
      if (P.ink.height !== Hpx) P.ink.height = Hpx;
      P.ink.style.width = pw + "px"; P.ink.style.height = H + "px";
      const g = P.ink.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, pw, H);
      P.mounted = true; inkJob(P, g, sync);
      if (P.pg.pdf) renderPdf(P);
    }
    // una página muy escrita tarda cientos de ms en pintarse: se pinta por tandas de ~8 ms por fotograma para que el
    // scroll, el zoom y abrir el cuaderno no se queden congelados. Antes de escribir en ella se termina de golpe.
    function inkJob(P, g, sync) {
      if (P.job) P.job.cancel();
      const all = P.pg.s; let n = 0; for (const st of all) n += st.p.length;
      const bg = bgOf(P);
      if (sync || n < 3 * 4000) { drawPage(g, P.pg, k, bg); return; }
      const order = all.filter(under).concat(all.filter(st => !under(st)));
      let i = 0, dead = false, raf = 0;
      const job = P.job = {
        cancel() { dead = true; cancelAnimationFrame(raf); if (P.job === job) P.job = null; },
        run(budget) {
          if (dead) return; const t = performance.now();
          while (i < order.length) { drawStroke(g, order[i++], k, bg); if ((i & 7) === 0 && performance.now() - t > budget) break; }
          if (i >= order.length) { job.cancel(); return; }
          raf = requestAnimationFrame(() => job.run(8));
        },
      };
      job.run(8);
    }
    // repinta solo un rectángulo (unidades de página) con los trazos que lo tocan: borrar o subrayar no repinta la página entera
    function redrawRect(P, b) {
      if (!P || !P.mounted || !P.ink) return;
      if (P.job) P.job.run(Infinity);
      const r = res(), g = P.ink.getContext("2d"), bg = bgOf(P);
      const px0 = Math.max(0, Math.floor(b[0] * k * r) - 1), py0 = Math.max(0, Math.floor(b[1] * k * r) - 1);
      const px1 = Math.min(P.ink.width, Math.ceil(b[2] * k * r) + 1), py1 = Math.min(P.ink.height, Math.ceil(b[3] * k * r) + 1);
      if (px1 <= px0 || py1 <= py0) return;
      // se pinta en un lienzo aparte del tamaño del rectángulo (sin clip, para que el suavizado de los bordes salga
      // exactamente igual que al pintar la página entera) y se copia encima de la zona borrada
      const M = 8, w = px1 - px0, hh = py1 - py0, sc = scratch(w + 2 * M, hh + 2 * M), sg = sc.getContext("2d");
      sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, w + 2 * M, hh + 2 * M); sg.setTransform(r, 0, 0, r, M - px0, M - py0);
      const u0 = (px0 - M) / (k * r), v0 = (py0 - M) / (k * r), u1 = (px1 + M) / (k * r), v1 = (py1 + M) / (k * r);
      const hits = P.pg.s.filter(st => { const q = padBox(st); return q[2] >= u0 && q[0] <= u1 && q[3] >= v0 && q[1] <= v1; });
      hits.forEach(st => { if (under(st)) drawStroke(sg, st, k, bg); });
      hits.forEach(st => { if (!under(st)) drawStroke(sg, st, k, bg); });
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(px0, py0, w, hh); g.drawImage(sc, M, M, w, hh, px0, py0, w, hh); g.restore();
    }
    let scr = null;
    const scratch = (w, hh) => { if (!scr) scr = document.createElement("canvas"); if (scr.width < w) scr.width = w; if (scr.height < hh) scr.height = hh; return scr; };
    // el PDF se vuelve a dibujar solo si cambia el tamaño (zoom), no con cada trazo
    function renderPdf(P) {
      if (!pdfDoc || !P.pg.pdf) return;
      const r = res(), W = Math.round(pw * r);
      if (P.pdfc && P.pdfW === W) return;
      if (P.task) { try { P.task.cancel(); } catch (e) { } P.task = null; }
      if (!P.pdfc) { P.pdfc = h("canvas", { class: "nb-pdfc" }); P.pdfc.getContext("2d", { alpha: false }); P.el.insertBefore(P.pdfc, P.el.firstChild); }
      const H = hOf(P); P.pdfW = W;
      pdfDoc.getPage(P.pg.pdf).then(page => {
        if (!P.mounted || P.pdfW !== W) return;
        const vp1 = page.getViewport({ scale: 1 }); const c = document.createElement("canvas"); c.width = W; c.height = Math.round(H * r);
        const task = P.task = page.render({ canvasContext: c.getContext("2d"), viewport: page.getViewport({ scale: W / vp1.width }) });
        return task.promise.then(() => {
          P.task = null; if (!P.mounted || P.pdfW !== W) { c.width = c.height = 0; return; }
          P.pdfc.width = c.width; P.pdfc.height = c.height; P.pdfc.getContext("2d").drawImage(c, 0, 0); c.width = c.height = 0;
          P.pdfc.style.width = pw + "px"; P.pdfc.style.height = H + "px";
        });
      }).catch(() => { });
    }
    function unmount(P) {
      if (!P.mounted || P === cur.P) return;
      if (P.job) P.job.cancel();
      if (P.ink) { P.ink.remove(); if (inkPool.length < 2) inkPool.push(P.ink); else P.ink.width = P.ink.height = 0; P.ink = null; }
      if (P.task) { try { P.task.cancel(); } catch (e) { } P.task = null; }
      if (P.pdfc) { P.pdfc.width = P.pdfc.height = 0; P.pdfW = 0; }
      P.mounted = false;
    }
    function redrawPage(i) { const P = pages[i]; if (P && P.mounted) mount(P, true); }
    const io = new IntersectionObserver(es => es.forEach(e => { const P = e.target._P; if (!P) return; if (e.isIntersecting) mount(P); else unmount(P); }), { root: scroll, rootMargin: "60% 0px" });
    function buildPages() { pagesBox.innerHTML = ""; pages.length = 0; nb.pages.forEach(pg => { const P = mkPage(pg); pages.push(P); pagesBox.append(P.el); }); }
    function insertPageEl(i, pg) { const P = mkPage(pg); pages.splice(i, 0, P); pagesBox.insertBefore(P.el, pagesBox.children[i] || null); return P; }
    function removePageEl(i) { const [P] = pages.splice(i, 1); io.unobserve(P.el); P.el.remove(); if (P.ink) P.ink.width = 0; if (P.pdfc) P.pdfc.width = 0; }
    function addPage(at) {
      const i = at == null ? nb.pages.length : at; const pg = { s: [] }; nb.pages.splice(i, 0, pg);
      const P = insertPageEl(i, pg);
      undo.push({ t: "page", i, pg }); redo.length = 0; touch(); updateCount();
      requestAnimationFrame(() => P.el.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }));
    }
    const curI = () => {
      if (!pages.length) return 0;
      const mid = scroll.scrollTop + scroll.clientHeight / 2;
      let lo = 0, hi = pages.length - 1, ans = 0;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (pages[m].el.offsetTop <= mid) { ans = m; lo = m + 1; } else hi = m - 1;
      }
      return ans;
    };
    let lastCount = "";
    function updateCount() {
      const i = curI(), txt = (i + 1) + " / " + pages.length;
      if (txt === lastCount && !railOpen) return; // se llama en cada fotograma de scroll: no tocar el DOM si no cambia
      lastCount = txt; counter.textContent = txt;
      if (railOpen) {
        rail.querySelectorAll(".nb-rItem").forEach((el, j) => {
          const on = j === i;
          el.classList.toggle("on", on);
          if (on) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
        });
      }
    }

    /* --- barra lateral de páginas (estilo PowerPoint) --- */
    const railIO = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const box = e.target; if (box._painted) return; box._painted = true;
      const idx = +box.dataset.idx; const P = pages[idx]; if (!P) return;
      const pg = P.pg, w = 132, rk = w / PW, rd = Math.min(2, devicePixelRatio || 1);
      const c = h("canvas"); c.width = Math.round(w * rd); c.height = Math.round(phOf(pg) * rk * rd);
      const g = c.getContext("2d"); g.scale(rd, rd);
      const paintRest = async () => {
        await drawImages(g, pg, rk);
        drawPage(g, pg, rk, bgOf(P)); drawTexts(g, pg, rk, bgOf(P));
        box.innerHTML = ""; box.append(c);
      };
      if (pg.pdf && pdfDoc) {
        g.fillStyle = "#fff"; g.fillRect(0, 0, w, phOf(pg) * rk);
        pdfDoc.getPage(pg.pdf).then(page => {
          const vp1 = page.getViewport({ scale: 1 });
          return page.render({ canvasContext: g, viewport: page.getViewport({ scale: w / vp1.width }) }).promise.then(() => page.cleanup());
        }).catch(() => { }).finally(paintRest);
      } else {
        drawPaper(g, pg.pdf ? { paper: "blank", bg: "white" } : nb, rk, w, phOf(pg) * rk);
        paintRest();
      }
    }), { root: rail, rootMargin: "200px 0px" });
    function buildRail() {
      railIO.disconnect(); rail.innerHTML = "";
      if (!railOpen) return;
      const active = curI();
      pages.forEach((P, i) => {
        const th = h("div", { class: "nb-rThumb", "data-idx": i, style: { aspectRatio: PW + "/" + phOf(P.pg) } });
        const item = h("button", {
          type: "button", class: "nb-rItem" + (i === active ? " on" : ""),
          onclick: () => {
            api.goPage(i + 1);
            if (root.clientWidth <= 760) toggleRail(false);
          }
        }, th, h("span", { class: "nb-rNum" }, String(i + 1)));
        rail.append(item); railIO.observe(th);
      });
      rail.append(h("button", { type: "button", class: "btn ghost sm nb-rAdd", onclick: () => { addPage(); buildRail(); } }, icon("plus"), "Página"));
      const curBtn = rail.children[active];
      if (curBtn) requestAnimationFrame(() => curBtn.scrollIntoView({ block: "nearest" }));
    }
    function toggleRail(force) {
      railOpen = typeof force === "boolean" ? force : !railOpen;
      root.classList.toggle("rail-on", railOpen);
      if (railOpen) buildRail(); else railIO.disconnect();
      if (root.clientWidth > 760) requestAnimationFrame(() => { layout(); updateCount(); });
      paintBar();
    }

    if (nb.kind === "pdf" || nb.pages.some(p => p.pdf)) {
      BLOB.get(nb.id).then(b => { if (!b) throw "missing"; return openPdf(b); }).then(d => {
        if (closed) { d.destroy(); return; } pdfDoc = d; pages.forEach(P => { if (P.mounted) renderPdf(P); });
      }).catch(e => toast(e === "missing" ? "No se encuentra el PDF original de este cuaderno" : typeof e === "string" ? e : "No se pudo abrir el PDF"));
    }

    /* --- zoom --- */
    const padTop = () => parseFloat(getComputedStyle(scroll).paddingTop) || 0;
    // cx, cy: punto de la pantalla que se queda quieto al hacer zoom
    function zoomTo(nz, cx, cy) {
      nz = Math.max(.5, Math.min(4, nz)); if (Math.abs(nz - z) < .001) { pagesBox.style.transform = ""; return; }
      const rc = scroll.getBoundingClientRect(); if (cx == null) { cx = rc.left + rc.width / 2; cy = rc.top + rc.height / 2; }
      pagesBox.style.transform = "";
      const pt = padTop(), ay = scroll.scrollTop + cy - rc.top - pt, f = nz / z;
      // en horizontal las páginas van centradas: se guarda la posición relativa a la página
      const l0 = pages.length ? pages[0].el.offsetLeft : 0, rel = (scroll.scrollLeft + cx - rc.left - l0) / Math.max(1, pw);
      z = nz; layout();
      const l1 = pages.length ? pages[0].el.offsetLeft : 0;
      scroll.scrollLeft = l1 + rel * pw - (cx - rc.left); scroll.scrollTop = ay * f + pt - (cy - rc.top);
      updateCount();
    }
    // vista previa barata mientras dura el gesto: se escala con CSS y al soltar se vuelve a dibujar
    function previewZoom(nz, cx, cy) {
      nz = Math.max(.5, Math.min(4, nz)); const rc = scroll.getBoundingClientRect();
      const ox = scroll.scrollLeft + cx - rc.left - pagesBox.offsetLeft, oy = scroll.scrollTop + cy - rc.top - pagesBox.offsetTop;
      pagesBox.style.transformOrigin = ox + "px " + oy + "px"; pagesBox.style.transform = "scale(" + (nz / z) + ")";
    }
    let wheelZ = 0, wheelT = 0, wheelAt = null;
    scroll.addEventListener("wheel", e => {
      if (!e.ctrlKey) return; e.preventDefault();
      if (!wheelZ) wheelZ = z; wheelZ = Math.max(.5, Math.min(4, wheelZ * Math.exp(-e.deltaY * .0025))); wheelAt = [e.clientX, e.clientY];
      previewZoom(wheelZ, e.clientX, e.clientY);
      clearTimeout(wheelT); wheelT = setTimeout(() => { const nz = wheelZ; wheelZ = 0; zoomTo(nz, wheelAt[0], wheelAt[1]); }, 160);
    }, { passive: false });

    /* --- imágenes insertadas --- */
    function setImgs(pg, list) {
      if (cropping) { const c0 = cropping; cropping = null; c0.P.iml.classList.remove("cropping"); } // deshacer en pleno recorte: se descarta
      if (list && list.length) pg.im = list.map(m => Object.assign({}, m));
      else delete pg.im;
      const P = pages.find(P => P.pg === pg);
      if (P) paintImages(P);
      if (railOpen) buildRail();
    }
    function selectImg(P, j) {
      if (selImg && selImg.P === P && selImg.j === j) return;
      const prev = selImg; selImg = P != null && j != null ? { P, j } : null;
      if (prev && prev.P !== P) paintImages(prev.P);
      if (P) paintImages(P);
    }
    // imagen: caja (x, y, w, h) sin girar, girada r grados alrededor de su centro; c = recorte [x, y, ancho, alto] en
    // fracciones de la original, que se guarda entera: se puede volver a recortar más grande sin reimportarla
    const imSnap = P => (P.pg.im || []).map(m => Object.assign({}, m, m.c ? { c: m.c.slice() } : {}));
    const imPush = (P, before) => { const after = imSnap(P); if (JSON.stringify(after) === JSON.stringify(before)) return false; undo.push({ t: "img", pg: P.pg, before, after }); redo.length = 0; touch(P.pg); if (railOpen) buildRail(); return true; };
    function placeImg(imgEl, im, w, h) {
      const c = im.c || [0, 0, 1, 1], W0 = w / c[2], H0 = h / c[3];
      Object.assign(imgEl.style, { position: "absolute", left: -c[0] * W0 + "px", top: -c[1] * H0 + "px", width: W0 + "px", height: H0 + "px", maxWidth: "none" });
    }
    function paintImages(P) {
      if (!P.iml) return;
      if (cropping && cropping.P === P) return;
      P.iml.innerHTML = "";
      (P.pg.im || []).forEach((im, j) => {
        const isSel = selImg && selImg.P === P && selImg.j === j;
        const imgEl = h("img", { alt: "Imagen", draggable: false });
        imgUrlFor(im.id).then(url => { if (url) imgEl.src = url; });
        const box = h("div", {
          class: "nb-im" + (isSel ? " sel" : ""), "data-j": j,
          style: { left: im.x * k + "px", top: im.y * k + "px", width: im.w * k + "px", height: im.h * k + "px", transform: im.r ? "rotate(" + im.r + "deg)" : "" }
        }, h("div", { class: "nb-im-clip" }, imgEl));
        const fit = () => { box.style.width = im.w * k + "px"; box.style.height = im.h * k + "px"; placeImg(imgEl, im, im.w * k, im.h * k); };
        fit();
        box.addEventListener("pointerdown", e => {
          if (e.target.closest(".nb-im-del, .nb-im-rsz, .nb-selh")) return;
          e.preventDefault(); e.stopPropagation();
          const now = performance.now();
          if (imTap && imTap.P === P && imTap.j === j && now - imTap.t < 350 && Math.hypot(e.clientX - imTap.x, e.clientY - imTap.y) < 30) { imTap = null; startCrop(P, j); return; }
          imTap = { P, j, t: now, x: e.clientX, y: e.clientY };
          selectImg(P, j);
          // seleccionarla vuelve a pintar las imágenes: el arrastre sigue en la caja nueva (en la vieja, ya fuera de la
          // página, setPointerCapture fallaba y la primera pulsación no movía la imagen)
          const el = box.isConnected ? box : P.iml.querySelector('.nb-im[data-j="' + j + '"]') || box;
          const before = imSnap(P);
          try { el.setPointerCapture(e.pointerId); } catch (er) { }
          const sx = e.clientX, sy = e.clientY, ox = im.x, oy = im.y;
          const mv = ev => {
            im.x = Math.max(0, Math.min(PW - im.w, ox + (ev.clientX - sx) / k));
            im.y = Math.max(0, Math.min(phOf(P.pg) - im.h, oy + (ev.clientY - sy) / k));
            el.style.left = im.x * k + "px"; el.style.top = im.y * k + "px";
          };
          const end = () => {
            el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end);
            imPush(P, before);
          };
          el.addEventListener("pointermove", mv); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
        });
        if (isSel) {
          const del = h("button", {
            type: "button", class: "nb-im-del", title: "Quitar imagen", "aria-label": "Quitar imagen",
            onclick: e => {
              e.stopPropagation();
              const before = imSnap(P);
              P.pg.im.splice(j, 1); if (!P.pg.im.length) delete P.pg.im;
              selImg = null; imPush(P, before); paintImages(P);
            }
          }, icon("x"));
          // tamaño: proporcional, siguiendo el dedo a lo largo del eje de la imagen (aunque esté girada)
          const rsz = h("div", { class: "nb-im-rsz", title: "Cambiar tamaño" });
          rsz.addEventListener("pointerdown", e => {
            e.preventDefault(); e.stopPropagation();
            const before = imSnap(P);
            rsz.setPointerCapture(e.pointerId);
            const sx = e.clientX, sy = e.clientY, ow = im.w, aspect = im.h / Math.max(1, im.w), a = (im.r || 0) * Math.PI / 180;
            const mv = ev => {
              const d = ((ev.clientX - sx) * Math.cos(a) + (ev.clientY - sy) * Math.sin(a)) / k;
              const nw = Math.max(60, Math.min(PW - im.x, ow + d));
              im.w = nw; im.h = Math.max(40, Math.min(phOf(P.pg) - im.y, nw * aspect)); fit();
            };
            const end = () => {
              rsz.removeEventListener("pointermove", mv); rsz.removeEventListener("pointerup", end); rsz.removeEventListener("pointercancel", end);
              im.w = Math.round(im.w); im.h = Math.round(im.h); imPush(P, before);
            };
            rsz.addEventListener("pointermove", mv); rsz.addEventListener("pointerup", end); rsz.addEventListener("pointercancel", end);
          });
          // giro: la misma asa que la selección del lazo (arrastrar alrededor del centro, se engancha cada 45°)
          const rt = h("button", { type: "button", class: "nb-selh rt", "aria-label": "Girar", title: "Arrastra para girar" }, icon("redo"));
          rt.addEventListener("pointerdown", e => {
            e.preventDefault(); e.stopPropagation(); rt.setPointerCapture(e.pointerId);
            const before = imSnap(P), r = box.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const a0 = Math.atan2(e.clientY - cy, e.clientX - cx), r0 = im.r || 0;
            const mv = ev => {
              let deg = r0 + (Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180 / Math.PI;
              const near = Math.round(deg / 45) * 45; if (Math.abs(deg - near) < 5) deg = near;
              deg = ((deg % 360) + 360) % 360; im.r = Math.round(deg * 10) / 10; if (!im.r || im.r === 360) delete im.r;
              box.style.transform = im.r ? "rotate(" + im.r + "deg)" : "";
            };
            const end = () => { rt.removeEventListener("pointermove", mv); rt.removeEventListener("pointerup", end); rt.removeEventListener("pointercancel", end); imPush(P, before); };
            rt.addEventListener("pointermove", mv); rt.addEventListener("pointerup", end); rt.addEventListener("pointercancel", end);
          });
          box.append(del, rsz, rt);
        }
        P.iml.append(box);
      });
    }
    // recorte: marco sobre la imagen con la original entera atenuada alrededor; las esquinas y los lados se arrastran
    function startCrop(P, j) {
      endCrop();
      const im = P.pg.im[j]; if (!im) return;
      selImg = null; paintImages(P);
      const before = imSnap(P), c0 = im.c || [0, 0, 1, 1], w = im.w * k, h0 = im.h * k, W0 = w / c0[2], H0 = h0 / c0[3];
      const full = [-c0[0] * W0, -c0[1] * H0, W0, H0];          // la original, en px locales de la caja (sin girar)
      let f = [0, 0, w, h0];                                       // el marco, en las mismas coordenadas
      const ghost = h("img", { draggable: false, class: "nb-crop-ghost" }), lit = h("img", { draggable: false });
      imgUrlFor(im.id).then(u => { if (u) ghost.src = lit.src = u; });
      const frame = h("div", { class: "nb-crop-frame" }, h("div", { class: "nb-im-clip" }, lit));
      const hs = ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map(d => h("div", { class: "nb-crop-h " + d, "data-d": d }));
      frame.append(...hs);
      const done = h("button", { type: "button", class: "btn pri sm nb-crop-ok", onclick: e => { e.stopPropagation(); endCrop(); } }, "Hecho");
      const wrap = h("div", { class: "nb-crop", style: { left: im.x * k + "px", top: im.y * k + "px", width: w + "px", height: h0 + "px", transform: im.r ? "rotate(" + im.r + "deg)" : "" } }, ghost, frame);
      const paint = () => {
        Object.assign(ghost.style, { left: full[0] + "px", top: full[1] + "px", width: full[2] + "px", height: full[3] + "px" });
        Object.assign(frame.style, { left: f[0] + "px", top: f[1] + "px", width: f[2] + "px", height: f[3] + "px" });
        Object.assign(lit.style, { position: "absolute", left: full[0] - f[0] + "px", top: full[1] - f[1] + "px", width: full[2] + "px", height: full[3] + "px", maxWidth: "none" });
      };
      paint();
      const a = (im.r || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), MIN = 24;
      hs.forEach(hd => hd.addEventListener("pointerdown", e => {
        e.preventDefault(); e.stopPropagation(); hd.setPointerCapture(e.pointerId);
        const d = hd.dataset.d, sx = e.clientX, sy = e.clientY, f0 = f.slice();
        const mv = ev => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy, lx = dx * co + dy * si, ly = -dx * si + dy * co; // al sistema de la imagen
          let [l, t, r, b] = [f0[0], f0[1], f0[0] + f0[2], f0[1] + f0[3]];
          if (d.includes("w")) l = Math.max(full[0], Math.min(r - MIN, l + lx));
          if (d.includes("e")) r = Math.min(full[0] + full[2], Math.max(l + MIN, r + lx));
          if (d.includes("n")) t = Math.max(full[1], Math.min(b - MIN, t + ly));
          if (d.includes("s")) b = Math.min(full[1] + full[3], Math.max(t + MIN, b + ly));
          f = [l, t, r - l, b - t]; paint();
        };
        const end = () => { hd.removeEventListener("pointermove", mv); hd.removeEventListener("pointerup", end); hd.removeEventListener("pointercancel", end); };
        hd.addEventListener("pointermove", mv); hd.addEventListener("pointerup", end); hd.addEventListener("pointercancel", end);
      }));
      wrap.addEventListener("pointerdown", e => e.stopPropagation());
      // «Hecho» sin girar, centrado debajo de la imagen (contando su giro)
      const ra = (im.r || 0) * Math.PI / 180, hh = (Math.abs(w * Math.sin(ra)) + Math.abs(h0 * Math.cos(ra))) / 2;
      Object.assign(done.style, { left: im.x * k + w / 2 + "px", top: im.y * k + h0 / 2 + hh + 14 + "px" });
      done.addEventListener("pointerdown", e => e.stopPropagation());
      P.iml.innerHTML = ""; P.iml.append(wrap, done); P.iml.classList.add("cropping");
      cropping = {
        P, j, commit: () => {
          // nuevo centro: el del marco, llevado de vuelta a la página con el giro de la imagen
          const dxl = f[0] + f[2] / 2 - w / 2, dyl = f[1] + f[3] / 2 - h0 / 2;
          const ncx = im.x * k + w / 2 + dxl * co - dyl * si, ncy = im.y * k + h0 / 2 + dxl * si + dyl * co;
          const c = [(f[0] - full[0]) / full[2], (f[1] - full[1]) / full[3], f[2] / full[2], f[3] / full[3]].map(v => Math.round(v * 1e4) / 1e4);
          im.w = Math.round(f[2] / k); im.h = Math.round(f[3] / k);
          im.x = Math.round(Math.max(0, Math.min(PW - im.w, ncx / k - im.w / 2))); im.y = Math.round(Math.max(0, Math.min(phOf(P.pg) - im.h, ncy / k - im.h / 2)));
          if (c[0] <= 0 && c[1] <= 0 && c[2] >= 1 && c[3] >= 1) delete im.c; else im.c = c;
          imPush(P, before);
        }
      };
      toast("Arrastra las esquinas para recortar. Toca fuera o «Hecho» para terminar", 2600);
    }
    function endCrop() {
      if (!cropping) return; const c0 = cropping; cropping = null;
      c0.commit(); c0.P.iml.classList.remove("cropping");
      selImg = c0.P.pg.im && c0.P.pg.im[c0.j] ? { P: c0.P, j: c0.j } : null; paintImages(c0.P); // sigue seleccionada
    }
    // una o varias imágenes (selección múltiple): se colocan una debajo de otra desde la parte visible de la página,
    // y si no caben, escalonadas. Un solo paso de deshacer para todas.
    // at: { P, x, y } = centrar la primera imagen en ese punto de esa hoja (menú de la hoja)
    async function insertImageFile(files, at) {
      const list = (Array.isArray(files) ? files : [files]).filter(f => f && /^image\//i.test(f.type || ""));
      if (!list.length) { toast("Selecciona una imagen"); return; }
      const P = at ? at.P : pages[curI()]; if (!P) return;
      const before = (P.pg.im || []).map(m => Object.assign({}, m)), H = phOf(P.pg);
      const visTop = Math.max(40, (scroll.scrollTop - P.el.offsetTop + scroll.clientHeight * .22) / k);
      const many = list.length > 1; let y = Math.max(20, Math.min(H - 60, visTop)), col = 0, fail = 0, added = 0;
      for (const file of list) {
        try {
          const { blob, w, h: ih } = await compressImage(file);
          const id = "img" + uid();
          await BLOB.put(id, blob);
          imgUrlCache.set(id, Promise.resolve(URL.createObjectURL(blob)));
          const maxW = many ? 420 : 620;
          const targetW = Math.min(maxW, Math.max(220, w));
          const targetH = Math.min(H * (many ? .4 : .65), targetW * (ih / Math.max(1, w)));
          const finalW = targetH * (w / Math.max(1, ih));
          if (y + targetH > H - 20) { col++; y = Math.max(20, Math.min(H - targetH - 20, visTop + col * 30)); }
          const first = at && !added;
          const yy = Math.max(20, Math.min(H - targetH - 20, first ? at.y - targetH / 2 : y));
          const x = Math.max(20, Math.min(PW - finalW - 20, first ? at.x - finalW / 2 : (PW - finalW) / 2 + col * 30));
          P.pg.im = P.pg.im || [];
          P.pg.im.push({ id, x: Math.round(x), y: Math.round(yy), w: Math.round(finalW), h: Math.round(targetH) });
          y = yy + targetH + 16; added++;
        } catch (e) { fail++; }
      }
      if (!added) { toast("No se pudo insertar la imagen"); return; }
      const after = P.pg.im.map(m => Object.assign({}, m));
      undo.push({ t: "img", pg: P.pg, before, after }); redo.length = 0;
      selectImg(P, P.pg.im.length - 1);
      touch(P.pg); if (railOpen) buildRail();
      toast(added > 1 ? (fail ? added + " imágenes añadidas, " + fail + " no se pudieron leer" : added + " imágenes añadidas · arrástralas para colocarlas") : "Imagen añadida · arrastra para mover, doble toque para recortar. Para editarla luego, tócala con el lazo", 2600);
    }

    /* --- cuadros de texto --- */
    function paintTexts(P) {
      P.tl.innerHTML = "";
      (P.pg.x || []).forEach((t, j) => {
        if (editing && editing.P === P && editing.j === j) return;
        P.tl.append(h("div", { class: "nb-tx", "data-j": j, style: { left: t.x * k + "px", top: t.y * k + "px", width: t.w * k + "px", fontSize: t.z * k + "px", lineHeight: lhOf(t) * k + "px", color: inkOf(t.c, bgOf(P)) } }, t.v));
      });
      if (editing && editing.P === P) P.tl.append(editing.box);
    }
    let editing = null;
    // papel de rayas: el texto se apoya en las rayas (misma separación entre líneas, línea base sobre la raya)
    const ruled = P => !P.pg.pdf && nb.paper === "lines";
    const onLine = (t, y) => { const sp = paperSpec(nb); return Math.max(0, Math.round((y + baseOf(t) - sp.off) / sp.gap)) * sp.gap + sp.off - baseOf(t); };
    function setTxSize(t, z) {
      const b0 = baseOf(t); t.z = z;
      if (t.l && z > t.l * .85) delete t.l; // la letra ya no cabe entre las rayas: interlineado normal
      t.y = Math.max(0, t.y + b0 - baseOf(t)); // la primera línea se queda donde estaba
    }
    // opts.caret: posición del cursor al abrir (por defecto al final); opts.text: texto inicial (pegar)
    function editText(P, j, x, y, opts) {
      commitText(); opts = opts || {};
      const pg = P.pg; pg.x = pg.x || [];
      const before = pg.x.map(t => Object.assign({}, t));
      if (j == null) {
        const z = wOf("text"), t0 = { x: Math.max(0, Math.min(PW - 80, x)), y: Math.max(0, y - z * .6), w: Math.max(120, Math.min(560, PW - x - 30)), v: opts.text || "", c: prefs.pc, z };
        if (ruled(P)) { const sp = paperSpec(nb); if (z <= sp.gap * .85) { t0.l = sp.gap; t0.y = Math.max(0, Math.ceil((y - sp.off) / sp.gap)) * sp.gap + sp.off - baseOf(t0); } }
        pg.x.push(t0); j = pg.x.length - 1;
      }
      const t = pg.x[j];
      const ta = h("textarea", { class: "nb-ta", spellcheck: "true", "aria-label": "Texto", rows: 1 }); ta.value = t.v;
      const grip = h("button", { class: "nb-grip", "aria-label": "Mover el cuadro", title: "Arrastra para mover" }, icon("move"));
      const wd = h("div", { class: "nb-txw", title: "Arrastra para cambiar el ancho", "aria-hidden": "true" });
      const box = h("div", { class: "nb-txe" }, grip, ta, wd);
      const style = () => {
        Object.assign(box.style, { left: t.x * k + "px", top: t.y * k + "px", width: t.w * k + "px" });
        Object.assign(ta.style, { fontSize: t.z * k + "px", lineHeight: lhOf(t) * k + "px", color: inkOf(t.c, bgOf(P)) }); ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px";
        if (document.activeElement === ta) keepVisible();
      };
      let sRaf = 0; ta.addEventListener("input", () => { t.v = ta.value; if (!sRaf) sRaf = requestAnimationFrame(() => { sRaf = 0; style(); }); }); // una medida por fotograma, no por tecla
      ta.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); ta.blur(); } e.stopPropagation(); });
      ta.addEventListener("blur", () => setTimeout(() => { if (editing && editing.ta === ta && document.activeElement !== ta) commitText(); }, 0));
      const drag = (el, mv) => el.addEventListener("pointerdown", e => {
        e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
        const sx = e.clientX, sy = e.clientY, o = { x: t.x, y: t.y, w: t.w };
        const m = ev => { mv((ev.clientX - sx) / k, (ev.clientY - sy) / k, o); style(); };
        const end = () => { el.removeEventListener("pointermove", m); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end); ta.focus({ preventScroll: true }); };
        el.addEventListener("pointermove", m); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
      });
      drag(grip, (dx, dy, o) => { t.x = Math.max(0, Math.min(PW - 40, o.x + dx)); t.y = Math.max(0, Math.min(phOf(pg) - 20, o.y + dy)); if (t.l && ruled(P)) t.y = onLine(t, t.y); });
      drag(wd, (dx, dy, o) => { t.w = Math.round(Math.max(60, Math.min(PW - t.x, o.w + dx))); });
      editing = { P, j, t, ta, box, before, style };
      const at = opts.caret == null ? t.v.length : Math.max(0, Math.min(t.v.length, opts.caret));
      const focus = () => { ta.focus({ preventScroll: true }); try { ta.setSelectionRange(at, at); } catch (e) { } };
      paintTexts(P); style(); focus(); setTimeout(() => { if (editing && editing.ta === ta && document.activeElement !== ta) focus(); keepVisible(); }, 30);
    }
    // el cuadro que se escribe no puede quedar debajo del teclado de la pantalla
    function keepVisible() {
      if (!editing) return;
      const r = editing.ta.getBoundingClientRect(), vv = window.visualViewport, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
      if (r.bottom > bottom - 12 && r.height < bottom - 80) scroll.scrollTop += r.bottom - bottom + 48;
    }
    const onVV = () => { if (editing) setTimeout(keepVisible, 60); };
    if (window.visualViewport) visualViewport.addEventListener("resize", onVV);
    // posición del carácter bajo el dedo dentro de un texto ya escrito (para abrirlo con el cursor ahí)
    function caretAt(el, x, y) {
      try {
        let node = null, off = 0;
        if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); if (c) { node = c.offsetNode; off = c.offset; } }
        else if (document.caretRangeFromPoint) { const c = document.caretRangeFromPoint(x, y); if (c) { node = c.startContainer; off = c.startOffset; } }
        if (!node || !el.contains(node)) return null;
        const r = document.createRange(); r.setStart(el, 0); r.setEnd(node, off); return r.toString().length;
      } catch (e) { return null; }
    }
    function commitText() {
      if (!editing) return; const { P, j, t, before } = editing; editing = null;
      const pg = P.pg; if (!t.v.trim()) pg.x.splice(j, 1);
      if (!pg.x.length) delete pg.x;
      const after = (pg.x || []).map(t => Object.assign({}, t));
      if (JSON.stringify(after) !== JSON.stringify(before)) { undo.push({ t: "text", pg, before, after }); redo.length = 0; touch(pg); }
      paintTexts(P);
    }
    const setTexts = (pg, list) => { if (list.length) pg.x = list.map(t => Object.assign({}, t)); else delete pg.x; const P = pages.find(P => P.pg === pg); if (P) paintTexts(P); };

    /* --- barra de herramientas --- */
    // la barra no cambia de forma entre herramientas: colores y grosores siempre en su sitio
    function paintBar() {
      bar.innerHTML = ""; closePop();
      const t = prefs.tool, hl = t === "hl", tx = t === "text", er = t === "eraser", imp = t === "imp";
      const tool = (id, ic, lab) => h("button", { class: "nb-tb" + (t === id ? " on" : ""), "data-tool": id, title: lab, "aria-label": lab, "aria-pressed": t === id, onclick: e => { if (id === "eraser" && t === "eraser") eraserPop(e.currentTarget); else if (id === "hl" && t === "hl") hlPop(e.currentTarget); else setTool(id); } }, icon(ic));
      const pal = hl ? HL : INK[isDark(nb.bg) && nb.kind !== "pdf" ? "dark" : "light"];
      const cur0 = hl ? prefs.hc : prefs.pc, live = !er && !imp;
      const fk = hl ? "hl" : "ink", favs = prefs.fav[fk], hexOf = v => typeof v === "string" ? v : pal[v];
      const cols = favs.map((v, i) => {
        const on = live && cur0 === v;
        const b = h("button", { class: "nb-col" + (on ? " on" : ""), style: "--c:" + hexOf(v), "aria-label": "Color " + (i + 1), title: "Mantén pulsado para cambiar este color", onclick: e => { if (b._lp) { b._lp = false; return; } if (on) colorPop(e.currentTarget); else pickColor(v); } });
        longPress(b, () => { b._lp = true; colorPop(b, i); });
        return b;
      });
      const other = live && !favs.includes(cur0);
      cols.push(h("button", { class: "nb-col nb-add" + (other ? " cur" : ""), style: other ? "--c:" + hexOf(cur0) : "", title: "Más colores", "aria-label": "Más colores", onclick: e => colorPop(e.currentTarget) }, icon("palette")));
      const wk = { pen: "pw", nib: "nw", hl: "hw", text: "tz", eraser: "ew" }[t] || (prefs.lastW === "nib" ? "nw" : "pw");
      const custom = typeof prefs.cw[t] === "number" && !er;
      const widths = [0, 1, 2].map(i => h("button", { class: "nb-wd" + (!imp && !custom && prefs[wk] === i ? " on" : ""), "aria-label": (tx ? ["Texto pequeño", "Texto normal", "Texto grande"] : er ? ["Goma pequeña", "Goma mediana", "Goma grande"] : ["Fino", "Medio", "Grueso"])[i], onclick: () => pickWidth(i) },
        tx ? h("b", { style: { fontSize: [11, 14, 18][i] + "px" } }, "A") : er ? h("i", { class: "ring", style: { width: [8, 13, 19][i] + "px", height: [8, 13, 19][i] + "px" } }) : h("i", { style: { width: [4, 7, 11][i] + "px", height: [4, 7, 11][i] + "px" } })));
      bar.append(
        h("button", { class: "nb-tb", title: "Volver a Apuntes", "aria-label": "Volver a Apuntes", onclick: leave }, icon("back")),
        h("button", { class: "nb-tb" + (railOpen ? " on" : ""), title: "Barra de páginas", "aria-label": "Barra de páginas", "aria-pressed": railOpen, onclick: () => toggleRail() }, icon("slides")),
        h("button", { class: "nb-title", title: "Opciones del cuaderno", onclick: menu }, h("b", null, nb.title, sv = h("i", { class: "nb-sv" + (dirty ? " on" : ""), title: "Guardando" })), h("span", { class: "tiny muted" }, subjName(nb.sid))),
        // tiempo de foco (lo rellena focus.js) y el panel de estudio al lado (teoría, tests…), que solo se carga al abrirlo
        h("span", { class: "nb-fslot" }),
        h("button", { class: "nb-tb nb-splitb" + (splitOn ? " on" : ""), title: splitOn ? "Cerrar el panel de estudio" : "Teoría y tests al lado", "aria-label": splitOn ? "Cerrar el panel de estudio" : "Teoría y tests al lado", "aria-pressed": splitOn, onclick: () => splitOn ? closeSplit() : openSplit() }, icon("split")),
        h("span", { class: "nb-sep" }),
        h("div", { class: "nb-grp" }, tool("pen", "ballpen", "Bolígrafo (B)"), tool("nib", "nib", "Pluma (P)"), tool("hl", "highlighter", "Subrayador (H)"), tool("text", "type", "Texto (T)"), tool("lasso", "lasso", "Lazo: seleccionar y mover (L)"), h("button", { class: "nb-tb", title: "Insertar imagen (o Ctrl+V)", "aria-label": "Insertar imagen", onclick: () => pickFile("image/*", true).then(l => l && l.length && insertImageFile(l)) }, icon("image")), tool("imp", "star", "Importante: lo que entra en el examen (I)"), tool("eraser", "eraser", "Goma (E). Púlsala otra vez para el modo y el tamaño")),
        h("div", { class: "nb-grp" + (live ? "" : " dim") }, cols),
        h("div", { class: "nb-grp" }, h("div", { class: "nb-wds" + (imp ? " dim" : "") }, widths),
          h("button", { class: "nb-wd nb-wdc" + (custom ? " on" : ""), title: "Elegir el grosor exacto y probarlo", "aria-label": "Grosor exacto", onclick: e => er ? eraserPop(e.currentTarget) : sizePop(e.currentTarget) }, icon("sizes"))),
        h("div", { class: "nb-grp" },
          ub = h("button", { class: "nb-tb", title: "Deshacer (Ctrl+Z)", "aria-label": "Deshacer", disabled: !undo.length, onclick: doUndo }, icon("undo")),
          rb = h("button", { class: "nb-tb", title: "Rehacer (Ctrl+Y)", "aria-label": "Rehacer", disabled: !redo.length, onclick: doRedo }, icon("redo"))),
        h("button", { class: "nb-tb", title: "Más opciones", "aria-label": "Más opciones", onclick: menu }, icon("dots3")));
      root.dataset.tool = t;
      if (window.__nbFocusPaint) window.__nbFocusPaint();
    }
    // un color con la goma o el marcador puestos vuelve al último bolígrafo o pluma
    function pickColor(v) {
      if (prefs.tool === "eraser" || prefs.tool === "imp" || prefs.tool === "lasso") setTool(prefs.lastW);
      if (prefs.tool === "hl") prefs.hc = v; else prefs.pc = v;
      if (typeof v === "string") { const k = prefs.tool === "hl" ? "hl" : "ink"; prefs.recent[k] = [v, ...prefs.recent[k].filter(c => c !== v)].slice(0, 8); }
      if (editing && prefs.tool === "text") { editing.t.c = v; editing.style(); }
      savePrefs(); paintBar();
    }
    function pickWidth(i) {
      if (prefs.tool === "imp") setTool(prefs.lastW);
      const wk = { pen: "pw", nib: "nw", hl: "hw", text: "tz", eraser: "ew" }[prefs.tool];
      prefs[wk] = i; if (prefs.tool === "eraser") prefs.es = ERASE_W[i]; else delete prefs.cw[prefs.tool];
      if (editing && prefs.tool === "text") { setTxSize(editing.t, TX_Z[i]); editing.style(); }
      savePrefs(); paintBar();
    }
    function closePop() { if (pop) { pop.remove(); pop = null; } }
    function eraserPop(btn) {
      if (pop) { closePop(); return; }
      const mode = (id, lab, sub) => h("button", { class: "nb-mode" + (prefs.em === id ? " on" : ""), onclick: () => { prefs.em = id; savePrefs(); closePop(); eraserPop(btn); } }, h("b", null, lab), h("span", { class: "tiny muted" }, sub));
      const val = h("span", { class: "tiny muted" }, Math.round(prefs.es) + "");
      const rng = h("input", { type: "range", min: 4, max: 80, step: 1, value: prefs.es, "aria-label": "Tamaño de la goma" });
      rng.addEventListener("input", () => { prefs.es = +rng.value; prefs.ew = ERASE_W.indexOf(prefs.es); val.textContent = rng.value; savePrefs(); bar.querySelectorAll(".nb-wd").forEach((b, i) => b.classList.toggle("on", prefs.ew === i)); });
      pop = h("div", { class: "nb-pop glass" },
        h("div", { class: "nb-modes" }, mode("stroke", "Trazo entero", "Borra el trazo que tocas"), mode("precise", "Precisa", "Borra solo por donde pasas")),
        h("label", { class: "nb-rng" }, h("span", { class: "small" }, "Tamaño"), rng, val));
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.top = (r.bottom - rr.top + 8) + "px"; pop.style.left = Math.max(8, Math.min(rr.width - 268, r.left - rr.left - 100)) + "px";
      root.append(pop);
      setTimeout(() => { const off = ev => { if (pop && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) { closePop(); document.removeEventListener("pointerdown", off, true); } else if (!pop) document.removeEventListener("pointerdown", off, true); }; document.addEventListener("pointerdown", off, true); }, 0);
    }
    // marca en la barra el grosor activo sin rehacerla (rehacerla cerraría el panel del deslizador)
    function markWidths() {
      const t = prefs.tool, wk = { pen: "pw", nib: "nw", hl: "hw", text: "tz" }[t], custom = typeof prefs.cw[t] === "number";
      bar.querySelectorAll(".nb-wds .nb-wd").forEach((b, i) => b.classList.toggle("on", !!wk && !custom && prefs[wk] === i));
      const c = bar.querySelector(".nb-wdc"); if (c) c.classList.toggle("on", custom);
    }
    /* Grosor exacto: deslizador + hoja de prueba. Lo que pintas en la hoja de prueba se vuelve a dibujar con el grosor
       nuevo cada vez que mueves el deslizador, así puedes ajustar y probar hasta que te guste. No se guarda. */
    // el lienzo no pasa por la traducción automática del DOM: se traduce a mano
    const trc = t => window.getLang && getLang() === "en" && window.__i18n ? __i18n.translate(t) : t;
    function sizePop(btn) {
      if (pop) { closePop(); return; }
      let t = prefs.tool; if (t === "lasso" || t === "eraser") t = prefs.lastW;
      const [lo, hi, step] = W_RANGE[t] || W_RANGE.pen, bg = bgOf(pages[curI()] || {}), PADW = 236, PADH = 120;
      const fmt = v => t === "text" ? Math.round(v) + " pt" : (Math.round(v * 10) / 10).toString().replace(".", ",");
      const val = h("span", { class: "tiny muted nb-rv" }, fmt(wOf(t)));
      const rng = h("input", { type: "range", min: lo, max: hi, step, value: wOf(t), "aria-label": "Grosor" });
      const cv = h("canvas", { class: "nb-pad", width: Math.round(PADW * dpr()), height: Math.round(PADH * dpr()), style: { width: PADW + "px", height: PADH + "px", background: isDark(bg) ? "#1d2230" : bg && bg[0] === "#" ? bg : "#fff" } });
      const g = cv.getContext("2d"), ink = [];
      const col = () => t === "hl" ? prefs.hc : t === "imp" ? 0 : prefs.pc;
      // muestra inicial: una línea ondulada (o texto, para el subrayador y el texto)
      const wave = []; for (let i = 0; i <= 40; i++) { const x = 18 + i * 5, y = PADH / 2 + Math.sin(i / 4) * 16; wave.push(x / k, y / k, .5 + .3 * Math.sin(i / 7)); }
      if (t !== "text") ink.push({ k: t, c: col(), w: wOf(t), p: t === "hl" || t === "imp" ? [20 / k, PADH * .55 / k, .5, (PADW - 20) / k, PADH * .55 / k, .5] : wave });
      const paint = () => {
        const r = dpr(); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, PADW, PADH);
        if (t === "text") { g.fillStyle = inkOf(prefs.pc, bg); g.font = wOf("text") * k + "px " + TXFONT; g.textBaseline = "middle"; g.fillText(trc("Texto de prueba"), 12, PADH / 2); return; }
        if (t === "hl" || t === "imp") { g.fillStyle = isDark(bg) ? "#e8ebf2" : "#1c2130"; g.font = 15 * k + "px " + TXFONT; g.textBaseline = "middle"; g.fillText(trc("Texto de ejemplo"), 24, PADH * .55); }
        ink.forEach(st => { st.w = wOf(t); drawStroke(g, st, k, bg); });
      };
      rng.addEventListener("input", () => {
        prefs.cw[t] = +rng.value; val.textContent = fmt(+rng.value);
        if (t === "text" && editing) { setTxSize(editing.t, +rng.value); editing.style(); }
        paint(); savePrefs(); markWidths();
      });
      // pintar en la hoja de prueba
      let st = null;
      const at = e => { const q = cv.getBoundingClientRect(); return [Math.round((e.clientX - q.left) / k * 10) / 10, Math.round((e.clientY - q.top) / k * 10) / 10, Math.round(pressure(e) * 100) / 100]; };
      cv.addEventListener("pointerdown", e => { if (t === "text") return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) { } st = { k: t, c: col(), w: wOf(t), p: at(e) }; ink.push(st); paint(); });
      cv.addEventListener("pointermove", e => { if (!st) return; const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (evs.length ? evs : [e]).forEach(ev => st.p.push(...at(ev))); paint(); });
      const end = () => { st = null; }; cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
      const clear = h("button", { class: "btn ghost sm", onclick: () => { ink.length = 0; paint(); } }, "Borrar prueba");
      const reset = h("button", { class: "btn ghost sm", onclick: () => { delete prefs.cw[t]; savePrefs(); rng.value = wOf(t); val.textContent = fmt(wOf(t)); paint(); markWidths(); } }, "Volver a los rápidos");
      pop = h("div", { class: "nb-pop glass nb-szpop" },
        h("label", { class: "nb-rng" }, h("span", { class: "small" }, "Grosor"), rng, val),
        cv,
        h("span", { class: "tiny muted" }, t === "text" ? "Así se verá el texto nuevo." : "Escribe aquí para probarlo: se redibuja al mover el deslizador."),
        h("div", { class: "row nb-szrow" }, t === "text" ? null : clear, reset));
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.top = (r.bottom - rr.top + 8) + "px"; pop.style.left = Math.max(8, Math.min(rr.width - 268, r.left - rr.left - 120)) + "px";
      root.append(pop); paint();
      setTimeout(() => { const off = ev => { if (pop && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) { closePop(); document.removeEventListener("pointerdown", off, true); } else if (!pop) document.removeEventListener("pointerdown", off, true); }; document.addEventListener("pointerdown", off, true); }, 0);
    }
    // subrayador: "libre" (como lo trazas) o "ajustado" (recto y a la altura del texto que cubre)
    function hlPop(btn) {
      if (pop) { closePop(); return; }
      const mode = (id, lab, sub) => h("button", { class: "nb-mode" + (prefs.hm === id ? " on" : ""), onclick: () => { prefs.hm = id; savePrefs(); closePop(); hlPop(btn); } }, h("b", null, lab), h("span", { class: "tiny muted" }, sub));
      pop = h("div", { class: "nb-pop glass" }, h("div", { class: "nb-modes" }, mode("smart", "Ajustado al texto", "Recto y a la altura de lo escrito"), mode("free", "Libre", "Tal como lo trazas")),
        h("span", { class: "tiny muted" }, "Mantén el lápiz quieto al final para dejarlo recto."));
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.top = (r.bottom - rr.top + 8) + "px"; pop.style.left = Math.max(8, Math.min(rr.width - 268, r.left - rr.left - 100)) + "px";
      root.append(pop);
      setTimeout(() => { const off = ev => { if (pop && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) { closePop(); document.removeEventListener("pointerdown", off, true); } else if (!pop) document.removeEventListener("pointerdown", off, true); }; document.addEventListener("pointerdown", off, true); }, 0);
    }
    function hsvToHex(hh, s, v) {
      const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c;
      let r = 0, g = 0, b = 0;
      if (hh < 60) [r, g, b] = [c, x, 0];
      else if (hh < 120) [r, g, b] = [x, c, 0];
      else if (hh < 180) [r, g, b] = [0, c, x];
      else if (hh < 240) [r, g, b] = [0, x, c];
      else if (hh < 300) [r, g, b] = [x, 0, c];
      else [r, g, b] = [c, 0, x];
      const hx = n => Math.round((n + m) * 255).toString(16).padStart(2, "0");
      return "#" + hx(r) + hx(g) + hx(b);
    }
    function hexToHsv(hex) {
      const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
      if (!m) return { h: 220, s: .84, v: .92 };
      const r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      let hh = 0;
      if (d) {
        if (mx === r) hh = 60 * (((g - b) / d) % 6);
        else if (mx === g) hh = 60 * ((b - r) / d + 2);
        else hh = 60 * ((r - g) / d + 4);
      }
      return { h: (hh + 360) % 360, s: mx ? d / mx : 0, v: mx };
    }
    function colorModal(onPick) {
      onPick = onPick || pickColor;
      const QUICK = ["#1e293b", "#64748b", "#7c3aed", "#2563eb", "#0d9488", "#16a34a", "#f59e0b", "#e11d48"];
      const hl = prefs.tool === "hl";
      const curRaw = hl ? prefs.hc : prefs.pc;
      const initHex = typeof curRaw === "string" ? curRaw : (hl ? HL[curRaw] : inkOf(curRaw, nb.bg)) || "#2563eb";
      const hsv = hexToHsv(initHex);
      const maxCustom = MAXCOL - 4;

      const wheel = h("div", { class: "nb-wheel" });
      const ring = h("div", { class: "nb-ring", "aria-label": "Tono" });
      const svBox = h("div", { class: "nb-satval", "aria-label": "Saturación y brillo" });
      const hKnob = h("span", { class: "nb-knob" });
      const svKnob = h("span", { class: "nb-knob" });
      svBox.append(svKnob);
      wheel.append(ring, svBox, hKnob);

      const prev = h("span", { class: "nb-prev" });
      const hexIn = h("input", { type: "text", class: "nb-hex", maxlength: 7, spellcheck: "false", "aria-label": "Código hexadecimal" });
      const addBtn = h("button", { class: "btn pri sm", onclick: () => add(hsvToHex(hsv.h, hsv.s, hsv.v)) }, "Añadir");
      const mineLab = h("label", { class: "small muted" });
      const box = h("div", { class: "nb-minebox" });

      function syncUI(fromHex) {
        const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
        const rad = (hsv.h - 90) * Math.PI / 180;
        hKnob.style.left = (108 + 96 * Math.cos(rad)).toFixed(1) + "px";
        hKnob.style.top = (108 + 96 * Math.sin(rad)).toFixed(1) + "px";
        hKnob.style.setProperty("--c", hsvToHex(hsv.h, 1, 1));
        svBox.style.setProperty("--h", hsv.h.toFixed(1));
        svKnob.style.left = (hsv.s * 100).toFixed(1) + "%";
        svKnob.style.top = ((1 - hsv.v) * 100).toFixed(1) + "%";
        svKnob.style.setProperty("--c", hex);
        prev.style.setProperty("--c", hex);
        if (!fromHex) hexIn.value = hex.toUpperCase();
        const full = prefs.custom.length >= maxCustom && !prefs.custom.includes(hex);
        addBtn.disabled = false; addBtn.textContent = "Usar"; void full;
      }
      function setFromHex(hex) { Object.assign(hsv, hexToHsv(hex)); syncUI(); }

      const dragRing = e => {
        const r = ring.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        hsv.h = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
        syncUI();
      };
      ring.addEventListener("pointerdown", e => {
        const r = ring.getBoundingClientRect();
        const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        if (dist < r.width / 2 - 30) return;
        e.preventDefault(); ring.setPointerCapture(e.pointerId); hKnob.classList.add("drag"); dragRing(e);
      });
      ring.addEventListener("pointermove", e => { if (ring.hasPointerCapture(e.pointerId)) dragRing(e); });
      ring.addEventListener("pointerup", e => { if (ring.hasPointerCapture(e.pointerId)) hKnob.classList.remove("drag"); });
      ring.addEventListener("pointercancel", () => hKnob.classList.remove("drag"));

      const dragSV = e => {
        const r = svBox.getBoundingClientRect();
        hsv.s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        hsv.v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
        syncUI();
      };
      svBox.addEventListener("pointerdown", e => { e.preventDefault(); svBox.setPointerCapture(e.pointerId); svKnob.classList.add("drag"); dragSV(e); });
      svBox.addEventListener("pointermove", e => { if (svBox.hasPointerCapture(e.pointerId)) dragSV(e); });
      svBox.addEventListener("pointerup", e => { if (svBox.hasPointerCapture(e.pointerId)) svKnob.classList.remove("drag"); });
      svBox.addEventListener("pointercancel", () => svKnob.classList.remove("drag"));

      hexIn.addEventListener("input", () => {
        const v = hexIn.value.trim();
        if (/^#?[0-9a-f]{6}$/i.test(v)) { Object.assign(hsv, hexToHsv(v)); syncUI(true); }
      });
      hexIn.addEventListener("keydown", e => { if (e.key === "Enter" && !addBtn.disabled) addBtn.click(); });

      const add = c => {
        c = c.toLowerCase();
        // (los colores propios ya no se guardan en una lista aparte: van a favoritos o a "Recientes")
        m.remove(); onPick(c);
      };
      function paintMine() {
        mineLab.textContent = prefs.custom.length
          ? (prefs.custom.length >= maxCustom ? "Tus colores (" + maxCustom + "/" + maxCustom + " · quita uno para añadir más)" : "Tus colores (" + prefs.custom.length + "/" + maxCustom + ")")
          : "";
        mineLab.hidden = !prefs.custom.length;
        box.replaceChildren(...prefs.custom.map(c => h("span", { class: "nb-mine" },
          h("button", { class: "nb-mcol", style: "--c:" + c, title: "Usar " + c, "aria-label": "Usar " + c, onclick: () => { m.remove(); pickColor(c); } }),
          h("button", { class: "nb-mdel", "aria-label": "Quitar color", title: "Quitar", onclick: () => { prefs.custom = prefs.custom.filter(x => x !== c); if (prefs.pc === c) prefs.pc = 0; if (prefs.hc === c) prefs.hc = 0; savePrefs(); paintBar(); paintMine(); syncUI(); } }, icon("x")))));
      }
      const m = modal("Color propio",
        h("div", { class: "nb-cp" },
          wheel,
          h("div", { class: "nb-cp-bar" }, prev, hexIn, addBtn),
          h("div", { class: "nb-presets" }, QUICK.map(c => h("button", { class: "nb-col", style: "--c:" + c, title: c, "aria-label": c, onclick: () => setFromHex(c) })))),
        h("div", { class: "row nb-mrow" }, h("button", { class: "btn ghost", onclick: () => m.remove() }, "Cerrar")));
      void paintMine; void mineLab; void box;
      syncUI();
    }
    // pulsación larga (dedo, lápiz o ratón) sin moverse
    function longPress(el, fn) {
      let t = 0, x = 0, y = 0;
      el.addEventListener("pointerdown", e => { x = e.clientX; y = e.clientY; clearTimeout(t); t = setTimeout(() => { t = 0; if (navigator.vibrate) try { navigator.vibrate(10); } catch (er) { } fn(); }, 480); });
      el.addEventListener("pointermove", e => { if (t && Math.hypot(e.clientX - x, e.clientY - y) > 8) { clearTimeout(t); t = 0; } });
      ["pointerup", "pointercancel", "pointerleave"].forEach(n => el.addEventListener(n, () => { clearTimeout(t); t = 0; }));
      el.addEventListener("contextmenu", e => e.preventDefault());
    }
    // tonos de serie del selector: 8 tonos × 4 intensidades (para el subrayador, tonos vivos y claros)
    const INK_GRID = ["#0f172a", "#334155", "#64748b", "#94a3b8", "#1e3a8a", "#1d4ed8", "#3b82f6", "#93c5fd", "#4c1d95", "#6d28d9", "#8b5cf6", "#c4b5fd", "#831843", "#be185d", "#ec4899", "#f9a8d4",
      "#7f1d1d", "#b91c1c", "#ef4444", "#fca5a5", "#7c2d12", "#c2410c", "#f97316", "#fdba74", "#14532d", "#15803d", "#22c55e", "#86efac", "#134e4a", "#0f766e", "#14b8a6", "#5eead4"];
    const HL_GRID = ["#fff176", "#ffd60a", "#ffb703", "#ff9f43", "#ff8fab", "#ff6fb1", "#f472b6", "#e879f9", "#c084fc", "#a78bfa", "#818cf8", "#6cc4ff", "#38bdf8", "#22d3ee", "#5eead4", "#5be37a",
      "#a3e635", "#bef264", "#fde68a", "#fecaca", "#fbcfe8", "#ddd6fe", "#bfdbfe", "#bbf7d0"];
    // selector de color en un desplegable bajo la barra. slot: hueco de favoritos que se va a cambiar (pulsación larga)
    function colorPop(btn, slot) {
      if (pop && slot == null) { closePop(); return; } closePop();
      const hl = prefs.tool === "hl", fk = hl ? "hl" : "ink", pal = hl ? HL : INK[isDark(nb.bg) && nb.kind !== "pdf" ? "dark" : "light"];
      const cur = hl ? prefs.hc : prefs.pc, curHex = (typeof cur === "string" ? cur : pal[cur] || "").toLowerCase();
      const use = v => { closePop(); if (slot != null) { prefs.fav[fk][slot] = v; savePrefs(); } pickColor(v); };
      const sw = (c, v) => h("button", { class: "nb-col" + (c.toLowerCase() === curHex ? " on" : ""), style: "--c:" + c, title: c, "aria-label": c, onclick: () => use(v == null ? c : v) });
      const grid = h("div", { class: "nb-cgrid" + (hl ? " hl" : "") }, (hl ? HL_GRID : INK_GRID).map(c => sw(c)));
      const rec = prefs.recent[fk];
      pop = h("div", { class: "nb-pop nb-cpop glass" },
        h("div", { class: "nb-cphead" }, h("b", { class: "small" }, slot != null ? "Cambiar el color " + (slot + 1) : hl ? "Color del subrayador" : "Color de la tinta"),
          h("button", { class: "nb-tb sm", title: "Cuentagotas: toca un trazo para copiar su color", "aria-label": "Cuentagotas", onclick: () => { closePop(); dropper = { slot }; root.classList.add("nb-dropping"); toast("Toca un trazo para copiar su color"); } }, icon("dropper"))),
        h("div", { class: "nb-crow" }, pal.map((c, i) => sw(c, i))),
        grid,
        rec.length ? h("span", { class: "tiny muted" }, "Recientes") : null,
        rec.length ? h("div", { class: "nb-crow" }, rec.map(c => sw(c))) : null,
        h("div", { class: "nb-cpfoot" },
          h("button", { class: "btn ghost sm", onclick: () => { closePop(); colorModal(c => use(c)); } }, icon("palette"), "Personalizado"),
          slot == null ? h("span", { class: "tiny muted" }, "Mantén pulsado un color de la barra para cambiarlo") : h("button", { class: "btn ghost sm", onclick: () => { prefs.fav[fk] = FAV0[fk].slice(); savePrefs(); closePop(); paintBar(); } }, "Restablecer")));
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.top = (r.bottom - rr.top + 8) + "px"; pop.style.left = Math.max(8, Math.min(rr.width - 308, r.left - rr.left - 140)) + "px";
      root.append(pop);
      setTimeout(() => { const off = ev => { if (pop && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) { closePop(); document.removeEventListener("pointerdown", off, true); } else if (!pop) document.removeEventListener("pointerdown", off, true); }; document.addEventListener("pointerdown", off, true); }, 0);
    }
    let dropper = null;
    // cuentagotas: el trazo más cercano bajo el dedo da su color (tal cual: un color de serie sigue adaptándose al papel)
    function dropAt(e, P, r) {
      const d = dropper; dropper = null; root.classList.remove("nb-dropping");
      const [x, y] = toUnits(e, r), hl = prefs.tool === "hl", s = P.pg.s;
      for (let j = s.length - 1; j >= 0; j--) {
        const st = s[j]; if ((st.k === "hl") !== hl || st.k === "imp") continue;
        const p = st.p, lim = st.w / 2 + 8;
        for (let q = 0; q < p.length; q += 3) { const n = q + 3 < p.length; if (segD(x, y, p[q], p[q + 1], n ? p[q + 3] : p[q], n ? p[q + 4] : p[q + 1]) <= lim) { if (d.slot != null) { prefs.fav[hl ? "hl" : "ink"][d.slot] = st.c; savePrefs(); } pickColor(st.c); toast("Color copiado"); return; } }
      }
      toast(hl ? "Ahí no hay subrayado" : "Ahí no hay ningún trazo");
    }
    let prevTool = null; // la herramienta de antes: tocar fuera de una imagen seleccionada con el lazo vuelve a ella
    // quita la selección de la imagen; si se había cogido el lazo o el texto para moverla, vuelve al bolígrafo (o lo último)
    function dropImg() {
      if (!selImg) return false;
      selectImg(null, null);
      if (prefs.tool === "lasso" || prefs.tool === "text") setTool(prevTool && !["lasso", "text", "eraser"].includes(prevTool) ? prevTool : prefs.lastW);
      return true;
    }
    function setTool(id) { endCrop(); if (id !== "lasso") clearSel(); if (id !== "text") commitText(); if (id !== prefs.tool) prevTool = prefs.tool; prefs.tool = id; if (PEN_K.includes(id)) prefs.lastW = id; savePrefs(); paintBar(); }
    function menu() {
      clearSel(); commitText();
      const st = { paper: nb.paper, bg: nb.bg, ps: Object.assign({}, psSane(nb.ps)) }, isPdf = nb.kind === "pdf";
      const name = h("input", { class: "nb-in", value: nb.title, maxlength: 120, "aria-label": "Nombre" });
      const subj = subjSelect(nb.sid);
      const apply = () => { nb.paper = st.paper; nb.bg = st.bg; nb.ps = Object.assign({}, st.ps); layout(); paintBar(); touch(); };
      const fd = h("button", { class: "btn sm" + (fingerDraws() ? " pri" : ""), onclick: () => { prefs.finger = !fingerDraws(); savePrefs(); fd.className = "btn sm" + (fingerDraws() ? " pri" : ""); fd.lastChild.textContent = fingerDraws() ? "El dedo escribe" : "El dedo desplaza"; } }, icon("hand"), h("span", null, fingerDraws() ? "El dedo escribe" : "El dedo desplaza"));
      const gLab = () => prefs.gest ? "Gestos activados" : "Gestos desactivados";
      const gst = h("button", { class: "btn sm" + (prefs.gest ? " pri" : ""), onclick: () => { prefs.gest = !prefs.gest; savePrefs(); gst.className = "btn sm" + (prefs.gest ? " pri" : ""); gst.lastChild.textContent = gLab(); } }, icon("spark"), h("span", null, gLab()));
      const lLab = () => prefs.ll ? "Tinta de baja latencia" : "Tinta normal";
      const llb = h("button", { class: "btn sm" + (prefs.ll ? " pri" : ""), onclick: () => { prefs.ll = !prefs.ll; savePrefs(); dropTiles(); llb.className = "btn sm" + (prefs.ll ? " pri" : ""); llb.lastChild.textContent = lLab(); } }, icon("bolt"), h("span", null, lLab()));
      const delPg = h("button", { class: "btn ghost sm nb-del", onclick: () => {
        if (nb.pages.length < 2) { toast("Un cuaderno necesita al menos una página"); return; }
        if (!delPg.classList.contains("sure")) { delPg.classList.add("sure"); delPg.lastChild.textContent = "Pulsa otra vez para borrar la página " + (curI() + 1); return; }
        const i = curI(); const [pg] = nb.pages.splice(i, 1); removePageEl(i);
        undo.push({ t: "delpage", i, pg }); redo.length = 0; touch(); updateCount(); m.remove();
      } }, icon("x"), h("span", null, "Borrar esta página"));
      const exp = h("button", { class: "btn sm", onclick: async () => {
        exp.disabled = true; const lab = exp.lastChild; lab.textContent = "Preparando… 0 %";
        try {
          await flush();
          const blob = await exportPdf(nb, pdfDoc, f => { lab.textContent = "Preparando… " + Math.round(f * 100) + " %"; });
          const ok = await saveFile(nb.title.replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 80) + (isPdf ? " (con notas)" : "") + ".pdf", blob, "pdf");
          if (ok) toast("PDF listo"); m.remove();
        } catch (e) { toast("No se pudo crear el PDF"); exp.disabled = false; lab.textContent = "Exportar como PDF"; }
      } }, icon("download"), h("span", null, "Exportar como PDF"));
      const genB = nb.sid && SUBJ[nb.sid] && CAP.sample ? h("button", { class: "btn claude sm" }, icon("spark"), h("span", null, "Generar preguntas")) : null;
      if (genB) genB.addEventListener("click", () => runGen(genB, nb.sid, [nb], false));
      const done = () => { const t = name.value.trim(); if (t) nb.title = t; nb.sid = subj.value || null; touch(); paintBar(); m.remove(); };
      const m = modal(isPdf ? "PDF" : "Cuaderno", h("label", { class: "small muted" }, "Nombre"), name, h("label", { class: "small muted" }, "Asignatura"), subj,
        ...paperPickers(st, apply).map(x => isPdf && x.tagName === "LABEL" ? h("label", { class: "small muted" }, x.textContent + " de las páginas añadidas") : x),
        h("label", { class: "small muted" }, "Gestos del lápiz"), h("div", { class: "row" }, gst, h("span", { class: "tiny muted" }, "Tacha algo para borrarlo · mantén el lápiz quieto al final para una forma perfecta · toca con dos dedos para deshacer, con tres para rehacer.")),
        h("label", { class: "small muted" }, "Respuesta del lápiz"), h("div", { class: "row" }, llb, h("span", { class: "tiny muted" }, "La tinta sale en el mismo instante en que se mueve el lápiz, sin esperar al resto de la pantalla. Si en tu tablet ves parpadeos al escribir, cámbiala a normal.")),
        h("label", { class: "small muted" }, "Pantalla táctil"), h("div", { class: "row" }, fd, h("span", { class: "tiny muted" }, penSeen ? "Con lápiz, deja que el dedo desplace: así la palma no pinta." : "Con dos dedos siempre desplazas y haces zoom.")),
        h("div", { class: "row" }, exp, genB),
        nb.sid && SUBJ[nb.sid] ? (CAP.sample ? null : genHint()) : h("p", { class: "tiny muted" }, "Elige una asignatura para sacar preguntas de estos apuntes."),
        h("div", { class: "row nb-mrow" }, delPg, h("button", { class: "btn pri", onclick: done }, "Listo")));
    }
    function leave() { clearSel(); commitText(); if (splitOn) closeSplit(true); if (api.cameFromLib) history.back(); else location.hash = "apuntes"; }

    /* --- deshacer --- */
    function doUndo() { clearSel(); commitText(); const a = undo.pop(); if (!a) return; apply(a, true); redo.push(a); touch(a.pg); }
    function doRedo() { clearSel(); commitText(); const a = redo.pop(); if (!a) return; apply(a, false); undo.push(a); touch(a.pg); }
    const idxOf = pg => nb.pages.indexOf(pg);
    function apply(a, back) {
      if (a.t === "add") { const s = a.pg.s; if (back) { const j = s.lastIndexOf(a.st); if (j >= 0) s.splice(j, 1); } else s.push(a.st); redrawPage(idxOf(a.pg)); }
      else if (a.t === "strokes") { a.pg.s.splice(0, a.pg.s.length, ...(back ? a.before : a.after)); if (a.tx) setTexts(a.pg, back ? a.tx.before : a.tx.after); redrawPage(idxOf(a.pg)); }
      else if (a.t === "erase") {
        const s = a.pg.s;
        if (back) { a.list.slice().sort((x, y) => x[0] - y[0]).forEach(([j, st]) => s.splice(j, 0, st)); if (a.tx) setTexts(a.pg, a.tx.before); }
        else { a.list.forEach(([, st]) => { const j = s.indexOf(st); if (j >= 0) s.splice(j, 1); }); if (a.tx) setTexts(a.pg, a.tx.after); }
        redrawPage(idxOf(a.pg));
      }
      else if (a.t === "text") setTexts(a.pg, back ? a.before : a.after);
      else if (a.t === "img") { selImg = null; setImgs(a.pg, back ? a.before : a.after); }
      else if (a.t === "page" || a.t === "delpage") {
        const remove = (a.t === "page") === back;
        if (remove) { const i = idxOf(a.pg); if (i >= 0) { nb.pages.splice(i, 1); removePageEl(i); } }
        else { nb.pages.splice(a.i, 0, a.pg); insertPageEl(a.i, a.pg); }
        updateCount();
      }
    }

    /* --- menú contextual: mantener el dedo quieto en la hoja, o clic derecho --- */
    let lp = null, lpAt = 0, ctxEl = null, lastPtr = "mouse";
    function lpArm(e) { lpCancel(); const x = e.clientX, y = e.clientY; lp = { id: e.pointerId, x, y, t: setTimeout(() => { lp = null; lpFire(x, y); }, 520) }; }
    function lpCancel() { if (lp) { clearTimeout(lp.t); lp = null; } }
    function lpFire(x, y) {
      lpAt = performance.now(); tap = null;
      if (pan) { if (pan.nz !== pan.z0) zoomTo(pan.nz, ...pan.last); else pagesBox.style.transform = ""; pan = null; }
      if (cur.id != null) endStroke(true); // el punto (o el lazo) que empezó el dedo no cuenta
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { }
      openCtx(x, y);
    }
    function closeCtx() { if (!ctxEl) return; ctxEl.remove(); ctxEl = null; document.removeEventListener("pointerdown", ctxOut, true); document.removeEventListener("keydown", ctxKey, true); scroll.removeEventListener("scroll", closeCtx); }
    const ctxOut = e => { if (ctxEl && !ctxEl.contains(e.target)) closeCtx(); };
    const ctxKey = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCtx(); } };
    function openCtx(x, y) {
      closeCtx(); closePop();
      const hit = pageAt(x, y); if (!hit) return;
      const [i, r] = hit, P = pages[i], ux = (x - r.left) / k, uy = (y - r.top) / k;
      mount(P, false, true);
      const it = (ic, lab, fn, cls) => h("button", { type: "button", role: "menuitem", class: cls || null, onclick: () => { closeCtx(); fn(); } }, icon(ic), h("span", null, lab));
      const q = (ic, lab, fn, off) => h("button", { type: "button", role: "menuitem", class: "nb-ctxq", title: lab, "aria-label": lab, disabled: off || null, onclick: () => { closeCtx(); fn(); } }, icon(ic));
      // lo que hay bajo el dedo: la selección del lazo, una imagen o un cuadro de texto (el de encima si se tapan)
      const inSel = sel && sel.P === P && ux >= sel.box[0] && ux <= sel.box[2] && uy >= sel.box[1] && uy <= sel.box[3];
      const imL = P.pg.im || [], txL = P.pg.x || [];
      let imJ = -1, txJ = -1;
      if (!inSel) for (let j = imL.length - 1; j >= 0; j--) { const m = imL[j]; if (ux >= m.x && ux <= m.x + m.w && uy >= m.y && uy <= m.y + m.h) { imJ = j; break; } }
      if (!inSel) for (let j = txL.length - 1; j >= 0; j--) { const b = txBox(P, j); if (ux >= b[0] && ux <= b[2] && uy >= b[1] && uy <= b[3]) { txJ = j; imJ = -1; break; } }
      const items = [];
      if (inSel) items.push(it("copy", "Copiar", selCopy), it("cut", "Cortar", selCut), it("plus", "Duplicar", selDup), it("trash", "Borrar", selDelete, "del"));
      else if (txJ >= 0) items.push(it("type", "Editar texto", () => { setTool("text"); editText(P, txJ, 0, 0); }), it("copy", "Copiar texto", () => copyText(txL[txJ].v)), it("trash", "Borrar texto", () => delText(P, txJ), "del"));
      else if (imJ >= 0) items.push(it("crop", "Recortar imagen", () => { selectImg(P, imJ); startCrop(P, imJ); }), it("trash", "Quitar imagen", () => delImg(P, imJ), "del"));
      if (items.length) items.push(h("hr", { class: "nb-ctxsep" }));
      items.push(it("paste", "Pegar", () => pasteAt(P, ux, uy)));
      if (INKCLIP) items.push(it("paste", "Pegar trazos copiados", () => pasteInk(P, ux, uy)));
      if (!items.some(b => b.tagName === "HR")) items.push(
        it("type", "Escribir texto aquí", () => { setTool("text"); editText(P, null, ux, uy); }),
        it("image", "Insertar imagen aquí", () => pickFile("image/*", true).then(l => l && l.length && insertImageFile(l, { P, x: ux, y: uy }))));
      // en móvil y tablet: foto directa con la cámara (una pizarra, un ejercicio en papel…)
      if (matchMedia("(pointer:coarse)").matches) items.push(it("camera", "Hacer una foto aquí", () => pickFile("image/*", false, "environment").then(f => f && insertImageFile([f], { P, x: ux, y: uy }))));
      items.push(it("plus", "Página nueva debajo", () => addPage(i + 1)));
      items.push(it("split", splitOn ? "Cerrar el panel de estudio" : "Teoría y tests al lado", () => splitOn ? closeSplit() : openSplit()));
      ctxEl = h("div", { class: "nb-ctx glass", role: "menu", "aria-label": "Opciones de la hoja" },
        h("div", { class: "nb-ctxrow" }, q("undo", "Deshacer", doUndo, !undo.length), q("redo", "Rehacer", doRedo, !redo.length), q("lasso", "Seleccionar con el lazo", () => setTool("lasso")), q("star", "Marcar lo importante", () => setTool("imp"))),
        items);
      root.append(ctxEl);
      // posición dentro del editor (con el panel de estudio abierto, el editor no empieza en la esquina de la ventana)
      const rr = root.getBoundingClientRect(), W = ctxEl.offsetWidth, H = ctxEl.offsetHeight, vh = Math.min(rr.height, (window.visualViewport ? visualViewport.height : innerHeight) - rr.top);
      ctxEl.style.left = Math.max(8, Math.min(rr.width - W - 8, x - rr.left + 4)) + "px"; ctxEl.style.top = Math.max(8, Math.min(vh - H - 8, y - rr.top + 4)) + "px";
      setTimeout(() => { if (!ctxEl) return; document.addEventListener("pointerdown", ctxOut, true); document.addEventListener("keydown", ctxKey, true); scroll.addEventListener("scroll", closeCtx, { passive: true }); }, 0);
      const first = ctxEl.querySelector("button"); if (first && lastPtr === "mouse") first.focus({ preventScroll: true });
    }
    // portapapeles: en el APK con el plugin nativo (el WebView de Android no deja leerlo), si no con la API del navegador
    async function readClip() {
      if (window.__HUB_CLIP_READ__) {
        const r = await window.__HUB_CLIP_READ__();
        if (r && r.image) return { image: blobOf(r.image, r.mime || "image/png") };
        return r && r.text ? { text: r.text } : null;
      }
      const C = navigator.clipboard; let denied = !C;
      if (C && C.read) try {
        const items = await C.read();
        for (const ci of items) { const ty = ci.types.find(t => /^image\//i.test(t)); if (ty) return { image: await ci.getType(ty) }; }
        for (const ci of items) if (ci.types.includes("text/plain")) return { text: await (await ci.getType("text/plain")).text() };
        return null;
      } catch (e) { denied = true; }
      if (C && C.readText) try { const t = await C.readText(); return t ? { text: t } : null; } catch (e) { denied = true; }
      if (denied) throw new Error("clipboard");
      return null;
    }
    async function pasteAt(P, ux, uy) {
      let c = null;
      try { c = await readClip(); }
      catch (e) { toast("No se pudo leer el portapapeles. Prueba con Ctrl+V", 2600); return; }
      if (c && c.text && INKCLIP && c.text === INKCLIP.mark) { pasteInk(P, ux, uy); return; }
      if (c && c.image) { const f = new File([c.image], "pegada." + ((c.image.type || "image/png").split("/")[1] || "png"), { type: c.image.type || "image/png" }); insertImageFile([f], { P, x: ux, y: uy }); }
      else if (c && c.text && c.text.trim()) pasteText(P, ux, uy, c.text);
      else toast("No hay nada que pegar");
    }
    // trazos copiados con el lazo: se guardan fuera del editor, así se pueden pegar en otra página o en otro cuaderno.
    // En el portapapeles del sistema queda una marca; si sigue ahí, Ctrl+V y «Pegar» pegan los trazos.
    const clipOf = s => ({ sts: s.sts.map(st => moved(st, 0, 0)), tx: s.txj.map(j => Object.assign({}, s.P.pg.x[j], { l: lhOf(s.P.pg.x[j]) })), box: s.box.slice(), pw: PW, mark: "Estudiapp · trazos copiados " + Date.now().toString(36) });
    function selCopy() {
      if (!sel) return;
      setInkClip(clipOf(sel));
      try { navigator.clipboard.writeText(INKCLIP.mark).catch(() => { }); } catch (e) { }
      toast(matchMedia("(pointer:coarse)").matches ? "Copiado · mantén pulsado donde quieras pegarlo" : "Copiado · clic derecho donde quieras pegarlo, o Ctrl+V", 2200);
    }
    // «A la hoja»: la selección se copia debajo de lo que ya hay en la hoja de respuesta del panel
    function selToPad() {
      const pad = inkPadShown(); if (!sel || !pad) return;
      setInkClip(clipOf(sel)); pad.__inkAdd(INKCLIP);
      toast("Copiado en la hoja de respuesta", 1800);
    }
    function selCut() { if (!sel) return; selCopy(); selDelete(); }
    function pasteInk(P, ux, uy) {
      if (!INKCLIP || !P) return;
      if (prefs.tool !== "lasso") setTool("lasso"); else { clearSel(); commitText(); }
      const du = ux == null ? 24 : ux - INKCLIP.box[0], dv = uy == null ? 24 : uy - INKCLIP.box[1];
      const pg = P.pg, before = pg.s.slice(), txBefore = (pg.x || []).map(t => Object.assign({}, t));
      const sts = INKCLIP.sts.map(st => moved(st, du, dv));
      pg.s.push(...sts);
      const txA = txBefore.map(t => Object.assign({}, t)).concat(INKCLIP.tx.map(t => Object.assign({}, t, { x: Math.max(0, Math.min(PW - 40, t.x + du)), y: Math.max(0, t.y + dv) })));
      if (INKCLIP.tx.length) setTexts(pg, txA);
      redrawPage(idxOf(pg));
      undo.push({ t: "strokes", pg, before, after: pg.s.slice(), tx: INKCLIP.tx.length ? { before: txBefore, after: txA.map(t => Object.assign({}, t)) } : null }); redo.length = 0; touch(pg); paintBar();
      selSet(P, sts, INKCLIP.tx.map((_, j) => txBefore.length + j));
    }
    function delImg(P, j) {
      const before = imSnap(P); P.pg.im.splice(j, 1); if (!P.pg.im.length) delete P.pg.im;
      selImg = null; imPush(P, before); paintImages(P);
    }
    function delText(P, j) {
      commitText(); const before = (P.pg.x || []).map(t => Object.assign({}, t)), after = before.filter((_, n) => n !== j).map(t => Object.assign({}, t));
      setTexts(P.pg, after); undo.push({ t: "text", pg: P.pg, before, after }); redo.length = 0; touch(P.pg); paintBar();
    }
    function copyText(v) {
      try { navigator.clipboard.writeText(v).then(() => toast("Texto copiado", 1200), () => toast("No se pudo copiar")); } catch (e) { toast("No se pudo copiar"); }
    }
    function pasteText(P, ux, uy, text) { editText(P, null, ux, uy, { text: text.replace(/\r\n?/g, "\n").slice(0, 8000) }); commitText(); toast("Texto pegado · con la herramienta Texto lo puedes editar", 2200); }

    /* --- entrada: lápiz, ratón y dedos --- */
    const cur = { id: null, P: null, st: null, drawn: 1, c0: 1, raf: 0, live: null, liveG: null, pred: null, predG: null, predBox: null, tile: null, T: null, N: null, pool: [], vt: [], full: null, fullG: null, ecur: null, rawActive: false, erased: null };
    // El trazo en curso se pinta en un lienzo pequeño (TS × TS px) que sigue al lápiz, no en uno del tamaño de la hoja:
    // en cada fotograma el navegador solo tiene que subir y componer ese cuadrito. Cuando el trazo se sale, lo hecho
    // pasa a la tinta y el cuadro se recoloca. El subrayador (se pinta debajo de la tinta) usa un lienzo de hoja entera.
    const TS = 360;
    const touches = new Map(); let pan = null, penUntil = 0, mom = 0, tap = null;
    // toque con el dedo sobre una imagen (cuando el dedo no pinta): la selecciona para moverla, girarla o cambiar su tamaño
    function imgTap(x, y) {
      const hit = pageAt(x, y); if (!hit) return false;
      const [i, r] = hit, P = pages[i], ux = (x - r.left) / k, uy = (y - r.top) / k, list = P.pg.im || [];
      for (let j = list.length - 1; j >= 0; j--) { const m = list[j]; if (ux >= m.x && ux <= m.x + m.w && uy >= m.y && uy <= m.y + m.h) { selectImg(P, j); return true; } }
      return false;
    }
    const pageAt = (x, y) => { for (let i = 0; i < pages.length; i++) { const r = pages[i].el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return [i, r]; } return null; };
    const toUnits = (e, r) => [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
    const pressure = e => e.pointerType === "pen" ? (e.pressure > 0 ? e.pressure : .5) : .5;

    function startStroke(e) {
      const hit = pageAt(e.clientX, e.clientY); if (!hit) return false;
      const [i, r] = hit; const P = pages[i]; mount(P, false, true);
      if (dropper) { e.preventDefault(); dropAt(e, P, r); return false; }
      // con una imagen seleccionada, tocar fuera solo la suelta (y con el lazo o el texto, recupera el bolígrafo);
      // con un utensilio de escribir, el trazo sigue como siempre
      if (selImg && !cropping) { const writing = prefs.tool !== "lasso" && prefs.tool !== "text"; dropImg(); if (!writing) { e.preventDefault(); return false; } }
      if (prefs.tool === "text") {
        const el = e.target instanceof Element && e.target.closest(".nb-tx");
        const [x, y] = toUnits(e, r);
        e.preventDefault(); // sin esto, el toque quitaría el foco al cuadro recién abierto
        const cx = e.clientX, cy = e.clientY;
        const go = () => { if (el) editText(P, +el.dataset.j, 0, 0, { caret: caretAt(el, cx, cy) }); else if (editing) commitText(); else editText(P, null, x, y); };
        // Con dedo o lápiz, Android/iPadOS solo abren el teclado si el foco llega en el pointerup (pointerdown no cuenta
        // como gesto del usuario para enfocar), así que el cuadro se abre al levantar.
        if (e.pointerType === "mouse") go();
        else {
          const id = e.pointerId, sx = e.clientX, sy = e.clientY, t0 = performance.now();
          const up = ev => { if (ev.pointerId !== id) return; off(); if (ev.type === "pointerup" && lpAt < t0 && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 24) go(); };
          const off = () => { removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); };
          addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
        }
        return false;
      }
      commitText();
      if (cropping) { endCrop(); return false; } // tocar fuera termina el recorte (y no pinta)
      if (selImg) selectImg(null, null);
      if (prefs.tool === "lasso") return lassoStart(e, P, r);
      cur.id = e.pointerId; cur.P = P; cur.rawActive = false;
      cur.r = r; liveOn(P, prefs.tool === "hl" || prefs.tool === "imp" ? "full" : prefs.tool === "eraser" ? "none" : "tile");
      if (prefs.tool === "eraser") { cur.dirty = null; cur.erased = true; cur.before = P.pg.s.slice(); cur.changed = false; cur.txBefore = (P.pg.x || []).map(t => Object.assign({}, t)); cur.txHit = false; cur.st = null; eraseAt(e); return true; }
      const t = prefs.tool, [x, y] = toUnits(e, r);
      cur.st = { k: t, c: t === "hl" ? prefs.hc : t === "imp" ? 0 : prefs.pc, w: wOf(t), p: [+x.toFixed(1), +y.toFixed(1), +pressure(e).toFixed(2)] };
      cur.drawn = 1; cur.c0 = 1; cur.snapped = null; cur.anc = null; cur.still = performance.now(); clearTimeout(cur.holdT); cur.holdT = 0;
      cur.vt = [[x, y, e.timeStamp]]; cur.col = colorOf(cur.st, bgOf(P));
      if (t === "hl" && prefs.hm === "smart") loadTextBoxes(P);
      if (!under(cur.st)) tileAt(x * k, y * k);
      paintLive(); return true;
    }
    // lienzos del trazo en curso: "tile" (cuadro que sigue al lápiz + capa de punta predicha), "full" (hoja entera, subrayador)
    function liveOn(P, mode) {
      const rr = res();
      if (mode === "tile") {
        if (!cur.pred) { cur.pred = h("canvas", { class: "nb-pred" }); cur.predG = cur.pred.getContext("2d"); }
        const W = Math.round(TS * rr);
        if (cur.pred.width !== W) { cur.pred.width = cur.pred.height = W; cur.pred.style.width = cur.pred.style.height = TS + "px"; }
        if (cur.pred.parentNode !== P.el) P.el.insertBefore(cur.pred, P.tl);
        cur.tile = null; cur.predBox = null;
      } else if (mode === "full") {
        if (!cur.full) { cur.full = h("canvas", { class: "nb-live" }); cur.fullG = cur.full.getContext("2d"); }
        const H = hOf(P), Wpx = Math.round(pw * rr), Hpx = Math.round(H * rr);
        if (cur.full.width !== Wpx || cur.full.height !== Hpx) { cur.full.width = Wpx; cur.full.height = Hpx; cur.full.style.width = pw + "px"; cur.full.style.height = H + "px"; }
        if (cur.full.parentNode !== P.el) P.el.insertBefore(cur.full, P.tl);
        cur.fullG.setTransform(rr, 0, 0, rr, 0, 0); cur.fullG.clearRect(0, 0, pw, H);
      }
    }
    /* Tinta de baja latencia. Los cuadros del trazo usan un lienzo "desynchronized": lo que se pinta en ellos va a la
       pantalla sin esperar a que el navegador prepare el resto del fotograma (en Android, incluso al búfer frontal).
       A cambio, mover o borrar ese lienzo no va sincronizado con el resto de la página, y eso era lo que parpadeaba.
       Por eso: (1) un cuadro solo se borra 2 fotogramas después de que su trazo esté ya en la tinta (lo de debajo es
       idéntico, así que borrarlo no se nota), (2) un cuadro solo se mueve cuando está vacío, y no se pinta en él hasta
       que el movimiento ha llegado a la pantalla, y (3) siempre hay un cuadro de reserva ya colocado donde va a caer
       la siguiente letra, para que el trazo nuevo empiece directamente en la vía rápida. */
    let frameN = 0, frameRaf = 0, frameWait = [];
    function tickFrames() { frameN++; frameRaf = 0; const due = frameWait.filter(w => w[0] <= frameN); frameWait = frameWait.filter(w => w[0] > frameN); due.forEach(w => w[1] && w[1]()); if (frameWait.length) frameRaf = requestAnimationFrame(tickFrames); }
    function afterFrames(n, fn) { frameWait.push([frameN + n, fn]); if (!frameRaf) frameRaf = requestAnimationFrame(tickFrames); }
    const fast = () => prefs.ll !== false;
    function newTile() {
      const c = h("canvas", { class: "nb-live" }); let g = null, ll = false;
      if (fast()) try { g = c.getContext("2d", { desynchronized: true }); ll = !!(g && g.getContextAttributes && g.getContextAttributes().desynchronized); } catch (e) { }
      if (!g) g = c.getContext("2d");
      const T = { c, g, ll, P: null, x: 0, y: 0, k: 0, rr: 0, ready: 0, busy: false, used: false };
      cur.pool.push(T); return T;
    }
    // un cuadro libre (ni activo, ni de reserva, ni pendiente de borrar); si ya hay 4 ocupados, se recicla al momento
    function freeTile() {
      let T = cur.pool.find(t => !t.busy && t !== cur.T && t !== cur.N && t.ll === fast());
      if (!T && cur.pool.length < 4) T = newTile();
      if (!T) { T = cur.pool.find(t => t !== cur.T && t !== cur.N); wipe(T); T.busy = false; }
      return T;
    }
    function wipe(T) { T.g.setTransform(1, 0, 0, 1, 0, 0); T.g.clearRect(0, 0, T.c.width, T.c.height); T.used = false; T.g.setTransform(T.rr, 0, 0, T.rr, -T.x * T.rr, -T.y * T.rr); }
    // coloca un cuadro (vacío) con su centro en (cx, cy) px de la hoja P; en modo rápido queda listo 2 fotogramas después
    function placeTile(T, P, cx, cy) {
      const H = hOf(P), rr = res(), W = Math.round(TS * rr);
      if (T.c.width !== W) { T.c.width = T.c.height = W; T.c.style.width = T.c.style.height = TS + "px"; }
      if (T.c.parentNode !== P.el) P.el.insertBefore(T.c, cur.pred && cur.pred.parentNode === P.el ? cur.pred : P.tl);
      const tx = Math.round(Math.max(0, Math.min(Math.max(0, pw - TS), cx - TS / 2))), ty = Math.round(Math.max(0, Math.min(Math.max(0, H - TS), cy - TS / 2)));
      const moved = T.P !== P || T.x !== tx || T.y !== ty || T.k !== k || T.rr !== rr;
      T.P = P; T.x = tx; T.y = ty; T.k = k; T.rr = rr;
      if (moved) { T.c.style.transform = "translate(" + tx + "px," + ty + "px)"; if (T.ll) { T.ready = frameN + 2; afterFrames(2); } else T.ready = 0; }
      wipe(T); return T;
    }
    const tileOK = (T, P) => T && T.P === P && T.k === k && T.rr === res() && T.c.parentNode === P.el && !T.busy;
    const ready = T => T.ready <= frameN;
    // el cuadro deja de ser el activo: se borra ahora (modo normal) o cuando la tinta ya se ve (modo rápido)
    function retireTile(T) {
      if (!T) return; if (cur.T === T) { cur.T = null; cur.tile = null; }
      if (!T.used) return;
      if (!T.ll) { wipe(T); return; }
      T.busy = true; afterFrames(2, () => { wipe(T); T.busy = false; });
    }
    // deja un cuadro de reserva ya colocado alrededor de (cx, cy)
    function prepTile(P, cx, cy) {
      if (!P || !fast()) return;
      if (tileOK(cur.N, P) && !cur.N.used) { const N = cur.N, m = 50; if (cx - m >= N.x && cy - m >= N.y && cx + m <= N.x + TS && cy + m <= N.y + TS) return; }
      cur.N = null; cur.N = placeTile(freeTile(), P, cx, cy);
    }
    function dropTiles() { cur.pool.forEach(t => t.c.remove()); cur.pool = []; cur.T = cur.N = null; cur.tile = null; }
    // activa un cuadro para pintar alrededor de (cx, cy): el de reserva si ya está en su sitio y lo cubre
    function tileAt(cx, cy, x0, y0, x1, y1) {
      if (x0 == null) { x0 = x1 = cx; y0 = y1 = cy; }
      retireTile(cur.T);
      const N = cur.N, m = cur.st ? cur.st.w * k * 1.8 + 3 : 8;
      let T;
      if (tileOK(N, cur.P) && x0 - m >= N.x && y0 - m >= N.y && x1 + m <= N.x + TS && y1 + m <= N.y + TS) { T = N; cur.N = null; }
      else T = placeTile(freeTile(), cur.P, cx, cy);
      cur.T = T; cur.live = T.c; cur.liveG = T.g; cur.tile = [T.x, T.y];
      if (cur.pred) { cur.pred.style.transform = T.c.style.transform; const g = cur.predG, rr = res(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cur.pred.width, cur.pred.height); g.setTransform(rr, 0, 0, rr, -T.x * rr, -T.y * rr); }
      cur.predBox = null;
    }
    const inkG = P => { const r = res(), g = P.ink.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); return g; };
    function clearPred() {
      if (!cur.predG || !cur.predBox) return;
      const [bx, by, bw, bh] = cur.predBox;
      cur.predG.clearRect(bx, by, bw, bh);
      cur.predBox = null;
    }
    // pinta la punta en vivo (tramo pendiente desde el último punto medio + 1-2 muestras predichas por el SO)
    function paintPred(e) {
      clearPred();
      const st = cur.st; if (!st || under(st) || !cur.predG) return;
      const p = st.p, n = p.length / 3; if (n < 2) return;
      const x1 = p[(n - 2) * 3], y1 = p[(n - 2) * 3 + 1];
      const x2 = p[(n - 1) * 3], y2 = p[(n - 1) * 3 + 1], pr2 = p[(n - 1) * 3 + 2];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const pts = [[mx, my], [x2, y2]];
      const maxJump = 26 / Math.max(1, z);
      const preds = e && e.getPredictedEvents ? e.getPredictedEvents() : [];
      if (preds.length) {
        let lx = x2, ly = y2;
        for (let i = 0; i < Math.min(2, preds.length); i++) {
          const [px, py] = toUnits(preds[i], cur.r);
          if (Math.hypot(px - lx, py - ly) > maxJump) break;
          pts.push([px, py]); lx = px; ly = py;
        }
      } else if (cur.vt.length >= 3) {
        // el sistema no predice: se alarga la punta ~1 fotograma con la velocidad de los últimos ~30 ms (frenada si gira)
        const v = cur.vt, a = v[v.length - 1], b = v[0], dt = a[2] - b[2];
        if (dt > 4 && dt < 60) {
          const m = v[v.length - 2], vx = (a[0] - b[0]) / dt, vy = (a[1] - b[1]) / dt;
          const ux = a[0] - m[0], uy = a[1] - m[1], wx = m[0] - b[0], wy = m[1] - b[1];
          const cos = (ux * wx + uy * wy) / (Math.hypot(ux, uy) * Math.hypot(wx, wy) || 1);
          const hz = 12 * Math.max(0, cos), px = a[0] + vx * hz, py = a[1] + vy * hz;
          if (hz > 0 && Math.hypot(px - a[0], py - a[1]) < maxJump) pts.push([px, py]);
        }
      }
      const g = cur.predG, nib = st.k === "nib";
      const lw = Math.max(.7, st.w * k * (nib ? .55 + .7 * pr2 : .8 + .35 * pr2));
      g.lineCap = g.lineJoin = "round"; g.strokeStyle = cur.col; g.lineWidth = lw;
      g.beginPath(); g.moveTo(pts[0][0] * k, pts[0][1] * k);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * k, pts[i][1] * k);
      g.stroke();
      let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
      for (let i = 0; i < pts.length; i++) { const ux = pts[i][0] * k, uy = pts[i][1] * k; if (ux < minX) minX = ux; if (ux > maxX) maxX = ux; if (uy < minY) minY = uy; if (uy > maxY) maxY = uy; }
      const pad = lw + 6;
      cur.predBox = [Math.max(0, minX - pad), Math.max(0, minY - pad), (maxX - minX) + pad * 2, (maxY - minY) + pad * 2];
    }
    function addPoints(e) {
      if (cur.snapped) return; // ya es una forma: lo que se mueva después (sin levantar el lápiz) no cuenta
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null; const list = evs && evs.length ? evs : [e];
      const r = cur.r; const p = cur.st.p; let added = false;
      const minD = .35 / Math.max(1, z), vt = cur.vt;
      for (const ev of list) {
        const [x, y] = toUnits(ev, r); const lx = p[p.length - 3], ly = p[p.length - 2];
        if (Math.hypot(x - lx, y - ly) < minD) continue;
        p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pressure(ev) * 100) / 100);
        vt.push([x, y, ev.timeStamp]); while (vt.length > 2 && ev.timeStamp - vt[0][2] > 32) vt.shift();
        added = true;
        if (!cur.anc || Math.hypot(x - cur.anc[0], y - cur.anc[1]) > 3.5 / Math.max(1, z)) { cur.anc = [x, y]; cur.still = performance.now(); }
      }
      if (cur.snapped) return; // ya es una forma: lo que siga moviéndose no cuenta
      if (prefs.gest && p.length >= 18 && !cur.holdT) armHold();
      if (!under(cur.st)) {
        if (added) paintLive();
        paintPred(e);
      } else if (added && !cur.raf) {
        cur.raf = requestAnimationFrame(paintLive);
      }
    }
    // lápiz quieto ~0,5 s al final de un trazo → forma perfecta (un solo temporizador, se reprograma si se ha movido)
    function armHold() {
      const wait = Math.max(30, 500 - (performance.now() - cur.still));
      cur.holdT = setTimeout(() => { cur.holdT = 0; if (!cur.st || cur.snapped || cur.id == null) return; if (performance.now() - cur.still >= 490) snapShape(); else armHold(); }, wait);
    }
    function snapShape() {
      const st = cur.st, P = cur.P; let sh = recognize(ptsOf(st.p));
      if (st.k === "hl" && (!sh || sh.kind !== "line")) { // el subrayador mantenido se pone recto
        const b = boxOf(st); bbox.delete(st); const y = (b[1] + b[3]) / 2; sh = (b[2] - b[0]) > 10 ? { kind: "line", pts: [[b[0], y], [b[2], y]], closed: false } : null;
      }
      if (!sh) return;
      const old = padBox(st); let pr = 0; for (let q = 2; q < st.p.length; q += 3) pr += st.p[q]; pr = +(pr / (st.p.length / 3)).toFixed(2);
      st.p = shapePoints(sh, pr); bbox.delete(st); cur.snapped = { old, kind: sh.kind };
      clearPred();
      retireTile(cur.T);
      if (!under(st) && cur.c0 > 1) redrawRect(P, old); // lo que ya estaba en la tinta se quita
      liveOn(P, "full"); drawStroke(cur.fullG, st, k, bgOf(P));
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { }
    }
    // subrayador ajustado: recto, a lo largo del texto (tinta o texto del PDF) que cubre y con su altura
    function fitHighlight(P, st) {
      const b = boxOf(st), ys = []; for (let q = 1; q < st.p.length; q += 3) ys.push(st.p[q]); ys.sort((a, c) => a - c);
      const yc = ys[ys.length >> 1], band = Math.max(14, st.w * .9);
      const items = [];
      P.pg.s.forEach(o => { if (o === st || under(o)) return; const q = boxOf(o); if (q[2] < b[0] || q[0] > b[2]) return; const my = (q[1] + q[3]) / 2; if (Math.abs(my - yc) <= band && q[3] - q[1] < 90) items.push(q); });
      (P.tbox || []).forEach(q => { if (q[2] < b[0] || q[0] > b[2]) return; if (yc >= q[1] - 4 && yc <= q[3] + 4) items.push(q); });
      let x0 = b[0], x1 = b[2], y = yc, w = st.w;
      if (items.length) {
        let t0 = 1e9, t1 = -1e9, l0 = 1e9, l1 = -1e9; items.forEach(q => { t0 = Math.min(t0, q[1]); t1 = Math.max(t1, q[3]); l0 = Math.min(l0, q[0]); l1 = Math.max(l1, q[2]); });
        x0 = Math.max(x0, l0 - 3); x1 = Math.min(x1, l1 + 3); if (x1 - x0 < 6) { x0 = b[0]; x1 = b[2]; }
        y = (t0 + t1) / 2; w = Math.max(10, Math.min(70, t1 - t0 + 6));
      }
      st.p = [+x0.toFixed(1), +y.toFixed(1), .5, +x1.toFixed(1), +y.toFixed(1), .5]; st.w = +w.toFixed(1); bbox.delete(st);
    }
    // cajas del texto de una página de PDF (en unidades de página), para el subrayador ajustado
    function loadTextBoxes(P) {
      if (P.tbox || P.tboxing || !pdfDoc || !P.pg.pdf || !window.pdfjsLib) return; P.tboxing = true;
      pdfDoc.getPage(P.pg.pdf).then(page => page.getTextContent().then(tc => {
        const vp = page.getViewport({ scale: 1 }), sc = PW / vp.width, out = [];
        tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const t = pdfjsLib.Util.transform(vp.transform, it.transform), fh = Math.hypot(t[2], t[3]); out.push([t[4] * sc, (t[5] - fh * .85) * sc, (t[4] + it.width) * sc, (t[5] + fh * .2) * sc]); });
        P.tbox = out;
      })).catch(() => { P.tbox = []; }).finally(() => { P.tboxing = false; });
    }
    function paintLive() {
      cur.raf = 0; const st = cur.st; if (!st) return;
      if (cur.snapped) return;
      const bg = bgOf(cur.P);
      if (under(st)) { if (cur.fullG) { cur.fullG.clearRect(0, 0, pw, hOf(cur.P)); drawStroke(cur.fullG, st, k, bg); } return; }
      if (!cur.tile) return;
      const p = st.p, n = p.length / 3, T = cur.T;
      if (n === 1) { if (ready(T)) { drawStroke(cur.liveG, st, k, bg); T.used = true; } else if (cur.predG) { drawStroke(cur.predG, st, k, bg); const q = p[0] * k, w = st.w * k * 2 + 6; cur.predBox = [q - w, p[1] * k - w, w * 2, w * 2]; } return; }
      if (n <= cur.drawn) return;
      // ¿caben los tramos nuevos (puntos drawn-2 … n-1) en el cuadro?
      const m = st.w * k * 1.8 + 3;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = Math.max(0, cur.drawn - 2); i < n; i++) { const x = p[i * 3] * k, y = p[i * 3 + 1] * k; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const fits = t => x0 - m >= t[0] && y0 - m >= t[1] && x1 + m <= t[0] + TS && y1 + m <= t[1] + TS;
      if (!fits(cur.tile)) {
        // lo pintado hasta ahora pasa a la tinta y el cuadro se recoloca donde está el lápiz
        if (cur.drawn > cur.c0) drawStroke(inkG(cur.P), st, k, bg, cur.c0, cur.drawn, false);
        cur.c0 = cur.drawn;
        tileAt((x0 + x1) / 2, (y0 + y1) / 2, x0, y0, x1, y1);
        if (!fits(cur.tile)) { drawStroke(inkG(cur.P), st, k, bg, cur.drawn, n, false); cur.c0 = cur.drawn = n; return; } // salto enorme: directo a la tinta
        // reserva para el siguiente salto: un poco más allá, en la dirección en que va el lápiz
        const dx = p[(n - 1) * 3] - p[Math.max(0, n - 6) * 3], dy = p[(n - 1) * 3 + 1] - p[Math.max(0, n - 6) * 3 + 1], dl = Math.hypot(dx, dy) || 1;
        prepTile(cur.P, p[(n - 1) * 3] * k + dx / dl * TS * .55, p[(n - 1) * 3 + 1] * k + dy / dl * TS * .55);
      }
      if (!ready(cur.T)) { drawStroke(inkG(cur.P), st, k, bg, cur.drawn, n, false); cur.c0 = cur.drawn = n; return; } // el cuadro aún se está colocando
      drawStroke(cur.liveG, st, k, bg, cur.drawn); cur.drawn = n; cur.T.used = true;
    }
    function endStroke(cancel) {
      if (cur.lasso || cur.lmove) { lassoEnd(cancel); cur.id = null; cur.P = null; cur.lasso = cur.lmove = null; return; }
      if (cur.raf) { cancelAnimationFrame(cur.raf); cur.raf = 0; }
      clearPred();
      if (cur.st && cancel && cur.c0 > 1) redrawRect(cur.P, padBox(cur.st)); // la parte ya pasada a la tinta se quita
      clearTimeout(cur.holdT); cur.holdT = 0;
      if (cur.st && cancel && cur.snapped && cur.c0 > 1) redrawRect(cur.P, cur.snapped.old);
      let done = false;
      // tachón sobre algo escrito: se borra lo tachado (y el tachón)
      if (cur.st && !cancel && !cur.snapped && prefs.gest && !under(cur.st) && isScribble(ptsOf(cur.st.p))) {
        const st = cur.st, pg = cur.P.pg, b = boxOf(st), m = 4, sp = ptsOf(st.p);
        const hit = pg.s.filter(o => {
          if (o.k === "imp") return false; const q = boxOf(o); if (q[2] < b[0] - m || q[0] > b[2] + m || q[3] < b[1] - m || q[1] > b[3] + m) return false;
          let inn = 0, tot = 0; for (let i = 0; i < o.p.length; i += 3) { tot++; if (o.p[i] >= b[0] - m && o.p[i] <= b[2] + m && o.p[i + 1] >= b[1] - m && o.p[i + 1] <= b[3] + m) inn++; }
          if (inn / tot < .5) return false;
          const op = ptsOf(o.p), lim = st.w + o.w; // y el tachón tiene que pasar por encima
          return op.some((q, i) => i % 2 === 0 && sp.some((a, j) => j && segDist(q, sp[j - 1], a) <= lim + 2));
        });
        if (hit.length) {
          const before = pg.s.concat([st]); let d = padBox(st);
          hit.forEach(o => { const q = padBox(o); d = [Math.min(d[0], q[0]), Math.min(d[1], q[1]), Math.max(d[2], q[2]), Math.max(d[3], q[3])]; });
          pg.s = pg.s.filter(o => !hit.includes(o)); // (sin el tachón, que no llega a guardarse)
          retireTile(cur.T);
          redrawRect(cur.P, d);
          // dos pasos al deshacer: 1) vuelve lo tachado y el tachón se queda como trazo (por si no querías borrar),
          // 2) se quita el tachón, como cualquier trazo
          undo.push({ t: "add", pg, st }, { t: "strokes", pg, before, after: pg.s.slice(), tx: null }); redo.length = 0; touch(pg);
          toast("Tachado y borrado · deshacer lo devuelve (y deja el tachón como trazo)", 2400);
          done = true;
        }
      }
      if (cur.st && !cancel && !done) {
        if (cur.st.k === "hl" && prefs.hm === "smart" && !cur.snapped) { const old = padBox(cur.st); fitHighlight(cur.P, cur.st); cur.snapped = { old }; }
        cur.P.pg.s.push(cur.st); undo.push({ t: "add", pg: cur.P.pg, st: cur.st }); redo.length = 0;
        if (under(cur.st)) redrawRect(cur.P, cur.snapped ? (q => [Math.min(q[0], cur.snapped.old[0]), Math.min(q[1], cur.snapped.old[1]), Math.max(q[2], cur.snapped.old[2]), Math.max(q[3], cur.snapped.old[3])])(padBox(cur.st)) : padBox(cur.st));
        else if (cur.snapped) redrawRect(cur.P, padBox(cur.st));
        else if (cur.c0 <= 1) drawStroke(inkG(cur.P), cur.st, k, bgOf(cur.P));
        else drawStroke(inkG(cur.P), cur.st, k, bgOf(cur.P), cur.c0, null, true);
        touch(cur.P.pg);
      }
      if (cur.erased) {
        if (cur.eraf) { cancelAnimationFrame(cur.eraf); cur.eraf = 0; }
        if (cur.changed && cur.dirty) { redrawRect(cur.P, cur.dirty); cur.dirty = null; }
        if (!cancel && (cur.changed || cur.txHit)) { undo.push({ t: "strokes", pg: cur.P.pg, before: cur.before, after: cur.P.pg.s.slice(), tx: cur.txHit ? { before: cur.txBefore, after: (cur.P.pg.x || []).map(t => Object.assign({}, t)) } : null }); redo.length = 0; touch(); }
      }
      // modo normal: se borra en la misma tarea en que la tinta recibe el trazo (salen en el mismo fotograma);
      // modo rápido: se borra 2 fotogramas después, cuando la tinta ya se ve. Y se deja un cuadro listo para la letra siguiente.
      const lastP = cur.P, lp = cur.st && !under(cur.st) ? cur.st.p : null;
      retireTile(cur.T);
      if (lp && lastP) prepTile(lastP, lp[lp.length - 3] * k + TS * .2, lp[lp.length - 2] * k);
      if (cur.fullG && cur.P && cur.full.parentNode === cur.P.el) cur.fullG.clearRect(0, 0, pw, hOf(cur.P));
      if (cur.ecur) cur.ecur.style.display = "none";
      cur.id = null; cur.st = null; cur.erased = null; cur.P = null; cur.rawActive = false; cur.snapped = null;
    }
    // goma: "trazo entero" quita cada trazo que toca; "precisa" corta los trazos y quita solo lo que pasa por debajo
    const bbox = new WeakMap();
    const boxOf = st => { let b = bbox.get(st); if (!b) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let q = 0; q < st.p.length; q += 3) { const x = st.p[q], y = st.p[q + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } b = [x0, y0, x1, y1]; bbox.set(st, b); } return b; };
    // caja de un trazo con margen para su grosor (la pluma engorda hasta ~1,7×; la insignia "!" sale por encima)
    const padBox = st => { const b = boxOf(st), m = st.w * 1.2 + 3, top = st.k === "imp" ? m + 30 : m; return [b[0] - m, b[1] - top, b[2] + m, b[3] + m]; };
    const segD = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
    function eraseAt(e) {
      const [x, y] = toUnits(e, cur.r); const rad = Math.max(3, prefs.es / 2), precise = prefs.em === "precise";
      const s = cur.P.pg.s; let hit = false;
      const grow = st => { const q = padBox(st), d = cur.dirty; cur.dirty = d ? [Math.min(d[0], q[0]), Math.min(d[1], q[1]), Math.max(d[2], q[2]), Math.max(d[3], q[3])] : q.slice(); };
      for (let j = s.length - 1; j >= 0; j--) {
        const st = s[j], p = st.p, lim = rad + (precise ? st.w * .35 : st.w / 2), b = boxOf(st);
        if (x < b[0] - lim || x > b[2] + lim || y < b[1] - lim || y > b[3] + lim) continue;
        if (!precise) {
          for (let q = 0; q < p.length; q += 3) { const n = q + 3 < p.length; if (segD(x, y, p[q], p[q + 1], n ? p[q + 3] : p[q], n ? p[q + 4] : p[q + 1]) <= lim) { grow(st); s.splice(j, 1); hit = true; break; } }
          continue;
        }
        // trozos que quedan fuera de la goma
        const parts = []; let run = []; let cut = false;
        for (let q = 0; q < p.length; q += 3) {
          const inside = Math.hypot(p[q] - x, p[q + 1] - y) <= lim;
          if (inside) { cut = true; if (run.length) parts.push(run); run = []; continue; }
          if (run.length && segD(x, y, run[run.length - 3], run[run.length - 2], p[q], p[q + 1]) <= lim) { cut = true; parts.push(run); run = []; }
          run.push(p[q], p[q + 1], p[q + 2]);
        }
        if (run.length) parts.push(run);
        if (!cut) continue;
        grow(st);
        s.splice(j, 1, ...parts.filter(r => r.length >= 6 || st.k !== "imp").map(r => ({ k: st.k, c: st.c, w: st.w, p: r })));
        hit = true;
      }
      if (hit) { cur.changed = true; if (!cur.eraf) cur.eraf = requestAnimationFrame(() => { cur.eraf = 0; if (cur.P && cur.dirty) { redrawRect(cur.P, cur.dirty); cur.dirty = null; } }); }
      // círculo de la goma
      if (!cur.ecur) cur.ecur = h("i", { class: "nb-ecur" });
      if (cur.ecur.parentNode !== cur.P.el) cur.P.el.append(cur.ecur);
      const d = 2 * rad * k; Object.assign(cur.ecur.style, { display: "block", width: d + "px", height: d + "px", transform: "translate(" + (x * k - d / 2) + "px," + (y * k - d / 2) + "px)" });
      // cuadros de texto: la goma los quita si pasa por encima
      const els = [...cur.P.tl.querySelectorAll(".nb-tx")];
      const gone = els.filter(el => { const b = el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; }).map(el => +el.dataset.j);
      if (gone.length) { cur.P.pg.x = cur.P.pg.x.filter((_, j) => !gone.includes(j)); if (!cur.P.pg.x.length) delete cur.P.pg.x; cur.txHit = true; paintTexts(cur.P); }
    }
    /* --- lazo: rodear trazos y textos para moverlos, duplicarlos o borrarlos --- */
    let sel = null;
    const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const txBox = (P, j) => { const el = P.tl.querySelector('.nb-tx[data-j="' + j + '"]'), t = P.pg.x[j]; const hh = el ? el.offsetHeight / k : t.z * 1.4; return [t.x, t.y, t.x + (el ? el.offsetWidth / k : t.w), t.y + hh]; };
    function lassoStart(e, P, r) {
      const [x, y] = toUnits(e, r);
      cur.id = e.pointerId; cur.P = P; cur.r = r;
      if (sel && sel.P === P && x >= sel.box[0] && x <= sel.box[2] && y >= sel.box[1] && y <= sel.box[3]) { cur.lmove = { sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, u: [x, y] }; return true; }
      clearSel();
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "nb-lasso");
      const pl = document.createElementNS("http://www.w3.org/2000/svg", "polyline"); svg.append(pl); P.el.append(svg);
      cur.lasso = { pts: [[x, y]], svg, pl }; lassoDraw(); return true;
    }
    function lassoDraw() { const L = cur.lasso; L.pl.setAttribute("points", L.pts.map(q => (q[0] * k).toFixed(1) + "," + (q[1] * k).toFixed(1)).join(" ") + " " + (L.pts[0][0] * k).toFixed(1) + "," + (L.pts[0][1] * k).toFixed(1)); }
    function lassoMove(e) {
      if (cur.lasso) {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (evs.length ? evs : [e]).forEach(ev => { const q = toUnits(ev, cur.r), l = cur.lasso.pts[cur.lasso.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 2) cur.lasso.pts.push(q); });
        lassoDraw(); return;
      }
      const m = cur.lmove; m.dx = e.clientX - m.sx; m.dy = e.clientY - m.sy; m.cx = e.clientX; m.cy = e.clientY;
      // fuera del cuaderno (en el panel de estudio): una copia flotante sigue al lápiz y la hoja de respuesta se resalta
      const rr = root.getBoundingClientRect(), out = e.clientX < rr.left || e.clientX > rr.right || e.clientY < rr.top || e.clientY > rr.bottom;
      const tg = out ? inkPadAt(e.clientX, e.clientY) : null;
      if (tg !== m.tg) { if (m.tg) m.tg.__inkHover(false); m.tg = tg; if (tg) tg.__inkHover(true); }
      if (out && !m.ghost) {
        sel.el.style.transform = ""; // la copia sale de donde está la selección, sin el desplazamiento de este arrastre
        const c0 = sel.el.querySelector("canvas"), r0 = sel.el.getBoundingClientRect(), c = document.createElement("canvas");
        c.width = c0.width; c.height = c0.height; c.style.width = r0.width + "px"; c.style.height = r0.height + "px"; c.getContext("2d").drawImage(c0, 0, 0);
        m.ghost = h("div", { class: "nb-ghost", style: { left: r0.left + "px", top: r0.top + "px", width: r0.width + "px", height: r0.height + "px" } }, c);
        m.ghost.style.transformOrigin = (m.u[0] - sel.box[0]) * k + "px " + (m.u[1] - sel.box[1]) * k + "px"; // escala desde el punto agarrado
        document.body.append(m.ghost);
      }
      if (m.ghost) m.ghost.hidden = !out;
      const tr = out ? "" : "translate(" + m.dx + "px," + m.dy + "px)"; sel.el.style.transform = tr; sel.txEls.forEach(el => { el.style.transform = tr; });
      sel.el.classList.toggle("away", out);
      // encima de la hoja, la copia toma el tamaño con el que quedará en ella
      if (out) m.ghost.style.transform = "translate(" + m.dx + "px," + m.dy + "px)" + (tg && tg.__inkScale ? " scale(" + (tg.__inkScale(sel.box) / k).toFixed(3) + ")" : "");
    }
    function lassoEnd(cancel) {
      if (cur.lmove) {
        const m = cur.lmove, du = m.dx / k, dv = m.dy / k;
        sel.el.style.transform = ""; sel.txEls.forEach(el => { el.style.transform = ""; }); sel.el.classList.remove("away");
        if (m.ghost) m.ghost.remove(); if (m.tg) m.tg.__inkHover(false);
        if (m.ghost && !m.ghost.hidden) { // soltada fuera del cuaderno: se copia en la hoja de respuesta (si cae en ella) y aquí no se mueve
          if (!cancel && m.tg) { setInkClip(clipOf(sel)); m.tg.__inkDrop(INKCLIP, m.cx, m.cy, [m.u[0] - sel.box[0], m.u[1] - sel.box[1]]); toast("Copiado en la hoja de respuesta", 1800); }
          return;
        }
        if (!cancel && Math.hypot(m.dx, m.dy) > 2) selShift(du, dv);
        return;
      }
      const L = cur.lasso, P = cur.P; L.svg.remove();
      if (cancel || L.pts.length < 4) return;
      const poly = L.pts, sts = P.pg.s.filter(st => { let a = 0, n = 0; for (let i = 0; i < st.p.length; i += 3) { n++; if (inPoly(st.p[i], st.p[i + 1], poly)) a++; } return n && a / n >= .6; });
      const txj = (P.pg.x || []).map((t, j) => j).filter(j => { const b = txBox(P, j); return inPoly((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, poly); });
      if (!sts.length && !txj.length) return;
      selSet(P, sts, txj);
    }
    function selSet(P, sts, txj) {
      let b = null; const grow = q => { b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q.slice(); };
      sts.forEach(st => grow(padBox(st))); txj.forEach(j => grow(txBox(P, j)));
      const pad = 6; b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
      HIDE = new WeakSet(sts); redrawRect(P, b);
      const rr = res(), c = h("canvas", { class: "nb-selc" }), W = (b[2] - b[0]) * k, H = (b[3] - b[1]) * k;
      c.width = Math.max(1, Math.round(W * rr)); c.height = Math.max(1, Math.round(H * rr)); c.style.width = W + "px"; c.style.height = H + "px";
      const g = c.getContext("2d"); g.setTransform(rr, 0, 0, rr, -b[0] * k * rr, -b[1] * k * rr);
      sts.forEach(st => { if (under(st)) drawStroke(g, st, k, bgOf(P)); }); sts.forEach(st => { if (!under(st)) drawStroke(g, st, k, bgOf(P)); });
      const bar = h("div", { class: "nb-selbar glass" },
        h("button", { onclick: selCopy, title: "Copiar (Ctrl+C)" }, icon("copy"), h("span", null, "Copiar")),
        h("button", { onclick: selDup, title: "Duplicar (Ctrl+D)" }, icon("plus"), h("span", null, "Duplicar")),
        inkPadShown() ? h("button", { onclick: selToPad, title: "Copiar en la hoja de respuesta del ejercicio (o arrastra la selección hasta ella)" }, icon("arrow"), h("span", null, "A la hoja")) : null,
        h("button", { class: "del", onclick: selDelete, title: "Borrar (Supr)" }, icon("trash"), h("span", null, "Borrar")));
      if (b[1] * k < 54) bar.classList.add("below");
      const rz = h("button", { class: "nb-selh rz", "aria-label": "Cambiar tamaño", title: "Arrastra para cambiar el tamaño" });
      const rt = h("button", { class: "nb-selh rt", "aria-label": "Girar", title: "Arrastra para girar" }, icon("redo"));
      const el = h("div", { class: "nb-sel", style: { left: b[0] * k + "px", top: b[1] * k + "px", width: W + "px", height: H + "px" } }, c, bar, rz, rt);
      handle(rz, "scale"); handle(rt, "rotate");
      P.el.append(el);
      const txEls = txj.map(j => P.tl.querySelector('.nb-tx[data-j="' + j + '"]')).filter(Boolean); txEls.forEach(x => x.classList.add("sel"));
      sel = { P, sts, txj, box: b, el, txEls };
    }
    // asas de la selección: tamaño (esquina, proporcional desde la esquina opuesta) y giro (alrededor del centro)
    function handle(btn, kind) {
      btn.addEventListener("pointerdown", e => {
        if (!sel) return; e.preventDefault(); e.stopPropagation(); btn.setPointerCapture(e.pointerId);
        const s0 = sel, r = s0.el.getBoundingClientRect(), ax = r.left, ay = r.top, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const d0 = Math.max(8, Math.hypot(e.clientX - ax, e.clientY - ay)), a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
        let v = kind === "scale" ? 1 : 0;
        s0.el.classList.add("busy"); s0.txEls.forEach(x => { x.style.opacity = ".35"; });
        const mv = ev => {
          if (kind === "scale") { v = Math.max(.2, Math.min(5, Math.hypot(ev.clientX - ax, ev.clientY - ay) / d0)); s0.el.style.transformOrigin = "0 0"; s0.el.style.transform = "scale(" + v + ")"; }
          else {
            v = Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0; const deg = v * 180 / Math.PI, near = Math.round(deg / 45) * 45;
            if (Math.abs(deg - near) < 5) v = near * Math.PI / 180; // se engancha a 0°, 45°, 90°…
            s0.el.style.transformOrigin = "50% 50%"; s0.el.style.transform = "rotate(" + v + "rad)";
          }
        };
        const end = ev => {
          btn.removeEventListener("pointermove", mv); btn.removeEventListener("pointerup", end); btn.removeEventListener("pointercancel", end);
          s0.el.classList.remove("busy"); s0.el.style.transform = ""; s0.txEls.forEach(x => { x.style.opacity = ""; });
          if (sel !== s0 || ev.type === "pointercancel") return;
          const b = s0.box;
          if (kind === "scale" && Math.abs(v - 1) > .01) { const X = b[0], Y = b[1]; selApply((x, y) => [X + (x - X) * v, Y + (y - Y) * v], v); }
          else if (kind === "rotate" && Math.abs(v) > .002) { const X = (b[0] + b[2]) / 2, Y = (b[1] + b[3]) / 2, co = Math.cos(v), si = Math.sin(v); selApply((x, y) => [X + (x - X) * co - (y - Y) * si, Y + (x - X) * si + (y - Y) * co], 1); }
        };
        btn.addEventListener("pointermove", mv); btn.addEventListener("pointerup", end); btn.addEventListener("pointercancel", end);
      });
    }
    function clearSel(noRedraw) {
      if (!sel) return; const s0 = sel; sel = null; HIDE = null; s0.el.remove(); s0.txEls.forEach(x => x.classList.remove("sel"));
      if (!noRedraw) redrawRect(s0.P, s0.box);
    }
    // aplica un cambio a la selección como una sola acción de deshacer
    function selCommit(nextSts, txAfter, keepSel) {
      const s0 = sel, pg = s0.P.pg, before = pg.s.slice(), txBefore = (pg.x || []).map(t => Object.assign({}, t));
      clearSel(true);
      pg.s.splice(0, pg.s.length, ...nextSts(pg.s));
      const txA = txAfter(txBefore.map(t => Object.assign({}, t)));
      const txChanged = JSON.stringify(txA) !== JSON.stringify(txBefore);
      if (txChanged) setTexts(pg, txA);
      redrawPage(idxOf(pg));
      undo.push({ t: "strokes", pg, before, after: pg.s.slice(), tx: txChanged ? { before: txBefore, after: txA.map(t => Object.assign({}, t)) } : null }); redo.length = 0; touch(pg); paintBar();
      if (keepSel) { const P = pages.find(P => P.pg === pg); const sts = keepSel.sts.filter(st => pg.s.includes(st)); if (P && (sts.length || keepSel.txj.length)) selSet(P, sts, keepSel.txj); }
    }
    const mapped = (st, f, sc) => { const p = st.p.slice(); for (let i = 0; i < p.length; i += 3) { const q = f(p[i], p[i + 1]); p[i] = +q[0].toFixed(1); p[i + 1] = +q[1].toFixed(1); } return Object.assign({}, st, { p, w: +(st.w * sc).toFixed(2) }); };
    const moved = (st, du, dv) => mapped(st, (x, y) => [x + du, y + dv], 1);
    // mueve, escala o gira la selección: f transforma un punto (unidades de página), sc escala grosores y letra
    function selApply(f, sc) {
      const P = sel.P, map = new Map(sel.sts.map(st => [st, mapped(st, f, sc)])), txj = sel.txj;
      const sizes = new Map(txj.map(j => { const b = txBox(P, j); return [j, [b[2] - b[0], b[3] - b[1]]]; }));
      selCommit(s => s.map(st => map.get(st) || st), tx => {
        txj.forEach(j => {
          const t = tx[j], [w, hh] = sizes.get(j), c = f(t.x + w / 2, t.y + hh / 2); // el texto no gira: se recoloca por su centro
          t.z = Math.max(8, Math.min(90, +(t.z * sc).toFixed(1))); if (t.l && sc !== 1) t.l = Math.max(8, Math.min(140, +(t.l * sc).toFixed(1))); t.w = Math.max(60, Math.min(PW, +(t.w * sc).toFixed(1)));
          t.x = Math.max(0, Math.min(PW - 40, +(c[0] - w * sc / 2).toFixed(1))); t.y = Math.max(0, +(c[1] - hh * sc / 2).toFixed(1));
        });
        return tx;
      }, { sts: [...map.values()], txj });
    }
    const selShift = (du, dv) => selApply((x, y) => [x + du, y + dv], 1);
    function selDup() {
      const copies = sel.sts.map(st => moved(st, 24, 24)), txj = sel.txj; let n0 = 0;
      selCommit(s => s.concat(copies), tx => { n0 = tx.length; txj.forEach(j => tx.push(Object.assign({}, tx[j], { x: Math.min(PW - 40, tx[j].x + 24), y: tx[j].y + 24 }))); return tx; }, null);
      const P = pages.find(P => P.pg === undo[undo.length - 1].pg); if (P) selSet(P, copies, txj.map((_, i) => n0 + i));
    }
    function selDelete() {
      if (!sel) return; const gone = new Set(sel.sts), txj = new Set(sel.txj);
      selCommit(s => s.filter(st => !gone.has(st)), tx => tx.filter((_, j) => !txj.has(j)), null);
    }
    function panBy(dx, dy) { scroll.scrollLeft -= dx; scroll.scrollTop -= dy; }
    function fling(vx, vy) {
      cancelAnimationFrame(mom); if (calm()) return;
      const step = () => { vx *= .94; vy *= .94; if (Math.abs(vx) < .3 && Math.abs(vy) < .3) return; panBy(vx, vy); mom = requestAnimationFrame(step); };
      mom = requestAnimationFrame(step);
    }
    const centroid = () => { let x = 0, y = 0; touches.forEach(t => { x += t.x; y += t.y; }); return [x / touches.size, y / touches.size]; };
    const spread = () => { const l = [...touches.values()]; return l.length < 2 ? 0 : Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y); };
    const startPan = () => { pan = { last: centroid(), v: [0, 0], t: performance.now(), d0: spread(), z0: z, nz: z }; };

    scroll.addEventListener("pointerdown", e => {
      lastPtr = e.pointerType;
      if (e.target.closest("button, textarea, .nb-txe, .nb-im.sel, .nb-im-del, .nb-im-rsz, .nb-selh, .nb-crop")) return;
      cancelAnimationFrame(mom); lpCancel();
      if (e.pointerType === "pen") {
        if (!penSeen) { penSeen = true; lsSet("hub-nb-pen", true); if (prefs.finger == null) toast("Lápiz detectado: ahora el dedo desplaza y la palma no pinta"); }
        penUntil = Infinity;
        if (pan) { if (pan.nz !== z) zoomTo(pan.nz, ...pan.last); else pagesBox.style.transform = ""; pan = null; }
        if (cur.st && cur.id !== e.pointerId) endStroke(true); // la palma empezó un trazo: se descarta
      }
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
        if (performance.now() < penUntil) return; // escribiendo con lápiz: ignora la palma
        if (touches.size === 1 && pageAt(e.clientX, e.clientY)) lpArm(e); // mantener el dedo quieto: menú
        if (touches.size === 1 || !tap) tap = { t: performance.now(), n: 0, moved: false };
        tap.n = Math.max(tap.n, touches.size);
        if (touches.size >= 2) { // dos dedos: desplazar y zoom (y descartar un trazo recién empezado)
          if (cur.st && cur.st.p.length <= 3 * 12) endStroke(true); else if (cur.id != null) endStroke(false);
          startPan(); return;
        }
        if (!fingerDraws() && prefs.tool !== "text") { startPan(); return; }
      }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (cur.id != null) return;
      if (startStroke(e)) { e.preventDefault(); try { scroll.setPointerCapture(e.pointerId); } catch (er) { } }
    });
    if ("onpointerrawupdate" in window) {
      scroll.addEventListener("pointerrawupdate", e => {
        if (cur.id !== e.pointerId || !cur.st) return;
        e.stopPropagation();
        cur.rawActive = true;
        addPoints(e);
      });
    }
    scroll.addEventListener("pointermove", e => {
      e.stopPropagation(); // motion.js y glassnav.js escuchan el puntero en todo el documento: aquí no hace falta
      if (e.pointerType === "touch" && touches.has(e.pointerId)) {
        const t = touches.get(e.pointerId); t.x = e.clientX; t.y = e.clientY;
        if (lp && (lp.id !== e.pointerId || Math.hypot(t.x - lp.x, t.y - lp.y) > 10)) lpCancel();
        if (tap && Math.hypot(t.x - t.x0, t.y - t.y0) > 12) tap.moved = true;
        if (pan) {
          const c = centroid(), now = performance.now(), dx = c[0] - pan.last[0], dy = c[1] - pan.last[1], dt = Math.max(1, now - pan.t);
          panBy(dx, dy); pan.v = [dx / dt * 16, dy / dt * 16]; pan.last = c; pan.t = now;
          if (touches.size >= 2 && pan.d0 > 0) { const d = spread(); if (Math.abs(d / pan.d0 - 1) > .04 || pan.nz !== pan.z0) { pan.nz = Math.max(.5, Math.min(4, pan.z0 * d / pan.d0)); previewZoom(pan.nz, c[0], c[1]); } }
          return;
        }
      }
      if (cur.id !== e.pointerId) return;
      if (cur.lasso || cur.lmove) { lassoMove(e); return; }
      if (cur.erased) { const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (evs.length ? evs : [e]).forEach(eraseAt); return; }
      if (cur.st && !cur.rawActive) addPoints(e);
    });
    // lápiz flotando sobre la hoja (sin tocarla): el cuadro de reserva se coloca ya donde va a empezar el trazo
    let hoverT = 0;
    scroll.addEventListener("pointermove", e => {
      if (e.pointerType !== "pen" || e.buttons || cur.id != null || !fast() || !PEN_K.includes(prefs.tool) || e.timeStamp - hoverT < 80) return;
      hoverT = e.timeStamp; const hit = pageAt(e.clientX, e.clientY); if (!hit) return;
      const P = pages[hit[0]]; if (!P.el || !P.ink) return;
      if (!cur.pred) liveOn(P, "tile");
      prepTile(P, e.clientX - hit[1].left, e.clientY - hit[1].top);
    }, true);
    const up = e => {
      if (lp && lp.id === e.pointerId) lpCancel();
      if (e.pointerType === "touch") {
        touches.delete(e.pointerId);
        // toque rápido con dos dedos = deshacer, con tres = rehacer
        if (!touches.size && tap) { const t0 = tap; tap = null;
          if (!t0.moved && t0.n === 1 && performance.now() - t0.t < 350 && !fingerDraws() && (imgTap(e.clientX, e.clientY) || dropImg())) { if (pan) { pagesBox.style.transform = ""; pan = null; } return; } if (prefs.gest && !t0.moved && t0.n >= 2 && performance.now() - t0.t < 320) { if (pan) { pagesBox.style.transform = ""; pan = null; } if (t0.n === 2) doUndo(); else doRedo(); toast(t0.n === 2 ? "Deshecho" : "Rehecho", 900); return; } }
        if (pan) {
          if (pan.nz !== pan.z0 && touches.size < 2) { const at = pan.last, nz = pan.nz; pan = null; zoomTo(nz, at[0], at[1]); if (touches.size) startPan(); }
          else if (touches.size) { pan.last = centroid(); pan.d0 = spread(); pan.z0 = pan.nz = z; }
          else { if (performance.now() - pan.t < 80) fling(pan.v[0], pan.v[1]); pan = null; }
        }
      }
      if (e.pointerType === "pen") penUntil = performance.now() + 400;
      if (cur.id === e.pointerId) endStroke(e.type === "pointercancel" && cur.st && cur.st.p.length <= 6);
    };
    scroll.addEventListener("pointerup", up); scroll.addEventListener("pointercancel", up);
    let scRaf = 0;
    scroll.addEventListener("scroll", () => { if (!scRaf) scRaf = requestAnimationFrame(() => { scRaf = 0; updateCount(); }); if (cur.P) cur.r = cur.P.el.getBoundingClientRect(); }, { passive: true });
    scroll.addEventListener("contextmenu", e => {
      if (!e.target.closest(".nb-page")) return;
      e.preventDefault();
      if (lastPtr === "mouse" && cur.id == null && !e.target.closest("textarea, .nb-txe")) openCtx(e.clientX, e.clientY); // con el dedo ya lo abre la pulsación larga
    });

    const onKey = e => {
      if (closed || (splitOn && zone === "panel") || document.querySelector(".modal") || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]"))) return;
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if (mod && key === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
      else if (mod && (key === "y" || (key === "z" && e.shiftKey))) { e.preventDefault(); doRedo(); }
      else if (!mod && !e.altKey && ["b", "p", "h", "e", "t", "i", "l"].includes(key)) setTool({ b: "pen", p: "nib", h: "hl", e: "eraser", t: "text", i: "imp", l: "lasso" }[key]);
      else if (sel && (key === "delete" || key === "backspace")) { e.preventDefault(); selDelete(); }
      else if (sel && mod && key === "c") { e.preventDefault(); selCopy(); }
      else if (sel && mod && key === "x") { e.preventDefault(); selCut(); }
      else if (sel && mod && key === "d") { e.preventDefault(); selDup(); }
      else if (sel && key === "escape") clearSel();
    };
    document.addEventListener("keydown", onKey);
    let rt = 0; const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { const f = scroll.scrollTop / Math.max(1, scroll.scrollHeight); layout(); scroll.scrollTop = f * scroll.scrollHeight; }, 120); };
    addEventListener("resize", onResize);
    const onPaste = e => {
      if (closed || (splitOn && zone === "panel") || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]"))) return;
      const item = [...((e.clipboardData && e.clipboardData.items) || [])].find(it => /^image\//i.test(it.type));
      if (item) { e.preventDefault(); const f = item.getAsFile(); if (f) insertImageFile(f); return; }
      const text = e.clipboardData && e.clipboardData.getData("text/plain");
      if (text && INKCLIP && text === INKCLIP.mark) { e.preventDefault(); const P = pages[curI()]; if (P) pasteInk(P, INKCLIP.box[0] + 24, Math.max(20, (scroll.scrollTop - P.el.offsetTop) / k + 60)); return; }
      if (text && text.trim()) {
        e.preventDefault(); const P = pages[curI()]; if (!P) return;
        pasteText(P, 80, Math.max(40, (scroll.scrollTop - P.el.offsetTop + scroll.clientHeight * .3) / k), text);
      }
    };
    document.addEventListener("paste", onPaste);
    root.addEventListener("dragover", e => { if (hasFiles(e)) e.preventDefault(); });
    root.addEventListener("drop", e => {
      if (!hasFiles(e)) return;
      const imgs = [...e.dataTransfer.files].filter(f => /^image\//i.test(f.type));
      if (imgs.length) { e.preventDefault(); insertImageFile(imgs); }
    });
    const onHide = () => { if (document.hidden) { commitText(); flush(); } };
    document.addEventListener("visibilitychange", onHide);
    const onPageHide = () => { commitText(); flush(); };
    addEventListener("pagehide", onPageHide);

    layout(); buildPages(); layout(); paintBar(); updateCount();
    const api = {
      nb, flush, cameFromLib: false, relayout: onResize, key: onKey, paintBar: () => { if (!closed) paintBar(); },
      goPage(n) { const P = pages[Math.max(0, Math.min(pages.length - 1, n - 1))]; if (P) requestAnimationFrame(() => { scroll.scrollTop = P.el.offsetTop - padTop() + 8; updateCount(); }); },
      close(now) {
        if (closed) return; commitText(); closed = true; flush();
        io.disconnect(); railIO.disconnect(); document.removeEventListener("keydown", onKey); document.removeEventListener("paste", onPaste); removeEventListener("resize", onResize);
        document.removeEventListener("visibilitychange", onHide); removeEventListener("pagehide", onPageHide); if (window.visualViewport) visualViewport.removeEventListener("resize", onVV); closeCtx(); lpCancel();
        inkPool.forEach(c => { c.width = c.height = 0; }); inkPool.length = 0;
        pages.forEach(P => { if (P.job) P.job.cancel(); if (P.task) try { P.task.cancel(); } catch (e) { } if (P.ink) P.ink.width = P.ink.height = 0; if (P.pdfc) P.pdfc.width = P.pdfc.height = 0; });
        if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) { } pdfDoc = null; }
        document.documentElement.classList.remove("nb-open"); if (sy) window.scrollTo(0, sy);
        if (now || calm()) root.remove(); else { root.classList.add("out"); setTimeout(() => root.remove(), 220); }
        if (ED === api) ED = null;
      },
    };
    return api;
  }

  /* ---------- panel de estudio al lado del cuaderno ----------
     Opcional: hasta que lo abres (botón de columnas de la barra o el menú de mantener pulsado), con un cuaderno abierto
     no se pinta nada de la app por debajo. Al abrirlo, la app de siempre (#shell, sin menú lateral ni barra superior)
     ocupa una columna y el cuaderno la otra; con la pantalla en vertical, arriba y abajo. Así funcionan igual la teoría, los
     tests, las flashcards, el plan o Foco, y el desplazamiento de la ventana mueve el panel. Mientras está abierto, la
     navegación del panel sustituye la entrada del historial (no la añade): «Atrás» del sistema sigue saliendo del
     cuaderno y el panel tiene su propio botón Atrás. Lado y tamaño se recuerdan en hub-nb-split. */
  let splitOn = false, zone = "nb", spHead = null, spNav = null, spBackB = null, spGrip = null, spStack = [];
  const SPL = Object.assign({ side: "l", w: .42, hv: .46, r: "" }, lsGet("hub-nb-split", {}));
  if (SPL.side !== "r") SPL.side = "l";
  SPL.w = Math.max(.2, Math.min(.8, +SPL.w || .42)); SPL.hv = Math.max(.2, Math.min(.8, +SPL.hv || .46));
  const spSave = () => lsSet("hub-nb-split", { side: SPL.side, w: SPL.w, hv: SPL.hv, r: SPL.r });
  const spVertical = () => innerHeight > innerWidth; // en vertical (móvil o tablet), uno encima del otro: así la hoja conserva el ancho
  const spClampW = w => { const W = innerWidth; return Math.round(Math.max(Math.min(300, W * .3), Math.min(W - Math.min(380, W * .4), w))); };
  const spClampH = v => { const H = innerHeight; return Math.round(Math.max(Math.min(180, H * .25), Math.min(H - Math.min(300, H * .42), v))); };
  const spPanelPage = pg => !!pg && pg !== "apuntes" && !pg.startsWith("apuntes/");
  function spApply() {
    const de = document.documentElement;
    de.classList.toggle("nb-split", splitOn);
    if (!splitOn) { delete de.dataset.split; de.style.removeProperty("--sp-w"); de.style.removeProperty("--sp-h"); return; }
    const v = spVertical(); de.dataset.split = (v ? "v" : "h") + SPL.side;
    if (v) { de.style.setProperty("--sp-h", spClampH(SPL.hv * innerHeight) + "px"); de.style.removeProperty("--sp-w"); }
    else { de.style.setProperty("--sp-w", spClampW(SPL.w * innerWidth) + "px"); de.style.removeProperty("--sp-h"); }
  }
  // primera página del panel: la asignatura del cuaderno (o la última que tenías abierta de esa asignatura)
  function spStart() {
    const sid = ED && ED.nb.sid && SIDS.includes(ED.nb.sid) ? ED.nb.sid : null, r = SPL.r;
    if (sid) return r && (r === sid || r === "chuleta-" + sid) ? r : sid;
    return spPanelPage(r) && (!SIDS.includes(r) || SUBJ[r]) ? r : SIDS.length ? "asignaturas" : "inicio";
  }
  function openSplit(page) {
    if (!ED) return;
    if (splitOn) { if (page) spGo(page); return; }
    splitOn = true; spStack = []; zone = "panel";
    document.addEventListener("pointerdown", spZone, true); addEventListener("keydown", spKey, true); document.addEventListener("click", spLink, true); addEventListener("resize", spApply);
    spApply(); spBuild();
    location.replace("#" + (spPanelPage(page) ? page : spStart()));
    window.scrollTo(0, 0);
    ED.relayout(); ED.paintBar();
  }
  function closeSplit(stay) {
    if (!splitOn) return;
    splitOn = false; zone = "nb";
    document.removeEventListener("pointerdown", spZone, true); removeEventListener("keydown", spKey, true); document.removeEventListener("click", spLink, true); removeEventListener("resize", spApply);
    if (spHead) spHead.remove(); if (spGrip) spGrip.remove(); spHead = spGrip = null; spStack = [];
    spApply();
    const v = document.getElementById("view"); if (v) v.innerHTML = ""; // nada de la app queda vivo debajo del cuaderno
    if (ED) { ED.relayout(); ED.paintBar(); if (!stay && route().page !== "apuntes/" + ED.nb.id) location.replace("#apuntes/" + ED.nb.id); }
  }
  // en qué lado se tocó por última vez: los atajos de teclado y Ctrl+V van a ese lado
  const spZone = e => { const t = e.target; if (!(t instanceof Element)) return; if (t.closest(".nb-ed")) zone = "nb"; else if (t.closest("#shell")) zone = "panel"; };
  const spKey = e => {
    if (zone !== "nb" || !ED || document.querySelector(".modal") || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]"))) return;
    e.stopImmediatePropagation(); ED.key(e); // ni las letras del test (a-d, 1-4) ni el espacio de las flashcards
  };
  const spLink = e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element && e.target.closest('a[href^="#"]'); if (!a || a.target) return;
    const pg = a.getAttribute("href").slice(1); if (!pg) return;
    e.preventDefault(); spGo(pg);
  };
  function spGo(pg) {
    const cur = route().page;
    if (cur === pg) { render(); return; }
    if (spPanelPage(cur)) { spStack.push(cur); if (spStack.length > 40) spStack.shift(); }
    location.replace("#" + pg);
  }
  function spBack() { const pg = spStack.pop(); if (pg) location.replace("#" + pg); else if (spBackB) spBackB.disabled = true; }
  function spSwap() { SPL.side = SPL.side === "l" ? "r" : "l"; spSave(); spApply(); if (ED) ED.relayout(); }
  function spBuild() {
    const main = document.querySelector("#shell .main"); if (!main) return;
    spBackB = h("button", { class: "nb-tb", type: "button", title: "Atrás", "aria-label": "Atrás", disabled: true, onclick: spBack }, icon("back"));
    spNav = h("div", { class: "nb-spnav", role: "tablist", "aria-label": "Ir a" });
    spHead = h("div", { class: "nb-sphead glass", role: "toolbar", "aria-label": "Panel de estudio" }, spBackB, spNav,
      h("button", { class: "nb-tb", type: "button", title: "Cambiar de lado", "aria-label": "Cambiar de lado", onclick: spSwap }, icon("swap")),
      h("button", { class: "nb-tb", type: "button", title: "Cerrar el panel", "aria-label": "Cerrar el panel", onclick: () => closeSplit() }, icon("x")));
    main.prepend(spHead);
    spGrip = h("div", { class: "nb-spgrip", role: "separator", tabindex: "0", title: "Arrastra para cambiar el tamaño · doble clic: tamaño normal", "aria-label": "Tamaño del panel de estudio" }, h("i"));
    document.body.append(spGrip);
    spGrip.addEventListener("pointerdown", e => {
      e.preventDefault(); spGrip.setPointerCapture(e.pointerId); spGrip.classList.add("on");
      const v = spVertical(), de = document.documentElement;
      const mv = ev => {
        if (v) { const y = SPL.side === "l" ? ev.clientY : innerHeight - ev.clientY; de.style.setProperty("--sp-h", spClampH(y) + "px"); }
        else { const x = SPL.side === "l" ? ev.clientX : innerWidth - ev.clientX; de.style.setProperty("--sp-w", spClampW(x) + "px"); }
      };
      const end = () => {
        spGrip.removeEventListener("pointermove", mv); spGrip.removeEventListener("pointerup", end); spGrip.removeEventListener("pointercancel", end); spGrip.classList.remove("on");
        if (v) SPL.hv = parseFloat(de.style.getPropertyValue("--sp-h")) / innerHeight; else SPL.w = parseFloat(de.style.getPropertyValue("--sp-w")) / innerWidth;
        spSave(); if (ED) ED.relayout();
      };
      spGrip.addEventListener("pointermove", mv); spGrip.addEventListener("pointerup", end); spGrip.addEventListener("pointercancel", end);
    });
    spGrip.addEventListener("dblclick", () => { SPL.w = .42; SPL.hv = .46; spSave(); spApply(); if (ED) ED.relayout(); });
    spGrip.addEventListener("keydown", e => {
      const v = spVertical(), d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return;
      e.preventDefault(); const s = (SPL.side === "l" ? 1 : -1) * d * .04;
      if (v) SPL.hv = Math.max(.2, Math.min(.8, SPL.hv + s)); else SPL.w = Math.max(.2, Math.min(.8, SPL.w + s));
      spSave(); spApply(); if (ED) ED.relayout();
    });
    spSync();
  }
  // tras cada render del panel: marca dónde estás y recuerda la página para la próxima vez
  function spSync() {
    if (!spHead) return;
    const pg = route().page;
    spBackB.disabled = !spStack.length;
    const chip = (id, lab, col) => h("button", { type: "button", role: "tab", class: pg === id || pg === "chuleta-" + id ? "on" : "", "aria-selected": pg === id ? "true" : "false", onclick: () => spGo(id) },
      col ? h("i", { class: "dot", style: { background: col } }) : null, h("span", col ? { "data-no-i18n": "1" } : null, lab));
    spNav.innerHTML = "";
    spNav.append(...SIDS.map(s => chip(s, SUBJ[s].corto, SUBJ_META[s].color)), chip("repaso", "Repaso"), chip("errores", "Errores"), chip("foco", "Foco"), chip("mas", "Más"));
    const on = spNav.querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (spPanelPage(pg)) { SPL.r = pg; spSave(); }
  }
  window.openNbSplit = page => { if (ED) openSplit(page); }; // focus.js: «Abrir Foco» desde el cuaderno
  window.__HUB_BACK__ = () => { if (!splitOn) return false; if (spStack.length) spBack(); else closeSplit(); return true; }; // botón Atrás de Android

  /* ---------- navegación ---------- */
  NAV.splice(Math.max(1, NAV.findIndex(n => n[0] === "plan") + 1), 0, ["apuntes", "Apuntes", "notebook"]);
  ROUTES.apuntes = v => { dropDocs(); renderLib(v); };
  ROUTES["apuntes/importante"] = v => { dropDocs(); renderImp(v); };
  let prevPage = "";
  const baseGo = go;
  go = function (page, tab, extra) {
    if (!splitOn) return baseGo.apply(this, arguments);
    if (tab) view.tab[page] = tab; if (extra) Object.assign(view, extra);
    spGo(page); window.scrollTo({ top: 0 });
  };
  const baseRender = render;
  render = function () {
    const page = route().page;
    // panel de estudio abierto: el resto de páginas se pintan en el panel sin cerrar el cuaderno
    if (splitOn) {
      if (spPanelPage(page)) {
        dropDocs(); baseRender.apply(this, arguments); spSync();
        if (page !== prevPage) window.scrollTo(0, 0);
        prevPage = page; return;
      }
      if (page.startsWith("apuntes/") && page !== "apuntes/importante") {
        const [id, n] = page.slice(8).split("/");
        openEditor(id, +n || 0); prevPage = page; return; // otro cuaderno desde el panel: el panel sigue abierto
      }
      closeSplit(true); // la biblioteca de Apuntes: se sale del cuaderno como siempre
    }
    if (page === "apuntes" || page.startsWith("apuntes/")) {
      const imp = page === "apuntes/importante";
      const openingEd = page.startsWith("apuntes/") && !imp;
      if (openingEd) {
        // evita renderizar la biblioteca ni el resto de la app por debajo mientras se abre un cuaderno
        const [id, n] = page.slice(8).split("/");
        const fromLib = prevPage === "apuntes" || prevPage === "apuntes/importante";
        openEditor(id, +n || 0).then(() => { if (ED && fromLib) ED.cameFromLib = true; });
      } else {
        baseRender.apply(this, arguments);
        $("#side") && $("#side").querySelectorAll('a[href="#apuntes"]').forEach(a => a.classList.add("on"));
        if (ED) { ED.close(); loadList().then(() => { const pg = route().page; if (pg === "apuntes" || pg === "apuntes/importante") { const v2 = $("#view"); v2.innerHTML = ""; pg === "apuntes" ? renderLib(v2) : renderImp(v2); } }); }
      }
    } else {
      if (ED) ED.close(true);
      dropDocs();
      baseRender.apply(this, arguments);
    }
    prevPage = page;
  };
}
