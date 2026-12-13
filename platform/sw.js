/* Service worker: guarda la app y los datos para usarla sin conexión.
   Estrategia: cache-first. Cada build trae su propia lista de archivos y su VERSION (la sustituye
   scripts/build.py), así que lo que hay en la caché de esta versión nunca está desactualizado: no hace
   falta volver a pedirlo a la red cada vez que se abre la app (antes se revalidaban ~35 archivos en cada
   apertura). Cuando se publica una versión nueva cambia sw.js, el navegador lo detecta al abrir la app,
   instala la caché nueva y borra la vieja. Los sonidos y las fuentes se guardan la primera vez que se usan. */
const VERSION = "__BUILD__";
const CACHE = "hub-" + VERSION;
const CORE = __FILES__;
const MEDIA = "media-v1";
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" }))) /* sin pasar por la caché HTTP: así nunca se guarda un archivo de la versión anterior */).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hub-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !font) return; // la API de IA y demás van siempre a la red
  if (/\/i\/[^/]+$/.test(url.pathname)) return;        // enlaces de invitación: los sirve functions/i/[code].js
  // sonidos y fuentes no cambian entre versiones: van a una caché aparte que no se borra en cada build
  const media = font || url.pathname.includes("/sounds/");
  e.respondWith(caches.open(media ? MEDIA : CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: url.origin === location.origin });
    if (hit) return hit;
    const r = await fetch(req);
    if (r && (r.ok || r.type === "opaque") && !(req.headers.get("range"))) c.put(req, r.clone()).catch(() => { });
    return r;
  }).catch(() => fetch(req)));
});
