# Reporting and blocking

Google Play's user-generated content and AI-generated content policies ask that people can report content from other
users and from the AI inside the app, and block other users. This is how Estudiapp does it, kept small enough for one
person to run.

## What people can do

| Where | Action |
|---|---|
| Grupos → Chat | The flag next to someone else's message opens "Reportar mensaje": pick a reason, add a note, optionally block the sender. "Solo bloquear" blocks without reporting. |
| Grupos → Miembros | "Reportar" and "Bloquear" / "Desbloquear" on every other member. The group creator still has "Quitar" (can rejoin) and "Expulsar" (can't rejoin until let back in; this was called "Bloquear" before). |
| Grupos → Asignaturas, Asignaturas de tus grupos (`shared.js`) | "Reportar" on subjects other people shared. |
| AI answers | "Reportar respuesta" under "Explícamelo mejor", AI grading cards, the follow-up chat about a grade and the AI review of a reported question. |
| Any question or flashcard | "Reportar pregunta" now has "Contenido ofensivo o inapropiado". That reason also sends the question to the server (AI-generated and shared banks end up here). The other reasons stay local, as before. |
| Ajustes → Personas bloqueadas | Everyone you blocked, with "Desbloquear". |

Blocking is personal and silent: the blocked person isn't told. Their chat messages, message toasts and unread counts,
and the subjects they share disappear for you. It is stored in `public.user_blocks` (follows the account) and in
`localStorage["hub-blocked"]`, so it works at once and offline. If the server table is missing, blocks stay on the device
and are uploaded once it exists.

All of this needs `platform/moderation.js` (`window.__HUB_MOD__`). Inside the Claude artifact it isn't loaded and no
report or block buttons appear.

## Where reports go

`public.content_reports`, created only through `report_content()` (security definer). For chat messages, people and
shared subjects the server checks that the reporter is in that group and stores the real text, not what the app sent.
For AI answers and questions it stores the text the app sends (that content only lives on the device), plus context
such as the subject and app version. Limits: 30 reports a day per person; the same open report twice is not duplicated.

## Reviewing them (owner only)

Accounts with `app_metadata.role = "owner"` see **Ajustes → Reportes (propietario)** and a toast on launch when there are
pending reports. Each report shows the text, reason, note, author (with how many reports they have), group and reporter.

- **Borrar contenido**: deletes the chat message or shared subject and closes every open report about it.
- **Archivar**: nothing wrong, close it. **Reabrir** undoes that.
- To remove someone from the app entirely, delete their user in Supabase → Authentication → Users (everything they
  own cascades).

The same data is in the Supabase Table Editor (`content_reports`). Google expects reports to be looked at promptly, so
check the toast when you open the app.

## Server setup

Run `supabase/migrations/20261130000000_reports_and_user_blocks.sql` in the Supabase SQL editor. It only adds two tables
and four functions; it changes nothing that exists and can be run again safely. Until it runs, the app hides nothing it
shouldn't: reports show "Reportar aún no está activado en el servidor." and blocks stay on the device.
