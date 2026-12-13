# Hosting and installing

`python3 scripts/build.py` produces three things in `dist/`. Add `--public` to build them
**without the course pack** (empty workspace, users create their own subjects): that's the build
for a site anyone can open.

| Output | Use it for |
|---|---|
| `web/` | A static website. Includes the PWA (installable app, works offline) and AI grading with your own API key. Upload this folder to any static host. |
| `estudiapp-web.zip` | `web/` zipped, attached to each GitHub Release |
| `estudiapp.html` | One file to double-click. Works from disk with no install and no server. No offline install or auto-update. |

None of them need a server-side backend, so hosting is free.

## Recommended: Cloudflare Pages (free)

Works with a **private** GitHub repo and redeploys on every push to `main`. Make one project per
audience:

| Project | Build command | Who can open it |
|---|---|---|
| `estudiapp` (public beta) | `python3 scripts/build.py --public` | Anyone with the link. No course material in it. |
| `estudiapp-clase` (optional, only if you add a course pack) | `python3 scripts/build.py` | Only emails you allow (Cloudflare Access). Since 29 Nov 2026 the repo ships no course pack, so both builds are the same |

Steps (needs your Cloudflare account, about 5 minutes):

1. Sign up or log in at [dash.cloudflare.com](https://dash.cloudflare.com) (free plan).
2. **Workers & Pages → Create → Pages → Connect to Git**. Authorise the Cloudflare GitHub app for
   `markyy8/estudiapp` only.
3. Project name `estudiapp` (the URL becomes `https://estudiapp.pages.dev`), production branch
   `main`, framework preset **None**, build command `python3 scripts/build.py --public`, build
   output directory `dist/web`. **Save and Deploy**.
4. For the class site, repeat with name `estudiapp-clase` and build command `python3 scripts/build.py`,
   then **Settings → Access policy → Enable** and allow your classmates' emails. They log in
   with a one-time code sent by email. Free for up to 50 users.
5. Optional, later: **Custom domains** to use your own domain (for example `estudiapp.es`).

## Group invite links (`/i/CODE`)

"Invitar amigos" shares `https://<site>/i/CODE`. On Cloudflare Pages, `functions/i/[code].js` answers that path
(Pages Functions are picked up automatically from the repo's `functions/` folder, free plan included): it gives
WhatsApp, Telegram, iMessage, Discord… a preview card with the group's name and `og/invite.png`, and sends people
to the app, which joins the group. It needs the `group_preview` function from
`supabase/migrations/20261128000000_group_invite_preview.sql`. Other hosts (GitHub Pages, Netlify without functions)
don't serve `/i/`; there, `?join=CODE` still works. If the site moves to another domain, build with
`ESTUDIAPP_SITE=https://your.domain` and set `window.__HUB_SITE__` for the APK, so shared links point at it.
WhatsApp caches previews per URL for a while, so test a new design with a code you haven't shared yet.

## Alternatives
- **Netlify / Vercel**: same idea (connect the repo, build `python3 scripts/build.py`, publish
  `dist/web`). Both work with private repos. Password protection is a paid feature on both.
- **GitHub Pages**: `.github/workflows/pages.yml` (run it by hand from the Actions tab) deploys the
  `--public` build. On the free plan it needs a public repo (for example the clean copy from
  `scripts/export_public.py`).
- **Your own computer**: `cd dist/web && python3 -m http.server 8000` → `http://localhost:8000`.

## Installing it as an app (phone and desktop)

Once it's served over HTTPS, the site is a Progressive Web App:
- **Windows / macOS / Linux (Chrome or Edge)**: the install icon in the address bar, or
  Ajustes → "Instalar la app". It opens in its own window and shows up in the Start menu / Dock.
- **Android (Chrome)**: menu → "Instalar aplicación" / "Añadir a pantalla de inicio".
- **iPhone / iPad (Safari)**: Share → "Añadir a pantalla de inicio". See the iPhone section below.

The service worker (`platform/sw.js`) caches every file of the app and the question banks, so
it opens and works offline after the first visit. Each build gets a new cache version. When a
new one is found on opening the app it reloads into it straight away (or, if you have been using it for a while, shows
a "Nueva versión lista · Recargar" notice), and it checks again whenever you come back to the tab (`platform/pwa.js`).

A native desktop wrapper (Tauri or Electron, for a real `.exe`/`.dmg`) isn't needed for this,
but it's listed in the roadmap if you want app-store-style installers later.

## iPhone and iPad

For now iOS users get the web app; a native App Store build (Capacitor iOS) is planned for the public
launch (see ROADMAP). What the web build does for iOS:

- **Install:** Safari → Share → "Añadir a pantalla de inicio" (iOS 16.4+ also allows it from Chrome
  and other browsers). Ajustes shows these steps on iPhone and iPad. It opens full screen with its own
  icon (`icons/apple-touch-icon.png`, 180×180) and the name "Estudiapp".
- **Layout:** `viewport-fit=cover` plus safe-area padding (`platform/pwa.js`) so the tab bar sits
  above the home indicator and nothing hides under the notch in landscape.
- **Offline:** the service worker caches the whole app, the bundled fonts and the bundled banks, so
  after the first visit it opens without a connection. AI calls and sync need the network.
- **Keeping progress:** Safari can delete a website's data after 7 days without a visit; an app added to
  the home screen is exempt. The app also asks for persistent storage, and cloud sync (Supabase) is the
  real backup.
- **Not yet:** push reminders. iOS 16.4+ supports Web Push only for home-screen apps and only sent from a
  server (VAPID keys + a small push sender), so reminders on iPhone wait for that backend piece.
  The Android app uses local notifications instead.

## Progress and AI outside Claude
- Progress is saved per browser and per site address (`localStorage`). The installed app and
  the browser tab on the same site share it. Moving between devices: Ajustes → Tus datos (copy /
  import).
- AI grading: Ajustes → "Corrección con IA (tu propia clave)". Paste an Anthropic API key
  (from [console.anthropic.com](https://console.anthropic.com)), pick the model, Probar. The key
  stays in that browser and calls go straight from the browser to Anthropic, so each person pays
  for their own usage. Without a key, the app falls back to self-grading.
- Leaderboard and cloud sync: Supabase (`platform/supabase.js`, `supabase/migrations/`).
- Grupos and chat: same Supabase project. Apply every file in `supabase/migrations/` in name
  order (SQL editor → paste → Run, or `supabase db push` with the CLI). The groups migration also
  turns on Realtime for `group_messages`, so chat messages arrive live.
