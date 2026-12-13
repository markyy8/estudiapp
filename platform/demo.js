/* ===== Estudiapp · asignatura de ejemplo para quien empieza (solo fuera de Claude) =====
   La primera vez que se abre la app en un dispositivo (sin progreso guardado ni asignaturas), se añade
   "Cómo usar Estudiapp (ejemplo)": una asignatura pequeña cuyas preguntas tratan sobre la propia app,
   así que practicarla enseña a usar los temas, el test, las flashcards, las escritas, los ejercicios,
   el plan, Foco y el simulacro.
   - Se guarda como un banco importado más (id "demo", campo demo: true), así que se quita como cualquier
     otro, desde el aviso de la asignatura, el de Inicio o Ajustes.
   - Los datos (demo/es.json, demo/en.json, ~15 KB) solo se piden esa primera vez: no pesan en cada arranque.
   - localStorage["hub-demo"]: "on" ya se añadió, "off" no procede o se quitó. No vuelve a salir nunca.
   - Si al entrar con una cuenta resulta que ya tenía progreso y no ha tocado el ejemplo, se quita solo.
   - Al cambiar de idioma se cambia el texto del ejemplo; el orden de las preguntas es el mismo en los dos
     archivos, así que el progreso sigue apuntando a la misma pregunta. */
"use strict";
(() => {
  if (typeof importBank !== "function" || typeof BANKS !== "object" || typeof normBank !== "function") return;
  const KEY = "hub-demo", SID = "demo";
  const get = () => { try { return localStorage.getItem(KEY); } catch (e) { return "off"; } };
  const set = v => { try { localStorage.setItem(KEY, v); } catch (e) { } };
  const lang = () => (typeof window.getLang === "function" && window.getLang() === "en" ? "en" : "es");
  // dispositivo nuevo: nunca se ha guardado progreso aquí. Quien ya usaba la app no recibe el ejemplo
  let fresh = false;
  if (!get()) { try { fresh = !localStorage.getItem("hub-semestre-v1"); } catch (e) { } if (!fresh) set("off"); }

  const isDemo = sid => sid === SID && IMPORTED.has(SID) && SUBJ[SID] && SUBJ[SID].demo === true;
  const fetchBank = l => fetch("demo/" + l + ".json").then(r => { if (!r.ok) throw r.status; return r.json(); });
  const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const touched = () => S && ["tests", "flash", "written", "ex"].some(k => Object.keys(S[k] || {}).some(x => x.startsWith(SID + ":")));

  // arranque: main.js pide los bancos guardados; si no hay ninguno (ni pack de curso), se añade el ejemplo
  // antes del primer render, para que no aparezca de golpe un momento después
  if (fresh) {
    const baseAll = BANKS.all;
    BANKS.all = async function () {
      const list = await baseAll.apply(this, arguments);
      if (get() || (list && list.length) || SIDS.length) { set("off"); return list; }
      try {
        const raw = Object.assign(await fetchBank(lang()), { examen: inDays(21), lang: lang() });
        const { bank } = normBank(raw);
        if (bank.id !== SID) throw "id";
        await BANKS.put(bank);
        set("on");
        return (list || []).concat([bank]);
      } catch (e) { set("off"); return list; }
    };
  }

  async function remove(quiet) {
    await deleteImported(SID);
    set("off");
    if (typeof S === "object" && S) persist(["core"]);
    render();
    if (!quiet) toast("Ejemplo quitado. Crea tu asignatura cuando quieras.");
  }

  // entrar con una cuenta que ya tenía progreso: el ejemplo sin tocar sobra
  if (typeof loadCloud === "function") {
    const baseCloud = loadCloud;
    loadCloud = async function () {
      const r = await baseCloud.apply(this, arguments);
      try { if (isDemo(SID) && !touched() && S.xp > 0) await remove(true); } catch (e) { }
      return r;
    };
  }

  // cambio de idioma: mismo ejemplo en el otro idioma, con la misma fecha de examen
  window.addEventListener("hub-lang", async () => {
    if (!isDemo(SID) || SUBJ[SID].lang === lang()) return;
    try {
      const l = lang();
      const raw = Object.assign(await fetchBank(l), { examen: SUBJ[SID].examen, lang: l });
      if (lang() !== l) return;
      await importBank(raw);
      // una sesión de test o flashcards abierta guarda las preguntas en el idioma anterior: se cierra
      if (typeof sess === "object" && sess) for (const k in sess) if (sess[k] && typeof sess[k] === "object" && SID in sess[k]) delete sess[k][SID];
      render();
    } catch (e) { }
  });

  function removeButton() {
    let sure = false;
    const b = h("button", { class: "btn sm ghost" }, "Quitar ejemplo");
    b.addEventListener("click", async () => {
      if (!sure) { sure = true; b.textContent = "Pulsa otra vez para quitarlo"; return; }
      b.disabled = true;
      try { if (location.hash === "#" + SID) location.hash = "inicio"; await remove(false); }
      catch (e) { b.disabled = false; toast("No se pudo quitar."); }
    });
    return b;
  }
  const banner = home => h("section", { class: "glass card stack demo-note", style: { "--c": SUBJ_META[SID].color, gap: "10px" } },
    h("div", { class: "row", style: { gap: "8px", alignItems: "center" } }, icon("spark", "width:18px;height:18px;color:var(--c)"), h("b", null, "Asignatura de ejemplo")),
    h("p", { class: "small muted", style: { margin: 0 } }, home
      ? "Para conocer Estudiapp, practica con la asignatura de ejemplo: sus preguntas explican cómo funciona la app. Cuando tengas la tuya, quítala."
      : "Sus preguntas tratan sobre la propia app: abre un tema, haz el test, gira flashcards o prueba un simulacro y aprenderás a usarla. Tu progreso cuenta como en cualquier asignatura."),
    h("div", { class: "row", style: { flexWrap: "wrap", gap: "8px" } },
      home ? h("button", { class: "btn pri sm", onclick: () => go(SID) }, icon("play"), "Abrir el ejemplo") : null,
      h("button", { class: "btn sm", onclick: () => go("nueva") }, icon("plus"), "Crear mi asignatura"),
      removeButton()));

  if (typeof renderSubject === "function") {
    const baseSubject = renderSubject;
    renderSubject = function (v, sid) {
      const r = baseSubject.apply(this, arguments);
      if (isDemo(sid)) { const head = v.firstElementChild; v.insertBefore(banner(false), head ? head.nextSibling : null); }
      return r;
    };
  }
  if (typeof renderHome === "function") {
    const baseHome = renderHome;
    renderHome = function (v) {
      const r = baseHome.apply(this, arguments);
      // solo mientras el ejemplo es la única asignatura: con la tuya ya creada, el aviso sobra en Inicio
      if (isDemo(SID) && SIDS.length === 1) { const head = v.firstElementChild; v.insertBefore(banner(true), head ? head.nextSibling : null); }
      return r;
    };
  }
})();
