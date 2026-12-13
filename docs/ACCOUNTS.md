# Accounts, welcome screen and permissions

## First run
Outside Claude (web, Android, Windows, single file) the app opens on a welcome screen
(`platform/welcome.js`, injected by `scripts/build.py` right after `supabase.js`):

- **Bienvenido a Estudiapp**, three feature rows, then **Crear cuenta**, **Continuar con Google**,
  **Ya tengo cuenta · Iniciar sesión** and a small **Entrar sin cuenta** link (anonymous, progress only on
  this device, as before).
- Create account: email + password (Supabase `/signup`). If this device already has an anonymous session
  (an older install), the account is linked to it instead, so progress, XP and groups are kept.
  If Supabase asks for email confirmation, a "Revisa tu correo" screen follows.
- Log in reloads the app with the account (same as the Ajustes card). "¿Has olvidado la contraseña?" sends
  Supabase's recovery email.
- It shows once per device (`localStorage["estudiapp-onboarded"]`) and again after "Cerrar sesión".
- While it's open, `window.__HUB_WELCOME_PENDING__` is `true`: `supabase.js` doesn't create the anonymous
  session and `native.js` doesn't ask for permissions. Entering fires the `estudiapp:entered` event.

## Passwords
- A new password must have **at least 8 characters, a lowercase letter, an uppercase letter and a number**
  (ASCII, like Supabase's check; symbols are allowed but not required; max 72, bcrypt's limit). The rules live in
  `supabase.js` (`window.__HUB_PW__`: `ok(pw)`, `checklist(input)`) and show as a live checklist under the field.
- They apply only when a password is chosen: creating an account (welcome screen and Ajustes), "Cambiar contraseña"
  in Ajustes and the recovery link. Signing in never checks them, so older accounts with 6-character passwords
  still work; Supabase also only checks them on sign-up and password change.
- Recovery: the email link comes back with `type=recovery` in the fragment; the app signs in and opens
  "Elige una contraseña nueva" (`PUT /auth/v1/user {password}`).
- **Supabase must match** (Authentication → Sign In / Providers → Email): Minimum password length **8**, Password
  requirements **Lowercase, uppercase letters and digits**. Leaked password protection (HaveIBeenPwned) needs the Pro
  plan; if it's on, the app shows "Esa contraseña aparece en filtraciones…" (`weak_password` with reason `pwned`).

## Age (16+ for the app, 18+ for Estudiapp AI)
- Create account asks for the date of birth (native date picker, `data-dp="native"`); under 16 can't sign up. It's saved as
  `birth_date` ("YYYY-MM-DD") in the account's `user_metadata` (signup `data`, or `PUT /auth/v1/user` when an anonymous
  session becomes an account). Self-declared, like most apps.
- Estudiapp AI (the `ai` Edge Function, on the Gemini API) is 18+ because Gemini's API terms require it. The function reads
  `user_metadata.birth_date`: missing → `403 age_required`, under 18 → `403 age_restricted`; `ping` returns `age`.
- Accounts without a date (older accounts, Google sign-in, no account) get a one-time "¿Cuál es tu fecha de nacimiento?"
  window the first time they use the AI (`platform/ai.js`, `askBirth`), saved with `__HUB_SB__.setBirthDate`.
- Under 18: `CAP.sample` stays off unless they connected their own AI, so the app uses its non-AI paths (Crear sin IA,
  self-grading, shared subjects), and Ajustes says why. Helper `window.__HUB_AGE__(date)` (supabase.js) counts years.

## Google sign-in
`supabase.js` sends the user to `…/auth/v1/authorize?provider=google&redirect_to=…` and reads the session
from the `#access_token=…` fragment when it comes back (before the app's router sees the hash).

| Where | Comes back to |
| --- | --- |
| Website / PWA | the same page (`location.origin + location.pathname`) |
| Android | `estudiapp://auth` (system browser → app, intent-filter added by `mobile/patch_android.py`, needs the new APK) |
| Windows app | the app's own page (`http://tauri.localhost/`). If Supabase doesn't allow that address it sends the window to the website instead; the app catches that (`keep-local` in `desktop/src-tauri/src/main.rs`) and brings the window back to its own page with the session |
| Single file (`file://`) | not possible, so the Google button is hidden |

The button is hidden automatically while Google is off in Supabase (`/auth/v1/settings`).

**One-time setup (owner):**
1. Google Cloud console → APIs & Services → Credentials → **Create OAuth client ID** → Web application.
   Authorised redirect URI: `https://mklpuylhzbnfzervpnej.supabase.co/auth/v1/callback`.
   Fill in the OAuth consent screen (app name Estudiapp, support email).
2. Supabase → Authentication → Sign In / Providers → **Google**: enable, paste the client ID and secret.
3. Supabase → Authentication → URL Configuration → **Redirect URLs**, add:
   `https://estudiapp.dev/**`, `https://estudiapp-5zy.pages.dev/**`, `estudiapp://auth`, `http://tauri.localhost/**`
   (plus `http://localhost:8000/**` for local testing). Set the Site URL to the website.

Signing in with Google replaces an anonymous session (a new account); it doesn't merge into it. If the
device has no progress yet, the cloud copy wins on load.

## Deleting an account
- In the app: Ajustes → Cuenta y sincronización → **Eliminar cuenta…** (email, Google and no-email accounts). On the web,
  without the app: `<site>/borrar-cuenta` (`platform/legal/borrar-cuenta.html`), the URL to give Google Play.
- Both call `public.delete_my_account()` from `supabase/migrations/20261130000020_delete_account.sql`. Groups the person
  created pass to the longest-standing member (deleted if they were alone); everything else hangs off `auth.users`
  with `on delete cascade`. **New tables that reference `auth.users` must use `on delete cascade`** (the function also
  clears non-cascading references, but don't rely on it).
- The web page's "forgot password" sends a recovery link back to `/borrar-cuenta`, so it needs the site in
  Supabase → Authentication → URL Configuration → Redirect URLs (already covered by `https://estudiapp-5zy.pages.dev/**`).

## Permissions (Android)
- **Notifications**: asked once, right after the welcome screen (account created, logged in, Google, or
  "Entrar sin cuenta"). Returning users who already went through it are asked at startup only if they never
  were. Reminders and Firebase push share the same Android 13+ permission.
- **Alarms & reminders (exact alarms)**: only used for the Foco/Pomodoro "session finished" notification.
  The first time the user opens Foco, a short explanation offers **Permitir** (opens the system setting)
  or **Ahora no**. Also in Ajustes → App del móvil. Plan, exam and streak reminders are scheduled as
  inexact (`isExactNotification:false`), so they never open that screen; without the permission the
  Foco notification still arrives, maybe a little late.
