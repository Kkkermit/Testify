# `requireGuild` is the security boundary

Everything behind it assumes it ran, so six things in it are load-bearing:

1. **The guild id comes from the path parameter only**, and is shape-checked before it is used to look anything
   up. A handler reads `guildOf(c)` or `guildIdOf(c)` from `@api/context`, never a guild id from a body. This is the most likely way one
   guild's data leaks into another's — make it a review rule.
2. **`guild.members.fetch()` is live, every request.** The OAuth guild list is a login-time snapshot, so
   someone demoted five minutes ago still has it in their session. This is the difference between losing access
   on their next click and losing it next time they sign in.
3. **404 before 403.** The bot not being in a guild is not a secret, and "here is an invite" is the right answer.
   A 403 for a guild the caller cannot manage carries a code and nothing else — no name, no icon.
4. **Owners skip the member fetch.** They may not be in the guild at all, and `requireOwner` answers **404**
   rather than 403, so a manager never learns the owner console is there.
5. **`callerOrNull` does the fetch.** An unknown member throws, and an unhandled throw would be a 500 that looks
   like a bug rather than a 403 that looks like a denial. A member comes from the cache and costs nothing, but somebody
   who is not one costs a request to Discord every time, so Discord's `Unknown Member` is remembered for `ABSENT_MS`
   (`absentMembers`): a signed-in stranger reloading a server's pages cannot queue requests in front of the bot's own
   for that server. **An outage is never an absence**, here or for the member a route acts on (`memberOrNull`): it is
   thrown and answers 502. Read as "not in the server", it told a manager they were not in their own, and let the
   Warnings screen skip its rank check, which only somebody still in the server gets.
6. **Somebody without Manage Server gets in only by being given screens.** `findAccess` is read on every request, so
   access taken away is gone on the next click, and `accessOpens` in `src/api/middleware/access.ts` admits them only to
   their screens' routes and the reads every screen shares; anything else answers `not_granted`. It is an allowlist,
   so a route added later is closed to them until a screen lists it, and each listed route still asks its own
   permission.

Every route sub-app applies `requireGuild` itself as well as inheriting it from `guilds.ts`, so one mounted on its own
or in a test is still guarded. The second pass on a request finds the guild already set for that id and passes
straight on, so the member and the access record are read once.

`serveDashboard()` is registered in `startApi`, **after** every route, because it is a catch-all — anything
registered behind it silently never runs.
