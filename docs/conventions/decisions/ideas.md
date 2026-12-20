# The idea board is the server's own, and is not `/suggest`

`/idea submit` posts to a channel a manager chose with `/idea settings`; members vote 👍 or 👎 on the post and
staff with Manage Server accept, decline or reopen it with a reason, which is DMed to its author. `/suggest` is a
different thing — it goes to the bot's developers — and the article and both panels say so. Four things about it
are load-bearing:

- **Votes are a set of user ids per side, toggled atomically** (`voteOnIdea`): a second press on the same side takes
  the vote back and a press on the other side moves it. That list of who voted is the one personal record the
  board keeps, and the privacy notice names it (`legal.storedL9`).
- **An idea's number comes from one `$inc` counter** in `ideasettings`, with a unique index on `{ guildId, number }`,
  so two ideas posted at once cannot share one.
- **An idea that could not be posted is deleted again** (`submitIdea`), because an idea nobody can see is not one.
  Deleting it also lifts the minute's pause it held, which a partial unique index on `{ guildId, authorId }` claims
  as the idea is inserted, so two sent at once cannot both pass it.
- **The post carries no owner.** Anybody may vote, so every press goes through `checkOpenControl` — the pause, the
  blacklist and `/idea`'s own switch — and the staff buttons check Manage Server on the press **and** on the reason
  form, since a role can change while the form is open.

`checkOpenControl` in `checks.ts` is the gate every control anybody may press passes; the role menu's button, the
idea board's, the ticket panel's Create ticket and `checkMusicControl` and `checkCasinoPlay` all start with it.
