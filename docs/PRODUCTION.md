# Running production from this repo

How the hosted Estudiapp (estudiapp.dev, the Play app and the Windows app) is built and deployed from this
public repository. User data, groups and accounts live in Supabase, not in the repo, so moving the builds
here changes nothing for users.

## What deploys from where

| Piece | How it deploys | Repo secrets it needs |
|---|---|---|
| Website (estudiapp.dev) | Cloudflare Pages, connected to this repo, builds `main` | none (set in Cloudflare) |
| Invite links `/i/CODE` | `functions/` folder, picked up by Cloudflare Pages | none |
| Android (Play + APK) | `.github/workflows/android.yml` | `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_SERVICES_JSON`, `PLAY_SERVICE_ACCOUNT_JSON`, `SUPABASE_SECRET_KEY` |
| Android live updates | `scripts/publish_update.py android` in the same workflow (Supabase Storage) | `SUPABASE_SECRET_KEY` |
| Windows app + auto-update | `.github/workflows/desktop.yml` (updater reads Supabase Storage) | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `TAURI_SIGNING_PUBLIC_KEY`, `SUPABASE_SECRET_KEY` |
| Edge functions (`ai`, `send-push`) | by hand: `supabase functions deploy <name>` | none |
| Database migrations | by hand: `supabase db push` | none |

Without the secrets every workflow still runs: builds come out unsigned and nothing is published.

## Build numbers

Builds used to come from an older repository (last Android build 312, last Windows build 111). Play only
accepts a higher `versionCode` and the Windows updater only installs a higher version, so both workflows
number builds as `1000 + run_number`. Never lower that offset.

## Keeping secrets safe in a public repo

- Pull requests from forks never receive secrets and get a read-only token. Don't add workflows triggered
  by `pull_request_target` or `workflow_run` that check out PR code.
- Settings → Actions → General → "Require approval for all outside collaborators" for fork PR workflows.
- Settings → Branches: protect `main` (pull request required, status checks Tests and Translations required,
  no force pushes). Signed builds and publishing only run on pushes to `main`, tags and releases.
- Only give write access to people you trust with the signing keys: anyone who can push a branch here can
  run a workflow with the secrets.

## Database backups

The nightly backup stays in the private repository: artifacts of a public repository can be downloaded
by anyone, and the dump holds user data even if it is encrypted.
