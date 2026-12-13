# Estudiapp — Knowledge Cache (`docs/KNOWLEDGE.md`)

Fast-load context for fresh AI threads. Read this alongside `AGENTS.md` and `docs/ARCHITECTURE.md` before touching code.
*Last updated: 2026-11-29 (after PR #46).*

---

## 1. What Estudiapp is
Vanilla HTML/CSS/JS single-page study app (zero framework, zero bundler, zero npm in `app/`).
- **UI voice:** Spanish (Spain), informal *"tú"*, short sentences. Also supports **English** via `platform/i18n.js` (`localStorage["hub-lang"]`).
- **Storage keys (DO NOT rename):** `hub-semestre-v1`, `hub-*`, Android `appId: es.estudiapp.app` (permanent on Play; was es.hubdelsemestre.app before 30 Nov 2026), Desktop `identifier: es.estudiapp.desktop`.
- **Separation rule:** `app/` mirrors the Claude artifact (pure vanilla JS globals, fixed load order). Anything only needed outside Claude lives in `platform/` and is injected by `scripts/build.py`.

---

## 2. Current Feature Map (Shipped on `main`)

### Core Study Hub (`app/`)
- **Dashboard & Study Engine (`core.js`, `ui.js`, `practice.js`, `extra.js`):** Inicio, Asignaturas, Temas, Test (true-knowledge spaced scoring), Leitner Flashcards, Escritas, Ejercicios (code editor), Simulacros (real exam rules), Repaso, Plan de estudio, Cuaderno de errores, Chuleta, Estadísticas (heatmap), Logros, Biblioteca, Ajustes.
- **Foco (`focus.js`, `focus.css`, `platform/ambient.js`, `platform/sounds/`):** Pomodoro presets, floating mini-timer dock, real looped ambient audio recordings.
- **Apuntes (`notes.js`, `notes.css`):** Full-screen handwritten notebooks & PDF annotation stored locally in IndexedDB (`estudiapp-notes`: stores `nb` + `blob`).
  - Ballpoint, fountain pen (`nib`), highlighter, exam marker (`Importante` → generate test questions), stroke/precise eraser, custom HSV color wheel, text boxes, **image insertion** (toolbar, `Ctrl+V`, drag-and-drop; stored in `BLOB`, rendered below ink, move/resize/delete, PDF export), **PowerPoint-style page thumbnail sidebar**, PDF export, JSON backup export/import.
  - **Ink performance:** `pointerrawupdate` + synchronous pen/nib drawing + tiny dirty-rect `.nb-pred` predicted nib tip layer (synchronized; velocity extrapolation when the OS gives no predicted events). Live tiles are `desynchronized` when `prefs.ll` (default on, Menú → Respuesta del lápiz): never clear or move a desync tile while its pixels are not already on the ink canvas (clear 2 frames later, move only empty tiles, draw only 2 frames after a move); a spare tile is pre-placed for the next letter, 4 s idle autosave (25 s max-dirty cap), app chrome hidden (`html.nb-open`). The live stroke is drawn on a 360 px tile canvas that follows the pen (not page-sized); pages are saved as cached JSON strings (`pj`), re-encoding only changed pages.
- **UI & Motion (`index.html`, `motion.js`, `select.js`, `glassnav.js`):** visionOS glass aesthetic, liquid-glass mobile/tablet bar with draggable lens, **Light / Dark / Device** theme switcher (`hub-theme`, live `theme-color` + OS listener), **3-variant ring-free quartz book icon selector** (`Cristal`, `Claro`, `Oscuro` in `hub-icon`).

### Platform & Backend (`platform/`, `supabase/`)
- **Supabase project:** `mklpuylhzbnfzervpnej` (`https://mklpuylhzbnfzervpnej.supabase.co`).
  - **Auth & Cloud Sync (`platform/supabase.js`, `platform/welcome.js`):** Anonymous + Email/Password + Google OAuth, `window.__HUB_SB__` helper, owner role via `app_metadata.role === "owner"`.
  - **Grupos (`league.js`, `supabase.js`):** Invite-code groups, realtime group chat, per-group leaderboards, shared subject banks.
  - **AI Grading (`platform/byok.js`, `supabase/functions/ai-proxy/`):** Free daily quota via Edge Function (`ai_usage` + `ai_consume_quota` RPC) + optional Anthropic BYOK.
  - **Push Notifications (`platform/native.js`, `platform/push.js`, `supabase/functions/send-push/`, `public.push_tokens`, `public.push_broadcasts`):** Firebase project `estudiapp-notis` (FCM HTTP v1). Supports both Firebase Console campaigns and in-app owner broadcast from Ajustes.
- **PWA (`platform/pwa.js`, `platform/sw.js`):** Offline precaching (excludes `sounds/`), background SW update checks, reload prompt.
- **i18n (`platform/i18n.js`):** ES / EN UI switcher in Ajustes (preserves course content). New UI text needs its English in `ES_EN` / `TEMPLATES`; `node scripts/check_i18n.js` (also in CI) fails on anything missing.

---

## 3. Builds, Distribution & CI (`.github/workflows/`)
- **Web / PWA:** `python3 scripts/build.py` → `dist/web/`, `dist/estudiapp.html`, `dist/estudiapp-web.zip`. Deployed on **Cloudflare Pages** (auto-deploys on push to `main`).
- **Android APK (`.github/workflows/android.yml`, `mobile/`):** Capacitor 8 wrapper (`@capgo/capacitor-updater`, `@capacitor/push-notifications`, `@capacitor/local-notifications`, etc.).
  - Publishes `estudiapp.apk` to `android-latest` pre-release and live OTA web bundle to Supabase Storage bucket `app-updates` (`scripts/publish_update.py android`).
  - Firebase config loaded from `GOOGLE_SERVICES_JSON` GitHub secret (raw JSON or base64) with fallback to `mobile/google-services.json`.
- **Windows Desktop (`.github/workflows/desktop.yml`, `desktop/`):** Tauri v2 NSIS installer + portable exe (`desktop-latest` pre-release).
  - Auto-updates from Supabase Storage `app-updates/desktop/latest.json` (`scripts/publish_update.py desktop`), using `"installMode": "quiet"` (silent background update without NSIS wizard).
- **Required Secrets:**
  - GitHub Actions: `SUPABASE_SECRET_KEY`, `GOOGLE_SERVICES_JSON`, `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `TAURI_SIGNING_PUBLIC_KEY`.
  - Supabase Edge Functions: `FCM_PROJECT_ID` (`estudiapp-notis`), `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` (plus AI provider keys for `ai-proxy`).

---

## 4. Team / Agent Workflow Conventions
- **Always branch cleanly off `origin/main`** (use an isolated `git worktree` if the local working tree has edits from another thread).
- **Always open the PR directly with `gh pr create`** — the owner prefers reviewing and clicking Merge on GitHub.
- **Quick verification before PR:**
  1. `node --check <modified.js>`
  2. `python -c "import json,glob;[json.load(open(f,encoding='utf-8')) for f in glob.glob('app/data/*.json')]"`
  3. `python scripts/build.py`
  4. Update `docs/PROGRESS.md` (and `docs/KNOWLEDGE.md` when architecture/infra changes).
