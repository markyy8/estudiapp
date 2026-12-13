/* ===== Estudiapp · crear una asignatura desde tus apuntes =====
   Ruta #nueva. Pasos: 1) datos del examen + archivos, 2) temas propuestos por la IA (editables),
   3) generación tema a tema, 4) se valida con normBank() y se guarda como asignatura importada.
   Los archivos se leen en el navegador (pdf.js, JSZip); solo el texto va a la IA.
   Sin IA también funciona: los temas salen del índice del PDF o de los títulos («Tema 3…», «Capítulo 2…»)
   y las preguntas de las definiciones y apartados numerados de los propios apuntes (basicBank). */
"use strict";
{
  const CDN = "https://cdnjs.cloudflare.com/ajax/libs/";
  // cada lib: lista de scripts en orden; cada script: primero la copia local (vendor/), luego el CDN
  const LIBS = {
    pdf: [["vendor/pdf.worker.min.js", CDN + "pdf.js/3.11.174/pdf.worker.min.js"], ["vendor/pdf.min.js", CDN + "pdf.js/3.11.174/pdf.min.js"]],
    zip: [["vendor/jszip.min.js", CDN + "jszip/3.10.1/jszip.min.js"]],
  };
  const loaded = {};
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(); }; document.head.append(s); });
  const loadLib = name => loaded[name] || (loaded[name] = (async () => {
    for (const alts of LIBS[name]) {
      let ok = false;
      for (const src of alts) { try { await loadScript(src); ok = true; break; } catch (e) { } }
      if (!ok) { loaded[name] = null; throw "No se pudo cargar el lector de archivos. Revisa tu conexión y vuelve a intentarlo."; }
    }
  })());

  /* ---------- lectura de archivos → fragmentos { src, text } ---------- */
  const CHUNK = 3000, MAX_CHARS = 1.2e6;
  const tidy = s => s.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  function splitText(text, label) {
    const out = []; const paras = tidy(text).split(/\n\s*\n/); let cur = "", n = 1;
    for (const p of paras) {
      if (cur && cur.length + p.length > CHUNK) { out.push({ src: label + ", parte " + n++, text: cur }); cur = ""; }
      cur += (cur ? "\n\n" : "") + p;
      while (cur.length > CHUNK * 1.5) { out.push({ src: label + ", parte " + n++, text: cur.slice(0, CHUNK) }); cur = cur.slice(CHUNK); }
    }
    if (cur.trim()) out.push({ src: label + (n > 1 ? ", parte " + n : ""), text: cur });
    return out;
  }
  const xmlText = (xml, tag) => { const d = new DOMParser().parseFromString(xml, "application/xml"); return [...d.getElementsByTagName(tag)].map(n => n.textContent); };
  async function readPdf(file) {
    await loadLib("pdf");
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const out = [], heads = {};
    try { // índice (marcadores) del PDF: primer nivel → página donde empieza cada tema
      const ol = (await doc.getOutline()) || [];
      for (const it of ol.slice(0, 40)) {
        let dest = it.dest; if (typeof dest === "string") dest = await doc.getDestination(dest);
        if (!Array.isArray(dest) || !dest[0]) continue;
        const pg = (await doc.getPageIndex(dest[0])) + 1; const t = String(it.title || "").trim();
        if (t && !heads[pg]) heads[pg] = t;
      }
    } catch (e) { }
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i); const tc = await page.getTextContent();
      const text = tidy(tc.items.map(it => it.str + (it.hasEOL ? "\n" : " ")).join(""));
      if (text) out.push(Object.assign({ src: file.name + ", p. " + i, text }, heads[i] ? { head: heads[i] } : {}));
      else if (heads[i] && heads[i + 1] === undefined) heads[i + 1] = heads[i]; // título en una página sin texto
    }
    return { chunks: out, pages: doc.numPages };
  }
  async function readZip(file) { await loadLib("zip"); return JSZip.loadAsync(await file.arrayBuffer()); }
  async function readPptx(file) {
    const z = await readZip(file);
    const slides = Object.keys(z.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
    const out = [];
    for (const s of slides) {
      const parts = xmlText(await z.file(s).async("string"), "a:p").map(p => p.trim()).filter(Boolean);
      const notesF = z.file(s.replace("slides/slide", "notesSlides/notesSlide"));
      if (notesF) { const nt = xmlText(await notesF.async("string"), "a:t").join(" ").trim(); if (nt && !/^\d+$/.test(nt)) parts.push("Notas: " + nt); }
      const text = tidy(parts.join("\n")); if (text) out.push({ src: file.name + ", diap. " + s.match(/\d+/)[0], text });
    }
    return { chunks: out, pages: slides.length };
  }
  async function readDocx(file) {
    const z = await readZip(file); const f = z.file("word/document.xml"); if (!f) throw file.name + ": no parece un Word válido.";
    const d = new DOMParser().parseFromString(await f.async("string"), "application/xml");
    // los párrafos con estilo «Título 1» / «Heading 1» abren tema: cada sección se trocea aparte
    const secs = [{ head: "", paras: [] }];
    for (const p of d.getElementsByTagName("w:p")) {
      const st = p.getElementsByTagName("w:pStyle")[0]; const sv = st ? st.getAttribute("w:val") || "" : "";
      const text = p.textContent;
      if (/^(heading|t[ií]tulo|titulo|ttulo)1$/i.test(sv.replace(/\s/g, "")) && text.trim()) secs.push({ head: text.trim().slice(0, 90), paras: [text] });
      else secs[secs.length - 1].paras.push(text);
    }
    const chunks = []; let k = 0;
    for (const sec of secs) {
      if (!sec.paras.join("").trim()) continue;
      const part = splitText(sec.paras.join("\n\n"), file.name + (secs.length > 1 ? " §" + ++k : ""));
      if (sec.head && part[0]) part[0].head = sec.head;
      chunks.push(...part);
    }
    return { chunks };
  }
  async function readFile(file) {
    const n = file.name.toLowerCase();
    if (n.endsWith(".pdf")) return readPdf(file);
    if (n.endsWith(".pptx")) return readPptx(file);
    if (n.endsWith(".docx")) return readDocx(file);
    if (/\.(txt|md|markdown|csv|tex|java|c|h|py|sql|sh|js)$/.test(n)) return { chunks: splitText(await file.text(), file.name) };
    throw file.name + ": formato no admitido. Usa PDF, PPTX, DOCX o texto.";
  }

  /* ---------- estado del asistente ---------- */
  const fresh = () => ({ step: 1, nombre: "", corto: "", examen: "", wt: 50, ww: 20, we: 30, min: "", nEx: 1, files: [], paste: "", chunks: [], warn: [], temas: [], busy: false, err: "", prog: null, cancel: false });
  let W = fresh();

  const pct = n => Math.max(0, Math.min(100, Math.round(+n || 0)));
  const fileOf = src => src.split(",")[0];

  async function extract() {
    const chunks = [], warn = [];
    for (const f of W.files) {
      W.prog = { t: "Leyendo " + f.name + "…" }; paint();
      const r = await readFile(f);
      const chars = r.chunks.reduce((a, c) => a + c.text.length, 0);
      if (r.pages && chars / r.pages < 40) warn.push(f.name + " casi no tiene texto (¿es un PDF escaneado?). Esas páginas no se pueden usar todavía.");
      chunks.push(...r.chunks);
    }
    if (W.paste.trim()) chunks.push(...splitText(W.paste, "Texto pegado"));
    let total = 0; const kept = [];
    for (const c of chunks) { if (total > MAX_CHARS) { warn.push("El material es muy largo: se usarán las primeras " + kept.length + " partes."); break; } total += c.text.length; kept.push(c); }
    return { chunks: kept, warn };
  }

  /* ---------- 1ª llamada a la IA: proponer temas ---------- */
  async function proposeTopics() {
    const C = W.chunks; const per = Math.max(60, Math.min(220, Math.floor(45000 / C.length)));
    const outline = C.map((c, i) => "[" + i + "] " + c.src + ": " + c.text.slice(0, per).replace(/\s+/g, " ")).join("\n");
    const r = await askJSON(`Eres profesor de "${W.nombre}"${courseCtx()}. Estos son los fragmentos de los apuntes de la asignatura, en orden, con su número entre corchetes y su comienzo.
Agrúpalos en temas de estudio (normalmente entre 4 y 12) de fragmentos CONSECUTIVOS, siguiendo la estructura del propio material (temas, capítulos, bloques de prácticas). Ignora portadas, índices y bibliografía metiéndolos en el tema más cercano.
Devuelve JSON: {"temas":[{"titulo":"título corto del tema","bloque":"teoria|practica","peso":1-3,"desde":primer_fragmento,"hasta":ultimo_fragmento}]}
Los rangos deben cubrir del 0 al ${C.length - 1} sin huecos ni solapes.

FRAGMENTOS:
${outline}`);
    let list = (r && Array.isArray(r.temas) ? r.temas : []).map(t => ({ titulo: String(t.titulo || "").trim().slice(0, 90), bloque: t.bloque === "practica" ? "practica" : "teoria", peso: [1, 2, 3].includes(+t.peso) ? +t.peso : 2, desde: Math.floor(+t.desde), hasta: Math.floor(+t.hasta) }))
      .filter(t => t.titulo && t.desde >= 0 && t.hasta >= t.desde && t.desde < C.length).sort((a, b) => a.desde - b.desde);
    if (!list.length) throw { code: "parse" };
    list.forEach((t, i) => { t.desde = i === 0 ? 0 : list[i - 1].hasta + 1; t.hasta = i === list.length - 1 ? C.length - 1 : Math.max(t.desde, Math.min(t.hasta, list[i + 1].desde - 1)); });
    return list.filter(t => t.desde <= t.hasta);
  }
  function fallbackTopics() { // uno por archivo
    const out = []; W.chunks.forEach((c, i) => { const f = fileOf(c.src); const last = out[out.length - 1]; if (last && last.f === f) last.hasta = i; else out.push({ f, titulo: f.replace(/\.[a-z]+$/i, ""), bloque: "teoria", peso: 2, desde: i, hasta: i }); });
    return out;
  }

  /* ---------- sin IA: temas por el índice y los títulos de los apuntes ---------- */
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
  const TOP_RE = /^\s*(tema|cap[ií]tulo|unidad|lecci[oó]n|bloque|m[oó]dulo|chapter|unit)\s+(\d{1,2}|[IVX]{1,4})\b\s*[.:\-–—)]?\s*(.{0,90})$/i;
  function topHeads(text) { // títulos de primer nivel que aparecen en un fragmento
    const out = [];
    for (const line of text.split("\n").slice(0, 400)) {
      const m = line.match(TOP_RE); if (!m) continue;
      const n = /^\d/.test(m[2]) ? +m[2] : ROMAN[m[2].toUpperCase()]; if (!n) continue;
      out.push({ n, word: m[1], title: m[3].replace(/\.{3,}.*$/, "").replace(/\s+\d+$/, "").trim() });
    }
    return out;
  }
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  function outlineTopics() {
    const C = W.chunks; let list = [];
    if (C.filter(c => c.head).length >= 2) { // índice del PDF o títulos del Word
      C.forEach((c, i) => { if (c.head || i === 0) list.push({ titulo: (c.head || C.find(x => x.head).head).slice(0, 90), desde: i }); });
    } else {
      let cur = null; // «Tema 3» cambia de tema solo cuando cambia el número (las diapositivas lo repiten en cada página)
      C.forEach((c, i) => {
        const hs = topHeads(c.text); if (!hs.length) return;
        if (new Set(hs.map(x => x.n)).size >= 3) return; // un índice o una tabla de contenidos, no un comienzo de tema
        const hd = hs[0], key = fileOf(c.src) + "|" + hd.n;
        if (cur === key) { const last = list[list.length - 1]; if (last && /^\S+ \d+$/.test(last.titulo) && hd.title) last.titulo = cap1(hd.word.toLowerCase()) + " " + hd.n + ". " + hd.title; return; }
        if (list.some(t => t.key === key)) return;
        cur = key; list.push({ key, titulo: (cap1(hd.word.toLowerCase()) + " " + hd.n + (hd.title ? ". " + hd.title : "")).slice(0, 90), desde: i });
      });
      if (list.length && list[0].desde > 0) list[0].desde = 0;
    }
    if (list.length < 2) {
      list = fallbackTopics();
      if (list.length < 2 && C.length > 8) { // un solo archivo sin títulos: partes de tamaño parecido
        const k = Math.min(8, Math.max(2, Math.round(C.length / 8))), per = Math.ceil(C.length / k);
        list = []; for (let j = 0; j * per < C.length; j++) list.push({ titulo: "Parte " + (j + 1), desde: j * per });
      }
    }
    list.sort((a, b) => a.desde - b.desde);
    return list.map((t, i) => ({ titulo: t.titulo, bloque: t.bloque || "teoria", peso: t.peso || 2, desde: t.desde, hasta: i + 1 < list.length ? list[i + 1].desde - 1 : C.length - 1 })).filter(t => t.hasta >= t.desde);
  }

  /* ---------- sin IA: preguntas sacadas de las definiciones y apartados ---------- */
  const NOT_TERM = /^(esto|este|esta|estos|estas|eso|ese|esa|aquí|así|que|lo|se|como|también|para|por|en|si|no|hay|ello|ella|él|ellos|cuando|donde|pero|y|o|la idea|el objetivo|el problema|lo que|una vez|otro|otra|cada|todo|toda|ambos|dicho|dicha|nuestro|nuestra|su|sus|mi|tu|el resultado|la respuesta|la solución|nota|notas|ejemplo|ejemplos|aquí|luego|ya|ahora|entonces|además|siguiente|último|última|primer|primera|primero|segundo|segunda|resultado|problema|objetivo|idea|diferencia|ventaja|desventaja|único|única|importante|necesario|posible|más información|forma|paso|opción|opciones|puesto que|todos|todas|sean|suponemos|conclusión|entrada|salida|tutorías)\b/i;
  const DEF_RE = /^(?:(?:[Ee]l|[Ll]as?|[Ll]os|[Uu]na?)\s+)?([A-Za-zÁÉÍÓÚÑáéíóúñü][\wÁÉÍÓÚÑáéíóúñü\-/()' ]{1,48}?)\s+(es|son|se define como|se definen como|consiste en|consisten en|se denomina|se conoce como)\s+(.{25,300})$/;
  const DEF2_RE = /^se (?:denomina|llama|conoce como|define como)\s+(.{2,48}?)\s+(?:a|al|a la|a los|a las)\s+(.{20,260})$/i;
  const COLON_RE = /^([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñü\-/() ]{1,45}):\s+(.{25,300})$/;
  const SUB_RE = /^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+([A-ZÁÉÍÓÚÑ¿][^\n]{2,80})$/;
  const words = s => s.trim().split(/\s+/).length;
  const sentences = text => text.replace(/\s*\n\s*/g, " \n").split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])|\s\n(?=[A-ZÁÉÍÓÚÑ•\-–·*¿])/).map(x => x.replace(/^[•\-–·*\s]+/, "").replace(/\s+/g, " ").trim()).filter(x => x.length > 20 && x.length < 420);
  function defsOf(text, src) {
    const out = [], seen = new Set();
    for (const sn of sentences(text)) {
      let term = "", verb = "es", m, mcq = true;
      if ((m = sn.match(DEF2_RE))) { term = m[1]; verb = "es"; }
      else if ((m = sn.match(DEF_RE))) { term = m[1]; verb = /^son|definen|consisten/.test(m[2]) ? "son" : "es"; if (/^[a-záéíóúñ]/.test(sn)) continue; } // «ya que es…»: sin artículo ni mayúscula no es un término
      else if ((m = sn.match(COLON_RE)) && /[a-záéíóúñ]{3}/.test(m[1]) && m[2].length >= 40 && !/^[^,]{0,12},[^,]{0,12},/.test(m[2]) && !/\d{1,2}(:\d\d| a \d)/.test(m[2])) { term = m[1]; verb = "es"; mcq = false; } // «Término: …» vale para flashcards, no para test
      term = (term || "").replace(/\s+/g, " ").trim();
      if (!term || words(term) > 5 || term.length < 3 || NOT_TERM.test(term) || /\b(que|cual|donde)\b|[(,]$/i.test(term) || (term.split("(").length !== term.split(")").length) || /\d{3,}/.test(term)) continue;
      const k = term.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      out.push({ term, verb, sn: sn.replace(/\s+\d+(\.\d+)*\.?$/, ""), src, mcq });
    }
    return out;
  }
  function subsOf(text, src) { // apartados numerados «2.3 Título» y lo que viene debajo
    const lines = text.split("\n"), out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].trim().match(SUB_RE); if (!m || /\.{3,}|\s\d+$/.test(m[2]) || words(m[2]) > 12) continue; // «2.1 Título ....... 14» es un índice
      let body = ""; for (let j = i + 1; j < lines.length && body.length < 1200; j++) { if (SUB_RE.test(lines[j].trim()) || TOP_RE.test(lines[j])) break; body += lines[j] + "\n"; }
      body = body.replace(/\s+/g, " ").trim();
      if (body.length >= 80) out.push({ title: m[2].replace(/[:.]$/, "").trim(), num: m[1], body, src });
    }
    return out;
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const cut = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
  const blankTerm = (sn, term) => sn.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "_____");
  function basicBank() {
    const per = W.temas.map((t, i) => {
      const parts = W.chunks.slice(t.desde, t.hasta + 1); const defs = [], subs = [];
      parts.forEach(c => { defs.push(...defsOf(c.text, c.src)); subs.push(...subsOf(c.text, c.src)); });
      const seen = new Set(); const uniq = defs.filter(d => { const k = d.term.toLowerCase(); return !seen.has(k) && seen.add(k); });
      return { t, id: "t" + (i + 1), n: i + 1, defs: uniq.slice(0, 40), subs: subs.slice(0, 30), parts };
    });
    const pool = per.flatMap(p => p.defs.filter(d => d.mcq).map(d => ({ term: d.term, id: p.id })));
    const parts = per.map(p => {
      const { t, id, n, defs, subs } = p;
      const flash = [
        ...defs.slice(0, 20).map(d => ({ tema: id, f: "¿Qué " + d.verb + " «" + esc(d.term) + "»?", b: esc(d.sn) })),
        ...subs.slice(0, 10).map(s => ({ tema: id, f: esc(s.num + " " + s.title), b: esc(cut(s.body, 320)) })),
      ];
      const test = [];
      for (const d of shuffle(defs.filter(x => x.mcq)).slice(0, 15)) {
        const others = shuffle(pool.filter(x => x.term.toLowerCase() !== d.term.toLowerCase() && !d.sn.toLowerCase().includes(x.term.toLowerCase())));
        const same = others.filter(x => x.id === id), rest = others.filter(x => x.id !== id);
        const wrong = [...new Set([...same, ...rest].map(x => x.term))].slice(0, 3); if (wrong.length < 3) continue;
        const ok = Math.floor(Math.random() * 4); const opts = wrong.slice(); opts.splice(ok, 0, d.term);
        test.push({ tema: id, q: "¿A qué concepto se refiere esta frase de tus apuntes?<br><i>«" + esc(blankTerm(d.sn, d.term)) + "»</i>", opts: opts.map(esc), ok, exp: "Según tus apuntes: «" + esc(d.sn) + "»", src: d.src, dif: 1 });
      }
      const escritas = subs.filter(s => s.body.length >= 200).slice(0, 4).map(s => ({ tema: id, q: "Explica: " + esc(s.title), modelo: "<p>" + esc(cut(s.body, 1200)) + "</p>", criterios: [], src: s.src }));
      const ideas = defs.slice(0, 10).map(d => esc(d.sn));
      const first = p.parts.map(c => c.text.split(/\n\s*\n/).find(x => x.replace(/\s+/g, " ").trim().length > 140)).find(Boolean) || "";
      return {
        tema: { id, n, titulo: t.titulo, bloque: t.bloque, peso: t.peso, resumen: first ? esc(cut(first.replace(/\s+/g, " ").trim(), 600)) : "", ideas, trampas: [], fuentes: [...new Set(p.parts.map(c => fileOf(c.src)))] },
        test, flash, escritas, ejercicios: [],
      };
    });
    return parts;
  }

  /* ---------- 2ª fase: generar cada tema ---------- */
  function counts(t) {
    const prac = t.bloque === "practica", k = t.peso === 3 ? 1.25 : t.peso === 1 ? .75 : 1;
    return { test: Math.round((prac ? 6 : 10) * k), flash: Math.round(8 * k), w: W.ww > 0 ? (prac ? 1 : 2) : 0, e: W.we > 0 ? (prac ? 3 : 1) : 0 };
  }
  function material(t) {
    const parts = W.chunks.slice(t.desde, t.hasta + 1); const cap = 60000; let used = 0; const out = [];
    const step = Math.max(1, Math.ceil(parts.reduce((a, c) => a + c.text.length, 0) / cap)); // si no cabe, se toma 1 de cada «step»
    parts.forEach((c, i) => { if (i % step === 0 && used < cap) { out.push("[" + c.src + "]\n" + c.text); used += c.text.length; } });
    return out.join("\n\n");
  }
  async function genTopic(t, n) {
    const c = counts(t);
    const r = await askJSON(`Eres profesor de "${W.nombre}"${courseCtx()}. Con el MATERIAL de abajo (apuntes del alumno), prepara el contenido de estudio del tema ${n}: "${t.titulo}" (${t.bloque === "practica" ? "bloque práctico" : "teoría"}).
Reglas:
- Español de España y la terminología exacta del material. Nada inventado: cada pregunta se tiene que poder justificar con el material.
- En "src" pon la referencia del fragmento tal y como aparece entre corchetes (p. ej. "apuntes.pdf, p. 4"). Si complementas con conocimiento general estándar porque el material es escaso, pon "Complemento (estándar)".
- Test: 4 opciones, una correcta, distractores plausibles, reparte "ok" entre 0 y 3, mezcla dificultad 1-3. Si hay código, incluye preguntas de "¿qué imprime / qué devuelve?".
- HTML permitido solo dentro de textos: <b>, <i>, <code>, <pre>, <p>, <ul>, <li>, <sub>, <sup>.
- Fórmulas en texto plano, que la app pinta como fórmulas: fracciones a/b o (a+b)/(c+d), raíces sqrt(x), pi, potencias x^2 y subíndices a_n (sin LaTeX ni $).
Devuelve SOLO este JSON:
{"resumen":"60-120 palabras con lo esencial","ideas":["8-12 ideas clave, una frase precisa cada una"],"trampas":["2-4 errores típicos de examen"],
"test":[${c.test} × {"q":"enunciado","code":"opcional: código en texto plano","opts":["A","B","C","D"],"ok":0,"exp":"por qué es la correcta y fallan las otras","src":"…","dif":2}],
"flash":[${c.flash} × {"f":"pregunta corta o concepto","b":"respuesta precisa"}],
"escritas":[${c.w} × {"q":"pregunta de desarrollo tipo examen","modelo":"respuesta de 10","criterios":["puntos que debe contener"],"src":"…"}],
"ejercicios":[${c.e} × {"tipo":"codigo|sql|diseno|problema","lenguaje":"java|c|python|bash|sql|texto|mates","titulo":"…","lvl":1-4,"enunciado":"HTML sencillo y autocontenido","starter":"plantilla inicial o vacío","pistas":["enfoque","estructura","fragmento clave"],"solucion":"solución completa","criterios":["criterios de corrección"],"src":"…"}]}
${c.e ? "Si este tema no tiene nada práctico, deja \"ejercicios\" vacío." : ""}

MATERIAL:
${material(t)}`);
    if (!r || typeof r !== "object") throw { code: "parse" };
    const id = "t" + n, arr = x => (Array.isArray(x) ? x : []);
    return {
      tema: { id, n, titulo: t.titulo, bloque: t.bloque, peso: t.peso, resumen: String(r.resumen || ""), ideas: arr(r.ideas).map(String), trampas: arr(r.trampas).map(String), fuentes: [...new Set(W.chunks.slice(t.desde, t.hasta + 1).map(c => fileOf(c.src)))] },
      test: arr(r.test).map(q => Object.assign({}, q, { tema: id, ok: Math.floor(+q.ok) })),
      flash: arr(r.flash).map(f => ({ tema: id, f: String(f.f || ""), b: String(f.b || "") })),
      escritas: arr(r.escritas).map(w => Object.assign({}, w, { tema: id })),
      ejercicios: arr(r.ejercicios).map((e, k) => Object.assign({}, e, { id: id + "-e" + (k + 1), tema: id, lvl: [1, 2, 3, 4].includes(+e.lvl) ? +e.lvl : 2 })),
    };
  }
  async function generateAll() {
    const T = W.temas; const res = new Array(T.length).fill(null); let done = 0, next = 0; const failed = [];
    W.prog = { t: "Generando preguntas…", done: 0, of: T.length }; paint();
    const worker = async () => {
      while (next < T.length && !W.cancel) {
        const i = next++;
        for (let attempt = 0; attempt < 2 && !res[i] && !W.cancel; attempt++) { try { res[i] = await genTopic(T[i], i + 1); } catch (e) { W.lastErr = e; if (e && e.code === "quota") { W.cancel = W.quota = true; break; } if (e && (e.code === "rate_limited" || e.code === "busy")) await new Promise(r => setTimeout(r, 20000)); } }
        if (!res[i]) failed.push(T[i].titulo);
        W.prog = { t: "Generando preguntas…", done: ++done, of: T.length, last: T[i].titulo }; paint();
      }
    };
    await Promise.all([worker(), worker()]);
    return { parts: res.filter(Boolean), failed };
  }
  function evaluacionTxt() {
    const p = [["test", W.wt], ["desarrollo", W.ww], ["ejercicios", W.we]].filter(x => x[1] > 0).map(x => x[0] + " " + x[1] + " %").join(", ");
    return "Examen: " + p + (W.min !== "" ? ". Nota mínima de " + W.min + " en cada parte." : ".");
  }
  async function finish(parts, origen) {
    const tot = W.wt + W.ww + W.we || 1, min = W.min === "" ? null : Math.max(0, Math.min(10, +W.min));
    const meta = { w: { t: W.wt / tot, w: W.ww / tot, e: W.we / tot }, min: {}, nEx: W.nEx, minNote: min != null ? "mínimo de " + String(min).replace(".", ",") + " en cada parte" : "" };
    if (min != null) for (const k of ["t", "w", "e"]) if (meta.w[k] > 0) meta.min[k] = min;
    let id = slugId(W.corto) || slugId(W.nombre) || "asig"; if (SUBJ_META[id]) { let k = 2; while (SUBJ_META[id + k]) k++; id = id + k; }
    const bank = { id, nombre: W.nombre, corto: W.corto, examen: W.examen || undefined, evaluacion: evaluacionTxt(), meta, generado: new Date().toISOString().slice(0, 10), origen: origen || "ia",
      temas: parts.map(p => p.tema), test: parts.flatMap(p => p.test), flash: parts.flatMap(p => p.flash), escritas: parts.flatMap(p => p.escritas), ejercicios: parts.flatMap(p => p.ejercicios) };
    const b = await importBank(bank);
    if (W.examen) { S.settings.exams[b.id] = W.examen; }
    persist(["core"]); return b;
  }

  /* ---------- pantallas ---------- */
  let root = null;
  const paint = () => { if (root && root.isConnected) draw(root); };
  const field = (label, el, hint) => h("label", { class: "stack", style: { gap: "6px" } }, h("span", { class: "small", style: { fontWeight: 600 } }, label), el, hint ? h("span", { class: "tiny muted" }, hint) : null);
  function input(key, attrs) { const el = h("input", Object.assign({ value: W[key] }, attrs)); el.addEventListener("input", () => { W[key] = attrs.type === "number" ? (el.value === "" ? "" : +el.value) : el.value; }); return el; }
  function errBox() { return W.err ? h("p", { class: "small", style: { color: "var(--red)" } }, W.err) : null; }
  function progBox() {
    const p = W.prog; if (!p) return null;
    return h("section", { class: "glass card stack" }, h("b", null, p.t), p.of ? h("div", { class: "mbar", style: { "--c": "var(--accent, #3b82f6)" } }, h("i", { style: { width: Math.round(100 * p.done / p.of) + "%" } })) : null,
      p.of ? h("span", { class: "tiny muted" }, p.done + " de " + p.of + " temas" + (p.last ? " · último: " + p.last : "")) : null,
      W.step === 3 ? h("button", { class: "btn sm", onclick: () => { W.cancel = true; } }, "Cancelar") : null);
  }

  function step1(v) {
    const fi = h("input", { type: "file", multiple: true, accept: ".pdf,.pptx,.docx,.txt,.md,application/pdf", "aria-label": "Apuntes" });
    const list = h("div", { class: "stack", style: { gap: "4px" } });
    const drawList = () => { list.innerHTML = ""; W.files.forEach((f, i) => list.append(h("div", { class: "spread small" }, h("span", null, f.name + " · " + Math.max(1, Math.round(f.size / 1024)) + " KB"), h("button", { class: "btn sm", onclick: () => { W.files.splice(i, 1); drawList(); } }, "Quitar")))); };
    fi.addEventListener("change", () => { for (const f of fi.files) if (!W.files.some(x => x.name === f.name && x.size === f.size)) W.files.push(f); fi.value = ""; drawList(); });
    drawList();
    const paste = h("textarea", { rows: 4, placeholder: "O pega aquí texto de tus apuntes…", "aria-label": "Texto de los apuntes" }); paste.value = W.paste; paste.addEventListener("input", () => { W.paste = paste.value; });
    const nEx = h("select", { "aria-label": "Ejercicios en el simulacro" }, [1, 2, 3].map(n => h("option", { value: n, selected: W.nEx === n }, String(n)))); nEx.addEventListener("change", () => { W.nEx = +nEx.value; });
    const go1 = h("button", { class: "btn pri", disabled: W.busy }, icon("spark"), CAP.sample ? "Leer apuntes y proponer temas" : "Leer apuntes y preparar temas");
    go1.addEventListener("click", async () => {
      W.err = ""; W.nombre = W.nombre.trim(); W.corto = W.corto.trim();
      if (!W.nombre) { W.err = "Ponle nombre a la asignatura."; return paint(); }
      if (!W.files.length && !W.paste.trim()) { W.err = "Añade al menos un archivo o pega texto."; return paint(); }
      if (W.wt + W.ww + W.we <= 0) { W.err = "Los pesos del examen no pueden ser todos 0."; return paint(); }
      W.busy = true; paint();
      try {
        const r = await extract(); W.chunks = r.chunks; W.warn = r.warn;
        if (!W.chunks.length) throw "No se ha encontrado texto en los archivos.";
        W.prog = { t: "Buscando los temas en tus apuntes…" }; paint();
        if (!CAP.sample) W.temas = outlineTopics();
        else try { W.temas = await proposeTopics(); } catch (e) { W.temas = outlineTopics(); W.warn.push("La IA no pudo proponer los temas (" + claudeErr(e) + "). Los hemos sacado del índice y los títulos de tus apuntes: ajústalos abajo."); }
        W.step = 2;
      } catch (e) { W.err = typeof e === "string" ? e : claudeErr(e); }
      W.busy = false; W.prog = null; paint();
    });
    v.append(h("section", { class: "glass card stack" },
      h("h3", null, "1. Tu asignatura y su examen"),
      h("div", { class: "g2" }, field("Nombre", input("nombre", { type: "text", placeholder: "p. ej. Álgebra Lineal", maxlength: 80 })), field("Nombre corto", input("corto", { type: "text", placeholder: "p. ej. ALG", maxlength: 8 }), "Para menús y gráficas.")),
      h("div", { class: "g2" }, field("Fecha del examen", input("examen", { type: "date" }), "Mueve la cuenta atrás y el plan."), field("Nota mínima por parte (sobre 10)", input("min", { type: "number", min: 0, max: 10, step: .5, placeholder: "Sin mínimo" }))),
      h("div", { class: "g3" }, field("Peso del test (%)", input("wt", { type: "number", min: 0, max: 100 })), field("Peso del desarrollo (%)", input("ww", { type: "number", min: 0, max: 100 })), field("Peso de ejercicios (%)", input("we", { type: "number", min: 0, max: 100 }))),
      field("Ejercicios o problemas en el simulacro", nEx)));
    v.append(h("section", { class: "glass card stack" },
      h("h3", null, "2. Tus apuntes"),
      h("p", { class: "small muted" }, "PDF con texto, diapositivas (PPTX), Word (DOCX) o texto. Se leen en tu dispositivo: a la IA solo se envía el texto. Los PDF escaneados como imagen aún no funcionan."),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => fi.click() }, icon("plus"), "Añadir archivos"), fi), list, paste));
    v.append(h("div", { class: "stack" }, CAP.sample ? null : h("p", { class: "small muted" }, "Sin IA conectada, los temas salen del índice y los títulos de tus apuntes, y las preguntas de sus definiciones y apartados. Con IA (conéctala en Ajustes; hay opciones gratis) las preguntas son mucho mejores.")));
    /* barra fija abajo: el botón de seguir siempre se ve, aunque la lista de archivos sea larga */
    v.append(h("div", { class: "wiz-go stack" }, errBox(), h("div", { class: "spread" }, h("span", { class: "small muted hidem" }, "Paso 1 de 2 · después eliges los temas y creas la asignatura."), go1)));
    fi.hidden = true;
  }

  function step2(v) {
    const C = W.chunks;
    v.append(h("section", { class: "glass card stack" },
      h("h3", null, "Temas encontrados"),
      h("p", { class: "small muted" }, C.length + " fragmentos de " + new Set(C.map(c => fileOf(c.src))).size + " archivo(s). Cambia títulos, tipo e importancia, o quita un tema para unirlo al anterior."),
      ...W.warn.map(w => h("p", { class: "small", style: { color: "var(--amber)" } }, w)),
      ...W.temas.map((t, i) => {
        const ti = h("input", { type: "text", value: t.titulo, "aria-label": "Título del tema " + (i + 1), style: { flex: "1 1 220px" } }); ti.addEventListener("input", () => { t.titulo = ti.value; });
        const bl = h("select", { "aria-label": "Tipo" }, [["teoria", "Teoría"], ["practica", "Práctica"]].map(([k, l]) => h("option", { value: k, selected: t.bloque === k }, l))); bl.addEventListener("change", () => { t.bloque = bl.value; });
        const pe = h("select", { "aria-label": "Importancia" }, [[1, "Peso bajo"], [2, "Peso medio"], [3, "Peso alto"]].map(([k, l]) => h("option", { value: k, selected: t.peso === k }, l))); pe.addEventListener("change", () => { t.peso = +pe.value; });
        const del = W.temas.length > 1 ? h("button", { class: "btn sm", onclick: () => { const prev = W.temas[i - 1] || W.temas[i + 1]; prev.desde = Math.min(prev.desde, t.desde); prev.hasta = Math.max(prev.hasta, t.hasta); W.temas.splice(i, 1); paint(); } }, "Quitar") : null;
        return h("div", { class: "inset stack", style: { padding: "12px 14px", gap: "8px" } },
          h("div", { class: "row", style: { gap: "8px" } }, h("b", null, String(i + 1)), ti, bl, pe, del),
          h("span", { class: "tiny muted" }, C[t.desde].src + (t.hasta > t.desde ? " → " + C[t.hasta].src : "")));
      })));
    const est = W.temas.reduce((a, t) => { const c = counts(t); return a + c.test; }, 0);
    const clean = () => { W.temas = W.temas.filter(t => t.titulo.trim()).map(t => Object.assign(t, { titulo: t.titulo.trim().slice(0, 90) })); };
    const runAI = async () => {
      clean(); W.step = 3; W.busy = true; W.cancel = W.quota = false; W.lastErr = null; W.err = ""; paint();
      try {
        const { parts, failed } = await generateAll();
        if (W.cancel) { W.step = 2; W.err = W.quota ? claudeErr(W.lastErr) + " También puedes crearla ahora sin IA." : "Generación cancelada."; }
        else if (!parts.length) { W.step = 2; W.err = "No se pudo generar ningún tema" + (W.lastErr ? " (" + claudeErr(W.lastErr) + ")" : "") + ". Inténtalo en un momento o crea la asignatura sin IA."; }
        else {
          const b = await finish(parts, "ia"); const msg = failed.length ? " (sin " + failed.length + " tema(s) que fallaron: " + failed.join(", ") + ")" : "";
          W = fresh(); toast("Asignatura creada: " + esc(b.nombre) + esc(msg), 5000); go(b.id); return;
        }
      } catch (e) { W.step = 2; W.err = typeof e === "string" ? e : claudeErr(e); }
      W.busy = false; W.prog = null; paint();
    };
    const runBasic = async () => {
      clean(); W.busy = true; W.err = ""; paint();
      try {
        const parts = basicBank(); const n = parts.reduce((a, p) => a + p.test.length + p.flash.length + p.escritas.length, 0);
        if (!n) throw "No hemos encontrado definiciones ni apartados numerados en tus apuntes para sacar preguntas sin IA. Conecta una IA en Ajustes (OpenRouter o Gemini son gratis).";
        const b = await finish(parts, "apuntes");
        W = fresh(); toast("Asignatura creada con " + n + " tarjetas y preguntas sacadas de tus apuntes. Con IA podrás generar más en cada tema.", 6000); go(b.id); return;
      } catch (e) { W.err = typeof e === "string" ? e : claudeErr(e); }
      W.busy = false; paint();
    };
    v.append(h("div", { class: "stack" },
      h("p", { class: "small muted" }, CAP.sample ? "Se generarán unas " + est + " preguntas de test, además de flashcards, preguntas de desarrollo y ejercicios. Tarda 1–3 minutos."
        : "Sin IA: prepararemos flashcards, preguntas de test y de desarrollo con las definiciones y los apartados de tus apuntes. Cuando conectes una IA podrás generar preguntas nuevas en cada tema."), errBox(),
      h("div", { class: "wiz-go row" },
        h("button", { class: "btn", onclick: () => { W.step = 1; W.err = ""; paint(); } }, "Atrás"),
        CAP.sample ? h("button", { class: "btn pri", disabled: W.busy, onclick: runAI }, icon("spark"), "Generar preguntas") : null,
        h("button", { class: CAP.sample ? "btn ghost" : "btn pri", disabled: W.busy, onclick: runBasic }, "Crear sin IA"))));
  }

  function draw(v) {
    v.innerHTML = "";
    v.append(h("div", { class: "spread" }, h("h1", null, "Nueva asignatura"), W.step === 1 ? null : h("span", { class: "pill" }, W.nombre)));
    if (W.step === 1) v.append(h("p", { class: "small muted" }, "Rellena los datos, añade tus apuntes y pulsa «Leer apuntes» abajo. La asignatura aparece en el menú al terminar el paso 2."));
    if (W.step === 1) step1(v);
    else if (W.step === 2) step2(v);
    const p = progBox(); if (p) v.append(p);
  }

  ROUTES.nueva = v => { root = v; draw(v); };
}
