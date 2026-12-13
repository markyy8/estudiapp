#!/usr/bin/env python3
"""Publish an app update to Supabase Storage so installed apps pick it up on their own.

Used by .github/workflows/desktop.yml and android.yml after each build on main. See docs/UPDATES.md.
Files go to the public bucket "app-updates" (created on the first run):

  desktop/latest.json              Tauri updater manifest (the Windows app checks it on open)
  desktop/estudiapp-setup-<v>.exe  signed installer it points to
  android-estudiapp/latest.json    live update manifest (the APK es.estudiapp.app checks it on open)
  android-estudiapp/www-<build>.zip  the web layer of that APK build
  android/…                        frozen: the old es.hubdelsemestre.app APKs read it, nothing is published there anymore

  python3 scripts/publish_update.py desktop --version 1.0.42 --installer setup.exe --signature setup.exe.sig
  python3 scripts/publish_update.py android --build 42 --zip www.zip --native-hash <sha256>

Needs SUPABASE_SECRET_KEY (a secret / service_role key, never the publishable one). SUPABASE_URL
defaults to the project in platform/supabase.js. Standard library only.
"""
import argparse, datetime, hashlib, json, os, sys, urllib.error, urllib.request

URL = os.environ.get("SUPABASE_URL", "https://mklpuylhzbnfzervpnej.supabase.co").rstrip("/")
KEY = os.environ.get("SUPABASE_SECRET_KEY", "")
BUCKET = "app-updates"
# live updates of the Android app es.estudiapp.app (renamed from es.hubdelsemestre.app on 30 Nov 2026, whose APKs
# read android/latest.json: that folder is left as it was so they keep working on their last web layer)
ANDROID = "android-estudiapp"
KEEP = 3  # old installers / bundles kept next to the current one


def headers(extra=None):
    h = {"apikey": KEY}
    if not KEY.startswith("sb_"):  # legacy service_role JWT
        h["Authorization"] = "Bearer " + KEY
    h.update(extra or {})
    return h


def call(method, path, body=None, extra=None):
    data = json.dumps(body).encode() if isinstance(body, (dict, list)) else body
    hdr = headers(extra)
    if isinstance(body, (dict, list)):
        hdr["Content-Type"] = "application/json"
    req = urllib.request.Request(URL + path, data=data, method=method, headers=hdr)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw[:1] in (b"{", b"[") else raw)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def ensure_bucket():
    code, res = call("POST", "/storage/v1/bucket", {"id": BUCKET, "name": BUCKET, "public": True})
    if code >= 300 and "already exists" not in str(res).lower() and code != 409:
        sys.exit(f"publish_update: could not create bucket {BUCKET}: {code} {res}")


def upload(name, data, ctype, cache):
    code, res = call("POST", f"/storage/v1/object/{BUCKET}/{name}", data,
                     {"Content-Type": ctype, "x-upsert": "true", "cache-control": cache})
    if code >= 300:
        sys.exit(f"publish_update: upload of {name} failed: {code} {res}")
    print(f"publish_update: uploaded {name} ({len(data) // 1024} KB)")


def public_url(name):
    return f"{URL}/storage/v1/object/public/{BUCKET}/{name}"


def current_manifest(name):
    try:
        with urllib.request.urlopen(public_url(name) + "?t=" + str(datetime.datetime.now().timestamp()), timeout=30) as r:
            return json.loads(r.read())
    except Exception:
        return {}


def prune(folder, prefix, keep_names):
    """Delete old files in folder/ that start with prefix, keeping the newest KEEP plus keep_names."""
    code, res = call("POST", f"/storage/v1/object/list/{BUCKET}",
                     {"prefix": folder, "limit": 1000, "sortBy": {"column": "created_at", "order": "desc"}})
    if code >= 300 or not isinstance(res, list):
        return
    old = [f"{folder}/{o['name']}" for o in res if o.get("name", "").startswith(prefix)]
    old = [n for n in old if n not in keep_names][KEEP:]
    if old:
        call("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": old})
        print(f"publish_update: removed {len(old)} old file(s)")


def desktop(a):
    exe = open(a.installer, "rb").read()
    sig = open(a.signature, encoding="utf-8").read().strip()
    name = f"desktop/estudiapp-setup-{a.version}.exe"
    upload(name, exe, "application/octet-stream", "max-age=31536000")
    manifest = {
        "version": a.version,
        "notes": a.notes,
        "pub_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "platforms": {"windows-x86_64": {"signature": sig, "url": public_url(name)}},
    }
    upload("desktop/latest.json", json.dumps(manifest, indent=2).encode(), "application/json", "max-age=60")
    prune("desktop", "estudiapp-setup-", {name})


def android(a):
    data = open(a.zip, "rb").read()
    prev = current_manifest(ANDROID + "/latest.json")
    # a bundle only goes to APKs whose native side matches it: when the native part changes
    # (plugins, Android project, Firebase), older APKs stop taking live updates until reinstalled
    min_build = prev.get("minBuild", a.build) if prev.get("native") == a.native_hash else a.build
    name = f"{ANDROID}/www-{a.build}.zip"
    upload(name, data, "application/zip", "max-age=31536000")
    manifest = {
        "build": a.build,
        "version": f"1.0.{a.build}",
        "url": public_url(name),
        "checksum": hashlib.sha256(data).hexdigest(),
        "native": a.native_hash,
        "minBuild": min_build,
    }
    upload(ANDROID + "/latest.json", json.dumps(manifest, indent=2).encode(), "application/json", "max-age=60")
    prune(ANDROID, "www-", {name})
    print(f"publish_update: android build {a.build}, live update for APK builds >= {min_build}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("desktop")
    d.add_argument("--version", required=True)
    d.add_argument("--installer", required=True)
    d.add_argument("--signature", required=True)
    d.add_argument("--notes", default="")
    m = sub.add_parser("android")
    m.add_argument("--build", type=int, required=True)
    m.add_argument("--zip", required=True)
    m.add_argument("--native-hash", required=True)
    a = p.parse_args()
    if not KEY:
        print("publish_update: SUPABASE_SECRET_KEY is not set, skipping (see docs/UPDATES.md)")
        return
    ensure_bucket()
    desktop(a) if a.cmd == "desktop" else android(a)


if __name__ == "__main__":
    main()
