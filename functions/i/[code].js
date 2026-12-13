/* Cloudflare Pages Function: enlaces de invitación a un grupo, <sitio>/i/CODIGO.
   - A WhatsApp, Telegram, iMessage, Discord… (no ejecutan JavaScript) les da una página con etiquetas
     Open Graph: "Únete a «<grupo>» en Estudiapp", miembros e imagen (og/invite.png).
   - Idioma: ?l=en / ?l=es lo pone la app de quien invita (su idioma); sin él, a una persona se le habla en el de su
     navegador y a los robots de vista previa en español. En inglés la imagen es og/invite-en.png.
   - A una persona la lleva a la app: en la web, a /?join=CODIGO (league.js la une al grupo, también
     después de iniciar sesión); en Android, con un botón que abre la app instalada (estudiapp://join/CODIGO)
     o, si no la tiene, la web.
   El nombre sale de la función pública group_preview de Supabase (migración 20261128000000).
   Variables opcionales del proyecto de Pages: SUPABASE_URL y SUPABASE_KEY (clave pública). */
const SB_URL = "https://mklpuylhzbnfzervpnej.supabase.co";
const SB_KEY = "sb_publishable_k4lMy2iIPtMJRJ0fkyAdBw_moDJpJoO";
const APP_ID = "es.estudiapp.app";
const BOT = /bot|crawl|spider|facebookexternalhit|whatsapp|telegram|discord|slack|twitter|linkedin|embedly|preview|skype|vkshare|pinterest/i;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function preview(code, env) {
  try {
    const base = (env.SUPABASE_URL || SB_URL).replace(/\/+$/, ""), key = env.SUPABASE_KEY || SB_KEY;
    const r = await fetch(base + "/rest/v1/rpc/group_preview", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_code: code }),
      cf: { cacheTtl: 300 },
    });
    if (!r.ok) return null;
    const g = await r.json();
    return g && typeof g.name === "string" ? { name: g.name.slice(0, 30), members: +g.members || 0 } : null;
  } catch (e) { return null; }
}

export async function onRequestGet({ params, request, env }) {
  const code = String(params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  const here = new URL(request.url);
  const site = here.origin + "/";
  if (!code) return Response.redirect(site, 302);

  const g = await preview(code, env);
  const ua = request.headers.get("user-agent") || "";
  const q = (here.searchParams.get("l") || "").toLowerCase();
  const al = (request.headers.get("accept-language") || "").toLowerCase().trim();
  const en = q === "en" || (q !== "es" && !BOT.test(ua) && !!al && !/^(es|ca|gl|eu)\b/.test(al));
  const T = en ? {
    title: g ? "Join “" + g.name + "” on Estudiapp" : "You've been invited to an Estudiapp group",
    people: n => n + " people already study here. ",
    pitch: "Practice tests, a plan up to the exam, streaks, leaderboard and chat with your group.",
    alt: "You're invited! Join your study group on Estudiapp",
    h1: g ? "Join “" + esc(g.name) + "”" : "You've been invited to a group",
    code: "CODE", app: "Join in the app", web: "or continue on the web", join: "Join the group",
    lang: "en", locale: "en_GB", img: "og/invite-en.png",
  } : {
    title: g ? "Únete a «" + g.name + "» en Estudiapp" : "Te han invitado a un grupo de Estudiapp",
    people: n => n + " personas ya estudian aquí. ",
    pitch: "Tests, plan hasta el examen, racha, clasificación y chat con tu grupo.",
    alt: "¡Te han invitado! Únete a tu grupo de estudio en Estudiapp",
    h1: g ? "Únete a «" + esc(g.name) + "»" : "Te han invitado a un grupo",
    code: "CÓDIGO", app: "Unirme en la app", web: "o seguir en la web", join: "Unirme al grupo",
    lang: "es", locale: "es_ES", img: "og/invite.png",
  };
  const title = T.title;
  const desc = (g && g.members > 1 ? T.people(g.members) : "") + T.pitch;
  const web = site + "?join=" + code + "#grupos";
  const android = /Android/i.test(ua) && !BOT.test(ua);
  const intent = "intent://join/" + code + "#Intent;scheme=estudiapp;package=" + APP_ID
    + ";S.browser_fallback_url=" + encodeURIComponent(web) + ";end";
  const img = site + T.img;

  const html = `<!doctype html>
<html lang="${T.lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Estudiapp">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(site + "i/" + code)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:secure_url" content="${esc(img)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(T.alt)}">
<meta property="og:locale" content="${T.locale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="#06080d">
<link rel="icon" type="image/png" href="${esc(site)}icons/icon-192.png">
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{font:16px/1.45 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#e2e8f0;display:grid;place-items:center;padding:24px;
background:radial-gradient(60% 50% at 15% 10%,#3b82f655,transparent),radial-gradient(60% 50% at 90% 15%,#ec489955,transparent),radial-gradient(60% 50% at 80% 95%,#f9731644,transparent),#06080d}
main{max-width:380px;width:100%;text-align:center;display:grid;gap:14px}
img{width:96px;height:96px;margin:0 auto}
h1{margin:4px 0 0;font-size:26px;line-height:1.2;color:#fff}
p{margin:0;color:#94a3b8}
.code{font:600 15px ui-monospace,monospace;letter-spacing:.18em;color:#cbd5e1}
a.btn{display:block;padding:14px 18px;border-radius:14px;text-decoration:none;font-weight:700;color:#fff;background:linear-gradient(100deg,#3b82f6,#8b5cf6 55%,#ec4899)}
a.alt{color:#94a3b8;font-size:14px}
</style>
</head><body><main>
<img src="${esc(site)}icons/icon-192.png" alt="">
<h1>${T.h1}</h1>
<p>${esc(desc)}</p>
<div class="code">${T.code} ${esc(code)}</div>
${android
    ? `<a class="btn" href="${esc(intent)}">${T.app}</a>\n<a class="alt" href="${esc(web)}">${T.web}</a>`
    : `<a class="btn" href="${esc(web)}">${T.join}</a>`}
</main>
${android ? "" : `<script>location.replace(${JSON.stringify(web)})</script>`}
</body></html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "vary": "Accept-Language", "x-robots-tag": "noindex" },
  });
}
