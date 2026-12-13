# Android app (APK)

The `mobile/` folder wraps the web build in a native Android app with
[Capacitor](https://capacitorjs.com). All app files are bundled inside the APK, so it works
offline and needs no hosting. It's the same app as `dist/web` without the PWA parts
(service worker, web manifest, "Instalar la app" card), which `mobile/prepare_www.py` strips.

## Getting the APK
`.github/workflows/android.yml` builds it on GitHub (no Android Studio needed):

| Trigger | Where the APK ends up |
|---|---|
| Push to `main`, or run the workflow by hand (Actions → Android APK → Run workflow) | Pre-release **android-latest** → `estudiapp.apk` |
| Publish a release | Attached to that release |
| Pull request | Run artifact `estudiapp-apk` (a zip with the APK inside) |

## Installing on the phone
1. On the phone, open the repo's **Releases** page (signed in to GitHub, since the repo is
   private) and download `estudiapp.apk` from **android-latest**.
2. Open the file. Android asks to allow "Install unknown apps" for Chrome/Files: allow it once.
3. Play Protect may warn because the app isn't from the Play Store: **Install anyway**.

Changes to the app itself (pages, styles, questions) reach the installed APK on their own as a live
update the next time it opens (see `docs/UPDATES.md`). Only native changes (new Capacitor plugins,
`mobile/`, Firebase) need a new APK: download it and open it again; it installs over the old one and
keeps your progress (stored in the app's `localStorage`). Uninstalling the app deletes that progress,
so use Ajustes → Tus datos → copy first if you ever need to.

## Native layer (`platform/native.js`)
Loaded only in the APK: `mobile/prepare_www.py` injects it together with Capacitor's `capacitor.js`
bridge, so `app/` stays identical to the artifact.
- Android back button: closes the open window, focus popup or dropdown first, then goes back a
  page, and on Inicio minimizes the app (so a running focus timer isn't lost).
- Edge-to-edge: `viewport-fit=cover` plus safe-area padding for the status bar, tab bar, sidebar, toasts
  and modals. The status bar follows the phone's light / dark mode, like the app. `MainActivity` calls
  `EdgeToEdge.enable()` (`mobile/patch_android.py`) so Android 14 and older draw behind the bars too, the same
  as 15+ (Play Console flags apps targeting SDK 35 that don't). Capacitor's SystemBars (`insetsHandling: "css"` in
  `mobile/capacitor.config.json`) passes the real insets as `--safe-area-inset-*`, because WebView < 140 reports
  `env(safe-area-inset-*)` wrong; `native.js` uses the larger of the two (`--sat`, `--sab`, `--sal`, `--sar`).
- R8: the release APK and the Play bundle are shrunk, optimised and obfuscated (`minifyEnabled true`,
  `proguard-android-optimize.txt`). Keep rules live in `PROGUARD_RULES` in `mobile/patch_android.py`: Capacitor's
  own rules keep the plugins, ours add what `@capgo/capacitor-updater` reaches by reflection. The bundle carries
  the mapping file, so Play's crash reports stay readable. A new plugin that loads classes by name needs a rule
  there, or it breaks only in the release build (debug builds aren't minified).
- Smoothness: on phone widths the scrolling cards drop the backdrop blur (the most expensive thing
  to paint) and use an opaque glass; the fixed bars keep a lighter blur and the aurora blur is
  smaller. Buttons get a quick press effect and no 300 ms tap delay.
- Fonts are bundled (`platform/fonts`, Inter and JetBrains Mono, SIL OFL) so it works fully offline.
- Haptics: light tap on buttons and tabs, success buzz on confetti, strong buzz on level up.
- Reminders (`@capacitor/local-notifications`, settings in Ajustes → App del móvil): daily plan
  at the chosen hour for the next 14 days, exams 7/3/1 days before, deadlines 2/1/0 days before,
  and a 21:00 warning when the streak is at risk. Rescheduled whenever the app goes to the
  background, so they always match the current plan. Tapping one opens the right page.
- Focus mode: keeps the screen on (`@capacitor-community/keep-awake`, can be turned off) and
  schedules a notification for when the session ends, even if the app is closed.
- Share button on each cheat sheet (`@capacitor/share`).
- Clipboard for "Pegar" in the notebook's page menu: the WebView refuses `navigator.clipboard.read()`, so the
  `NbClipboard` plugin (`mobile/native/ClipboardReadPlugin.java`) reads text or an image natively.
- Icon shortcuts (long-press the app icon): Plan de hoy, Repaso, Errores. `mobile/patch_android.py`
  adds them to the generated project; they open `estudiapp://open/<page>`.
- Launcher icon: the look picked in Ajustes → Icono de la app (Claro, Oscuro, Cristal and, only in the APK, Cuarzo) also changes the
  home-screen icon, no reinstall. Android only switches between icons built into the APK, so
  `mobile/patch_android.py` adds one `<activity-alias>` per look (icons in `mobile/icons`, drawn by
  `scripts/make_android_icons.py`) and the `AppIcon` plugin (`mobile/native/AppIconPlugin.java`) enables the
  chosen one when the app goes to the background (switching it on screen can close the app). Some launchers
  take a few seconds to redraw, and icons pinned elsewhere may need pinning again. A brand-new icon still
  needs a new APK.
- Saves progress when the app goes to the background (Android may kill it without `pagehide`).
- Live updates (`@capgo/capacitor-updater`, self-hosted in Supabase Storage, no Capgo account): on open it
  downloads the newest web layer and uses it on the next open, or right away with "Actualizar ahora".
- Push notifications (`@capacitor/push-notifications`, Firebase) when the `GOOGLE_SERVICES_JSON` secret is set.
  Sent from the Firebase console. See `docs/UPDATES.md`.

## Signing and versions
- If the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` are set, the workflow builds a **release** APK
  signed with that key, plus a Play Store bundle (`estudiapp.aab`, published to the play-latest pre-release). The bundle's web layer is built
  with `prepare_www.py --play` (`window.__HUB_STORE__="play"`): it never downloads live updates and never shows
  "Descargar APK", because Play delivers its updates. The direct-download APK keeps both. The key itself
  never goes in git (`*.jks` is ignored); keep a backup, because losing it means no more updates.
- Without the secrets (forks, first setup) it falls back to a debug build signed with
  `mobile/debug.keystore`.
- Switching from the debug key to the release key changes the app's signature: uninstall the old
  app once (export your progress first in Ajustes → Tus datos) and install the new one.
- `versionCode` is the workflow run number, so each build installs over the previous one.

## Uploading to Google Play (closed testing)
The bundle can go to Play without opening the Console: push a tag that starts with `play-` from the commit to ship,
for example `git tag play-2026-12-07 && git push origin play-2026-12-07`. The workflow builds that commit and
`scripts/play_upload.py` creates a new release on the closed testing track ("alpha") with the AAB, named
`1.0.<run number>`, with the commit message as release notes. Testers already opted in get it as a normal update after
Google's review. One-time setup:
1. Google Cloud console (any project) → APIs and services → enable **Google Play Android Developer API**.
2. IAM → Service accounts → create one (no roles needed) → Keys → Add key → JSON. Keep the file private.
3. Play Console → Users and permissions → Invite new users → the service account's e-mail → App permissions →
   Estudiapp → **Release to testing tracks** (and "Manage testing tracks"). Save.
4. GitHub → repository Settings → Secrets and variables → Actions → new secret `PLAY_SERVICE_ACCOUNT_JSON` with the
   whole JSON file as its value.
Without the secret the step fails with a clear message. To upload by hand, every build of `main` publishes the bundle to
the **play-latest** pre-release (Releases page, `estudiapp.aab`): Play Console → Test and release → Testing → Closed
testing → Create new release. Builds no longer keep run artifacts except the APK of pull requests (2 days): a full
Actions storage quota made every upload fail.

## Same limits as the website
AI works with Estudiapp's server AI or the user's own OpenRouter/Gemini/Anthropic key (Ajustes, `platform/ai.js`; on the APK OpenRouter is a pasted key, not the sign-in button). Cloud sync and the
leaderboard need the Claude artifact runtime and aren't available. See `docs/RUNTIME.md`.

## Building locally (optional)
Needs Node 22+, JDK 21 and the Android SDK.
```
python3 scripts/build.py
cd mobile && npm ci && python3 prepare_www.py && npx cap add android && npx cap sync android && python3 patch_android.py
cd android && ./gradlew assembleDebug    # app/build/outputs/apk/debug/app-debug.apk
```

## Status and where to continue
- Done in the native layer: everything in "Native layer" above. Sync and the leaderboard come
  from `platform/supabase.js` (shared with the website), which the APK loads like the web build.
- Pending on the owner: add the four `ANDROID_KEYSTORE_*` secrets (the key lives outside git),
  then uninstall the debug-signed app once and install the release-signed APK.
- appId is `es.estudiapp.app` since 30 Nov 2026 (chosen for the Play Store; it can't change after the first upload).
  APKs built before that are `es.hubdelsemestre.app`, a separate app: installing the new one doesn't replace it, so
  users sign in (progress syncs) or copy their data (Ajustes → Tus datos) and then uninstall the old one. The old
  APKs read live updates from `android/latest.json`, which is no longer published, so they stay on their last
  version. The Firebase project needs an Android app for the new package in `GOOGLE_SERVICES_JSON`.
- Not yet verified on a real phone: haptics, notification timing on Android 14+ (exact alarms
  are off by default, so reminders may arrive a few minutes late), icon shortcuts, and the
  release-signing path in CI.
- Ideas next: an Android home-screen widget (today's plan / streak) needs a native plugin; also
  a Play closed test track with a signed AAB (the workflow already uploads `estudiapp-aab`).
