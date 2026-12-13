# Backend checklist for the public launch

What the code does on its own is in `docs/AI.md` (AI limits), `platform/errors.js` (crash reports) and
`.github/workflows/` (tests, backups). This page is the part only the owner can do, in dashboards.
Do the steps in this order: 1 and 2 before the new `ai` function is live, the rest whenever.

## 1. Database: run the new SQL
Supabase → **SQL Editor** → New query → paste `supabase/migrations/20261130000010_ai_budget_and_error_reports.sql` →
**Run**. It only adds things (two tables for the AI spend and the per-minute limit, one for crash reports, and their
functions), so the app that is live keeps working. It can be run again without harm.

## 2. Gemini on the paid tier, with spending limits
On the free tier Google may use what people send (their notes, their answers) to improve its models, which the privacy
policy can't allow for EU users. With billing on, the same key moves to the paid tier and Google stops doing that.

1. Open https://aistudio.google.com/apikey and find the key Estudiapp uses (the one in the `GEMINI_API_KEY` secret).
   Next to its project, click **Set up billing** (or **Upgrade**), and add a card. The project goes to the paid tier
   ("Tier 1"). The key doesn't change, nothing to update in Supabase.
2. Budget alert: https://console.cloud.google.com/billing → your billing account → **Budgets & alerts** →
   **Create budget**. Scope: that project. Amount: 20 EUR a month. Alerts at 50 %, 90 % and 100 %, by email.
   A budget only emails you; the hard stop is in steps 3 and 4.
3. Hard cap at Google: https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com/quotas (same
   project) → filter "per day" → edit **Generate content requests per day** for the model you use → 2000 → Submit.
   If something goes really wrong, Google refuses calls past that number and the app shows "La IA está muy ocupada ahora mismo".
4. Spend caps in the function: Supabase → **Edge Functions** → **Secrets** → add (all optional, these are the defaults):

   | Secret | Default | What it does |
   | --- | --- | --- |
   | `AI_DAILY_BUDGET_USD` | `5` | Estimated spend today (all users) after which the server AI stops until tomorrow |
   | `AI_MONTHLY_BUDGET_USD` | `50` | Same, for the calendar month |
   | `AI_PRICE_IN` / `AI_PRICE_OUT` | `0.30` / `2.50` | USD per million input / output tokens of your model. Update them if you change `GEMINI_MODEL` or Google changes prices |
   | `AI_PER_MINUTE` | `20` | Calls per person per minute (creating a subject makes ~2 at a time) |
   | `AI_ALLOW_ANON` | `0` | `1` lets guest sessions (no account) use the server AI. Leave it at `0`: anyone can create guest sessions in bulk |
   | `AI_REQUIRE_CONFIRMED` | `1` | Only accounts with a confirmed email use the server AI |
   | `AI_DAILY_CREATE_ANON` / `AI_DAILY_ASSIST_ANON` | `20` / `5` | Daily uses for guest sessions, only if `AI_ALLOW_ANON` is `1` |
   | `AI_DAILY_GLOBAL` | `300` | Calls per day across everyone |
   | `ALLOWED_ORIGINS` | (any) | Web origins allowed to call the functions: `https://estudiapp.dev,https://localhost,http://tauri.localhost,tauri://localhost` |
   | `AI_MAX_OUTPUT` | `32000` | Output tokens per call at most |

   With the 5 USD default, a bad day costs at most about 5 USD; a normal one is a few cents per subject created.
5. Deploy the new function: Edge Functions → `ai` → **Code** → replace everything with
   `supabase/functions/ai/index.ts` → **Deploy**. (CLI: `supabase functions deploy ai`.)
6. Check: in the app, Ajustes → Inteligencia artificial should still say how many uses are left. Ask the AI to explain
   a question once, then in the SQL Editor run `select * from ai_spend;`: there should be one row for today with a
   few hundred tokens.

## 3. Custom email sender for sign-up and password emails
Supabase's built-in sender is for testing: about 2 emails an hour for the whole project, from a Supabase address,
often in spam. Recommended: **Brevo** (French company, EU servers, free up to 300 emails a day).

You need a domain of your own (for example `estudiapp.es`, around 10 EUR a year; Cloudflare → **Domain Registration**
sells them at cost and the DNS is then next to Pages). Sending "from" a Gmail address through Brevo lands in spam.

1. Sign up at https://www.brevo.com (free plan).
2. Brevo → **Senders, Domains & Dedicated IPs** → **Domains** → **Add a domain** → estudiapp.dev → it shows 3–4 DNS
   records (Brevo code, DKIM, DMARC). In Cloudflare → estudiapp.dev → **DNS** → add each one exactly as shown (TXT /
   CNAME; proxy off) → back in Brevo click **Verify**. It can take a few minutes.
3. Brevo → **Senders** → **Add a sender**: name `Estudiapp`, email `no-reply@estudiapp.dev`.
4. Brevo → **SMTP & API** → **SMTP** tab → **Generate a new SMTP key**. Copy the key and the **Login** shown there
   (an address like `xxxx@smtp-brevo.com`).
5. Supabase → **Authentication** → **Emails** → **SMTP Settings** → **Enable custom SMTP**:
   sender email `no-reply@estudiapp.dev`, sender name `Estudiapp`, host `smtp-relay.brevo.com`, port `587`,
   username = the Brevo login, password = the SMTP key, minimum interval 60 s → **Save**.
6. Supabase → **Authentication** → **Rate Limits** → "Rate limit for sending emails": 100 per hour.
7. Supabase → **Authentication** → **Emails** → **Templates**: put the texts in Spanish (below).
8. Test: create an account in the app with an email you haven't used, check the email arrives (not in spam) and the
   link opens the app. Then "¿Has olvidado la contraseña?" with the same email.

Templates: styled, bilingual versions live in `docs/emails/` (`confirmar-cuenta`, `cambiar-contrasena`,
`cambiar-correo`). For each Supabase template paste the `.subject.txt` line as the subject and the whole `.html`
file as the body. They switch language on `user_metadata.lang` (set by the app at sign-up; Spanish when missing) and
load the icon from `https://estudiapp.dev/icons/icon-192.png`.

If a subject arrives with the `{{ … }}` text visible, Supabase isn't templating subjects on this project: use the
plain Spanish subject instead and keep the bilingual body.

## 4. Nightly database backups
The free Supabase plan keeps no backups you can download. `.github/workflows/backup.yml` makes one every night,
encrypted, kept 14 days in GitHub (the repository is private). Supabase Pro (25 USD a month) also has daily backups
with one-click restore; this is the free alternative.

1. Supabase → **Connect** (top bar) → **Connection string** → type **URI**, method **Session pooler** → copy it and
   put your database password in place of `[YOUR-PASSWORD]` (forgot it? Project Settings → Database → Reset
   database password; the app doesn't use it, so nothing breaks).
2. Make a passphrase: 6 random words or 30+ random characters. Save it in your password manager: without it the
   backups can't be opened.
3. GitHub → the repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   `SUPABASE_DB_URL` = the string from step 1, `BACKUP_PASSPHRASE` = the passphrase.
4. **Actions** → **Database backup** → **Run workflow**. After a minute or two the run has an artifact
   `estudiapp-db-….tar.gz.gpg`. From then on it runs every night by itself.

### Restoring a backup
Download the artifact from the run, unzip it, then (with `gpg` and `psql` installed, or in a Linux shell):
```
gpg -d estudiapp-db-YYYYMMDD-HHMM.tar.gz.gpg | tar -xzf -
psql "<connection string of the project to restore into>" -f backup/roles.sql -f backup/schema.sql \
  -c "SET session_replication_role = replica" -f backup/data.sql
```
Restore into a **new** Supabase project first and check it there; only then point the app at it, or copy single rows
back by hand.

## 5. Crash reports
Nothing to set up after step 1. When the app hits a JavaScript error on someone's phone or browser it sends an
anonymous report (no account, email, IP or content; see `platform/errors.js`). People can turn it off in Ajustes →
Informes de errores. Reports are deleted after 30 days. To look at them, Supabase → SQL Editor:
```
select day, n, message, source, platform, version, agent, last_at
from client_errors order by day desc, n desc limit 50;
```
`version` is the commit the build came from; `n` is how many times that error happened that day.
