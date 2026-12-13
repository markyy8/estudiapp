# AI outside Claude

Inside a Claude artifact the app uses `window.claude.use("sample")` and nothing here applies. Everywhere else
(website, PWA, Android, Windows, single file) `platform/ai.js` provides `CAP.sample` from one of these, in order:

1. **The user's own AI**, connected in **Ajustes → Inteligencia artificial**, stored only on the device
   (`localStorage["hub-byok"]`, `{prov, keys{}, models{}}`; the old `{key, model}` Anthropic format is migrated):
   - **OpenRouter**: "Conectar con OpenRouter" runs OAuth PKCE (`openrouter.ai/auth` → back to the same page with
     `?code=…&state=estudiapp-or` → `POST /api/v1/auth/keys`). No key to copy. Models come from
     `/api/v1/models`, free ones (`:free`) first. Not offered on the APK or from `file://` (no way back to the app):
     there the user can paste an OpenRouter key instead.
   - **Gemini**: a free key from Google AI Studio (`aistudio.google.com/apikey`), called directly from the browser
     (`streamGenerateContent?alt=sse`, JSON mode for `askJSON`).
   - **Anthropic**: as before (API key, pay per use).
2. **Estudiapp's own AI**: the Supabase Edge Function `ai` (`supabase/functions/ai/index.ts`), which calls Gemini with
   the project's key kept as a server secret. Only for people with a Supabase session, with a daily quota per person
   and a global daily cap. Calls made from `#nueva` (creating a subject) count as `create`; the rest (grading,
   explanations, follow-up chat, more questions) as `assist`.
3. Nothing: `CAP.sample` stays `null` and the app works without AI (see below).

Consumer subscriptions (ChatGPT Plus, Google AI Pro, Claude Pro) can't be used by third-party apps, so they aren't an option.

## Without AI
`#nueva` still creates a subject (`basicBank()` in `app/create.js`):
- **Topics** from the PDF bookmarks, Word "Título 1/Heading 1" paragraphs or lines like "Tema 3. …", "Capítulo 2…"
  (a repeated number on every slide stays one topic; a page listing 3+ topics is treated as an index), else one per
  file, else equal parts.
- **Flashcards** from definitions ("X es …", "Se denomina X a …", "Término: …") and numbered sections ("2.3 Título").
- **Test** questions: a definition with the term blanked, the other three options are terms from the same notes.
- **Written questions**: "Explica: <section title>" with the section text as the model answer.
Banks made this way have `origen: "apuntes"`; AI ones `origen: "ia"`.

## Shared subjects (groups)
`platform/shared.js`: when someone creates a subject **with AI** in `#nueva`, the bank is saved in
`public.shared_subjects` once per group they belong to (opt-out checkbox in `#nueva`, `localStorage["hub-share"]="off"`).
Classmates see "Asignaturas de tus grupos" in Asignaturas, Nueva asignatura and an empty Inicio, and add it with one
tap (`importBank`, `bank.shared = <row id>`), so one generation serves the whole group. The person who shared it, or the
group's owner, can remove it.

## One-time setup (owner)
1. **SQL**: run `supabase/migrations/20261128000000_ai_quota_and_shared_subjects.sql` in Supabase → SQL Editor
   (idempotent; needs the groups migration first).
2. **Gemini key**: create one at https://aistudio.google.com/apikey and turn billing on for its project (paid tier:
   Google doesn't use the data for training, which the privacy policy needs). Steps in `docs/LAUNCH.md`.
3. **Function**: Supabase → Edge Functions → Deploy a new function → via editor, name `ai`, paste
   `supabase/functions/ai/index.ts`, deploy. Or with the CLI: `supabase functions deploy ai`.
   Since 1 Dec 2026 the function refuses people under 18 or without a date of birth (`age_required` / `age_restricted`,
   see ACCOUNTS.md). Deploy that version only after the web and APK update with the matching `platform/ai.js` is out,
   or older clients show a generic error instead of asking for the date.
4. **Secrets** (Edge Functions → Secrets): `GEMINI_API_KEY` (required). Optional: `GEMINI_MODEL`
   (default `gemini-3.5-flash-lite`), `AI_DAILY_CREATE` (40 calls per person per day, about 3 subjects),
   `AI_DAILY_ASSIST` (10), `AI_DAILY_GLOBAL` (300 calls per day across everyone), `AI_ALLOW_ANON` (default `0`:
   only accounts; `1` also lets guest sessions use it, which anyone can create in bulk with the public key),
   `AI_REQUIRE_CONFIRMED` (default `1`: the account must have confirmed its email; Google accounts already have),
   `AI_DAILY_CREATE_ANON` (20) and `AI_DAILY_ASSIST_ANON` (5) for guest sessions when allowed,
   `ALLOWED_ORIGINS` (comma-separated web origins allowed to call the functions, see
   `supabase/functions/_shared/cors.ts`; unset means any), `AI_PER_MINUTE` (20 calls per person per minute), `AI_DAILY_BUDGET_USD` (5) and
   `AI_MONTHLY_BUDGET_USD` (50), `AI_PRICE_IN` / `AI_PRICE_OUT` (0.30 / 2.50 USD per million tokens),
   `AI_MAX_OUTPUT` (32000 tokens per call). The spend cap and the per-minute limit need
   `supabase/migrations/20261130000010_ai_budget_and_error_reports.sql`; run it before deploying the function.

Until the function and the secret exist, the server AI simply reports as unavailable and everything else works.

**Running it at zero cost.** The server AI is the only part that spends money per user. Without `GEMINI_API_KEY`
(or without deploying `ai`) it answers `not_configured`, the app hides it and people use their own AI or none.
Forks and self-hosted copies use their own Supabase project and their own key, so they never touch yours.

## Cost
A subject is about 1 + (number of topics) calls, each with up to ~60k characters of notes in and a large JSON out.
With `gemini-3.5-flash-lite` (USD 0.30 / 1M input tokens, 2.50 / 1M output at the time of writing) that is roughly
USD 0.20–0.40 per subject, and only once per group thanks to sharing. `AI_DAILY_GLOBAL` caps the worst case.

**Spend cap.** After every call the function adds the tokens Gemini reports (`usageMetadata`; thinking tokens count
as output) to `public.ai_spend`, priced with `AI_PRICE_IN` / `AI_PRICE_OUT`. Before a call it checks today's and this
month's total against `AI_DAILY_BUDGET_USD` / `AI_MONTHLY_BUDGET_USD` and answers `quota` / `global` (the app says the
free AI reached today's limit) once either is reached. If a stream is cut before Gemini reports usage, the cost is
estimated from the characters sent and received (on the high side). Google-side limits (budget alert, requests per
day quota) are in `docs/LAUNCH.md`.
