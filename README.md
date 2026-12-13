# Estudiapp

A free, open source study app built around **your** exam. Upload your course notes (PDF, slides or Word)
and Estudiapp turns them into topics, test questions, flashcards, written questions and coding or maths
exercises with AI grading. It also gives you spaced review, mock exams in your real exam format, and a
daily study plan that counts down to the exam date. There's a Pomodoro focus mode, handwritten notebooks
you can write on, study groups with chat, plus XP, streaks and a leaderboard to study with your classmates.

Use it at **[estudiapp.dev](https://estudiapp.dev)**, on Android (Google Play) or on Windows. The goal is
simple: make Estudiapp the app every student opens to study. Contributions are very welcome, see
[`CONTRIBUTING.md`](CONTRIBUTING.md).

The UI is in Spanish (Spain) and English. Code comments are mostly in Spanish.

## How it's built

Plain HTML, CSS and JavaScript: no framework, no bundler, no npm for the app itself. The same code runs as
a website, an installable app (PWA), an Android app (Capacitor), a Windows app (Tauri) and a single HTML
file you can open from disk. Accounts, sync, groups and the server-side AI run on
[Supabase](https://supabase.com) (Postgres with row-level security, plus edge functions).

```
app/                 the app: index.html + plain JS/CSS, loaded in a fixed order
  data/workspace.json  optional course pack (empty by default: users create their own subjects)
  vendor/            pdf.js and JSZip, loaded only when a user uploads notes
platform/            platform layer added by the build: accounts, sync, AI, i18n, PWA, legal pages, icons
scripts/build.py     builds dist/web (site), dist/estudiapp.html (single file) and the zip
mobile/              Android app (Capacitor)
desktop/             Windows app (Tauri)
supabase/            database migrations and edge functions (AI, push notifications)
functions/           Cloudflare Pages functions (invite links)
tests/               Node + Playwright tests, SQL tests
docs/                architecture and how-to notes, start here
```

## Run it locally

You need Python 3 and a browser.

```
python3 scripts/build.py
cd dist/web && python3 -m http.server
```

Then open <http://localhost:8000>. Or just double-click `dist/estudiapp.html`.

Everything that doesn't need a server works out of the box: tests, flashcards, review, plan, mock exams,
Foco, stats and notebooks. Progress is saved in the browser. AI features (grading written answers,
creating a subject from your notes, generating questions) work with your own API key from OpenRouter,
Gemini or Anthropic, set in **Ajustes**. Sync, groups and the leaderboard need a Supabase project, see
[`docs/ACCOUNTS.md`](docs/ACCOUNTS.md) and [`docs/AI.md`](docs/AI.md).

### Tests

```
node scripts/check_i18n.js
node --test --test-concurrency=1 tests/*.test.js
```

The browser tests need Playwright (`npm install playwright` anywhere on your machine). CI also runs the
SQL tests (`tests/sql/run.sh`) and `deno check` on the edge functions.

## Docs

Read in this order: [`AGENTS.md`](AGENTS.md) (ground rules) → [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
→ [`docs/DATA_FORMAT.md`](docs/DATA_FORMAT.md) → [`docs/RUNTIME.md`](docs/RUNTIME.md) →
[`docs/ROADMAP.md`](docs/ROADMAP.md).

Hosting your own copy: [`docs/HOSTING.md`](docs/HOSTING.md). Android: [`docs/ANDROID.md`](docs/ANDROID.md).
Windows: [`docs/DESKTOP.md`](docs/DESKTOP.md).

## Course packs

Estudiapp ships no course content: each user adds their own subjects from notes, a `.json` bank or a
classmate's group. A deployment can also bundle a **course pack** (`app/data/workspace.json` plus subject
banks). A pack made from someone's course material is for that group's private use, so never commit
course material you don't have the rights to share.

## License

GNU Affero General Public License v3.0 or later, see [`LICENSE`](LICENSE). You can fork, change and
host Estudiapp, as long as your version stays open source under the same license and keeps the credit
in [`NOTICE`](NOTICE). Material that users upload stays private to them.
