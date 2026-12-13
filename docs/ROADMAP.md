# Roadmap and open ideas

## Now (before the January 2027 finals)
- [ ] Pull in the mouse-parallax background from the UI thread once its corner-edge fix lands.
- [ ] Real ambient sound loops in Foco (CC0 recordings, crossfaded loop points, normalised loudness).
- [ ] **Groups + chat** (proposed, not started): "Grupo" tab, create a group and share an
      invite code, join by code, per-group leaderboards and stat cards, simple group chat with
      old messages pruned, membership in several groups. Fits the existing DB:
      `groups/<code>` (meta + members), `groups/<code>/msgs/<id>`, rules so only members read/write.
- [ ] Content QA from reported questions; keep appending, never reordering (keys are indices).

## Next: make it work anywhere
- [ ] Runtime adapter layer: a single `runtime.js` that provides `CAP.sample`, `db`, `user`
      either from `window.claude` or from a configured backend (see RUNTIME.md).
- [x] Bring-your-own-key AI grading outside Claude (now `platform/ai.js`: OpenRouter, Gemini, Anthropic).
- [x] Server AI (Gemini via Supabase function `ai`), subjects without AI, and subjects shared with groups (`docs/AI.md`).
- [x] PWA: installs on phones/desktops and works offline (`platform/`).
- [ ] Deploy `dist/web` to Cloudflare Pages behind Cloudflare Access (docs/HOSTING.md). GitHub Pages workflow ready for when the repo goes public.
- [ ] Optional: Tauri/Electron wrapper for native installers (`.exe`, `.dmg`), only if the PWA isn't enough.
- [ ] Optional: a tiny proxy (Cloudflare Worker) holding one shared API key, with per-user limits, so friends don't need their own key.
- [ ] Optional backend (Firebase or Supabase) for accounts, sync, leaderboard, groups, chat.
- [ ] Per-item sync / merge instead of last-write-wins on the whole state.
- [ ] Switch item keys from array index to stable ids (with a one-time migration) so content can
      be edited freely.

## Generic version ("upload your own materials")
Goal: anyone uploads their course materials and gets questions, tests and a study plan tailored to them.

- [x] Separate content from code: subjects, deadlines and profile strings come from `data/workspace.json`.
- [x] Import a subject bank (`.json`) with validation and HTML sanitising.
- [x] Create a subject from notes in the app (`create.js`): exam setup, PDF/PPTX/DOCX/text, AI topic
      proposal, per-topic generation citing its source.
- [x] `scripts/export_public.py` for a clean public copy.
- [x] Apuntes v1, part 1: handwritten notebooks on the device (pen, highlighter, eraser, pages, backup).
- [x] Apuntes part 2: import a PDF and write on it, text boxes, zoom, export as PDF.
- [x] Apuntes part 3: "important / exam" marker, a "Lo importante" list per subject, questions from notes.
- [ ] Apuntes later: cloud sync of notebooks, lasso select/move, shapes, search in handwriting.
- [ ] Test generation quality on real notes and tune `create.js` prompts and amounts.
- [ ] Review step: accept, edit or delete generated items before studying.
- [ ] Edit a subject later: exam date and weights are editable in Ajustes, topics and items are not yet.
- [ ] Sync and share subject banks through the backend (publish to a group, classmates copy in one tap).
- [ ] Shared AI proxy with per-user quotas, so users don't need their own key.
- [ ] OCR for scanned PDFs.
- [ ] i18n: extract UI strings into a dictionary if other languages are wanted.
- [ ] Licence for the code; privacy policy and terms.

## Platforms
- [x] Web app / PWA, including iPhone and iPad via "Añadir a pantalla de inicio" (see HOSTING.md).
- [x] Android app (Capacitor, `mobile/`).
- [ ] **iOS App Store build for the public launch**: Capacitor iOS target reusing `mobile/` and
      `platform/native.js`. Needs an Apple Developer account (99 USD/year) and a Mac or a macOS CI
      runner to build and sign.
- [ ] Web Push reminders for installed iPhone web apps (iOS 16.4+): VAPID keys + a push sender on the backend.

## Ideas parking lot
- Confidence rating per answer feeding the knowledge score.
- Exam-day mode: only Chuleta + mistake notebook.
- Export a subject's Chuleta as PDF.
- Calendar (.ics) export of the study plan.
- Notifications/reminders for streaks and due reviews (needs PWA).
