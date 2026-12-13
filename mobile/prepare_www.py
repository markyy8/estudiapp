#!/usr/bin/env python3
"""Copy dist/web into mobile/www for the Android app (run scripts/build.py and `npm ci` in mobile/ first).

Inside the APK all files are bundled and served by Capacitor, so the PWA parts
(service worker, web manifest, "Instalar la app" card) are left out. The same folder, zipped, is the
live update that installed APKs download (docs/UPDATES.md).
"""
import shutil, sys
from pathlib import Path

# --play: the Google Play variant (the AAB). Play delivers new versions, so the app neither downloads live
# updates nor ever links to an external APK (platform/native.js reads window.__HUB_STORE__).
PLAY = "--play" in sys.argv[1:]

ROOT = Path(__file__).resolve().parent.parent
WEB, WWW = ROOT / "dist" / "web", Path(__file__).resolve().parent / "www"

if not (WEB / "index.html").exists():
    sys.exit("prepare_www: run python3 scripts/build.py first")
if WWW.exists():
    shutil.rmtree(WWW)
shutil.copytree(WEB, WWW, ignore=shutil.ignore_patterns("sw.js", "pwa.js", "manifest.webmanifest", "og"))
html = (WWW / "index.html").read_text(encoding="utf-8")
for tag in ('<script src="pwa.js"></script>\n', '<link rel="manifest" href="manifest.webmanifest">\n'):
    if tag not in html:
        sys.exit(f"prepare_www: expected tag not found: {tag.strip()}")
    html = html.replace(tag, "")
# Android: draw under the status / gesture bars, bundle the fonts (works fully offline) and load
# Capacitor's JS bridge plus the native layer (platform/native.js)
html = html.replace('content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"', 1)
FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
         '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">')
if FONTS in html:
    html = html.replace(FONTS, '<link rel="stylesheet" href="fonts/fonts.css">', 1)
elif 'href="fonts/fonts.css"' not in html:  # the web build already bundles the fonts
    sys.exit("prepare_www: Google Fonts tags not found in index.html (update FONTS and platform/fonts)")
shutil.copytree(ROOT / "platform" / "fonts", WWW / "fonts", dirs_exist_ok=True)
CAPJS = Path(__file__).resolve().parent / "node_modules" / "@capacitor" / "core" / "dist" / "capacitor.js"
if not CAPJS.exists():
    sys.exit("prepare_www: run `npm ci` in mobile/ first (needs @capacitor/core/dist/capacitor.js)")
shutil.copy(CAPJS, WWW / "capacitor.js")
shutil.copy(ROOT / "platform" / "native.js", WWW / "native.js")
marker = '<script src="main.js"></script>'
if marker not in html:
    sys.exit("prepare_www: main.js script tag not found")
# push notifications only when the build has a Firebase config (mobile/google-services.json, from the
# GOOGLE_SERVICES_JSON secret): without it the native Firebase SDK isn't set up and registering would crash
fcm = '<script>window.__HUB_FCM__=true</script>\n' if (Path(__file__).resolve().parent / "google-services.json").exists() else ""
store = '<script>window.__HUB_STORE__="play"</script>\n' if PLAY else ""
html = html.replace(marker, '<script src="capacitor.js"></script>\n' + fcm + store + '<script src="native.js"></script>\n' + marker, 1)
(WWW / "index.html").write_text(html, encoding="utf-8")
print(f"mobile/www{' (Google Play)' if PLAY else ''}  {sum(1 for p in WWW.rglob('*') if p.is_file())} files")
