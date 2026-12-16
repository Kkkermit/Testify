# Side by side reads each server as its own page would

`/guilds/compare` puts two to four servers the reader manages in columns and every feature in rows, so somebody running
several servers sees at a glance where one is set up differently. Three things about it are load-bearing:

- **It has no route of its own.** Each column is that server's own `GET /guilds/:id/overview` and `/channels`, so
  `requireGuild` asks about every column live, exactly as on that server's page, and a server the reader can no
  longer manage says so in its column while the others stay readable. It sits outside `RequireGuild` because no one
  server is in its path.
- **What is offered comes from `/auth/me`, and what is shown from each answer.** `comparable` offers servers with the
  bot where the reader could manage it, and `chosenFrom` drops any id in `?servers=` that is not one of them, so a
  typed address cannot ask about a server the reader was never shown.
- **It is read-only.** Every cell links to the feature on that server, and "only where they differ" leaves out which
  channel a feature posts in, because two servers can never share one. Copying a setup across servers is the
  **Back up and copy** screen's job, below.

Its header carries **Back to your servers**, through `PageHeader`'s `back`, which the member, role and channel pages use too:
a phone has no sidebar on screen, so a screen opened from another one names the way back to it.
