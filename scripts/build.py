#!/usr/bin/env python3
"""Build the downloadable / hostable versions of Estudiapp.

  python3 scripts/build.py            full build, with the course pack in app/data
  python3 scripts/build.py --public   same, but without any course pack (empty workspace):
                                      use this for a site anyone can open

Reads app/ (kept identical to the Claude artifact) and platform/ (extras for running outside
Claude) and writes dist/:

  web/                       static site: app + PWA (manifest, service worker, icons) +
                             bring-your-own-key AI. Deploy this folder to any static host.
  estudiapp-web.zip   the web/ folder zipped.
  estudiapp.html      one self-contained file (CSS, JS and all data inlined, plus
                             bring-your-own-key AI). Double-click to open; works from file://.

Standard library only.
"""
import hashlib, json, re, shutil, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP, PLAT, DIST = ROOT / "app", ROOT / "platform", ROOT / "dist"
WEB = DIST / "web"

HEAD_EXTRA = (
    '<link rel="manifest" href="manifest.webmanifest">\n'
    '<meta name="theme-color" content="#eef1f7" media="(prefers-color-scheme: light)">\n'
    '<meta name="theme-color" content="#06080d" media="(prefers-color-scheme: dark)">\n'
    '<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">\n'
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n'
    '<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-title" content="Estudiapp">\n'
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
    '<meta name="format-detection" content="telephone=no">\n'
)
# public address of the web build: used for the link preview (Open Graph) of the site itself.
# Group invites (/i/CODE) get their own preview from functions/i/[code].js (Cloudflare Pages Functions).
SITE = (__import__("os").environ.get("ESTUDIAPP_SITE") or "https://estudiapp.dev").rstrip("/") + "/"
OG_TAGS = (
    '<meta name="description" content="Estudia para tu examen con tus propios apuntes: tests, plan hasta el examen, racha y grupos con clasificación y chat.">\n'
    '<meta property="og:type" content="website">\n'
    '<meta property="og:site_name" content="Estudiapp">\n'
    '<meta property="og:title" content="Estudiapp · estudia en grupo para tu examen">\n'
    '<meta property="og:description" content="Tests, plan hasta el examen, racha, clasificación y chat con tu grupo.">\n'
    f'<meta property="og:url" content="{SITE}">\n'
    f'<meta property="og:image" content="{SITE}og/invite.png">\n'
    '<meta property="og:image:width" content="1200">\n'
    '<meta property="og:image:height" content="630">\n'
    '<meta name="twitter:card" content="summary_large_image">\n'
)
VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1">'
# the web build serves the fonts itself (offline on first install, no request to Google from the user's browser)
GFONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
          '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
          '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">')
PUBLIC = "--public" in sys.argv[1:]


def build_version() -> str:
    """Short commit (or the date), shown in the anonymous error reports (platform/errors.js)."""
    import subprocess, time
    try:
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True, timeout=5).stdout.strip()
    except Exception:
        sha = ""
    return sha or time.strftime("%Y%m%d")


VERSION = build_version()
EMPTY_WORKSPACE = {"profile": {}, "subjects": [], "deadlines": []}


def strip_course_pack(data_dir: Path):
    """--public: drop every bundled bank and the library, keep an empty workspace."""
    for f in data_dir.glob("*.json"):
        f.unlink()
    (data_dir / "workspace.json").write_text(json.dumps(EMPTY_WORKSPACE) + "\n", encoding="utf-8")


def script_safe(text: str) -> str:
    # an inline <script> ends at the first "</script"; "<\/" is the same string in JS/JSON
    return text.replace("</", "<\\/")


def inject_before(html: str, script_name: str, tags: str) -> str:
    marker = f'<script src="{script_name}"></script>'
    if marker not in html:
        sys.exit(f"build: {script_name} script tag not found in app/index.html")
    return html.replace(marker, tags + marker)


def preload_tags(data_dir: Path) -> str:
    """main.js only asks for the subject files after the ~25 scripts have run and workspace.json has arrived;
    preloading them lets the browser download everything in parallel from the first byte of the page."""
    ws_file = data_dir / "workspace.json"
    if not ws_file.exists():
        return ""
    files = ["data/workspace.json"]
    for sub in json.loads(ws_file.read_text(encoding="utf-8")).get("subjects", []):
        if sub.get("file"):
            files.append(sub["file"])
    return "".join(f'<link rel="preload" href="{f}" as="fetch" crossorigin="anonymous">\n' for f in files if (WEB / f).exists())


def extract_logos(html: str) -> str:
    """app/index.html carries the in-app logos as base64 PNGs inside its CSS (the Claude artifact must be one file).
    On the web they were ~85 KB of the page that has to arrive before anything is drawn and that can't be compressed;
    here they become files that load on their own (and only the ones in use)."""
    import base64
    def put(m):
        name, data = m.group(1), m.group(2)
        out = WEB / "icons" / f"logo-{name}-{hashlib.sha256(data.encode()).hexdigest()[:8]}.png"
        out.write_bytes(base64.b64decode(data))
        return f'--logo-{name}:url("icons/{out.name}")'
    html, n = re.subn(r'--logo-([a-z-]+):url\("data:image/png;base64,([A-Za-z0-9+/=]+)"\)', put, html)
    if not n:
        sys.exit("build: no inline logos found in app/index.html (update build.py)")
    return html


def build_web() -> Path:
    if WEB.exists():
        shutil.rmtree(WEB)
    shutil.copytree(APP, WEB)
    for name in ("ai.js", "shared.js", "supabase.js", "moderation.js", "welcome.js", "demo.js", "subjsync.js", "ambient.js", "pwa.js", "push.js", "legal.js", "i18n.js", "manifest.webmanifest"):
        shutil.copy(PLAT / name, WEB / name)
    (WEB / "errors.js").write_text((PLAT / "errors.js").read_text(encoding="utf-8").replace("__ERR_VERSION__", VERSION), encoding="utf-8")
    # The in-app logos are embedded in index.html. Ship only the runtime icons.
    shutil.copytree(PLAT / "icons", WEB / "icons", ignore=shutil.ignore_patterns("logo*.svg"))
    shutil.copytree(PLAT / "fonts", WEB / "fonts")
    shutil.copytree(PLAT / "sounds", WEB / "sounds")
    shutil.copytree(PLAT / "og", WEB / "og")
    # sample subject for a first run (platform/demo.js): only fetched once, on a new device
    shutil.copytree(PLAT / "demo", WEB / "demo")
    # privacy policy, terms and account deletion: static pages at the site root (/privacidad, /terminos…)
    for page in (PLAT / "legal").iterdir():
        shutil.copy(page, WEB / page.name)
    if PUBLIC:
        strip_course_pack(WEB / "data")
    for file in [*(WEB / "data").glob("*.json"), *(WEB / "demo").glob("*.json")]:
        data = json.loads(file.read_text(encoding="utf-8"))
        file.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    html = (APP / "index.html").read_text(encoding="utf-8")
    if VIEWPORT not in html or GFONTS not in html:
        sys.exit("build: viewport or Google Fonts tags not found in app/index.html (update build.py)")
    html = html.replace(VIEWPORT, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">', 1)
    # preload the Inter latin file (one file serves every weight): the browser asks for it with the CSS instead of
    # after parsing fonts.css, so the fallback font is on screen for less time and text reflows less on a first visit
    inter = next((f for f in (PLAT / "fonts").glob("inter-latin-*.woff2") if re.fullmatch(r"inter-latin-[0-9a-f]+\.woff2", f.name)), None)
    if not inter:
        sys.exit("build: platform/fonts/inter-latin-*.woff2 not found (update build.py)")
    html = html.replace(GFONTS, f'<link rel="preload" href="fonts/{inter.name}" as="font" type="font/woff2" crossorigin>\n'
                        '<link rel="stylesheet" href="fonts/fonts.css">', 1)
    html = extract_logos(html)
    html = html.replace("</head>", preload_tags(WEB / "data") + "</head>", 1)
    html = html.replace("</head>", HEAD_EXTRA + OG_TAGS + "</head>", 1)
    html = inject_before(html, "core.js", '<script src="errors.js"></script>\n')
    html = inject_before(html, "league.js", '<script src="ai.js"></script>\n<script src="supabase.js"></script>\n<script src="moderation.js"></script>\n<script src="welcome.js"></script>\n<script src="ambient.js"></script>\n')
    html = inject_before(html, "main.js", '<script src="pwa.js"></script>\n<script src="push.js"></script>\n<script src="legal.js"></script>\n<script src="i18n.js"></script>\n<script src="shared.js"></script>\n<script src="demo.js"></script>\n<script src="subjsync.js"></script>\n')
    (WEB / "index.html").write_text(html, encoding="utf-8")

    files = sorted(p.relative_to(WEB).as_posix() for p in WEB.rglob("*") if p.is_file())
    digest = hashlib.sha256(b"".join((WEB / f).read_bytes() for f in files)).hexdigest()[:12]
    sw = (PLAT / "sw.js").read_text(encoding="utf-8")
    # sounds/ (~4 MB), vendor/ (~1.5 MB: pdf.js, JSZip), og/ and demo/ (only read on a first run) aren't precached:
    # cached on demand
    core = [f for f in files if not f.startswith(("sounds/", "vendor/", "og/", "demo/"))]
    sw = sw.replace("__BUILD__", digest).replace("__FILES__", json.dumps(["./"] + core))
    (WEB / "sw.js").write_text(sw, encoding="utf-8")
    return WEB


def build_single() -> Path:
    html = (APP / "index.html").read_text(encoding="utf-8")
    html = inject_before(html, "core.js", '<script src="../platform/errors.js"></script>\n')
    html = inject_before(html, "league.js", '<script src="../platform/ai.js"></script>\n<script src="../platform/supabase.js"></script>\n<script src="../platform/moderation.js"></script>\n<script src="../platform/welcome.js"></script>\n')
    html = inject_before(html, "main.js", '<script src="../platform/legal.js"></script>\n<script src="../platform/i18n.js"></script>\n<script src="../platform/shared.js"></script>\n<script src="../platform/demo.js"></script>\n<script src="../platform/subjsync.js"></script>\n')

    def css(m):
        href = m.group(1)
        if href.startswith("http"):
            return m.group(0)
        return "<style>\n" + (APP / href).read_text(encoding="utf-8") + "\n</style>"
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)

    data = {} if PUBLIC else {"data/" + f.name: json.loads(f.read_text(encoding="utf-8")) for f in sorted((APP / "data").glob("*.json"))}
    if PUBLIC:
        data["data/workspace.json"] = EMPTY_WORKSPACE
    for f in sorted((PLAT / "demo").glob("*.json")):
        data["demo/" + f.name] = json.loads(f.read_text(encoding="utf-8"))
    shim = (
        "window.__HUB_STANDALONE__=true;\n"
        "window.__HUB_DATA__=" + script_safe(json.dumps(data, ensure_ascii=False, separators=(",", ":"))) + ";\n"
        "(function(){var real=window.fetch&&window.fetch.bind(window);"
        "window.fetch=function(u,o){var k=String(u).replace(/^\\.\\//,'');"
        "if(Object.prototype.hasOwnProperty.call(window.__HUB_DATA__,k)){"
        "return Promise.resolve(new Response(JSON.stringify(window.__HUB_DATA__[k]),{headers:{'Content-Type':'application/json'}}));}"
        "return real?real(u,o):Promise.reject(new Error('fetch unavailable'));};})();"
    )
    icon = "data:image/png;base64," + __import__("base64").b64encode((PLAT / "icons" / "icon-192.png").read_bytes()).decode()
    html = html.replace("</head>", f'<link rel="icon" type="image/png" href="{icon}">\n</head>', 1)

    first = True
    def js(m):
        nonlocal first
        src = m.group(1)
        path = (APP / src).resolve()
        body = "<script>\n" + script_safe(path.read_text(encoding="utf-8").replace("__ERR_VERSION__", VERSION)) + "\n</script>"
        if first:
            first = False
            body = "<script>\n" + shim + "\n</script>\n" + body
        return body
    html = re.sub(r'<script src="([^"]+)"></script>', js, html)

    if re.search(r'(href|src)="(?!https?:|#|data:)[^"]+\.(css|js)"', html):
        sys.exit("build: a local css/js reference was not inlined")
    out = DIST / "estudiapp.html"
    out.write_text(html, encoding="utf-8")
    return out


def build_zip() -> Path:
    out = DIST / "estudiapp-web.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(WEB.rglob("*")):
            if f.is_file():
                z.write(f, Path("estudiapp") / f.relative_to(WEB))
    return out


if __name__ == "__main__":
    for f in (APP / "data").glob("*.json"):
        json.loads(f.read_text(encoding="utf-8"))  # fail fast on broken data
    DIST.mkdir(exist_ok=True)
    build_web()
    for p in (build_single(), build_zip()):
        print(f"{p.relative_to(ROOT)}  {p.stat().st_size / 1024:.0f} KB")
    print(f"dist/web/  {sum(1 for p in WEB.rglob('*') if p.is_file())} files" + ("  (public: no course pack)" if PUBLIC else ""))
