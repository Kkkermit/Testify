# Reminders are delivered at least once

`/remind me` stores a reminder in `reminders` and the `reminders` job delivers it. Three things about it are
load-bearing:

- **A reminder is claimed with a lease and deleted only once it is sent** (`claimDueReminder`,
  `REMINDER_LIMITS.leaseMs`), so a restart mid-send sends it again rather than losing it, and two runs cannot both
  send it. A failure that may pass is retried when the lease runs out; one still failing a day after it was due is
  dropped, so a broken route cannot retry for ever.
- **It pings where it was set, and falls back to a DM** when its owner has left the server or the bot can no
  longer post there. The channel post mentions its owner and nobody else (`allowedMentions: { users: [...] }`),
  since the text is whatever somebody typed. Discord's answers that mean a route will never work —
  `CannotSendMessagesToThisUser`, `MissingPermissions` and the like — move on rather than retry.
- **The text is `unlogged`**, so the operator's command logs name the option and never its value, and the privacy
  notice says so (`legal.storedL8`).
