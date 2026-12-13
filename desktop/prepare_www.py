#!/usr/bin/env python3
"""Copy dist/web into desktop/www for the Windows app (run scripts/build.py first).

Inside the desktop app all files are bundled in the .exe and served by Tauri, so the PWA parts
(service worker, web manifest, "Instalar la app" card) are left out and the desktop layer
(platform/desktop.js) is added. See docs/DESKTOP.md.
"""
import shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB, WWW = ROOT / "dist" / "web", Path(__file__).resolve().parent / "www"

if not (WEB / "index.html").exists():
    sys.exit("prepare_www: run python3 scripts/build.py first")
if WWW.exists():
    shutil.rmtree(WWW)
shutil.copytree(WEB, WWW, ignore=shutil.ignore_patterns("sw.js", "pwa.js", "manifest.webmanifest"))
html = (WWW / "index.html").read_text(encoding="utf-8")
for tag in ('<script src="pwa.js"></script>\n', '<link rel="manifest" href="manifest.webmanifest">\n'):
    if tag not in html:
        sys.exit(f"prepare_www: expected tag not found: {tag.strip()}")
    html = html.replace(tag, "")
shutil.copy(ROOT / "platform" / "desktop.js", WWW / "desktop.js")
marker = '<script src="main.js"></script>'
if marker not in html:
    sys.exit("prepare_www: main.js script tag not found")
html = html.replace(marker, '<script src="desktop.js"></script>\n' + marker, 1)
(WWW / "index.html").write_text(html, encoding="utf-8")
print(f"desktop/www  {sum(1 for p in WWW.rglob('*') if p.is_file())} files")
