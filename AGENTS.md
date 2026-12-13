# Brief for AI coding assistants

You are continuing development of **Estudiapp**, a vanilla-JS single-page study app.
Read `docs/ARCHITECTURE.md` before changing code.

## Ground rules
- **No framework, no bundler, no npm.** Plain `<script>` files share globals and load in a fixed
  order (see ARCHITECTURE). Keep it that way unless the owner asks for a migration.
- **UI text is Spanish (Spain)**, informal "tú", short sentences. Match the existing voice and
  the exact course terminology from the material.
- **Never invent course content.** Every question needs a `src` pointing at the material (or
  "Complemento (estándar)"). See `content/SPEC.md`.
- **The app must keep working without `window.claude`.** Every runtime feature is optional;
  guard it the way `CAP.sample` / `CAP.db` are guarded. Test the standalone build
  (`python3 scripts/build.py`, open `dist/estudiapp.html` from disk) after changes.
- The app was renamed from "Hub del Semestre" to **Estudiapp**. Storage keys (`hub-semestre-v1`, `hub-*`) keep the
  old name on purpose: changing them would lose saved progress. The Android `appId` became `es.estudiapp.app` for the
  Play Store (30 Nov 2026; the old sideloaded `es.hubdelsemestre.app` is a separate app). It can never change again
  once on Play.
- **Don't break saved progress.** State lives in `localStorage["hub-semestre-v1"]` and in the
  cloud DB. Add fields with defaults in `blank()`; never rename or repurpose existing keys
  without a migration in `boot()` / `loadCloud()`.
- **Layering pattern:** later modules (focus, motion, league, select) extend earlier ones by
  wrapping globals (`render`, `renderTop`, `persist`) or adding to `IC`, not by editing them.
  Prefer that pattern for self-contained features.
- Use the `h(tag, attrs, ...kids)` helper from `core.js` to build DOM. Escape user and model text
  with `esc()`. Only content from `app/data` (trusted) goes into `html:`.
- Respect `prefers-reduced-motion` and the Ajustes motion toggle (`data-motion="off"`).
- **Every UI text needs its English translation in the same change.** The app is Spanish / English
  (`platform/i18n.js`, picked in Ajustes). Keep writing Spanish in `app/` and `platform/`, then add the English to
  `ES_EN` (fixed texts) or `TEMPLATES` (texts built with `${x}` or `"a" + x + "b"`, written with `{0}`, `{1}`…) in
  `platform/i18n.js`. User content (notebook titles, chat messages, group names) goes in an element with
  `data-no-i18n`. `node scripts/check_i18n.js` lists anything missing (`--list` prints it as JSON) and CI runs it on
  every pull request. Only put a text in `scripts/i18n-ignore.txt` when it must stay as is (AI prompts, CSS, names).

- **`app/` mirrors the Claude artifact.** Put code that only matters outside Claude in
  `platform/` (injected by `scripts/build.py`), not in `app/`.

## Quick checks before you finish
1. `python3 -c "import json,glob;[json.load(open(f)) for f in glob.glob('app/data/*.json')]"` and
   `node scripts/check_i18n.js` (must say every UI text is translated).
2. `python3 scripts/build.py`, then serve `dist/web` (`python3 -m http.server`) and open the single file and click through Inicio, one subject
   (Test, Flashcards, Ejercicios, Simulacro), Repaso, Plan, Foco and Ajustes with the console open.
3. `node --test --test-concurrency=1 tests/*.test.js` (CI also runs `tests/sql/run.sh` on Postgres and `deno check` on
   the edge functions). Add a test when you change progress merging, the build or the SQL functions.
4. Update `docs/PROGRESS.md` with what you changed.
