# Windows app

The `desktop/` folder wraps the web build in a native Windows app with [Tauri](https://tauri.app)
(v2). The app uses Windows' built-in WebView2 (the Edge engine, already on Windows 10 and 11), so
the installer is small (a few MB) and the liquid-glass refraction works like in Chrome. All app
files are bundled inside the `.exe`, so it works offline and needs no hosting. It's the same app
as `dist/web` (with the course pack) without the PWA parts, which `desktop/prepare_www.py` strips.

## Getting the app
`.github/workflows/desktop.yml` builds it on GitHub (no Rust or Visual Studio needed on your PC):

| Trigger | Where it ends up |
|---|---|
| Push to `main` that changes `app/`, `platform/`, `scripts/` or `desktop/`, or run the workflow by hand (Actions → Windows app → Run workflow) | Pre-release **desktop-latest** → `estudiapp-setup.exe` and `estudiapp-portable.exe` |
| Publish a release | Attached to that release |
| Pull request that touches `desktop/` | Run artifact `estudiapp-windows` |

Windows runners count double against GitHub's free Actions minutes, which is why the workflow
skips pushes that don't change the app. With the Rust cache a build takes a few minutes.

## Installing
1. Open the repo's **Releases** page (signed in to GitHub, since the repo is private) and download
   `estudiapp-setup.exe` from **desktop-latest**.
2. Open it. The app isn't code-signed, so SmartScreen may say "Windows protected your PC": click
   **More info → Run anyway**. It installs for your user only (no administrator prompt) and adds a
   Start menu entry.
3. Updates install themselves: when the app opens it downloads the newest build in the background and
   offers "Reiniciar ahora"; otherwise it installs when you close the app. Your progress stays. Builds from
   before the updater was added need the new installer once. See `docs/UPDATES.md`.

`estudiapp-portable.exe` is the same app without installing: put it anywhere and double-click.
It shares progress with the installed app.

## Where progress lives
Like the Android app, progress is in the app's own `localStorage` (WebView2 profile under
`%LOCALAPPDATA%\es.estudiapp.desktop`), separate from your browser. Use Ajustes → Tus datos to copy
progress between the website, the phone and the desktop app. Uninstalling may delete it, so export first.
Don't change the `identifier` in `tauri.conf.json`: a new identifier means a new, empty profile.

## What the desktop app adds
- Its own window (remembers size and position), Start menu entry and taskbar icon.
- Opening it again focuses the window that's already open instead of starting a second copy.
- Links to other websites open in your default browser.
- Auto-update (`tauri-plugin-updater`, signed installers served from Supabase Storage, see `docs/UPDATES.md`).
- Ctrl + / Ctrl − / Ctrl 0 zoom. Alt+↑ / Alt+↓ moves through the sidebar (this works on the website too).

## Building on your own PC (optional)
Needs [Rust](https://rustup.rs), Node 22 and Python 3, plus the "Desktop development with C++"
workload from Visual Studio Build Tools.
```
python scripts/build.py
cd desktop
npm ci
python prepare_www.py
npx tauri icon ../platform/icons/icon-512.png
npx tauri build          # installer in src-tauri/target/release/bundle/nsis/
```
`npx tauri dev` opens the app straight from `desktop/www` for quick checks.

## Not included (yet)
- Code signing (a certificate costs money; without it SmartScreen warns once per new version).
- Native notifications for focus / plan reminders.
