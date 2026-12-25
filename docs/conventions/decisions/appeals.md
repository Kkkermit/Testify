# A ban appeal is written on the web, decided in either place, and never pings

`/appeals` and the **Appeals** screen choose a channel only staff can see and how long a refusal holds back the next
appeal; banned members write theirs on the dashboard's `/appeals` page, which the ban's direct message links to
(`appealFields`), whether a moderator or the warning steps gave the ban, unless only the bot's own machine can open it
(`dashboardLink`). Five things about it are load-bearing:

- **Only somebody the server has banned can appeal it, asked live.** `submitAppeal` looks up the ban with
  `guild.bans.fetch` on every send, over only the servers that take appeals (`appealGuildIds`), so a session cannot
  name a server it was never banned from and post into its staff channel. The list, `readOwnAppeals`, keeps each
  answer a minute (`listedBans`), because it asks once per server and a reload would otherwise be that many requests
  to Discord; only the send takes the strict `APPEAL_LIMITS.perMinute`. The route takes the person from the session
  alone. Appeals cannot be turned on without the dashboard (`takesAppeals`), because there would be nowhere to write
  one.
- **One waiting per person per server, and a refusal holds back the next.** A partial unique index on
  `{ guildId, userId }` for open appeals decides, not a read, and `appealAgainAt` is the wait a refusal sets, from
  `APPEAL_LIMITS.cooldownChoices`. A decided appeal is kept `keepDays` (180) under a TTL so the wait can still be
  read, and the privacy notice says so (`legal.storedL17`, `legal.retentionL18`).
- **The decision is claimed before the unban.** `decideAppeal` moves only an open appeal, so two staff pressing
  together cannot both act; an unban Discord refuses, or does not answer, hands it back (`reopenAppeal`), and a ban
  lifted some other way meanwhile still records the appeal as accepted. A refusal needs a reason, on the form and in
  `appealDecision`.
- **Deciding asks Ban Members, everywhere.** The post's buttons ask it on the press and again on the form, and the
  dashboard's list and decision routes sit in `ASKS_MORE`; the settings ask Manage Server.
- **Every post goes out with `allowedMentions: { parse: [] }`**, because it quotes what a banned person typed. A post
  that cannot be sent deletes its appeal, which staff would otherwise never see and which would block the next one.
  Delete my data removes the person's appeals and takes their posts down, and keeps a decision with the decider's
  name taken off.
