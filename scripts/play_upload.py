#!/usr/bin/env python3
"""Upload an Android App Bundle to a Google Play testing track as a new release.

Used by .github/workflows/android.yml when a tag play-* is pushed. Needs a Google Cloud service account with access to
the app in Play Console (Users and permissions → invite its e-mail → "Release to testing tracks"), its JSON key in the
PLAY_SERVICE_ACCOUNT_JSON repository secret, and the Google Play Android Developer API enabled. See docs/ANDROID.md.

  python3 scripts/play_upload.py --json key.json --package es.estudiapp.app --aab estudiapp.aab --track alpha
"""
import argparse
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", required=True, help="service account key file")
    ap.add_argument("--package", required=True)
    ap.add_argument("--aab", required=True)
    ap.add_argument("--track", default="alpha", help="alpha = closed testing, internal, beta = open testing")
    ap.add_argument("--name", default=None, help="release name shown in Play Console")
    ap.add_argument("--notes", default="", help="release notes (es-ES), up to 500 characters")
    a = ap.parse_args()

    creds = service_account.Credentials.from_service_account_file(a.json, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    api = build("androidpublisher", "v3", credentials=creds, cache_discovery=False)
    edits = api.edits()
    edit = edits.insert(packageName=a.package, body={}).execute()["id"]
    media = MediaFileUpload(a.aab, mimetype="application/octet-stream", resumable=True)
    vc = edits.bundles().upload(packageName=a.package, editId=edit, media_body=media).execute()["versionCode"]
    release = {"versionCodes": [str(vc)], "status": "completed"}
    if a.name:
        release["name"] = a.name
    if a.notes.strip():
        release["releaseNotes"] = [{"language": "es-ES", "text": a.notes.strip()[:500]}]
    edits.tracks().update(packageName=a.package, editId=edit, track=a.track, body={"track": a.track, "releases": [release]}).execute()
    edits.commit(packageName=a.package, editId=edit).execute()
    print(f"Uploaded versionCode {vc} to track '{a.track}' of {a.package}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the API's message says what is missing (permissions, API not enabled, version code used)
        print(f"Play upload failed: {e}", file=sys.stderr)
        sys.exit(1)
