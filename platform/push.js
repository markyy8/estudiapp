/* ===== Estudiapp · Notificaciones Push (Firebase FCM + panel de envío owner) =====
   - En Android (Capacitor): registra el token FCM en public.push_tokens de Supabase,
     muestra toasts si llega con la app abierta y navega si trae ruta.
   - Para el propietario (app_metadata.role === "owner"): añade un formulario en Ajustes
     para enviar una notificación push a todos los dispositivos registrados. */
"use strict";
(function () {
  const SB = window.__HUB_SB__;
  if (!SB || !window.__HUB_SUPABASE_ACTIVE__) return;

  const cap = window.Capacitor;
  const pushPlugin = cap && cap.Plugins && cap.Plugins.PushNotifications;
  const isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const APP_VER = String(window.__HUB_BUILD__ || "web").slice(0, 32);

  let permState = "prompt"; // "granted" | "denied" | "prompt"
  let tokenSaved = false;
  let pushBusy = false;
  let listenersBound = false;
  let sendStatus = "";
  let sending = false;

  function isOwner() {
    const s = SB.getCachedSession && SB.getCachedSession();
    return !!(s && s.user && s.user.app_metadata && s.user.app_metadata.role === "owner");
  }

  async function saveTokenToSupabase(token) {
    if (!token) return;
    try {
      const s = await SB.getSession();
      const uid = s && s.user && s.user.id;
      if (!uid) return;
      const platform = (cap && typeof cap.getPlatform === "function" && cap.getPlatform() === "ios") ? "ios" : "android";
      await SB.rest("/push_tokens?on_conflict=token", {
        method: "POST",
        requireAuth: true,
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: { user_id: uid, platform, token, app_version: APP_VER, updated_at: new Date().toISOString() },
      });
      tokenSaved = true;
      if ((location.hash.replace("#", "") || "inicio") === "ajustes") render();
    } catch (_) { }
  }

  function bindNativeListeners() {
    if (!pushPlugin || listenersBound) return;
    listenersBound = true;
    try {
      pushPlugin.addListener("registration", ev => {
        if (ev && ev.value) saveTokenToSupabase(ev.value);
      });
      pushPlugin.addListener("registrationError", () => {
        pushBusy = false;
      });
      pushPlugin.addListener("pushNotificationReceived", notif => {
        const title = notif && notif.title ? esc(notif.title) : "Estudiapp";
        const body = notif && notif.body ? esc(notif.body) : "";
        toast("<b>" + title + "</b>" + (body ? " · " + body : ""), 5000);
      });
      pushPlugin.addListener("pushNotificationActionPerformed", action => {
        const route = action && action.notification && action.notification.data && action.notification.data.route;
        if (route && typeof route === "string" && route.startsWith("#")) {
          location.hash = route;
        }
      });
    } catch (_) { }
  }

  async function initNativePush() {
    if (!pushPlugin || !isNative) return;
    bindNativeListeners();
    try {
      const st = await pushPlugin.checkPermissions();
      permState = (st && st.receive) || "prompt";
      if (permState === "granted") {
        await pushPlugin.register();
      }
    } catch (_) { }
  }

  async function enablePush() {
    if (!pushPlugin || pushBusy) return;
    pushBusy = true;
    bindNativeListeners();
    try {
      let st = await pushPlugin.checkPermissions();
      if (!st || st.receive === "prompt" || st.receive === "prompt-with-rationale") {
        st = await pushPlugin.requestPermissions();
      }
      permState = (st && st.receive) || "denied";
      if (permState === "granted") {
        await pushPlugin.register();
        toast("Notificaciones activadas");
      } else {
        toast("Permiso de notificaciones denegado en Android");
      }
    } catch (_) {
      toast("No se pudieron activar las notificaciones");
    } finally {
      pushBusy = false;
      if ((location.hash.replace("#", "") || "inicio") === "ajustes") render();
    }
  }

  async function sendBroadcast(title, body, route) {
    if (sending) return;
    if (!title.trim() || !body.trim()) {
      toast("Escribe un título y un mensaje");
      return;
    }
    sending = true;
    sendStatus = "Enviando…";
    if ((location.hash.replace("#", "") || "inicio") === "ajustes") render();

    try {
      const s = await SB.getSession();
      if (!s || !s.access_token) throw new Error("Sin sesión activa");
      const res = await fetch(SB.base + "/functions/v1/send-push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SB.key,
          Authorization: "Bearer " + s.access_token,
        },
        body: JSON.stringify({ title: title.trim(), body: body.trim(), route: route.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      sendStatus = "Enviada a " + (data.sent || 0) + " de " + (data.total || 0) + " dispositivos" + (data.failed ? " (" + data.failed + " fallos)" : "") + ".";
      toast(sendStatus);
    } catch (err) {
      sendStatus = "Error: " + (err && err.message ? err.message : "no se pudo enviar");
      toast(sendStatus);
    } finally {
      sending = false;
      if ((location.hash.replace("#", "") || "inicio") === "ajustes") render();
    }
  }

  setTimeout(initNativePush, 2500);

  const baseRender = render;
  render = function () {
    const r = baseRender.apply(this, arguments);
    if ((location.hash.replace("#", "") || "inicio") !== "ajustes") return r;
    const v = document.getElementById("view");
    if (!v) return r;

    // Tarjeta de activación para usuarios del APK Android
    if (pushPlugin && isNative) {
      v.append(h("section", { class: "glass card stack" },
        h("h3", null, "Notificaciones"),
        h("p", { class: "small muted" },
          permState === "granted"
            ? (tokenSaved ? "Activadas en este dispositivo." : "Permiso concedido. Registrando dispositivo…")
            : permState === "denied"
              ? "Bloqueadas en Android. Actívalas en los ajustes del sistema si quieres recibir avisos."
              : "Recibe avisos de novedades, simulacros y recordatorios en tu móvil."
        ),
        permState !== "granted"
          ? h("div", { class: "row" }, h("button", { class: "btn", disabled: pushBusy, onclick: enablePush }, pushBusy ? "Activando…" : "Activar notificaciones"))
          : null
      ));
    }

    // Panel de envío masivo (solo visible para el propietario)
    if (isOwner()) {
      const titleInp = h("input", { type: "text", placeholder: "Título del aviso (ej. Nuevo simulacro)", maxlength: 120, style: "width:100%" });
      const bodyInp = h("textarea", { rows: 3, placeholder: "Mensaje para todos los usuarios…", maxlength: 500, style: "width:100%" });
      const routeInp = h("input", { type: "text", placeholder: "Ruta opcional al pulsar (ej. #repaso o #plan)", maxlength: 64, style: "width:100%" });

      v.append(h("section", { class: "glass card stack" },
        h("h3", null, "Enviar notificación a todos (Owner)"),
        h("p", { class: "small muted" }, "Envía un aviso push vía Firebase (FCM) a todos los dispositivos Android registrados."),
        titleInp,
        bodyInp,
        routeInp,
        sendStatus ? h("p", { class: "small", style: "margin:0" }, sendStatus) : null,
        h("div", { class: "row" },
          h("button", {
            class: "btn",
            disabled: sending,
            onclick: () => sendBroadcast(titleInp.value, bodyInp.value, routeInp.value)
          }, sending ? "Enviando…" : "Enviar notificación")
        )
      ));
    }
    return r;
  };
})();
