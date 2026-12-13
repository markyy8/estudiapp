# Updates and push notifications

How a change merged to `main` reaches people who already have the app, and how to send a
notification to every phone.

## How each version updates

| Where | How it updates | What you do |
|---|---|---|
| Website / installed web app (PWA, iPhone) | The service worker (`platform/sw.js`) fetches the new files in the background. The next time the app opens it runs the new version. | Nothing |
| Windows app | On open it checks for a newer build, downloads it in the background and shows "Versión nueva lista · Reiniciar ahora". If you don't click, it installs when you close the app. | Nothing |
| Android app from Google Play (the AAB) | Only through Play: no live updates and no APK link (`prepare_www.py --play`). Upload a new AAB with a higher versionCode. | Upload the AAB in Play Console |
| Android app: web changes (`app/`, `platform/`, data) | Direct-download APK only. Live update: on open it downloads the new web layer in the background and uses it the next time the app opens (or right away with "Actualizar ahora"). No reinstall. | Nothing |
| Android app: native changes (Capacitor plugins, `mobile/`, Firebase) | Needs the new APK. Older APKs stop taking live updates until it's installed. Once the app is on Google Play, Play installs it on its own. | Install `estudiapp.apk` from **android-latest** |

The two native wrappers (Windows and Android) don't update by themselves until you install, once,
a build that includes the updater (the first one after this change). From then on they keep themselves
up to date.

### Where the updates are served from

The repo is private, so the apps can't download from GitHub Releases without a token. The build
workflows publish every update to a **public Supabase Storage bucket**, `app-updates` (same Supabase
project as sync and the leaderboard), with `scripts/publish_update.py`:

| File | Written by | Read by |
|---|---|---|
| `desktop/latest.json` + `desktop/estudiapp-setup-<version>.exe` | `desktop.yml` | the Windows app (`tauri-plugin-updater`, `desktop/src-tauri/src/main.rs`) |
| `android-estudiapp/latest.json` + `android-estudiapp/www-<build>.zip` | `android.yml` | the APK (`@capgo/capacitor-updater`, `platform/native.js`) |

Only the newest four files of each kind are kept. The bucket is created on the first publish.
Anyone with the link can download these files, like the APK and the installer themselves; that includes the
course pack bundled in the app.

Safety:
- Windows installers are signed with the updater key (`TAURI_SIGNING_PRIVATE_KEY`); the app refuses any
  file whose signature doesn't match the public key built into the app (the `TAURI_SIGNING_PUBLIC_KEY` secret).
- Android bundles carry a SHA-256 checksum. If a new web layer fails to start (the app state doesn't load
  within 10 s), the plugin goes back to the previous one on its own.
- An Android live update only goes to APKs with the same native side: `android.yml` hashes the files that
  shape the native app (`mobile/package*.json`, `capacitor.config.json`, `patch_android.py`, Firebase on or off).
  When that hash changes, `minBuild` in `android-estudiapp/latest.json` moves to the new build.
- The capgo plugin's usage stats are turned off (`statsUrl: ""`); it talks only to Supabase.

## Push notifications (Android)

The APK uses Firebase Cloud Messaging (`@capacitor/push-notifications`). It's built in only when the
`GOOGLE_SERVICES_JSON` secret exists, so builds without Firebase keep working. People can turn the
notifications off in Ajustes → App del móvil → "Novedades de Estudiapp". If the app is open when one
arrives, it shows as a message inside the app.

### Sending one to everyone
1. [console.firebase.google.com](https://console.firebase.google.com) → your project → **Messaging**
   (under Run / DevOps & Engagement) → **New campaign → Notifications**.
2. Write the title and text (an image URL is optional).
3. Target: **App** → `es.estudiapp.app`. Scheduling: **Now**. **Review → Publish**.
4. Optional: under **Additional options → Custom data**, add the key `page` with a page of the app
   (`plan`, `repaso`, `errores`, `ajustes`, a subject id…). Tapping the notification opens that page.

It reaches every phone that has opened a push-enabled build at least once and allowed notifications.
Desktop and the website don't get push notifications (yet).

## One-time setup (owner)

Add these in GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**.
Until they're set, the builds still work; they just skip publishing updates or leave out push.

| Secret | Value | Used for |
|---|---|---|
| `SUPABASE_SECRET_KEY` | Supabase dashboard → Project Settings → **API Keys** → a **secret** key (`sb_secret_…`), or the legacy `service_role` key. Never the publishable key. | Publishing updates (both apps) |
| `TAURI_SIGNING_PRIVATE_KEY` | The updater private key (the whole text of the `.key` file) | Signing Windows updates |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password | Signing Windows updates |
| `TAURI_SIGNING_PUBLIC_KEY` | The whole text of the `.key.pub` file | Checking Windows updates |
| `GOOGLE_SERVICES_JSON` | The whole text of `google-services.json` from Firebase (see below) | Push notifications |

### Updater key (for Windows updates)
On your PC, with [Node.js](https://nodejs.org) installed, open a terminal and run:
```
npx @tauri-apps/cli signer generate -w estudiapp.key
```
It asks for a password (pick one and keep it). It writes `estudiapp.key` (private) and `estudiapp.key.pub`
(public). Open each in Notepad and paste the whole text into `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PUBLIC_KEY`, and the password into `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Keep the key and password backed up somewhere safe (a password manager), and never commit them. If they're lost,
installed Windows apps can't check new versions anymore and everyone has to reinstall by hand once with a new key.

### Firebase project (for push)
1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project** (Google Analytics is optional).
2. **Add app → Android**. Package name: `es.estudiapp.app` (must match `mobile/capacitor.config.json`).
   Nickname "Estudiapp". Skip the SHA-1 and the SDK steps.
3. Download `google-services.json`, open it in a text editor and paste all of it into the
   `GOOGLE_SERVICES_JSON` secret.
4. Merge or re-run **Actions → Android APK** and install the new APK once (it's a native change).

If the appId changes before the Play Store launch, register the new package name in Firebase and update the secret.

## Checking it works
- Actions → the run on `main` → the **Publish auto-update** / **Publish live update** step prints what it uploaded.
- `https://mklpuylhzbnfzervpnej.supabase.co/storage/v1/object/public/app-updates/desktop/latest.json`
  and `…/android-estudiapp/latest.json` show the newest version.
- Manifests are cached for up to a minute, so an app opened right after the build may get it on the next open.
