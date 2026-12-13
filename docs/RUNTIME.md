# Runtime dependencies (the Claude artifact runtime)

The app was built and is hosted as a **Claude artifact** (claude.ai). There it gets a
`window.claude` object with three capabilities, declared in the artifact's manifest:

```json
{ "db":     { "rules": [ { "path": "board", "read": "view", "write": "owner" },
                         { "path": "board/{self}", "write": "interact" } ] },
  "sample": {},
  "user":   {} }
```

Everything that uses them is optional: `main.js → connect()` and `league.js → connect()` return
early when `window.claude` is missing, and the UI hides or degrades the related features. All
access goes through `CAP` (`core.js`) or `L` (`league.js`), so a port only needs to provide
objects with the same shape.

## 1. `claude.use("sample")` → `CAP.sample` (LLM calls)

Used for:
| Where | Call | Purpose |
|---|---|---|
| `core.js askJSON()` | `CAP.sample.json(prompt, { modelTier })` → parsed JSON | Grading written answers and exercises (`{nota, resumen, bien[], falta[], errores[], consejo, mejorada}`), generating 5 new test questions per topic, reviewing flagged questions |
| `practice.js` test runner | `CAP.sample(prompt, { onText })` streaming | "Explícamelo mejor" explanation of a test question |
| `practice.js followUp()` | `CAP.sample(messages[], { cache:false, onText })` streaming | Follow-up chat after a grading |

Errors are objects with `code`: `not_granted`, `rate_limited`, anything else → generic message
(`claudeErr`).

**Outside Claude:** implemented by `platform/ai.js`: the user's own OpenRouter account, Gemini key or Anthropic
key (Ajustes → Inteligencia artificial), or else Estudiapp's own AI (Supabase Edge Function `ai`, Gemini, daily quota per
person). Without any, `CAP.sample` stays `null`: grading falls back to "compare with the model answer and pick a mark",
the explain, follow-up, generate and flag-review buttons are hidden, and `#nueva` builds subjects from the notes without
AI. See [AI.md](AI.md).

**To add another provider:** add a `call…()` next to the others in `platform/ai.js`. Never ship a key inside the site:
each user connects their own, or it goes through the `ai` function, which holds it as a secret. Prompts are in Spanish
and inline at the call sites. User-facing text names the AI with `aiName()` (`core.js`): "Claude" inside Claude,
"la IA" elsewhere.

## 2. `claude.use("user")` (identity)

`user.id()` gives a stable per-user id (`CAP.uid` / `L.uid`), and `user.isOwner()` says whether
the viewer owns the artifact (unlocks the usage panel and moderation in Clasificación).

**Outside Claude:** no id → no cloud sync and no leaderboard.

## 3. `claude.use("db")` (document database)

A Firestore-like API: `db.collection(path).doc(id).get()/set()/delete()`, `doc.exists`,
`doc.data()`, `collection.onSnapshot(cb)`.

| Path | Who writes | Content |
|---|---|---|
| `data/users/<uid>/core` and `/s_<sid>` | that user (private per-user space) | Split progress state, see ARCHITECTURE → Persistence |
| `board/<uid>` | each user writes only their own (`board/{self}`: interact); owner can delete any | Leaderboard card, see DATA_FORMAT |
| `board` | readable by anyone who can view | live-subscribed by `league.js` |

**Outside Claude:** progress is only in `localStorage`; Ajustes → Tus datos offers a manual
copy/import. Clasificación shows "no disponible aquí".

**To port:** Firebase Firestore maps almost 1:1 (same method names). Supabase or PocketBase
work with a thin adapter that exposes `collection().doc().get/set/delete` and `onSnapshot`.
You'll also need auth (for `uid`) and security rules equivalent to the table above.

## Other platform notes
- On claude.ai, classmates must be invited to the artifact as **Editor** to post their
  leaderboard card and sync progress (outside-organisation viewers can't write otherwise).
- The artifact runtime serves `app/` as static files, which is why `main.js` can `fetch("data/…")`.
  The single-file build replaces `fetch` for those paths with embedded data (see `scripts/build.py`).
