# The inbox, This week and Roles read what is already stored

Each is one read route under `requireGuild` and keeps nothing of its own: `readInbox` and `readWeek` in
`src/lib/settings/` and `readRoleUses` in `src/lib/roles/` read the repositories each feature's own screen reads, so
none of them asks more of the reader than Manage Server, as those screens do. Four things about them are load-bearing:

- **The inbox lists what needs a person, not everything there is.** A ticket somebody has claimed is being dealt
  with, so only unclaimed ones count; a channel problem is a switched-on feature pointing at a channel that is gone or
  one the bot cannot post in, and only where the bot itself posts (`POSTS`), since a lobby or a counter needs other
  permissions. A failed post is not recorded anywhere, so it is not listed. The sidebar's count and the overview's
  one line read the same query, and say nothing while nothing waits.
- **This week lists only what will happen.** A repeating post is listed once per time it goes out (`scheduleTimes`,
  capped at `WEEK_LIMITS.perSchedule`), a frozen lottery does not draw and is left out, a birthday appears only
  while the server's birthday posts are on, and a post or birthday whose channel is gone or closed to the bot is left
  to the inbox. Days are grouped by the reader's own calendar, never UTC's.
- **A role a setting still names after it was deleted is listed first on Roles**, because that is the one already
  broken; its own page says so in place of the "deleting it would stop" sentence, which cannot be true of it.
- **Every row opens the screen where the thing is set**, and nothing on these pages changes anything itself, so no
  new write has to be gated.
