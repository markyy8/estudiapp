# Architecture

Plain HTML + CSS + JavaScript with no build step, no framework and no dependencies. The only
external resource is the Google Fonts stylesheet (Inter, JetBrains Mono); if it fails, system
fonts take over.

## Load order and modules

`app/index.html` holds the base CSS (design tokens, glass panels, layout, components) inline,
then links the extra stylesheets and loads scripts **in this order**. Every script runs in the
global scope; later files rely on globals from earlier ones.

| # | File | Responsibility |
|---|---|---|
| 1 | `core.js` | Subject registry (`SUBJ_META`, `SIDS`, `DEADLINES`, filled at boot from `data/workspace.json` and imported banks), imported-bank storage and validation (`BANKS`, `normBank`, `cleanHTML`), global state `S`, DOM helper `h()`, date helpers, persistence (localStorage + cloud), XP/levels/streaks, test & flashcard recording, **knowledge score** (`K`, `kNow`, `kUpdate`), mastery, recommendations, daily quests, achievements, Claude helpers (`askJSON`, `claudeErr`) |
| 2 | `ui.js` | Icons (`IC`), rings, toasts, confetti, level-up; shell (sidebar `renderSide`, top bar `renderTop`, mobile bar); router `render()` / `go()`; pages: Inicio, Asignaturas, Más, Estadísticas (heatmap), Logros, Biblioteca, Ajustes |
| 3 | `practice.js` | Subject page with tabs Temas · Test · Flashcards · Escritas · Ejercicios · Simulacro; test runner; written-answer grading; code exercise workspace with a tiny syntax highlighter; mock exams; global Repaso page |
| 3b | `temas.js` | Open topic in the Temas tab (`temaBody`): summary + progress bars, key formulas, key ideas and exam traps in grids, AI visual explanation (graphs, diagrams, worked example) drawn from data with SVG/HTML |
| 4 | `extra.js` | Study plan (`planDays`, `renderPlan`, "Plan de hoy" card), Cuaderno de errores, question flagging/reports, cheat sheet ("Chuleta"), links from content to Biblioteca sources |
| 5 | `focus.js` | Foco page: configurable Pomodoro presets, floating mini timer dock, ambient sounds synthesised with Web Audio (no audio files) |
| 6 | `motion.js` | Animation layer. Wraps `render()` / `renderTop()` to animate what changed (enter staggers, count-ups, sliding tab indicators, bursts). Motion toggle in Ajustes |
| 7 | `league.js` | Clasificación: publishes a numbers-only summary card per user to a shared DB collection and renders leaderboards. Grupos (`#grupos`): groups with invite codes, chat, group leaderboards, member stats and shared subjects (Supabase only), through a groups backend (`window.__HUB_GROUPS__` from `platform/supabase.js`, or artifact DB documents inside Claude) |
| 8 | `select.js` | Replaces every native `<select>` and date `<input>` with a styled dropdown / date picker via a MutationObserver. The real element stays in the DOM (hidden) and receives value + `change`/`input` events |
| 8b | `create.js` | "Nueva asignatura" (`#nueva`): exam setup + upload notes, text extraction in the browser (pdf.js / JSZip from `vendor/`, CDN fallback), AI topic proposal, per-topic generation, saved through `importBank()` |
| 8b2 | `notes.js` | Apuntes (`#apuntes`, `#apuntes/<id>`): handwritten notebooks stored on the device in IndexedDB (`estudiapp-notes`, store `nb`). Library grouped by subject, new notebook (paper: blank/lines/grid/dots; colour: white/cream/dark), full-screen editor on `<body>` (outside `#view`, so `render()` never wipes it) with ballpoint and fountain pen (pressure), highlighter, eraser (whole stroke or precise), custom colours, undo/redo, pages. Strokes are vectors in page units (1000 × 1414). Only on-screen pages get a canvas. Backup export/import as `.json` (PDFs included as base64). PDF notebooks (`kind:"pdf"`): the original file in store `blob`, one notebook page per PDF page (`pdf`: page number, `h`: page height in units, `pt`: its text), drawn under the ink with pdf.js (worker from `vendor/`). Text boxes (`pages[i].x`), zoom (pinch, Ctrl+wheel, buttons; canvases capped at 2000 px wide), export as PDF (JPEG per page in a minimal hand-written PDF). Marker "Importante" (stroke `k:"imp"`), "Lo importante" view (`#apuntes/importante`) and question generation from notes (`genFromNotes`: text of the PDF / text boxes inside each marked zone, photos of handwriting sent as images; questions go to `S.gen` with `src: "Tus apuntes · …"`). `#apuntes/<id>/<page>` opens a notebook at a page. Study panel (`openSplit` / `closeSplit`, opt-in): the normal app (`#shell` without sidebar or top bar) beside the notebook, or above it in portrait; panel navigation replaces the history entry, `hub-nb-split` keeps side, size and last page. Lasso copy/cut/paste across notebooks (`INKCLIP`) |
| 8c | `glassnav.js` | Liquid glass. Mobile: bottom bar with draggable lens selector, SVG-displacement refraction (Chromium), directional page entry, swipe anywhere to change tab. Desktop: glass sidebar and top bar with edge refraction, the sidebar indicator becomes a glass lens that glides smoothly in step with the page transition, pages enter from above or below, Alt+↑/↓ changes page |
| 9 | `main.js` | Boot: fetches `data/workspace.json`, then each subject file and the imported banks, restores state, renders, then connects to the runtime (`window.claude`) |

CSS files: `focus.css`, `motion.css`, `league.css`, `select.css`, `glassnav.css`, `notes.css`, `temas.css`, each paired with its JS module.

### Extension pattern
Modules after `practice.js` are wrapped in `{ ... }` blocks and extend the app by:
- **wrapping globals**, e.g. `league.js` does `const basePersist = persist; persist = function(){...}`
  and `motion.js` wraps `render`/`renderTop`;
- **adding icons** with `Object.assign(IC, {...})`;
- **adding routes** by wrapping `render()` and handling their own `location.hash`.

This keeps features separable: a module can be removed by deleting its `<script>`/`<link>`.

## Builds outside Claude (`platform/`)
`app/` stays byte-identical to the Claude artifact so the two can be synced by copying files.
Anything only needed elsewhere lives in `platform/` and is injected by `scripts/build.py`
right before `main.js`:
- `ai.js`: if `window.claude` is missing, defines a minimal one whose `use("sample")` uses the AI the user connected
  (OpenRouter, Gemini or Anthropic, `localStorage["hub-byok"]`) or else Estudiapp's server AI (Supabase function `ai`).
  Adds the "Inteligencia artificial" card in Ajustes and friendlier `claudeErr` messages. See `docs/AI.md`.
- `moderation.js` (after `supabase.js`): reporting content and blocking people (`window.__HUB_MOD__`), the owner's
  Reportes card and the Personas bloqueadas card in Ajustes. See `docs/MODERATION.md`.
- `shared.js` (before `main.js`): subjects shared with your groups (`public.shared_subjects`): publishes what you create
  with AI in `#nueva` and lists your classmates' ones in Asignaturas / Nueva asignatura / empty Inicio.
- `ambient.js` + `sounds/*.m4a`: real recordings for the Foco ambient sounds. `ambient.js` sets
  `window.__HUB_SOUNDS__` (file base and, per sound, `loop`/`xf` seconds). Each file is `loop + xf` s
  long; `focus.js` decodes it and chains copies every `loop` s with an equal-power crossfade of `xf` s,
  so codec padding never causes a gap. Without it (Claude artifact, single-file build) or if a file
  fails to load, Foco falls back to the synthesised sounds. Files are loudness-matched to -23 LUFS,
  AAC 96 kb/s stereo or 64 kb/s mono, ~4 MB in total.
- `demo.js` (after `shared.js`) + `demo/es.json`, `demo/en.json`: the sample subject "Cómo usar Estudiapp (ejemplo)",
  added once on a new device as an imported bank (id `demo`) with a notice to open or remove it. See `docs/PROGRESS.md`.
- `subjsync.js` (after `demo.js`): copies imported/AI-created subjects (the IndexedDB banks) to `public.user_subjects` for
  accounts with an email or Google, so they appear on every device. Wraps `BANKS.put/del`, `importBank` and `loadCloud`;
  newest change wins; removing leaves a `deleted` mark. State in `localStorage["hub-subj-sync"]`. See `docs/PROGRESS.md`.
- `pwa.js`: registers `sw.js` on http(s) and adds an "Instalar la app" card to Ajustes.
- `sw.js`: precaches every built file except `sounds/` (those are cached the first time they play) (list and version hash filled in at build time),
  cache-first (the cache is per build, so it is never stale; nothing is re-requested on each open). Precaching
  bypasses the HTTP cache. Sounds and Google Fonts go to a separate `media-v1` cache that survives new builds.
  The AI API always goes to the network. `index.html` preloads `data/*.json` (added by `build.py`).

## Routing
Hash-based. `#inicio`, `#plan`, `#repaso`, `#errores`, `#stats`, `#logros`, `#biblioteca`,
`#ajustes`, `#foco`, `#clasificacion`, `#grupos`, `#asignaturas`, `#mas`, `#apuntes`, `#apuntes/<id>`, a subject id (`#bd`, `#edya`,
`#p3`, `#sys`, `#so`) and `#chuleta-<sid>`. The active tab per page is kept in `view.tab`.
`render()` rebuilds `#view` from scratch on every change (cheap at this size); per-session UI
state lives in `sess` (practice.js) so rebuilding doesn't lose it.

## State (`S`)
Defined by `blank()` in `core.js`. Version field `v: 1`.

```
xp, days{ "YYYY-MM-DD": {xp, q, ok, min, subj[]} }, bestStreak, totalAnswered, totalCorrect,
bestCombo, flashReviews, focusSessions, gens,
tests{ key: {a, c, last, lastOk, st, k, kt, guess} }   // key = "<sid>:<index or gen id>"
flash{ key: {box, due, last} }                         // Leitner boxes, BOX_DAYS = [0,1,2,4,8,16,32]
written{ key: {text, best, ...} }
ex{ "<sid>:<exercise id>": {draft, solved, best, saw, ...} }
sims[ {sid, at, nota, pass, fallo} ]
ach{ id: timestamp }, quests{date, weak, list[]}, gen{ "<sid>:g<tema>": [generated questions] },
flags{ key: {reason, note, rev} }, plan{ days{}, off{} },
settings{ goal, strict, exams{sid: date}, hours, deadlines{id: date}, doneDl{id: true}, nick, emoji }
```

Other localStorage keys: `hub-focus` (running focus session for XP), `hub-pomo` (Foco presets,
sound mix, dock position), `hub-motion` (`"off"` disables animations), `hub-nb-*` (Apuntes: tool choice,
last paper/colour/subject, pen seen, last backup time).

Apuntes notebooks are **not** in `S` and never go to the cloud: they live in IndexedDB `estudiapp-notes`
(`nb` store, one record per notebook `{id, v, kind, title, sid, paper, bg, created, updated, pages:[{s:[stroke]}]}`,
stroke `{k:"pen"|"nib"|"hl"|"imp", c: colour index 0–3 or "#rrggbb", w, p:[x, y, pressure, …]}`; pages may also have `h`, `pdf`, `pt` and Stored in the `nb` record as `pj` (one JSON string per page; older records have `pages`).
text boxes `x:[{x, y, w, v, c, z}]`; store `blob` keeps the original PDF under the notebook id).
Colours are palette indexes so changing the paper colour keeps ink readable.

### Persistence
`persist(parts)` stamps `updatedAt`, writes the whole `S` to `localStorage["hub-semestre-v1"]`,
marks parts dirty and debounces `flushCloud()` (2.5 s). In the cloud, state is split into
`data/users/<uid>/core` plus one doc per subject `s_<sid>` holding that subject's
`tests/flash/written/ex/gen`, so no single doc grows too big. On boot `loadCloud()` **merges** the local
and cloud copies with `mergeState()` and uploads the result; `flushCloud()` reads the docs it is about to
write and merges them first, and uploads nothing until that first merge has happened (`CAP.synced`).
Progress never goes down in a merge: XP is the largest of both totals and the sum of the merged days,
counters take the maximum, days/tests/flash/achievements/simulacros are unions. Settings and other
non-progress fields follow the copy with the newer `updatedAt`. Resetting or importing progress stamps
`S.epoch`; between different epochs the newer one wins whole, so a reset is not undone by other devices.

## Learning model

**Knowledge score per test question** (`core.js`, "conocimiento real"):
- Each correct answer adds 1, 2, 4, 8… points (doubling with consecutive correct answers,
  capped at +8 per answer).
- If the question is repeated less than 4 h after the previous correct answer, the gain is ×¼
  (short-term memory doesn't count fully).
- The score decays 10 %/day, capped at 10.
- A wrong answer, or the "acerté, pero no lo sabía" button (`markGuess`), resets it to 0.
- A question counts as **known** at ≥ 5. Questions that were answered correctly but are below 5
  and at least 4 h old come back in Repaso ("retest").

**Mastery** (`temaMastery`) blends test knowledge, flashcard boxes, exercise marks (25 %) and
written-answer marks (15 %) per topic, and the subject mastery averages topics weighted by `peso`.

**Recommendations / plan.** `recommendations()` picks the topics with the most value
(low mastery × topic weight × exam proximity). `planDays()` lays out hour blocks from today to
the last exam: it distributes `settings.hours` per day across subjects by remaining need
divided by days left^0.8 (boosted the last 2 days, a mock exam the day before), chooses an
activity by mastery (<35 % read + test, <65 % exercises/test, else flashcards), halves the load
on exam days and respects days marked off and deadlines.

**Mock exams** (`newSim`/`finishSim`): 15 test questions spread by topic weight, plus one written
question and `nEx` exercises, weighted per subject with per-part minimums from `SUBJ_META`
(the real exam rules from each course guide, e.g. SyS 35 % test / 65 % problems with a 3.5
minimum in each).

**XP**: test answers (6 + 3·difficulty, combo multiplier up to ×2), flashcards, exercises by
level (`XP_EX`), mock exams, quests (+60), achievements (+100), focus minutes (2.6 XP/min).
Levels by `xpForLevel`; titles in `TITLES`.

## Areas in flux (as of 27 Nov 2026)
Other work was happening in parallel when this snapshot was taken:
- **Review/feature work** (scoring, plan, content fixes): `core.js`, `practice.js`, `extra.js`.
- **UI/animations/Foco**: `motion.*`, `select.*`, `focus.*`, base CSS in `index.html`. Pending:
  a mouse-parallax background (not yet in this export) and its corner-edge fix; real recorded ambient sounds to
  replace the synthesised ones.
- **Leaderboard/groups**: `league.*`. Proposed: groups with invite codes and chat.

When you pick this up, diff against the latest export before building on those files.
