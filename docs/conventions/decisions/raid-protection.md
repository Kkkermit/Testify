# Raid protection holds and tells, and never kicks or bans

`/raid-protection` and the **Raid protection** screen. Five things about it are load-bearing:

- **A hold is a Discord timeout until the account is old enough**, from the snowflake's own timestamp and nothing
  else (`holdUntil`). Discord lifts it on its own, so there is no job and nothing about the member is stored, and the
  minimum is capped at 28 days because that is Discord's longest timeout. It is kept in minutes
  (`minAccountAgeMinutes`), picked in minutes, hours or days on the dashboard and typed as `30m`, `12h` or `7d` on the
  panel (`ageFromText`, which refuses a bare number, since the parser would read it as seconds). A record written while
  it was kept in days is read as days × 1,440 by `ageOnDisk`, the one place that knows, and loses its days on its next
  save. Bots are never held, and the member is told
  why in a DM.
- **A hold is not a moderation case**, because no moderator decided it. Its reason is in Discord's audit log, which
  the Changes page reads, and the alert channel names who was held.
- **Joins are counted in memory and keyed by server** (`JoinWatch`), not read back from the insights collection,
  because that would be a query per join during exactly the event where joins come fastest. A restart forgets them.
  The settings are cached like the prefix for the same reason, and every save replaces the cache.
- **One alert per spike.** `record` alerts when the window fills and again every `alertEveryMinutes` while it stays
  full, and a hold is announced on its own only while no spike is being reported, so a raid of a hundred is a handful
  of hold notices and one alert. The alert pings only the role a manager chose (`allowedMentions: { roles: [id] }`)
  and names the joiners without pinging them.
- **Setting it up asks Moderate Members as well as Manage Server**, on the command, on every panel press and on the
  dashboard's `PATCH`, because a hold is a timeout and somebody who could not `/mute` must not be able to arrange one.
  It cannot be on with nothing to do, and taking away the last thing it did turns it off.
