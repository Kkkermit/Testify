# Insights are counted, not logged

`/guilds/:id/insights` answers "who talks, where, when, and who comes and goes" without the bot keeping a word anybody
wrote. Four things about it are load-bearing:

- **A message is a number, never text.** The `activity` message handler (order `0`, so a prefix command still
  counts) calls `activity.count` with a server, a channel and an author — that is all it reads. The text is never
  touched, and the privacy notice says so.
- **Counting is in memory; writing is once a minute.** `ActivityCounter` folds messages into per-day rows and
  `flushActivity` writes them as three `bulkWrite`s of upserted `$inc`s, so a busy server costs no write per message.
  A failed flush is `restore`d and tried again, but only the rows that did not land (`UnsavedActivity`): an `$inc`
  sent twice counts twice, so the collections that were written are never sent again. `shutdown()` flushes before
  the database closes.
- **Hours are a map, not an array.** An upsert's `$inc` cannot address an index in an array that does not exist
  yet, so `ServerDay.hours` is keyed `"0"` to `"23"` and `hoursOf` reads it back, ignoring any key that is not an hour.
- **Everything expires after `INSIGHTS_LIMITS.retentionDays`** through a TTL index, which is why the page offers 7
  and 30 days and nothing longer. Joins and leaves keep the username, because somebody who has left can no longer be
  looked up. Counting starts on deploy, so a fresh server says it has not counted anything yet rather than showing
  unexplained zeros.
