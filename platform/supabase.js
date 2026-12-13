/* ===== Estudiapp · Backend Supabase (solo fuera de Claude) =====
   Proporciona "db" y "user" sobre window.claude usando la API REST y Auth de Supabase,
   sin dependencias externas ni npm. Funciona en web, PWA, archivo único y APK Android.
   - Sesión anónima automática (sin fricción para la clasificación).
   - Mejora opcional a correo + contraseña en Ajustes para sincronizar entre dispositivos.
   - Acceso con Google (OAuth de Supabase) y la API window.__HUB_AUTH__ que usa la pantalla de bienvenida (welcome.js).
   - Se inyecta justo después de ai.js y antes de league.js (scripts/build.py). */
"use strict";
(function () {
  // Si corremos dentro de un artefacto real de Claude, no tocar nada.
  if (window.claude && window.claude.use && !window.__HUB_BYOK__) return;

  const CFG = Object.assign({
    url: "https://mklpuylhzbnfzervpnej.supabase.co",
    key: "sb_publishable_k4lMy2iIPtMJRJ0fkyAdBw_moDJpJoO",
  }, window.__HUB_SUPABASE__ || {});

  if (!CFG.url || !CFG.key) return;
  const BASE = CFG.url.replace(/\/+$/, "");
  const SESS_KEY = "hub-sb-session";
  const BOARD_CACHE_KEY = "hub-sb-board2"; // v2: desde que la clasificación es solo de tus grupos
  const POLL_MS = 30000;

  let session = null;
  let authPromise = null;
  let anonDisabled = false;
  const boardListeners = new Set();

  /* ---------- sesión local ---------- */
  function loadSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESS_KEY) || "null");
      return s && s.access_token && s.user && s.user.id ? s : null;
    } catch (e) { return null; }
  }
  function saveSession(s) {
    session = s;
    try {
      if (s) localStorage.setItem(SESS_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESS_KEY);
    } catch (e) { }
  }
  function normalizeSession(raw) {
    if (!raw || !raw.access_token || !raw.user || !raw.user.id) return null;
    const expiresAt = raw.expires_at
      ? (raw.expires_at > 1e12 ? raw.expires_at : raw.expires_at * 1000)
      : Date.now() + (Number(raw.expires_in) || 3600) * 1000;
    return {
      access_token: raw.access_token,
      refresh_token: raw.refresh_token || "",
      expires_at: expiresAt,
      user: {
        id: raw.user.id,
        email: raw.user.email || "",
        is_anonymous: !!raw.user.is_anonymous || (!raw.user.email && !raw.user.phone),
        app_metadata: raw.user.app_metadata || {},
      },
    };
  }
  session = loadSession();

  /* ---------- vuelta del acceso con Google ----------
     Supabase devuelve la sesión en el fragmento: #access_token=…&refresh_token=…&expires_in=…
     En la web y en Windows llega a esta misma página; en Android llega por estudiapp://auth (native.js). */
  function jwtPayload(t) {
    try {
      const b = String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(atob(b + "===".slice((b.length + 3) % 4)).split("").map(c => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join("")));
    } catch (e) { return null; }
  }
  // si este dispositivo no tiene progreso, la nube manda al cargar (como al iniciar sesión con correo)
  function preferCloud() {
    try {
      const st = JSON.parse(localStorage.getItem("hub-semestre-v1") || "null");
      if (st && !st.xp && !st.totalAnswered) { st.updatedAt = 0; localStorage.setItem("hub-semestre-v1", JSON.stringify(st)); }
    } catch (e) { }
  }
  const OAUTH_ERR = "estudiapp-oauth-error";
  const PW_RESET = "estudiapp-pw-reset";
  function sessionFromFragment(frag) {
    const q = new URLSearchParams(String(frag || "").replace(/^#/, ""));
    if (q.get("error") || q.get("error_description")) {
      try { sessionStorage.setItem(OAUTH_ERR, q.get("error_description") || q.get("error")); } catch (e) { }
      return "error";
    }
    const at = q.get("access_token"); if (!at) return null;
    // enlace de «¿Olvidaste tu contraseña?»: entra en la cuenta y luego pide la contraseña nueva
    if (q.get("type") === "recovery") { try { sessionStorage.setItem(PW_RESET, "1"); } catch (e) { } }
    const p = jwtPayload(at); if (!p || !p.sub) return null;
    const next = normalizeSession({
      access_token: at, refresh_token: q.get("refresh_token") || "",
      expires_at: Number(q.get("expires_at")) || 0, expires_in: Number(q.get("expires_in")) || 3600,
      user: { id: p.sub, email: p.email || "", is_anonymous: !!p.is_anonymous, app_metadata: p.app_metadata || {} },
    });
    if (!next) return null;
    saveSession(next); preferCloud();
    try { localStorage.setItem("estudiapp-onboarded", "1"); } catch (e) { }
    return "ok";
  }
  if (/(^#|&)(access_token|error_description)=/.test(location.hash)) {
    sessionFromFragment(location.hash);
    history.replaceState(null, "", location.pathname + location.search);
  }

  /* ---------- Auth HTTP ---------- */
  async function authReq(path, opts = {}) {
    const headers = Object.assign({
      apikey: CFG.key,
      "Content-Type": "application/json",
    }, opts.headers || {});
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    const res = await fetch(BASE + "/auth/v1" + path, {
      method: opts.method || "POST",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }).catch(() => { throw { code: "network", status: 0 }; });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw {
        code: data.error_code || data.error || ("http_" + res.status),
        message: data.msg || data.error_description || data.message || "",
        status: res.status,
        reasons: (data.weak_password && data.weak_password.reasons) || [],
      };
    }
    return data;
  }

  async function refreshSession() {
    if (!session || !session.refresh_token) return null;
    try {
      const data = await authReq("/token?grant_type=refresh_token", {
        body: { refresh_token: session.refresh_token },
      });
      const next = normalizeSession(data);
      if (next) saveSession(next);
      return next;
    } catch (e) {
      if (e.status === 400 || e.status === 401) {
        saveSession(null);
        return null;
      }
      // Error de red: mantenemos la sesión local para no perder identidad sin conexión
      return session;
    }
  }

  // Mientras se ve la pantalla de bienvenida no se crea la sesión anónima: si la persona crea una cuenta
  // o entra con Google, no queda un usuario anónimo huérfano. welcome.js avisa con "estudiapp:entered".
  const welcomeDone = () => new Promise(res => {
    if (!window.__HUB_WELCOME_PENDING__) return res();
    window.addEventListener("estudiapp:entered", () => res(), { once: true });
  });
  async function signInAnon() {
    await welcomeDone();
    if (session) return session;
    try {
      const data = await authReq("/signup", { body: {} });
      const next = normalizeSession(data);
      if (next) { saveSession(next); anonDisabled = false; }
      return next;
    } catch (e) {
      if (e.code === "anonymous_provider_disabled" || (e.status === 422 && /anonymous/i.test(e.message || ""))) {
        anonDisabled = true;
      }
      return null;
    }
  }

  async function ensureSession() {
    if (session && session.expires_at > Date.now() + 60000) return session;
    if (authPromise) return authPromise;
    authPromise = (async () => {
      if (session) {
        const hadAccount = !!(session.user && session.user.email && !session.user.is_anonymous);
        const refreshed = await refreshSession();
        if (refreshed) return refreshed;
        // la sesión de una cuenta con correo caducó: no se cambia en silencio a un usuario anónimo nuevo
        // (el progreso acabaría en otra identidad); se vuelve a pedir el inicio de sesión
        if (hadAccount) { try { localStorage.removeItem("estudiapp-onboarded"); } catch (e) { } return null; }
      }
      return await signInAnon();
    })().finally(() => { authPromise = null; });
    return authPromise;
  }

  /* ---------- PostgREST HTTP ---------- */
  async function restReq(path, opts = {}) {
    const s = await ensureSession();
    const token = s && s.access_token ? s.access_token : "";
    if (!token && opts.requireAuth) throw { code: "permission_denied", status: 401 };
    const headers = Object.assign({
      apikey: CFG.key,
      "Content-Type": "application/json",
    }, opts.headers || {});
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch(BASE + "/rest/v1" + path, {
      method: opts.method || "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }).catch(() => { throw { code: "unavailable", status: 0 }; });

    if (res.status === 401 && s && s.refresh_token && !opts._retried) {
      const refreshed = await refreshSession();
      if (refreshed && refreshed.access_token) {
        return restReq(path, Object.assign({}, opts, { _retried: true }));
      }
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const code = res.status === 401 || res.status === 403 ? "permission_denied" : ("http_" + res.status);
      throw { code, message: err.message || err.hint || "", status: res.status };
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  /* ---------- Clasificación (board) ---------- */
  function readBoardCache() {
    try {
      const rows = JSON.parse(localStorage.getItem(BOARD_CACHE_KEY) || "null");
      return Array.isArray(rows) ? rows : null;
    } catch (e) { return null; }
  }
  function toSnap(rows, fromCache) {
    return {
      metadata: { fromCache: !!fromCache },
      docs: rows.map(r => ({
        id: r.user_id,
        exists: true,
        data: () => r.card || {},
      })),
    };
  }
  let boardFetchInFlight = null;
  async function refreshBoard() {
    if (!boardListeners.size) return;
    if (boardFetchInFlight) return boardFetchInFlight;
    boardFetchInFlight = (async () => {
      try {
        const rows = await restReq("/board?select=user_id,card");
        if (Array.isArray(rows)) {
          try { localStorage.setItem(BOARD_CACHE_KEY, JSON.stringify(rows)); } catch (e) { }
          const snap = toSnap(rows, false);
          boardListeners.forEach(l => { try { l.onNext(snap); } catch (e) { } });
        }
      } catch (e) {
        boardListeners.forEach(l => { try { if (l.onErr) l.onErr(e); } catch (_) { } });
      }
    })().finally(() => { boardFetchInFlight = null; });
    return boardFetchInFlight;
  }

  function makeBoardCollection() {
    return {
      doc(id) {
        const uid = encodeURIComponent(id);
        return {
          async get() {
            const rows = await restReq("/board?user_id=eq." + uid + "&select=user_id,card&limit=1");
            const row = Array.isArray(rows) && rows[0];
            return { exists: !!row, id, data: () => (row ? row.card : undefined) };
          },
          async set(card) {
            await restReq("/board?on_conflict=user_id", {
              method: "POST",
              requireAuth: true,
              headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
              body: { user_id: id, card, updated_at: new Date().toISOString() },
            });
            refreshBoard();
          },
          async delete() {
            await restReq("/board?user_id=eq." + uid, {
              method: "DELETE",
              requireAuth: true,
              headers: { Prefer: "return=minimal" },
            });
            refreshBoard();
          },
        };
      },
      onSnapshot(onNext, onErr) {
        const listener = { onNext, onErr };
        boardListeners.add(listener);
        const cached = readBoardCache();
        if (cached) {
          setTimeout(() => { if (boardListeners.has(listener)) onNext(toSnap(cached, true)); }, 0);
        }
        refreshBoard();
        const timer = setInterval(() => {
          if (!document.hidden && /^(clasificacion|grupos)$/.test((location.hash || "").replace("#", ""))) refreshBoard();
        }, POLL_MS);
        const onHash = () => { if (/^(clasificacion|grupos)$/.test((location.hash || "").replace("#", ""))) refreshBoard(); };
        const onVis = () => { if (!document.hidden && /^(clasificacion|grupos)$/.test((location.hash || "").replace("#", ""))) refreshBoard(); };
        const onOnline = () => refreshBoard();
        window.addEventListener("hashchange", onHash);
        document.addEventListener("visibilitychange", onVis);
        window.addEventListener("online", onOnline);
        return () => {
          boardListeners.delete(listener);
          clearInterval(timer);
          window.removeEventListener("hashchange", onHash);
          document.removeEventListener("visibilitychange", onVis);
          window.removeEventListener("online", onOnline);
        };
      },
    };
  }

  /* ---------- Progreso en la nube (user_docs) ---------- */
  function makeUserDocsCollection(uid) {
    const encUid = encodeURIComponent(uid);
    return {
      doc(docId) {
        const encDoc = encodeURIComponent(docId);
        return {
          async get() {
            const rows = await restReq("/user_docs?user_id=eq." + encUid + "&doc_id=eq." + encDoc + "&select=data&limit=1", {
              requireAuth: true,
            });
            const row = Array.isArray(rows) && rows[0];
            return { exists: !!row, id: docId, data: () => (row ? row.data : undefined) };
          },
          async set(data) {
            await restReq("/user_docs?on_conflict=user_id,doc_id", {
              method: "POST",
              requireAuth: true,
              headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
              body: { user_id: uid, doc_id: docId, data, updated_at: new Date().toISOString() },
            });
          },
          async delete() {
            await restReq("/user_docs?user_id=eq." + encUid + "&doc_id=eq." + encDoc, {
              method: "DELETE",
              requireAuth: true,
              headers: { Prefer: "return=minimal" },
            });
          },
        };
      },
    };
  }

  const dbAdapter = {
    collection(path) {
      if (path === "board") return makeBoardCollection();
      const m = /^data\/users\/([^/]+)$/.exec(path);
      if (m) return makeUserDocsCollection(m[1]);
      throw new Error("Unsupported collection: " + path);
    },
  };

  const userAdapter = {
    async id() {
      const s = await ensureSession();
      return s && s.user ? s.user.id : null;
    },
    async isOwner() {
      const s = await ensureSession();
      return !!(s && s.user && s.user.app_metadata && s.user.app_metadata.role === "owner");
    },
  };

  /* ---------- Grupos y chat (tablas groups / group_members / group_messages, ver supabase/migrations) ---------- */
  // league.js usa este backend si existe; si no, guarda los grupos como documentos (versión Claude).
  window.__HUB_GROUPS__ = function () {
    const B = { groups: null, members: {}, msgs: {}, subj: {}, err: null, notify: () => { }, opened: {}, poll: null };
    const me = () => (session && session.user ? session.user.id : null);
    const ERR = {
      group_not_found: "No hay ningún grupo con ese código.",
      banned: "El creador del grupo te ha bloqueado: no puedes volver a entrar.",
      too_many_groups: "Has llegado al máximo de 12 grupos.",
      group_full: "Ese grupo está lleno (máx. 60 miembros).",
      name_required: "Ponle un nombre al grupo.",
      owner_cannot_leave: "Eres el creador: elimina el grupo en lugar de salir.",
      not_group_owner: "Solo el creador del grupo puede hacer esto.",
      not_group_member: "Ya no eres miembro de ese grupo.",
      subject_taken: "Otra persona ya ha compartido en este grupo una asignatura con el mismo código.",
      too_many_subjects: "Este grupo ya tiene 40 asignaturas compartidas.",
      bank_too_big: "La asignatura es demasiado grande para compartirla.",
      bad_bank: "Esa asignatura no se puede compartir (no tiene temas).",
      not_allowed: "Solo quien la compartió o el creador del grupo pueden quitarla.",
    };
    const errText = e => ERR[e && e.message] || (e && e.code === "unavailable" ? "Sin conexión con el servidor." : "No se pudo completar (" + ((e && (e.message || e.code)) || "error") + ").");
    const toMsg = r => ({ uid: r.user_id, id: String(r.id), t: String(r.body || "").slice(0, 500), at: Date.parse(r.created_at) || 0 });
    function addMsgs(rows) {
      const touched = new Set();
      (rows || []).forEach(r => {
        if (!r || !r.group_id) return;
        const list = B.msgs[r.group_id] = B.msgs[r.group_id] || [];
        if (list.some(m => m.id === String(r.id))) return;
        // el mensaje real sustituye a su copia optimista (la misma persona y el mismo texto)
        const m = toMsg(r), i = list.findIndex(x => x.pending && x.uid === m.uid && x.t === m.t);
        if (i >= 0) list.splice(i, 1);
        list.push(m); touched.add(r.group_id);
      });
      touched.forEach(k => { B.msgs[k].sort((a, b) => a.at - b.at || (+a.id) - (+b.id)); if (B.msgs[k].length > 300) B.msgs[k] = B.msgs[k].slice(-300); });
      return touched.size > 0;
    }
    const MSG_SEL = "select=id,group_id,user_id,body,created_at";
    const SUBJ_SEL = "select=group_id,sid,name,short,color,counts,shared_by,version,updated_at";
    const toSubj = r => ({ sid: String(r.sid || ""), name: String(r.name || ""), short: String(r.short || ""), color: /^#[0-9a-f]{6}$/i.test(r.color || "") ? r.color : null, counts: r.counts || {}, by: r.shared_by, v: +r.version || 1, at: Date.parse(r.updated_at) || 0 });
    async function reload() {
      try {
        const [gs, ms] = await Promise.all([
          restReq("/groups?select=id,name,code,owner_id&order=created_at", { requireAuth: true }),
          restReq("/group_members?select=group_id,user_id", { requireAuth: true }),
        ]);
        B.groups = (gs || []).map(g => ({ key: g.id, name: String(g.name || ""), code: String(g.code || ""), owner: g.owner_id }));
        const mem = {}; (ms || []).forEach(m => (mem[m.group_id] = mem[m.group_id] || []).push(m.user_id)); B.members = mem;
        for (const k in B.msgs) if (!mem[k]) delete B.msgs[k];
        if (B.groups.length) addMsgs((await restReq("/group_messages?" + MSG_SEL + "&order=id.desc&limit=300", { requireAuth: true })) || []);
        // asignaturas compartidas (sin el banco: se descarga solo al añadirla). Si la migración aún no está, se ignora.
        if (B.groups.length) {
          const subj = {};
          try { ((await restReq("/group_subjects?" + SUBJ_SEL + "&order=created_at", { requireAuth: true })) || []).forEach(r => (subj[r.group_id] = subj[r.group_id] || []).push(toSubj(r))); B.subjOk = true; }
          catch (e) { if (e.status === 404 || e.status === 400) B.subjOk = false; else throw e; }
          B.subj = subj;
        } else B.subj = {};
        B.err = null;
      } catch (e) { B.err = (e && (e.message || e.code)) || "error"; }
      B.notify(); rt();
    }

    /* Realtime (protocolo Phoenix sobre WebSocket, sin dependencias) */
    let ws = null, wsSig = "", hb = null, tok = null, ref = 0, backoff = 1000;
    const wsSend = (topic, event, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) })); };
    const TOPIC = "realtime:estudiapp-chat";
    function closeWs() { wsSig = ""; clearInterval(hb); clearInterval(tok); if (ws) { try { ws.close(); } catch (e) { } } ws = null; }
    function rt() {
      const keys = (B.groups || []).map(g => g.key).sort(); const sig = keys.join(",");
      if (!keys.length || !session || typeof WebSocket === "undefined") { closeWs(); return; }
      if (ws && ws.readyState <= 1 && sig === wsSig) return;
      closeWs(); wsSig = sig;
      const sock = ws = new WebSocket(BASE.replace(/^http/, "ws") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(CFG.key) + "&vsn=1.0.0");
      sock.onopen = () => {
        wsSend(TOPIC, "phx_join", { config: { broadcast: { self: false }, presence: { key: "" }, private: false, postgres_changes: [{ event: "INSERT", schema: "public", table: "group_messages", filter: "group_id=in.(" + keys.join(",") + ")" }] }, access_token: session.access_token });
        hb = setInterval(() => wsSend("phoenix", "heartbeat", {}), 25000);
        tok = setInterval(async () => { const s = await ensureSession(); if (s) wsSend(TOPIC, "access_token", { access_token: s.access_token }); }, 10 * 60e3);
      };
      sock.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (er) { return; }
        if (m.event === "phx_reply" && m.payload && m.payload.status === "ok") backoff = 1000;
        const rec = m.event === "postgres_changes" && m.payload && m.payload.data && m.payload.data.record;
        if (rec && addMsgs([rec])) B.notify(true);
      };
      sock.onclose = () => {
        if (sock !== ws) return;
        clearInterval(hb); clearInterval(tok); ws = null;
        if (wsSig === sig) { wsSig = ""; setTimeout(rt, backoff); backoff = Math.min(backoff * 2, 30000); }
      };
    }

    const onPage = () => (location.hash || "").replace("#", "") === "grupos";
    return {
      start(notify) {
        B.notify = notify; reload();
        // respaldo por si el tiempo real no conecta: refresco suave mientras se ve la página de grupos
        B.poll = setInterval(() => { if (!document.hidden && onPage()) reload(); }, 20000);
        window.addEventListener("hashchange", () => { if (onPage()) reload(); });
        document.addEventListener("visibilitychange", () => { if (!document.hidden) { reload(); } });
        window.addEventListener("online", reload);
      },
      ready: () => !!B.groups, error: () => B.err,
      list: () => B.groups || [],
      members: g => B.members[g.key] || [],
      messages: g => B.msgs[g.key] || [],
      open(g) {
        if (B.opened[g.key]) return; B.opened[g.key] = true;
        restReq("/group_messages?group_id=eq." + encodeURIComponent(g.key) + "&" + MSG_SEL + "&order=id.desc&limit=200", { requireAuth: true })
          .then(rows => { if (addMsgs(rows)) B.notify(true); }).catch(() => { B.opened[g.key] = false; });
      },
      async create(name) {
        try { const r = await restReq("/rpc/create_group", { method: "POST", requireAuth: true, body: { p_name: name } }); await reload(); refreshBoard(); return { key: r.id }; }
        catch (e) { return { err: errText(e) }; }
      },
      async join(code) {
        try { const r = await restReq("/rpc/join_group", { method: "POST", requireAuth: true, body: { p_code: code } }); await reload(); refreshBoard(); return { key: r.id }; }
        catch (e) { return { err: errText(e) }; }
      },
      async leave(g) { try { await restReq("/rpc/leave_group", { method: "POST", requireAuth: true, body: { p_group: g.key } }); await reload(); refreshBoard(); return null; } catch (e) { return errText(e); } },
      async destroy(g) { try { await restReq("/rpc/delete_group", { method: "POST", requireAuth: true, body: { p_group: g.key } }); await reload(); refreshBoard(); return null; } catch (e) { return errText(e); } },
      // block = true: además no puede volver con el código hasta que se le desbloquee (migración 20261129000000)
      async remove(g, uid, block) { try { await restReq("/rpc/remove_group_member", { method: "POST", requireAuth: true, body: Object.assign({ p_group: g.key, p_user: uid }, block ? { p_block: true } : {}) }); await reload(); refreshBoard(); return null; } catch (e) { return errText(e); } },
      canSoftRemove: true,
      // bloqueados del grupo (solo el creador): [{ id, nick, emoji }]; null si el servidor aún no tiene la función
      async blocks(g) { try { const r = await restReq("/rpc/group_blocks", { method: "POST", requireAuth: true, body: { p_group: g.key } }); return (Array.isArray(r) ? r : []).map(x => ({ id: x.user_id, nick: x.nick, emoji: x.emoji })); } catch (e) { return null; } },
      async unblock(g, uid) { try { await restReq("/rpc/unblock_group_member", { method: "POST", requireAuth: true, body: { p_group: g.key, p_user: uid } }); return null; } catch (e) { return errText(e); } },
      // asignaturas compartidas en el grupo
      subjectsReady: () => B.subjOk !== false,
      subjects: g => B.subj[g.key] || [],
      async shareSubject(g, bank) {
        try { await restReq("/rpc/share_group_subject", { method: "POST", requireAuth: true, body: { p_group: g.key, p_bank: bank } }); await reload(); return null; }
        catch (e) { return errText(e); }
      },
      async unshareSubject(g, sid) {
        try { await restReq("/rpc/unshare_group_subject", { method: "POST", requireAuth: true, body: { p_group: g.key, p_sid: sid } }); await reload(); return null; }
        catch (e) { return errText(e); }
      },
      async fetchBank(g, sid) {
        const rows = await restReq("/group_subjects?group_id=eq." + encodeURIComponent(g.key) + "&sid=eq." + encodeURIComponent(sid) + "&select=bank,version&limit=1", { requireAuth: true });
        const r = Array.isArray(rows) && rows[0];
        if (!r || !r.bank) throw "Esa asignatura ya no está compartida en el grupo.";
        return { bank: r.bank, v: +r.version || 1 };
      },
      // optimista: el mensaje aparece al momento (atenuado) y se quita con un aviso si el servidor lo rechaza
      send(g, text) {
        const tmp = { uid: me(), id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: String(text).slice(0, 500), at: Date.now(), pending: true };
        (B.msgs[g.key] = B.msgs[g.key] || []).push(tmp);
        const drop = () => { const list = B.msgs[g.key] || [], i = list.indexOf(tmp); if (i >= 0) list.splice(i, 1); };
        restReq("/group_messages", { method: "POST", requireAuth: true, headers: { Prefer: "return=representation" }, body: { group_id: g.key, body: text } })
          .then(rows => { drop(); addMsgs(rows); B.notify(true); })
          .catch(() => { drop(); B.notify(true); if (typeof toast === "function") toast("No se pudo enviar el mensaje."); });
        return true;
      },
    };
  };

  /* ---------- Enganche con window.claude ---------- */
  const prevUse = window.claude && window.claude.use ? window.claude.use.bind(window.claude) : null;
  window.__HUB_SUPABASE_ACTIVE__ = true;
  // años cumplidos con una fecha "AAAA-MM-DD" (null si no es válida o es futura). Edad mínima: 16 la app, 18 la IA de Estudiapp
  window.__HUB_AGE__ = function (d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); if (!m) return null;
    const t = new Date(), y = +m[1], mo = +m[2], dd = +m[3];
    if (y < 1900 || mo < 1 || mo > 12 || dd < 1 || dd > 31) return null;
    const n = t.getFullYear() - y - ((t.getMonth() + 1 < mo || (t.getMonth() + 1 === mo && t.getDate() < dd)) ? 1 : 0);
    return n < 0 ? null : n;
  };
  window.__HUB_SB__ = {
    rest: restReq,
    getSession: ensureSession,
    getCachedSession: () => session,
    // fecha de nacimiento declarada ("AAAA-MM-DD"), en los metadatos de la cuenta: la función "ai" la comprueba (18+)
    async birthDate() {
      const s = await ensureSession(); if (!s || !s.access_token) return null;
      const u = await authReq("/user", { method: "GET", token: s.access_token });
      return (u && u.user_metadata && u.user_metadata.birth_date) || null;
    },
    async setBirthDate(d) {
      const s = await ensureSession(); if (!s || !s.access_token) throw { code: "no_session" };
      await authReq("/user", { method: "PUT", token: s.access_token, body: { data: { birth_date: d } } });
    },
    base: BASE,
    key: CFG.key,
  };
  window.claude = {
    use(name) {
      if (name === "db") return Promise.resolve(dbAdapter);
      if (name === "user") return Promise.resolve(userAdapter);
      return prevUse ? prevUse(name) : Promise.resolve(null);
    },
  };

  /* ---------- Contraseña segura ----------
     Las mismas reglas que se configuran en Supabase (Authentication → Email → Password requirements):
     mínimo 8 caracteres, con minúscula, mayúscula y número. Solo se exigen al elegir una contraseña
     (crear cuenta, cambiarla o recuperarla): las cuentas antiguas siguen entrando con la suya. */
  const PW_RULES = [
    ["Al menos 8 caracteres", p => p.length >= 8 && p.length <= 72],
    ["Una minúscula", p => /[a-z]/.test(p)],
    ["Una mayúscula", p => /[A-Z]/.test(p)],
    ["Un número", p => /[0-9]/.test(p)],
  ];
  const pwOk = p => PW_RULES.every(([, t]) => t(String(p || "")));
  function pwCss() {
    if (document.getElementById("pw-rules-css")) return;
    const st = document.createElement("style"); st.id = "pw-rules-css";
    st.textContent = ".pw-rules{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:3px 14px;font-size:12.5px;color:var(--muted);text-align:left}"
      + ".pw-rules li{display:flex;align-items:center;gap:5px;transition:color .2s}.pw-rules li::before{content:\"○\";font-weight:700;width:1em;text-align:center}"
      + ".pw-rules li.ok{color:var(--green)}.pw-rules li.ok::before{content:\"✓\"}.pw-rules.bad li:not(.ok){color:var(--red)}";
    document.head.append(st);
  }
  // lista que se marca mientras escribes; .bad pinta en rojo lo que falta (al intentar enviar)
  function pwChecklist(inp) {
    pwCss();
    const items = PW_RULES.map(([t]) => h("li", null, t));
    const ul = h("ul", { class: "pw-rules", "aria-label": "Requisitos de la contraseña" }, ...items);
    const upd = () => {
      PW_RULES.forEach(([, t], i) => items[i].classList.toggle("ok", t(inp.value)));
      if (pwOk(inp.value)) ul.classList.remove("bad");
    };
    inp.addEventListener("input", upd); upd();
    ul.flag = () => { upd(); ul.classList.toggle("bad", !pwOk(inp.value)); };
    return ul;
  }
  window.__HUB_PW__ = { ok: pwOk, checklist: pwChecklist, rules: PW_RULES.map(r => r[0]) };

  async function changePassword(pw) {
    const s = await ensureSession();
    if (!s || !s.access_token) throw { code: "no_session" };
    await authReq("/user", { method: "PUT", token: s.access_token, body: { password: pw } });
  }
  // cambiar la contraseña (Ajustes) o elegir una nueva al volver del enlace de recuperación
  function passwordModal(recovery) {
    document.querySelectorAll(".modal.pw-new").forEach(m => m.remove());
    const u = session && session.user;
    const inp = h("input", { type: "password", name: "new-password", autocomplete: "new-password", placeholder: "Contraseña nueva", "aria-label": "Contraseña nueva", style: { width: "100%" } });
    const rules = pwChecklist(inp);
    const msg = h("p", { class: "small", role: "status", style: { color: "var(--red)", margin: 0 } });
    const go = h("button", { class: "btn pri" }, "Guardar contraseña");
    let busy = false;
    const save = async () => {
      if (busy) return;
      if (!pwOk(inp.value)) { rules.flag(); msg.textContent = "La contraseña no cumple los requisitos."; inp.focus(); return; }
      busy = true; go.disabled = true; go.textContent = "Guardando…"; msg.textContent = "";
      try {
        await changePassword(inp.value);
        m.remove(); toast("Contraseña cambiada");
      } catch (e) {
        msg.textContent = e && e.code === "no_session" ? "No hay ninguna cuenta en este dispositivo." : authErrorText(e);
        busy = false; go.disabled = false; go.textContent = "Guardar contraseña";
      }
    };
    go.addEventListener("click", save);
    inp.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    const m = h("div", { class: "modal pw-new", onclick: e => { if (e.target === m && !busy) m.remove(); } },
      h("div", { class: "glass card stack", style: { maxWidth: "440px", textAlign: "left" } },
        h("h2", null, recovery ? "Elige una contraseña nueva" : "Cambiar contraseña"),
        u && u.email ? h("p", { class: "small" }, "Cuenta: ", h("b", { "data-no-i18n": "" }, u.email)) : null,
        recovery ? h("p", { class: "small muted" }, "Has entrado con el enlace para recuperar la contraseña. Escribe la nueva para usarla a partir de ahora.") : null,
        inp, rules, msg,
        h("div", { class: "row" }, go, h("button", { class: "btn ghost", onclick: () => { if (!busy) m.remove(); } }, recovery ? "Ahora no" : "Cancelar"))));
    document.body.append(m); setTimeout(() => inp.focus(), 50);
  }

  /* ---------- Acciones de cuenta (Ajustes) ---------- */
  function authErrorText(e) {
    if (!e) return "No se pudo completar la operación.";
    if (e.code === "network") return "Sin conexión con el servidor.";
    if (e.code === "invalid_credentials" || /invalid login/i.test(e.message || "")) return "Correo o contraseña incorrectos.";
    if (e.code === "email_exists" || e.code === "user_already_exists" || /already registered/i.test(e.message || "")) return "Ese correo ya tiene cuenta. Usa «Iniciar sesión».";
    if (e.code === "same_password") return "La contraseña nueva tiene que ser distinta de la actual.";
    if (e.code === "weak_password" && (e.reasons || []).includes("pwned")) return "Esa contraseña aparece en filtraciones de datos conocidas. Elige otra.";
    if (e.code === "weak_password" || /password should (be|contain)/i.test(e.message || "")) return "La contraseña no es segura: usa al menos 8 caracteres, con mayúsculas, minúsculas y números.";
    if (e.code === "reauthentication_needed") return "Por seguridad, cierra sesión, vuelve a entrar y cambia la contraseña.";
    if (e.code === "email_not_confirmed") return "Confirma tu correo antes de iniciar sesión (revisa tu bandeja de entrada).";
    if (e.code === "validation_failed" || /valid email/i.test(e.message || "")) return "Introduce un correo válido.";
    if (e.code === "over_email_send_rate_limit" || e.status === 429) return "Demasiados intentos. Espera un minuto y vuelve a probar.";
    return e.message || ("Error (" + (e.code || "desconocido") + ").");
  }

  // Metadatos de la cuenta nueva: fecha de nacimiento (si la hay) y el idioma de la app, que usan las
  // plantillas de correo de Supabase ({{ .Data.lang }}) para enviar la confirmación en español o inglés.
  function signupMeta(birth) {
    let lang = "es";
    try { if ((typeof window.getLang === "function" ? window.getLang() : localStorage.getItem("hub-lang")) === "en") lang = "en"; } catch (e) { }
    return birth ? { birth_date: birth, lang } : { lang };
  }

  // al cambiar el idioma de la app se guarda también en la cuenta, para que los correos posteriores
  // (cambiar contraseña o correo) salgan en ese idioma
  window.addEventListener("hub-lang", async () => {
    try {
      if (!session) return;   // sin sesión no se crea una solo por cambiar el idioma
      const s = await ensureSession(); if (!s || !s.access_token) return;
      await authReq("/user", { method: "PUT", token: s.access_token, body: { data: { lang: signupMeta().lang } } });
    } catch (e) { }
  });

  async function upgradeWithEmail(email, password, birth) {
    const s = await ensureSession();
    if (s && s.access_token && s.user && s.user.is_anonymous) {
      // primero los metadatos (idioma) y luego el correo: así la plantilla del correo de confirmación ya ve
      // .Data.lang, sin depender del orden en que Supabase aplica los cambios de una misma petición
      await authReq("/user", { method: "PUT", token: s.access_token, body: { data: signupMeta(birth) } }).catch(() => { });
      const data = await authReq("/user", {
        method: "PUT",
        token: s.access_token,
        body: { email, password },
      });
      const updatedUser = data && (data.user || data);
      if (updatedUser && updatedUser.id) {
        const next = Object.assign({}, s, {
          user: {
            id: updatedUser.id,
            email: updatedUser.email || updatedUser.new_email || email,
            is_anonymous: !updatedUser.email,
            app_metadata: updatedUser.app_metadata || s.user.app_metadata || {},
          },
        });
        saveSession(next);
        return { needsConfirm: !updatedUser.email && !!updatedUser.new_email };
      }
      return { needsConfirm: true };
    }
    // Si no había sesión anónima (p. ej. desactivada), creamos cuenta normal
    const data = await authReq("/signup", { body: { email, password, data: signupMeta(birth) } });
    const next = normalizeSession(data);
    if (next) {
      saveSession(next);
      return { needsConfirm: false, reload: true };
    }
    return { needsConfirm: true };
  }

  async function signInWithPassword(email, password) {
    const data = await authReq("/token?grant_type=password", { body: { email, password } });
    const next = normalizeSession(data);
    if (!next) throw { code: "invalid_credentials" };
    saveSession(next);
    // Si este dispositivo estaba vacío, dejamos updatedAt a 0 para que loadCloud traiga la nube
    if (typeof S !== "undefined" && S && !S.xp && !S.totalAnswered) {
      S.updatedAt = 0;
      try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { }
    }
    location.reload();
  }

  // Cuenta nueva desde la bienvenida: si ya hay una sesión anónima con progreso, se convierte en cuenta
  // (mismo id, nada se pierde); si no, alta normal sin pasar por un usuario anónimo.
  async function createAccount(email, password, birth) {
    if (session && session.user && session.user.is_anonymous) return upgradeWithEmail(email, password, birth);
    const data = await authReq("/signup", { body: { email, password, data: signupMeta(birth) } });
    const next = normalizeSession(data);
    if (next) { saveSession(next); return { needsConfirm: false }; }
    const u = data && (data.user || data);
    // Supabase responde sin sesión (y sin identidades) si el correo ya existía y hay que confirmar
    if (u && Array.isArray(u.identities) && !u.identities.length) throw { code: "email_exists" };
    return { needsConfirm: true };
  }

  function googleUrl() {
    const Cap = window.Capacitor, native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
    // Android: el navegador del sistema vuelve a la app por estudiapp://auth (intent-filter en patch_android.py)
    const back = native ? "estudiapp://auth" : location.origin + location.pathname;
    return BASE + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back);
  }
  let providers = null;
  async function authSettings() {
    if (providers) return providers;
    try {
      const r = await fetch(BASE + "/auth/v1/settings", { headers: { apikey: CFG.key } });
      if (r.ok) providers = await r.json();
    } catch (e) { }
    return providers;
  }

  window.__HUB_AUTH__ = {
    state() {
      const s = session, u = s && s.user;
      return { signedIn: !!(u && u.email && !u.is_anonymous), anon: !!(u && u.is_anonymous), email: (u && u.email) || "" };
    },
    createAccount,
    async signIn(email, password) {
      try { localStorage.setItem("estudiapp-onboarded", "1"); } catch (e) { }
      return signInWithPassword(email, password); // recarga la app con la cuenta
    },
    // null: no se sabe (sin conexión); true / false según el proyecto de Supabase
    async googleEnabled() {
      if (location.protocol === "file:") return false; // el archivo único no puede recibir la vuelta
      const st = await authSettings();
      return st && st.external ? !!st.external.google : null;
    },
    google() { location.href = googleUrl(); },
    // enlace estudiapp://auth#… (Android) o fragmento de esta página
    handleUrl(url) {
      const i = String(url || "").indexOf("#");
      const r = i < 0 ? null : sessionFromFragment(String(url).slice(i));
      if (r) location.reload();
      return !!r;
    },
    takeError() {
      try { const e = sessionStorage.getItem(OAUTH_ERR); sessionStorage.removeItem(OAUTH_ERR); return e; } catch (e) { return null; }
    },
    async recover(email) {
      await authReq("/recover", { body: { email } });
    },
    errorText: e => authErrorText(e),
  };

  async function signOut() {
    if (session && session.access_token) {
      authReq("/logout", { token: session.access_token }).catch(() => { });
    }
    saveSession(null);
    // al cerrar sesión vuelve a salir la bienvenida (crear cuenta, Google, iniciar sesión)
    try { localStorage.removeItem("estudiapp-onboarded"); } catch (e) { }
    location.reload();
  }

  /* ---------- Eliminar la cuenta (Google Play: también en <sitio>/borrar-cuenta) ----------
     La función delete_my_account (supabase/migrations/20261130000020_delete_account.sql) borra en el servidor la
     cuenta y todo lo suyo; luego se vacía este dispositivo y se vuelve a la bienvenida. */
  const KEEP_LOCAL = /^hub-(lang|theme|icon)$/; // preferencias del dispositivo, no datos de la cuenta
  /* Antes se lanzaban los deleteDatabase sin esperar: con otra ventana de la app abierta (o el editor de Apuntes con
     su conexión) el borrado quedaba bloqueado y la pantalla decía «Cuenta eliminada» igualmente. Ahora las bases se
     cierran solas al recibir versionchange (core.js, notes.js), se espera la respuesta de cada borrado y, si no
     termina, una marca hace que se reintente al abrir la app la próxima vez, antes de que nada abra esas bases. */
  const WIPE_DBS = ["estudiapp-banks", "estudiapp-notes"], WIPE_MARK = "estudiapp-wipe-pending";
  const dropDB = name => new Promise(res => {
    let done = false, t = 0; const end = ok => { if (done) return; done = true; clearTimeout(t); res(ok); };
    try {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = () => end(true); r.onerror = () => end(false);
      r.onblocked = () => { t = setTimeout(() => end(false), 4000); }; // sigue en cola: si otra ventana cierra a tiempo, llega success
    } catch (e) { end(false); }
  });
  async function finishWipe() {
    const ok = (await Promise.all(WIPE_DBS.map(dropDB))).every(Boolean);
    try { if (ok) localStorage.removeItem(WIPE_MARK); else localStorage.setItem(WIPE_MARK, "1"); } catch (e) { }
    return ok;
  }
  // borrado que no terminó la última vez: se completa al arrancar, antes que main.js abra las bases
  try { if (localStorage.getItem(WIPE_MARK)) finishWipe(); } catch (e) { }
  async function wipeDevice() {
    try { if (typeof S !== "undefined") S = blank(); } catch (e) { }
    try {
      const ks = []; for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i));
      ks.forEach(k => { if (/^(hub-|estudiapp-)/.test(k) && !KEEP_LOCAL.test(k)) localStorage.removeItem(k); });
    } catch (e) { }
    try { sessionStorage.clear(); } catch (e) { }
    session = null;
    try { localStorage.setItem(WIPE_MARK, "1"); } catch (e) { }
    return finishWipe();
  }
  async function deleteAccount() {
    const s = await ensureSession();
    if (!s || !s.access_token) throw { code: "no_session" };
    try { await restReq("/rpc/delete_my_account", { method: "POST", requireAuth: true, body: {} }); }
    catch (e) { if (e && e.status === 404) throw { code: "not_ready" }; throw e; }
    return { clean: await wipeDevice() };
  }
  function deleteErrorText(e) {
    if (e && e.code === "not_ready") return "El servidor aún no permite borrar cuentas. Inténtalo más tarde.";
    if (e && (e.code === "unavailable" || e.code === "network")) return "Sin conexión con el servidor. Conéctate e inténtalo otra vez.";
    if (e && e.code === "no_session") return "No hay ninguna cuenta en este dispositivo.";
    return "No se pudo borrar la cuenta (" + ((e && (e.message || e.code)) || "error") + ").";
  }
  function deleteModal() {
    document.querySelectorAll(".modal.del-acc").forEach(m => m.remove());
    const WORD = typeof window.getLang === "function" && window.getLang() === "en" ? "DELETE" : "ELIMINAR";
    const u = session && session.user;
    const inp = h("input", { type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", "aria-label": "Escribe " + WORD + " para confirmar", style: { width: "100%" } });
    const msg = h("p", { class: "small", style: { color: "var(--red)", margin: 0 } });
    const go = h("button", { class: "btn", disabled: true, style: { background: "var(--red)", color: "#fff", borderColor: "transparent" } }, "Eliminar mi cuenta");
    inp.addEventListener("input", () => { go.disabled = inp.value.trim().toUpperCase() !== WORD; });
    let busy = false;
    go.addEventListener("click", async () => {
      if (busy || go.disabled) return;
      busy = true; go.disabled = true; go.textContent = "Eliminando…"; msg.textContent = "";
      try {
        const r = await deleteAccount();
        m.remove();
        if (r && r.clean) { toast("Cuenta eliminada"); setTimeout(() => location.reload(), 900); }
        else { toast("Cuenta eliminada. Cierra las demás ventanas de Estudiapp: los datos de este dispositivo terminarán de borrarse al volver a abrirla.", 7000); setTimeout(() => location.reload(), 7000); }
      } catch (e) {
        msg.textContent = deleteErrorText(e);
        busy = false; go.disabled = false; go.textContent = "Eliminar mi cuenta";
      }
    });
    const m = h("div", { class: "modal del-acc", onclick: e => { if (e.target === m && !busy) m.remove(); } },
      h("div", { class: "glass card stack", style: { maxWidth: "480px", textAlign: "left" } },
        h("h2", null, "Eliminar cuenta"),
        u && u.email && !u.is_anonymous ? h("p", { class: "small" }, "Cuenta: ", h("b", { "data-no-i18n": "" }, u.email)) : h("p", { class: "small" }, "Se borrará la cuenta sin correo de este dispositivo."),
        h("p", { class: "small" }, "Se borrará para siempre, del servidor y de este dispositivo:"),
        h("ul", { class: "small", style: { margin: "0 0 0 18px", padding: 0 } },
          h("li", null, "tu inicio de sesión (correo o Google)"),
          h("li", null, "tu progreso, asignaturas y apuntes guardados"),
          h("li", null, "tu tarjeta de la clasificación"),
          h("li", null, "tus grupos, tus mensajes del chat y las asignaturas que compartiste"),
          h("li", null, "las notificaciones y el uso de la IA")),
        h("p", { class: "small muted" }, "Los grupos que creaste pasan al miembro más antiguo; si estabas solo, se borran. No se puede deshacer."),
        h("label", { class: "small muted" }, "Escribe " + WORD + " para confirmar"), inp, msg,
        h("div", { class: "row" }, go, h("button", { class: "btn ghost", onclick: () => { if (!busy) m.remove(); } }, "Cancelar"))));
    document.body.append(m); setTimeout(() => inp.focus(), 50);
  }
  window.__HUB_AUTH__.deleteAccount = deleteAccount;

  /* ---------- Tarjeta en Ajustes ---------- */
  let uiMode = "link"; // "link" | "login"
  function accountCard() {
    const s = session;
    const isSignedIn = !!(s && s.user && s.user.email && !s.user.is_anonymous);
    const isAnon = !!(s && s.user && s.user.is_anonymous);

    if (isSignedIn) {
      const msg = h("p", { class: "small muted" });
      return h("section", { class: "glass card stack" },
        h("div", { class: "spread" },
          h("h3", null, "Cuenta y sincronización"),
          h("span", { class: "pill", style: { color: "var(--green)" } }, "Conectada")),
        h("p", { class: "small muted" }, "Sesión iniciada como ", h("b", null, s.user.email), ". Tu progreso y la clasificación se sincronizan automáticamente entre tus dispositivos."),
        h("div", { class: "row" },
          h("button", { class: "btn", onclick: async () => {
            msg.textContent = "Sincronizando…";
            try {
              if (typeof flushCloud === "function") await flushCloud();
              if (typeof loadCloud === "function") { const ch = await loadCloud(); if (ch) render(); }
              msg.textContent = "Sincronizado ✓";
              toast("Progreso sincronizado");
            } catch (e) { msg.textContent = "No se pudo sincronizar ahora."; }
          } }, "Sincronizar ahora"),
          h("button", { class: "btn ghost", onclick: () => signOut() }, "Cerrar sesión")),
        msg,
        h("div", { class: "row" },
          h("button", { class: "btn sm ghost", onclick: () => passwordModal(false) }, "Cambiar contraseña"),
          h("button", { class: "btn sm ghost", style: { color: "var(--red)" }, onclick: deleteModal }, "Eliminar cuenta…")));
    }

    const emailInp = h("input", { type: "email", placeholder: "tu@correo.com", autocomplete: "email", "aria-label": "Correo electrónico", style: { flex: 1, minWidth: "200px" } });
    const passInp = h("input", { type: "password", placeholder: uiMode === "login" ? "Contraseña" : "Contraseña nueva (mín. 8 caracteres)", autocomplete: uiMode === "login" ? "current-password" : "new-password", "aria-label": "Contraseña", style: { flex: 1, minWidth: "200px" } });
    const rules = uiMode === "login" ? null : pwChecklist(passInp);
    const msg = h("p", { class: "small muted" });
    let busy = false;

    const submit = async () => {
      if (busy) return;
      const email = emailInp.value.trim();
      const pass = passInp.value;
      if (!email || !pass) { msg.textContent = "Escribe tu correo y tu contraseña."; return; }
      if (rules && !pwOk(pass)) { rules.flag(); msg.textContent = "La contraseña no cumple los requisitos."; passInp.focus(); return; }
      busy = true;
      msg.textContent = uiMode === "login" ? "Iniciando sesión…" : "Guardando cuenta…";
      try {
        if (uiMode === "login") {
          await signInWithPassword(email, pass);
        } else {
          const res = await upgradeWithEmail(email, pass);
          if (res.reload) { location.reload(); return; }
          if (res.needsConfirm) {
            msg.textContent = "Te hemos enviado un correo de confirmación. Ábrelo para activar el inicio de sesión en otros dispositivos.";
          } else {
            toast("Cuenta vinculada");
            render();
          }
        }
      } catch (e) {
        msg.textContent = authErrorText(e);
      }
      busy = false;
    };

    passInp.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
    // Google: solo si está activado en Supabase. Entra en esa cuenta (el progreso de este dispositivo
    // se sube a ella si la cuenta no tenía nada más reciente).
    const googleBtn = h("button", { class: "btn ghost", style: { display: "none" }, onclick: () => window.__HUB_AUTH__.google() }, "Continuar con Google");
    window.__HUB_AUTH__.googleEnabled().then(ok => { if (ok) googleBtn.style.display = ""; });

    const intro = isAnon
      ? "Ya participas en la clasificación desde este dispositivo. Si añades correo y contraseña, tu progreso se sincronizará también en el móvil o en otro ordenador."
      : (anonDisabled
        ? "Inicia sesión o crea una cuenta para entrar en la clasificación del grupo y sincronizar tu progreso."
        : "Conéctate para sincronizar tu progreso entre dispositivos y participar en la clasificación.");

    return h("section", { class: "glass card stack" },
      h("div", { class: "spread" },
        h("h3", null, "Cuenta y sincronización"),
        isAnon ? h("span", { class: "pill" }, "Solo este dispositivo") : null),
      h("p", { class: "small muted" }, intro),
      h("div", { class: "row" },
        h("button", { class: "btn sm " + (uiMode === "link" ? "pri" : "ghost"), onclick: () => { uiMode = "link"; render(); } }, isAnon ? "Vincular correo" : "Crear cuenta"),
        h("button", { class: "btn sm " + (uiMode === "login" ? "pri" : "ghost"), onclick: () => { uiMode = "login"; render(); } }, "Ya tengo cuenta")),
      h("div", { class: "row" }, emailInp, passInp),
      rules,
      h("div", { class: "row" },
        h("button", { class: "btn pri", onclick: submit }, uiMode === "login" ? "Iniciar sesión" : (isAnon ? "Guardar cuenta" : "Crear cuenta")),
        googleBtn),
      msg,
      // la cuenta sin correo también vive en el servidor (clasificación, grupos, chat): también se puede borrar
      isAnon ? h("div", { class: "row" }, h("button", { class: "btn sm ghost", style: { color: "var(--red)" }, onclick: deleteModal }, "Eliminar cuenta…")) : null);
  }

  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    if ((location.hash.replace("#", "") || "inicio") === "ajustes") {
      const v = document.getElementById("view");
      if (v) v.append(accountCard());
    }
    let reset = null; try { reset = sessionStorage.getItem(PW_RESET); sessionStorage.removeItem(PW_RESET); } catch (e) { }
    if (reset && session && session.access_token) setTimeout(() => passwordModal(true), 300);
    return r;
  };
})();
