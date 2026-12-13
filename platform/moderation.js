/* ===== Estudiapp · reportar contenido y bloquear personas (solo fuera de Claude) =====
   Google Play pide que se pueda reportar el contenido de otras personas (chat, asignaturas compartidas) y las
   respuestas de la IA, y bloquear a otras personas. Necesita supabase.js (window.__HUB_SB__) y la migración
   supabase/migrations/20261130000000_reports_and_user_blocks.sql.

   window.__HUB_MOD__ (lo usan app/extra.js, app/league.js y platform/shared.js; sin él no sale ningún botón):
     report({kind, reason, note, ref, group, user, excerpt, ctx}) → null si va bien, o el texto del error
     isBlocked(uid), blocked() → [{id, nick, emoji}], block({id, nick, emoji}), unblock(uid)
   Bloquear oculta en este dispositivo los mensajes, avisos y asignaturas compartidas de esa persona. La lista se
   guarda en public.user_blocks (sigue a la cuenta en otros dispositivos) y en localStorage["hub-blocked"] para
   que funcione al instante y sin conexión. Si el servidor aún no tiene la tabla, se queda solo en el dispositivo.

   Propietario (app_metadata.role = "owner"): tarjeta "Reportes" en Ajustes para revisarlos, borrar el contenido
   o archivarlos, y un aviso al abrir la app si hay reportes pendientes. Ver docs/MODERATION.md. */
"use strict";
(function () {
  const SB = window.__HUB_SB__; if (!SB) return;
  const LS = "hub-blocked";
  const session = () => SB.getCachedSession && SB.getCachedSession();
  const me = () => { const s = session(); return s && s.user ? s.user.id : null; };
  const isOwner = () => { const s = session(); return !!(s && s.user && s.user.app_metadata && s.user.app_metadata.role === "owner"); };
  const onAjustes = () => (location.hash.replace("#", "") || "inicio") === "ajustes";
  const rerender = () => { try { if (typeof render === "function" && typeof S !== "undefined" && S) render(); } catch (e) { } };

  /* ---------- lista de bloqueados ---------- */
  let st = (() => { try { const x = JSON.parse(localStorage.getItem(LS) || "null"); if (x && Array.isArray(x.list)) return x; } catch (e) { } return { uid: null, list: [] }; })();
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) { } };
  const clean = b => ({ id: String(b.id || ""), nick: String(b.nick || "").slice(0, 40), emoji: String(b.emoji || "").slice(0, 8) });
  // otra cuenta en este dispositivo: su lista no es la tuya
  function forAccount() { const uid = me(); if (uid && st.uid && st.uid !== uid) st = { uid, list: [] }; if (uid) st.uid = uid; }

  async function sync() {
    forAccount();
    let rows;
    try { rows = await SB.rest("/user_blocks?select=blocked_id,nick,emoji&order=created_at", { requireAuth: true }); }
    catch (e) { if (e && (e.status === 404 || e.status === 400)) st.srv = false; return; }
    st.srv = true;
    const have = new Set((rows || []).map(r => r.blocked_id));
    // bloqueos hechos sin conexión o antes de activar la tabla: se suben ahora
    for (const b of st.list.filter(x => x.local && !have.has(x.id))) {
      try { await insertBlock(b); rows.push({ blocked_id: b.id, nick: b.nick, emoji: b.emoji }); } catch (e) { }
    }
    const before = JSON.stringify(st.list.map(b => b.id).sort());
    st.list = (rows || []).map(r => clean({ id: r.blocked_id, nick: r.nick, emoji: r.emoji }));
    save();
    if (JSON.stringify(st.list.map(b => b.id).sort()) !== before) rerender();
  }
  const insertBlock = b => SB.rest("/user_blocks?on_conflict=blocker_id,blocked_id", { method: "POST", requireAuth: true,
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: { blocked_id: b.id, nick: b.nick || null, emoji: b.emoji || null } });

  async function block(b) {
    b = clean(b); if (!b.id || b.id === me()) return;
    forAccount();
    if (!st.list.some(x => x.id === b.id)) st.list.push(Object.assign({ local: true }, b));
    save(); rerender();
    try { await insertBlock(b); const x = st.list.find(y => y.id === b.id); if (x) delete x.local; save(); } catch (e) { }
  }
  async function unblock(uid) {
    forAccount();
    st.list = st.list.filter(x => x.id !== uid); save(); rerender();
    try { await SB.rest("/user_blocks?blocked_id=eq." + encodeURIComponent(uid), { method: "DELETE", requireAuth: true }); } catch (e) { }
  }

  /* ---------- reportar ---------- */
  const ERR = {
    too_many_reports: "Has enviado muchos reportes hoy. Inténtalo mañana.",
    content_not_found: "Ese contenido ya no existe.",
    not_group_member: "Ya no estás en ese grupo.",
    bad_report: "No se pudo enviar el reporte.",
  };
  async function report(o) {
    const body = {
      p_kind: o.kind, p_reason: o.reason, p_note: String(o.note || "").trim().slice(0, 500) || null,
      p_ref: o.ref != null ? String(o.ref).slice(0, 200) : null, p_group: o.group || null, p_user: o.user || null,
      p_excerpt: o.excerpt != null ? String(o.excerpt).slice(0, 4000) : null,
      p_context: Object.assign({ app: String(window.__HUB_BUILD__ || "web").slice(0, 32), lang: document.documentElement.lang || "es" }, o.ctx || {}),
    };
    if (JSON.stringify(body.p_context).length > 8000) body.p_context = { app: body.p_context.app };
    try { await SB.rest("/rpc/report_content", { method: "POST", requireAuth: true, body }); return null; }
    catch (e) {
      if (e && ERR[e.message]) return ERR[e.message];
      if (e && e.code === "unavailable") return "Sin conexión con el servidor. Inténtalo de nuevo.";
      if (e && e.status === 404) return "Reportar aún no está activado en el servidor.";
      return "No se pudo enviar el reporte. Inténtalo de nuevo.";
    }
  }

  window.__HUB_MOD__ = {
    report, block, unblock,
    isBlocked: uid => !!uid && st.list.some(x => x.id === uid),
    blocked: () => st.list.slice(),
  };

  /* ---------- revisión de reportes (solo el propietario) ---------- */
  const R = { list: null, all: false, busy: false, err: "", told: false };
  const KIND = { message: "Mensaje del chat", user: "Persona", subject: "Asignatura compartida", ai: "Respuesta de la IA", question: "Pregunta" };
  const reasonLabel = k => ((typeof REPORT_REASONS !== "undefined" ? REPORT_REASONS : []).find(r => r[0] === k) || [k, k])[1];
  async function loadReports() {
    if (R.busy) return; R.busy = true; R.err = "";
    try { const r = await SB.rest("/rpc/moderation_reports", { method: "POST", requireAuth: true, body: { p_status: R.all ? "all" : "open" } }); R.list = Array.isArray(r) ? r : []; }
    catch (e) { R.list = R.list || []; R.err = e && e.status === 404 ? "Falta ejecutar la migración de reportes en Supabase." : "No se pudieron cargar los reportes."; }
    R.busy = false;
    if (onAjustes()) rerender();
  }
  async function resolve(id, action, btn) {
    btn.disabled = true;
    try { await SB.rest("/rpc/moderation_resolve", { method: "POST", requireAuth: true, body: { p_id: id, p_action: action } }); toast(action === "delete" ? "Contenido borrado" : action === "reopen" ? "Reporte reabierto" : "Reporte archivado"); }
    catch (e) { toast(e && e.message === "nothing_to_delete" ? "Ese reporte no tiene contenido que borrar." : "No se pudo completar."); btn.disabled = false; return; }
    loadReports();
  }
  function reportsCard() {
    const box = h("section", { class: "glass card stack" },
      h("div", { class: "spread" }, h("h3", { style: { margin: 0 } }, "Reportes (propietario)"),
        h("div", { class: "row", style: { gap: "6px" } },
          h("button", { class: "btn sm ghost", onclick: () => { R.all = !R.all; R.list = null; loadReports(); } }, R.all ? "Solo pendientes" : "Ver también los resueltos"),
          h("button", { class: "btn sm", disabled: R.busy, onclick: () => loadReports() }, "Actualizar"))),
      h("p", { class: "small muted", style: { margin: 0 } }, "Lo que la gente reporta en grupos, asignaturas compartidas y respuestas de la IA. Borra el contenido si incumple las normas o archívalo si no pasa nada. Para expulsar a alguien de la app, borra su usuario en Supabase → Authentication."));
    if (R.err) box.append(h("p", { class: "small", style: { color: "var(--red)", margin: 0 } }, R.err));
    if (!R.list) { box.append(h("p", { class: "small muted", style: { margin: 0 } }, "Cargando…")); return box; }
    if (!R.list.length) box.append(h("p", { class: "small muted", style: { margin: 0 } }, R.all ? "No hay reportes." : "No hay reportes pendientes."));
    R.list.forEach(r => {
      const when = new Date(r.created_at).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const canDelete = r.status === "open" && (r.kind === "message" || r.kind === "subject");
      const ctx = r.context && typeof r.context === "object" ? Object.entries(r.context).filter(([k]) => k !== "app" && k !== "lang").map(([k, v]) => k + ": " + (typeof v === "string" ? v : JSON.stringify(v))).join(" · ") : "";
      box.append(h("div", { class: "inset stack", style: { padding: "12px", gap: "6px" } },
        h("div", { class: "row tiny", style: { gap: "6px" } },
          h("span", { class: "pill warn" }, KIND[r.kind] || r.kind), h("span", { class: "pill" }, reasonLabel(r.reason)),
          r.status !== "open" ? h("span", { class: "pill ok" }, r.action === "deleted" ? "Borrado" : "Archivado") : null,
          h("span", { class: "muted" }, when)),
        r.excerpt ? h("blockquote", { class: "rp-quote small", "data-no-i18n": "1" }, String(r.excerpt).slice(0, 1200)) : null,
        r.note ? h("div", { class: "small" }, h("b", null, "Nota: "), h("span", { "data-no-i18n": "1" }, String(r.note))) : null,
        h("div", { class: "tiny muted" },
          r.target_user ? h("span", null, "Autor: ", h("b", { "data-no-i18n": "1" }, r.target_nick || "sin apodo"), " (" + r.target_reports + " reportes) · ") : null,
          r.group_name ? h("span", null, "Grupo: ", h("b", { "data-no-i18n": "1" }, r.group_name), " · ") : null,
          h("span", null, "Reporta: ", h("span", { "data-no-i18n": "1" }, r.reporter_nick || "sin apodo"))),
        ctx ? h("div", { class: "tiny muted", "data-no-i18n": "1", style: { overflowWrap: "anywhere" } }, ctx.slice(0, 400)) : null,
        h("div", { class: "tiny muted", "data-no-i18n": "1", style: { overflowWrap: "anywhere" } }, "#" + r.id + (r.target_user ? " · " + r.target_user : "")),
        h("div", { class: "row", style: { gap: "6px" } },
          canDelete ? h("button", { class: "btn sm", onclick: e => resolve(r.id, "delete", e.currentTarget) }, "Borrar contenido") : null,
          r.status === "open" ? h("button", { class: "btn sm ghost", onclick: e => resolve(r.id, "dismiss", e.currentTarget) }, "Archivar")
            : h("button", { class: "btn sm ghost", onclick: e => resolve(r.id, "reopen", e.currentTarget) }, "Reabrir"))));
    });
    return box;
  }

  function blockedCard() {
    const list = st.list; if (!list.length) return null;
    return h("section", { class: "glass card stack" },
      h("h3", { style: { margin: 0 } }, "Personas bloqueadas"),
      h("p", { class: "small muted", style: { margin: 0 } }, "No ves sus mensajes ni lo que comparten en tus grupos. No reciben ningún aviso."),
      ...list.map(b => h("div", { class: "spread" },
        h("span", { class: "lg-who" }, h("span", { class: "lg-av" }, b.emoji || "🙂"), h("b", { "data-no-i18n": "1" }, b.nick || "Compañero")),
        h("button", { class: "btn sm ghost", onclick: () => { unblock(b.id); toast("Desbloqueado"); } }, "Desbloquear"))));
  }

  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    if (!onAjustes()) return r;
    const v = document.getElementById("view"); if (!v) return r;
    const bc = blockedCard(); if (bc) v.append(bc);
    if (isOwner()) { v.append(reportsCard()); if (!R.list && !R.busy) loadReports(); }
    return r;
  };

  // al abrir: lista de bloqueados y, para el propietario, aviso si hay reportes pendientes
  async function start() {
    try { await SB.getSession(); } catch (e) { return; }
    await sync();
    if (isOwner() && !R.told) {
      R.told = true;
      try {
        const r = await SB.rest("/rpc/moderation_reports", { method: "POST", requireAuth: true, body: { p_status: "open" } });
        const n = Array.isArray(r) ? r.length : 0;
        if (n && typeof toast === "function") toast("Tienes " + n + (n === 1 ? " reporte pendiente" : " reportes pendientes") + " en Ajustes.", 5000);
      } catch (e) { }
    }
  }
  setTimeout(start, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
})();
