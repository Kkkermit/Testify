# Analytics go to a Shardlens collector the owner runs, and only the owners see how it is doing

`@shardlens/discordjs` is attached by `startShardlens` in `src/lib/bot/shardlens.util.ts`, before login, and only
when `SHARDLENS_MONGODB=true` or `SHARDLENS_URL` or `SHARDLENS_INGEST_KEY` is set: an install that never asked gains
no listener, no timer and no warning. [`docs/analytics.md`](../../analytics.md) is the reader's guide to both ways. **It is the bot's only analytics.** No model of the bot's writes anything analytic: the
owner console's Usage tab, its per-server drill-down and the server list's counts are read back from the collector
(see [the owner console](../dashboard/owner-console.md)), which on MongoDB keeps its own `shardlens_`
collections beside the bot's. These things about it are load-bearing:

- **The simple way is a collector inside the bot, on the bot's own MongoDB, and everything reads one target.**
  `SHARDLENS_MONGODB=true` makes `startInBotCollector` in `mongoCollector.util.ts` start
  `@shardlens/collector/mongodb` on `MONGODB_URI` with `DISCORD_CLIENT_ID` as the application, so there is no volume,
  no folder and no second service, and the history survives every redeploy; it is a dynamic `import()` because nothing
  else should load a web server for an install that never asked. It needs MongoDB 7.0 or newer. Testify starts it
  itself rather than through the SDK's `mongodb` option, because only `startMongoCollector` hands back the read and
  activity keys the owner console reads with: the SDK sends through the collector's in-process `fetch`, with the
  placeholder address and key Shardlens's own runner uses (`IN_PROCESS`), and `said` names MongoDB where the SDK
  would name that placeholder. The collector always answers on `127.0.0.1:SHARDLENS_PORT`, because a read needs a
  socket: the in-process `fetch` signs every request in as the ingest key. A port another process holds leaves it
  storing events and answering no reads, which is one `warn` and a target with no `url`. It starts before the website,
  so on the website's own port it would take it and leave the website none: while the website or the dashboard is on,
  `DASHBOARD_PORT` moves it one along, with a `warn` naming `SHARDLENS_PORT`. `client.lensTarget` is then
  that collector's address and keys, and it is what the SDK, the reader, the live feed, the status card and the setup
  check all read: `settingsTarget(env)` gives the four settings until then, and none of them while `SHARDLENS_MONGODB`
  is on, so a leftover `SHARDLENS_URL` is warned about and never used. A collector that cannot start is a `warn`
  naming the fix where there is one (`startAdvice`: a database user that may not create collections) and the run
  goes without analytics rather than falling back. It is closed last on shutdown, after the SDK has flushed into it.
  Every send and every gauge it takes is a write to the bot's own database, which filled Atlas's free 512 MB, so
  `startShardlens` gives the SDK Shardlens's own MongoDB pace, a flush every 10 seconds, and gauges every 5 minutes:
  the console reads memory and the event loop by the day, and shard pings still go once a minute. A collector
  elsewhere keeps the SDK's defaults. `SHARDLENS_RAW_RETENTION_DAYS` reaches `startMongoCollector` as
  `rawRetentionDays` only as a whole number from 7 to 90, since the collector refuses to start on anything else and
  the run would count nothing: a wrong one is a `warn`, and Shardlens's own Settings decide.
  Who ran what needs `SHARDLENS_AUDIT_KEY`, which Shardlens never keeps in the database, so it is a setting; without
  one, or with one that is not 32 bytes, nobody is named. `SHARDLENS_SETTINGS_KEY`, which encrypts the webhooks of
  Shardlens's alerts and reports, is handed over as `settingsKey` only when it is 32 bytes too: the collector reads the
  variable itself when it is not handed one and refuses to start on a wrong one, so `loadEnv` takes it out of
  `process.env`, and a wrong one is a `warn` while the collector keeps the key it stored. A `SHARDLENS_PORT` below 1024
  falls back to 8080, because the image's user may not listen there and the collector then did not start at all, and
  `startAdvice` names the port for an `EACCES` from anywhere else. The console says its own dashboard opens only on the bot's
  machine (`inBot` on the status and the setup answer), and `npx shardlens dashboard` opens it from any computer with
  the bot's `.env`. The PGlite collector is gone: Shardlens says a bot on MongoDB uses this instead, and it cost a
  volume and about half a gigabyte of memory. `findLeak` refuses any `slk_` key shape, so keys generated at run time
  are caught as well as configured ones.
- **The settings are optional strings and nothing more, and can never stop the bot starting.** The SDK checks its
  own address and key, logs one `[SHARDLENS]` warning and sends nothing when either is wrong, so `env.ts` adds no
  format check and no "both or neither" rule; `env.test.ts` fails if one comes back. The read key is the bot's own, so
  `collectorOrigin` in `shardlensReader.util.ts` is where it is guarded: it goes only to HTTPS, or plain HTTP to this
  machine, and never to an address with a login in it, and the reader is `off` for anything else. There is no dry-run
  setting; to see what would be sent, pass `dryRun: true` to `createShardlens` once by hand.
- **Audit mode is asked for, and the collector decides.** `startShardlens` passes `mode: "audit"`, so once the
  collector is in audit mode too, each interaction carries who ran it — user id, username, avatar — and the collector
  keeps that encrypted for its own Activity page. Until the collector agrees, the SDK strips the actor and sends
  hashes, and logs one `[SHARDLENS]` warning saying so. A prefix run carries its actor the same way. The privacy
  notice says exactly this (`legal.outsideL5`, `legal.retentionL23`, `legal.removalP4`), and `LegalPage.test.tsx` and
  `shardlens.test.ts` pin it to the code.
- **An option's value leaves the bot only when it is a fixed choice wherever it is declared.** `choiceOptions` reads
  the registry at start-up and hands `captureOptionValues` every option name whose every declaration lists `choices`,
  leaving out one marked `unlogged`, because the SDK keeps a value by name alone and a name typed freely anywhere would
  let that text through. A prefix run passes `optionValues` for those names only (`recordPrefixRun`), so typed text
  never reaches the SDK even in memory. A birthday is personal, so `/birthday set`'s day and month are `unlogged`, out
  of the operator's logs as well. Widening what is sent is a change to the notice first.
- **What waits to be sent waits on disk while the collector is away.** `spool: { dir: spoolDir(env) }` keeps the
  SDK's queue in a folder under the system's temporary directory, named by a hash of the collector's address and the
  ingest key, so two installs on one machine never send each other's events. The SDK writes it hashed and without
  audit identities, readable by the bot's user only, drops an erased person's events from it, and caps it at 100 MB.
- **The runners are wrapped, not the listener.** `measured` runs a handler through one `lens.wrap` kept per lens, inside
  the `try` of `runCommand` and `runButton` and around autocomplete, so the SDK times the handler and sees it throw
  while the bot's own error handling still answers. A prefix run is not an interaction, so `measured` just runs it,
  and the prefix handler tells the SDK once `runCommand` has answered: `recordPrefixRun` calls
  `lens.trackMessageCommand` with the command's own name after aliases, the subcommand, the time, and what was thrown
  (`runCommand` hands it back, and the SDK keeps only its class and Discord's code). **A `UserFacingError` is a run,
  not a failure:** `isExpectedError` says so for both surfaces, since it is the reader's mistake the bot explains, so
  failure rates count only the bot's own; a `SetupError` or a `ServiceError` still fails. `recordPrefixRun` therefore
  hands over the error alone and sends `failed` only when there is none, or the SDK would count the refusal anyway.
  **Never a custom event for a prefix run** — only the SDK's own message commands are counted with slash commands, by
  server and by day — and never the message's text, the name typed or an argument. A message that is no command, or
  one a check refuses, is not a run. A prefix run sends the names of the options given (`givenOptions`), as a slash run already does, and
  never what was given for them. The dashboard's screen views are custom events: `dashboard_screen` by route pattern
  and `dashboard_server` by server, the second only for one of that server's managers (`recordScreenView`, behind
  `managesGuild`), with the server also as an `in_<id>` property because a custom event keeps no dimensions, and
  neither names anybody.
- **What the bot does is counted under the bot's own names, with the server and never a person.** `recordEvent` and
  `recordAction` pass the server as context and no user, so none of these counts towards people or funnels: a command
  refused before it ran (`command_refused`, with the reason `checkCommand` gives from `REFUSAL_REASONS`, because
  Discord counts a refused slash command as answered), a track played, given up on or refused (`music_played`,
  `music_skipped`, `music_refused`, with the service and its `MusicReason`), a help desk answer and how it was chosen
  (`support_answered` with its article, `support_refused`, never the question), a dashboard change by screen and way
  (`dashboard_change`, written beside the audit record in `api/audit.ts`), a click on the hosting partner link by
  where it was shown (`partner_click`, from `/go/partner`, with no server and no person, and only for `GET`, so a
  link preview's `HEAD` is not a click), and the eight `AUTOMATIC_ACTIONS`, each counted only once it has
  happened. One name per thing is what keeps its total in the collector's long rollups; a
  breakdown by property reads raw events. A track counts as played on its first open only: a retry or a volume change
  re-opens it with `resumed`, and `openSession` listens once, as a session opens. `refreshGuildCounts` brings
  each server's member count up to date once an hour, one server every two seconds of the bot's REST budget.
- **Nothing here is wrapped in a `try`.** The SDK never throws into the bot and counts its own failures; its lines go
  to the logger tagged `[SHARDLENS]`. What it catches reaches only `lens.on("error")`, already stripped of secrets, so
  `reportSdkFailure` logs each with the SDK's name for it as `where`, through an `ErrorThrottle`: once, then a summary
  less and less often. `network` and `config` are `debug`, since the SDK itself warns once that the collector is away.
- **Shutdown flushes it before the archive closes and the client goes**, in half the step, since the SDK can then take
  another second spooling what it could not send; and Delete my data calls `forgetInAnalytics`, which asks the
  collector through `lens.forgetUser` to delete what it holds under the person's hashes and, in audit mode, under
  their user id. `forgetUser` never throws and answers nothing when the erase failed, and Shardlens set up but not
  started this run still holds them, so both are `failed`: Delete my data and `/privacy erase` say the analytics could
  not be reached and to run `/privacy erase` later, never that everything is gone, and one `[SHARDLENS]` warning
  without the id says so in the log. `off` is only for an install that never set Shardlens up.
- **An opt-out is stored, and read before the SDK starts.** `/privacy opt-out` writes `analyticsoptouts` (a user id
  and when) and only then calls `lens.optOut`, so a choice the database refused is never shown as made;
  `startShardlens` reads the list and passes it as `optedOut`, and if it cannot be read Shardlens stays off for that
  run rather than count somebody who asked not to be. The SDK drops an opted-out person's interactions, prefix runs and
  any custom event naming them in-process. `/privacy erase` opts them out and calls `forgetUser`, which does not opt
  anybody out on its own. Delete my data keeps the opt-out (`ERASURE`: `keep`), or deleting the rest would quietly
  start counting them again, and the privacy notice says so (`legal.storedL20`, `legal.retentionL24`,
  `legal.removalP5`). The SDK's own `createPrivacyCommand` is not used: it registers a slash command of its own beside
  the registry, which only the prefix side of `/privacy` would then lack. `/privacy` is in `ALWAYS_ENABLED` and is not
  open to a blacklisted account, whose attempts are the abuse audit mode is there to show.
- **Reading is a second key, kept by the bot, through `@shardlens/client`.** `ShardlensReader` in
  `shardlensReader.util.ts` makes the client's own `createShardlensClient` with `SHARDLENS_READ_KEY` and asks it, so
  the address rule, the key format, `redirect: "manual"` and the timeout are the package's and no request is written
  by hand. The client types the collector's answers but checks none of them, so every answer is checked again with
  zod: `COLLECTOR_ANSWERS` in `shardlensAnswers.util.ts` holds one schema per query kind, the query's own `kind`
  picks it, and `takesWhatIsSent` makes a
  schema that would refuse what the client declares a compile error rather than a blank chart. It shares an answer, through `TimedCache`, for
  a minute (`rangeOf` closes each window on the next whole minute, so a minute's reads ask the same question) and keeps
  no failure. A collector that gave no answer at all, a timeout or a network failure, is not asked again for 15
  seconds, so the owner pages that read it while it hangs do not each wait the full timeout; answers already shared
  are still served. A `ShardlensClientError` becomes `AnalyticsUnavailable` with `off` (`invalid_options`: a key or an
  address the client will not send to, which never leaves the process), `refused`, `audit_off` or `unreachable`; a 400
  is this code asking a question the collector does not take, so it is rethrown as a bug. A setting the owner can fix
  is warned about once a run, in the client's own words, which never hold the key. The client sends with its own
  `fetch`, never `fetchJson`, so a collector only the owners use cannot mark the bot degraded on the public status
  page. `usageReport.util.ts` puts the answers together, every command figure from the collector's interaction
  rollups, where slash and prefix runs are counted together and told apart by `kind` (`message_command` is a prefix
  run). The read key reaches every figure but never who ran what.
- **Who ran what needs a third key, and only the owners see it.** `SHARDLENS_ACTIVITY_KEY` (`slk_activity_…`) is a
  second client, used for `activity.log` and `activity.topUsers` and nothing else, and only when the collector and
  the bot are both in audit mode. `runLog.util.ts` reads it for `POST /analytics/runs` and `GET /analytics/runs/top`,
  both behind `requireOwner`. The log is a POST so the person looked up travels in the body: no user id is ever in an
  address the browser shows, keeps in its history or a proxy logs, and the console holds the filters in state, never
  in `?`. A person is found only by their exact id (`runsBody`, strict, with the collector's own page cursor shape),
  and no page profiles anybody beyond that lookup. A picture's address is built only from an id and a hash that pass
  their patterns, a component shows only one of the bot's own handlers and its action, and every name is drawn as
  text. The collector records each of these reads in its access log, and the privacy notice says the owners can see
  who ran what (`legal.outsideL5`). Who ran what needs collector 1.2 or later in audit mode with its audit key, and the
  activity key in the bot; `collectorSetup` (`GET /analytics/setup`) reads the collector's `overview` and `meta` and
  names each of the three that is missing, with its checklist, its last event and every SDK process's queue.
- **Live numbers are one stream, opened while somebody looks.** `LiveFeed` in `liveFeed.util.ts` follows the
  client's `live()` and `GET /analytics/live` hands back the latest numbers; the console asks every three seconds
  while its tab is visible. The collector keeps ten live streams an address, so every owner looking shares the bot's
  one, and the stream closes 30 seconds after the last read, forgetting its numbers so the next reader is never shown
  an old minute as now. A refusal waits at least five seconds, or the collector's `retryAfterSeconds`, before the next
  read opens it again, and shutdown closes it.
- **Only the owners see it, and never a key.** `GET /control/shardlens`, `POST /control/shardlens/send` and every
  `/analytics` route sit behind `requireOwner`, so `ownerGate.test.ts` covers them; the Runtime tab's card and the
  private, owner-only `/shardlens status` and `/shardlens send` show the state, what is waiting, what was dropped or
  failed, the last problem by the SDK's own short name, and the collector by its origin, which is where its own
  dashboard opens. `findLeak` treats both keys as secrets. Send now waits for events still being hashed before it
  flushes.

**The old analytics collections are left to expire, and are read until they have.** `commandusages`, `screenviews` and
`dashboardviews` (90 days) and `commandruns` (30 days) each carry a TTL index, so MongoDB empties them on its own
after an upgrade; until it has, `eraseUserData` still deletes the person's rows from `commandruns` by collection name.
Nothing writes them. The three counts are read by name, without a model, in `earlierUsageRepository.ts`, and
`usageReport.util.ts` adds them to every command, server, day, surface and screen figure in the window, so an upgrade
does not empty the Usage tab of the runs the bot counted before Shardlens; `countedBefore` says how many, and the page
says so. They are history, so one that cannot be read is a `debug` line and its share of the figure, never the page, and
the slowest commands stay Shardlens's alone, since the old counts kept no time. `commandruns` is not read: who ran what
before Shardlens was a log in the bot's own database, and copying it into the collector is the one thing that would
make a person's earlier runs travel. `npm run db:wipe` names all four and removes them sooner for anybody who wants that.
