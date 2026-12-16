# Birthdays are shared twice, and never with a year

`/birthday` and the **Birthdays** screen. Four things about them are load-bearing:

- **A member shares their own, with one server.** `/birthday set` stores a day and a month under that server and
  nothing else: there is no year anywhere, so no server can learn an age, and the bot-wide profile's birthday is
  never read, because a server announcing it needs the member's say-so in that server. Leaving forgets it
  (`forgetLeaver`), and so does `purgeGuild`.
- **The server has its own switch** and posts nothing until a manager picks a channel and turns it on.
- **One post per member per year, at least once.** The hourly `birthdays` job claims each one with `claimBirthday`,
  which sets `postedYear` only where it is not this year, so two runs cannot both post it; a post that fails is
  handed back with `releaseBirthday` for the next run. The date is UTC's, and 29 February is posted on the 28th in
  other years (`birthdaysOn`).
- **It pings the member and nobody else** (`allowedMentions: { users: [member.id] }`), because the rest of the text is
  whatever a manager typed.
