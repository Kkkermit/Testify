# Auto-responders and scheduled messages post what somebody typed, and never ping

`/auto-responder` and `/schedule` and their two screens share one rule set with the starboard: every post goes out
with `allowedMentions: { parse: [] }`, and a server has a cap (`AUTO_RESPONDER_LIMITS`, `SCHEDULE_LIMITS`).
`createAutoResponder` counts after its insert and takes back one past the cap, so two added at once cannot both fit.
Four things about them are load-bearing:

- **A trigger matches whole words, never a bare substring** (`responderMatches`), so "hi" never answers "this".
  `triggerKey` in `@testify/shared` is what makes two spellings one trigger, on the form, in the actions and in the
  unique `{ guildId, key }` index.
- **A responder can never answer itself.** The handler does not ask for bots, so the bot's own reply never reaches
  it. It runs at order 30, after the prefix commands, counting and the link filter, each of which stops the chain,
  and answers a channel at most once every `answerEverySeconds`. The list is cached per server, since it is read
  on every message, and every write replaces the cache.
- **A scheduled message is claimed with a lease, like a reminder**, and moved on only once it is sent. `settleSchedule`
  matches on the time it claimed, so an edit made while it was being sent survives, and a repeating post lands on the
  first time after now (`nextAfter`), so days missed while the bot was away are not sent in a burst.
- **A post more than `lateByMinutes` late is skipped, not sent.** A repeating one carries on at its next time, a
  one-off is dropped, and both are logged. Repeats are every 24 hours or 7 days from the first post, so no time zone
  is stored; the dashboard picks the first post in the reader's own time and sends it as UTC. Changing only the words
  of a post never checks its time against the clock, or a post already due could not be corrected.
