/* ===== Estudiapp · asignaturas compartidas con tus grupos (solo fuera de Claude) =====
   Cuando alguien crea una asignatura con IA desde sus apuntes, el banco generado se guarda en
   public.shared_subjects para cada uno de sus grupos (supabase/migrations/20261128000000_…). El resto del
   grupo la ve en Inicio (si aún no tiene asignaturas), Asignaturas y Nueva asignatura, y la añade con un
   toque, sin volver a gastar IA. Necesita supabase.js (window.__HUB_SB__). Va después de create.js. */
"use strict";
(function () {
  const SB = window.__HUB_SB__; if (!SB) return;
  const me = () => { const s = SB.getCachedSession(); return s && s.user ? s.user.id : null; };
  const st = { rows: null, groups: [], at: 0, busy: null, adding: null };

  async function refresh(force) {
    if (st.busy) return st.busy;
    if (!force && st.rows && Date.now() - st.at < 60000) return st.rows;
    return st.busy = (async () => {
      try {
        const [gs, rows] = await Promise.all([
          SB.rest("/groups?select=id,name&order=created_at", { requireAuth: true }),
          SB.rest("/shared_subjects?select=id,group_id,owner_id,nombre,corto,temas,preguntas,created_at&order=created_at.desc&limit=100", { requireAuth: true }),
        ]);
        st.groups = gs || []; st.rows = rows || []; st.at = Date.now();
      } catch (e) { st.rows = st.rows || []; } // sin tablas (migración sin aplicar) o sin conexión: no se muestra nada
      return st.rows;
    })().finally(() => { st.busy = null; });
  }
  const groupName = id => (st.groups.find(g => g.id === id) || {}).name || "tu grupo";
  const haveIt = row => SIDS.some(sid => SUBJ[sid] && SUBJ[sid].shared === row.id) || (row.owner_id === me() && SIDS.some(sid => SUBJ[sid] && SUBJ[sid].nombre === row.nombre));

  async function add(row) {
    st.adding = row.id; repaint();
    try {
      const r = await SB.rest("/shared_subjects?id=eq." + encodeURIComponent(row.id) + "&select=bank", { requireAuth: true });
      const bank = r && r[0] && r[0].bank; if (!bank) throw "Esa asignatura ya no está compartida.";
      bank.shared = row.id;
      const b = await importBank(bank);
      if (b.examen && !S.settings.exams[b.id]) S.settings.exams[b.id] = b.examen;
      persist(["core"]); toast("Asignatura añadida: " + esc(b.nombre)); st.adding = null; go(b.id);
    } catch (e) { st.adding = null; toast(typeof e === "string" ? esc(e) : "No se pudo añadir la asignatura."); repaint(); }
  }
  async function unshare(row) {
    try { await SB.rest("/shared_subjects?id=eq." + encodeURIComponent(row.id), { method: "DELETE", requireAuth: true }); st.rows = st.rows.filter(r => r.id !== row.id); toast("Ya no se comparte en " + esc(groupName(row.group_id))); }
    catch (e) { toast("No se pudo quitar."); }
    repaint();
  }
  function shareCard(bank) {
    if (!st.groups.length) return null;
    const published = new Set((st.rows || []).filter(r => r.owner_id === me() && r.nombre === bank.nombre).map(r => r.group_id));
    const groups = st.groups.filter(g => !published.has(g.id));
    if (!groups.length) return null;
    const select = h("select", { "aria-label": "Grupo destinatario" },
      h("option", { value: "" }, "Elige un grupo"),
      groups.map(g => h("option", { value: g.id }, g.name)));
    const status = h("p", { class: "small muted", role: "status" });
    const button = h("button", { class: "btn", disabled: true }, "Compartir");
    select.addEventListener("change", () => { button.disabled = !select.value; });
    button.addEventListener("click", async () => {
      if (!select.value || button.disabled) return;
      const groupId = select.value;
      button.disabled = select.disabled = true;
      try {
        const { shared, ...copy } = bank;
        const preguntas = ["test", "flash", "escritas", "ejercicios"].reduce((n, key) => n + (copy[key] || []).length, 0);
        await SB.rest("/shared_subjects", { method: "POST", requireAuth: true,
          body: { group_id: groupId, nombre: copy.nombre, corto: copy.corto || "", temas: copy.temas.length, preguntas, bank: copy } });
        toast("Banco compartido con " + esc(groupName(groupId)));
        published.add(groupId);
        select.querySelectorAll("option").forEach(option => { if (option.value === groupId) option.remove(); });
        select.value = "";
        select.disabled = false;
        await refresh(true);
        repaint();
      } catch (e) {
        status.textContent = "No se pudo compartir. Inténtalo de nuevo.";
        button.disabled = select.disabled = false;
      }
    });
    return h("details", { class: "glass card", id: "shared-card" },
      h("summary", null, "Compartir con un grupo"),
      h("p", { class: "small muted" }, "Solo se comparte el banco de preguntas generado. Tus apuntes y PDF originales quedan en privado."),
      h("div", { class: "row" }, select, button), status);
  }

  const newBanks = new Map();
  const baseImport = importBank;
  importBank = async function (raw) {
    const fromWizard = route().page === "nueva" && raw?.origen === "ia" && !raw.shared;
    const bank = await baseImport.apply(this, arguments);
    if (fromWizard) newBanks.set(bank.id, bank);
    return bank;
  };

  function card(page) {
    const M = window.__HUB_MOD__;
    const rows = (st.rows || []).filter(r => (r.owner_id !== me() || page === "nueva") && !(M && M.isBlocked(r.owner_id)));
    const seen = new Set(); const list = rows.filter(r => { const k = r.nombre + "|" + r.owner_id; return !seen.has(k) && seen.add(k); }); // la misma asignatura en varios grupos, una vez
    if (!list.length) return null;
    const box = h("section", { class: "glass card stack", id: "shared-card" },
      h("h3", null, "Asignaturas de tus grupos"),
      list.length ? h("p", { class: "small muted" }, "Tus compañeros ya las han preparado con IA. Añádelas con un toque: no gastas IA y tu progreso es solo tuyo.") : null);
    list.slice(0, 20).forEach(r => {
      const mine = r.owner_id === me(), have = haveIt(r);
      box.append(h("div", { class: "spread", style: { gap: "10px", flexWrap: "wrap" } },
        h("div", { class: "stack", style: { gap: "2px" } }, h("b", null, r.nombre),
          h("span", { class: "tiny muted" }, mine ? "Compartida por ti en " : "De ", h("span", { "data-no-i18n": "1" }, groupName(r.group_id)), " · " + r.temas + (r.temas === 1 ? " tema · " : " temas · ") + r.preguntas + (r.preguntas === 1 ? " pregunta o tarjeta" : " preguntas y tarjetas"))),
        mine ? h("button", { class: "btn ghost sm", onclick: () => unshare(r) }, "Dejar de compartir")
          : have ? h("span", { class: "pill" }, "Ya la tienes")
          : h("button", { class: "btn pri sm", disabled: !!st.adding, onclick: () => add(r) }, st.adding === r.id ? "Añadiendo…" : "Añadir"),
        !mine && M && typeof reportDialog === "function" ? h("button", { class: "linkbtn tiny", onclick: () => reportDialog({ title: "Reportar asignatura", quote: r.nombre, kind: "subject", ref: "ss:" + r.id, block: { id: r.owner_id } }) }, "Reportar") : null));
    });
    return box;
  }
  // banco que se puede compartir desde la página de su asignatura: lo que acabo de crear, o cualquier asignatura
  // importada que no me haya llegado de un grupo (p. ej. un .json que tenía guardado)
  const ownBank = p => newBanks.get(p) || (typeof IMPORTED !== "undefined" && IMPORTED.has(p) && SUBJ[p] && !SUBJ[p].shared ? SUBJ[p] : null);
  const where = () => { const p = route().page; return p === "nueva" || p === "asignaturas" || (p === "inicio" && !SIDS.length) || ownBank(p) ? p : null; };
  function place(v, page) {
    const old = document.getElementById("shared-card"); if (old) old.remove();
    const own = ownBank(page); const c = own ? shareCard(own) : card(page); if (!c) return;
    const h1 = v.querySelector("h1"), hd = h1 && h1.parentElement === v ? h1 : h1 && h1.closest("#view > *");
    if (page === "nueva" && hd && hd.nextSibling) v.insertBefore(c, hd.nextSibling); else if (own && hd) hd.after(c); else v.append(c);
  }
  function repaint() { const page = where(), v = document.getElementById("view"); if (page && v) place(v, page); }

  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    const page = where();
    if (page) {
      const v = document.getElementById("view");
      if (st.rows) place(v, page);
      refresh(false).then(() => { if (where() === page) repaint(); });
    }
    return r;
  };
})();
