# The changes page

`/guilds/:id/changes` puts two records in one list: what managers did here and with the bot's commands
(`dashboardaudit`), and what Discord's own audit log says happened in the server. `readServerChanges` in `src/lib/moderation/serverChanges.util.ts` merges them,
and three things about it are load-bearing:

- **Discord's side is read, never stored.** `readAuditWindow` pages back a hundred entries at a time until it passes
  fourteen days or reaches `CHANGE_LIMITS.maxDiscordEntries`, and the result is kept in memory for a minute so a
  search is not five requests to Discord per keystroke. The page says when the cap cut the list short.
- **Without View Audit Log the page says so** (`discordReadable`) rather than showing a Discord that looks quiet,
  and the same goes for the reader's own: Discord shows the log only to View Audit Log, so without it Discord is not
  asked at all (`discordWithheld`), and without Moderate Members the dashboard's moderation records are left out
  (`moderationWithheld`).
- **A Discord entry carries a kind and a verb, not a sentence**, because each surface words it: `discordChange`
  maps discord.js's target and action types, and reads a timeout out of a member update, where Discord hides it.
  The dashboard's `KIND_LABELS` and `VERB_LABELS` are the translated tables.

**A settings change can be put back, through the route that made it, and only while nothing has changed since.**
`RESTORABLE` in `shared/src/restore.ts` lists the nineteen settings writes this covers — welcome, goodbye, birthdays,
levelling, the starboard, the idea board, join to create, raid protection, the honeypot, cases, verification, music, treasure, the
lottery and the settings page's five sections — each with its route, where it is read and the fields it may send.
Four things about Put back are load-bearing:

- **Every one of those writes keeps what it replaced.** `auditSettings` records every restorable field as stored
  before and after, read with the same function the route's `GET` uses, and `auditChange` refuses a restorable action
  at compile time, so a route cannot record one without that snapshot. A field that acts rather than stores —
  verification's `publish`, counting's `reset` — is never one. The privacy notice says a settings change keeps
  what it replaced (`legal.usingDashboardP2`).
- **Only what the change altered goes back** (`restoreOf`), and only when the old values pass the route's own schema,
  so a button is never offered for a write that would be refused as malformed.
- **The setting must still hold what the change left** (`stillAsLeft`), read afresh when the panel opens. A later
  change, from the dashboard or from a command in Discord, is never undone without anybody seeing it; the panel says
  so and links the setting's page instead.
- **The browser sends the old values to the feature's own route**, so `requireGuild`, `requireReach`, the permission
  the route asks and its validation decide a put-back exactly as they decided the change, and the route records it as
  a change of its own, which can itself be put back. Nothing new can be reached this way: the request is one the
  reader could already have made by hand.

**A setting changed with a command or a panel in Discord is recorded the same way**, with `source: "command"` on the
record, so the Changes page lists it, filters it under its own source and can put it back. A record with no source is
the dashboard's, which is every record written before commands were. Four things about it are load-bearing:

- **The handler is wrapped, not the write.** `recordsSettings(["starboard.update"], defineButton({…}))` in
  `src/lib/settings/settingsRecord.util.ts` reads the setting before a press or a run, runs it, and reads it again in a
  `finally`, so a change is recorded even when the reply after it fails. Recording inside each `apply*` function
  would record every dashboard change twice, since the route already records its own, and half the settings —
  the prefix, counting, roles on join — are written straight to their repository with no `apply*` to put it in.
- **It reads with the route's own readers.** `SETTING_READERS` in `settingsReaders.util.ts` is what each route's `GET`
  answers with — the welcome, levelling, verification and settings routes import their readers from there — so a
  record from Discord has exactly the shape Put back expects, and `stillAsLeft` guards it the same way.
- **The words are written, not derived.** `describeChange` names a switch as one ("Turned the starboard on") and every
  other field from `WORDS`, so the page never shows `lobbyChannelId`; `settingsRecord.test.ts` fails on a field with
  no words.
- **A record never fails the change.** A reading that fails records nothing, and a record that cannot be written is
  logged as `[SETTINGS]` and dropped, because the setting has already changed. `settingsWriters.test.ts` names the
  writers of every restorable setting and fails on a button or command that calls one without `recordsSettings`
  naming that setting, which was proved to go red.
