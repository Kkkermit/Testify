# Away notes and goodbyes

- **`/afk` is a message handler at order 2**, ahead of the prefix commands, so a member is welcomed back before
  anything they typed is answered, and the message that sets a note is not the one that clears it. Who is away is
  cached per server, so a message costs no query, and a note nobody came back to clear expires after `AFK.keepDays`.
  The note is `unlogged`.
- **A goodbye pings nobody**, because the member has already left. It uses the greeting's placeholders and
  `fillTemplate`, `/welcome goodbye` opens its panel, and the dashboard shows it as a second card on the Welcome
  screen, reading on its own so a failure there leaves the greeting working.
