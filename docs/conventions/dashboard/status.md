# The status page

`/status` is public, on the website as well as in the dashboard, because it names no server and no member — only how
the bot itself is doing. Its API route is mounted with the public ones, so a site-only install has it, and a
blacklisted account may read it like anybody signed out; `routes.test.tsx` pins the pages outside the sign-in gate.
It has never listed package versions, and must not: which versions a host runs is the host's business, not every
visitor's. `GET /api/status` builds it from `statusReport` in `src/lib/bot/status.util.ts`, and every threshold
that decides "slow" lives in `STATUS_LIMITS` in `shared/src/status.ts`. Eight things about it are load-bearing:

- **Downtime is known by its gaps.** The dashboard lives inside the bot, so nothing can report the bot being off
  while it is off. `recordHeartbeat` writes one `statussamples` row every five minutes (30-day TTL), and a
  stretch with none is how an outage shows afterwards. Each heartbeat vouches for `HEARTBEAT_GRACE_MS` after it
  and no longer, so the last one before a crash cannot keep the bot "up" for ever. A status request that fails
  is itself the outage, and the page says so rather than showing an error.
- **Outside services are recorded, never probed.** `fetchRaw` records every call it makes, `watchDiscordApi`
  listens to discord.js's own REST responses, and yt-dlp's requests are recorded against YouTube or SoundCloud.
  Nothing is contacted just to check, which keeps "Testify never phones home" true. A 4xx, or a video that is
  private or removed, is the service answering, so it does not count against it.
- **Core and peripheral are different.** The gateway, the database, the event loop, memory and the Discord API
  can make the bot "down". A joke API or slow commands can only make it "degraded", because they cost features,
  not the bot.
- **The music binaries are not on it.** A yt-dlp past its staleness limit marked every heartbeat degraded, so the
  whole history went amber for a reason only the host could act on. `/music status` is where the host reads them.
- **Being on Discord is asked of each shard**, through `connectedShards`. `client.isReady()` stays true for good once
  the bot has started, so a gateway outage read as the bot being online, here and in `/api/health`.
- **Slow on the gateway starts past 150 ms** (`gatewaySlowMs`). This bot's gateway sits around 100 ms, and
  the colour of each bar in the last day's strip is that heartbeat's level, so the threshold is what turns it amber.
- **The version is the running `package.json`'s**, through the same `botVersion` the owner console reads, and the
  page links the releases rather than asking GitHub for the latest one.
- **The event-loop window is per heartbeat.** `recordHeartbeat` resets the histogram after reading it, so each
  sample covers its own five minutes rather than everything since start-up.
