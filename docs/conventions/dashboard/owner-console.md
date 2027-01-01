# The owner console, and what it is allowed to know

Ten tabs — overview, usage, commands, audit, logs, run, blacklist, notifications, runtime, control — all behind `requireOwner`, which answers **404** so the API
confirms nothing to somebody probing it. Each tab fetches its own data, deliberately: a failing `/owner/stats` used to blank
the whole console, and the logs tab is precisely the screen you want when something is wrong. Inside the control
tab the music sources and audit switch cards read on their own too, so a failure there leaves pause and shut down working.
Notifications have a tab of their own rather than a card there, because a card at the foot of Control was where
nobody looked for it; the readers' `/notifications` page links an owner to it, and the link is only a pointer.

**The page asks the server, never `/auth/me` alone.** `isOwner` on `/auth/me` is only as honest as the browser that
received it: rewritten in DevTools, it once drew the console's frame for somebody who was not the owner, every tab
refused. `RequireOwner` draws nothing until `GET /owner/access` answers 204, sends anybody refused to `/guilds` with a
notice that they lack permission, and asks again whenever an owner query or any mutation is refused, so losing
ownership mid-session ejects too. A check that fails without refusing — a restart, a 503 — offers the owner a retry
rather than the door. None of that is the boundary; `requireOwner` is, and `tests/api/ownerGate.test.ts` walks every
route the owner, analytics and control routers declare and fails on any that answers a signed-in non-owner with
anything but 404. Both halves were proved to go red.

**The console's own code is served only to owners.** Everything the browser decides can be rewritten in the
browser — an intercepted `/owner/access` answering 204 once drew the console's frame for somebody who was not an
owner — so the page gate is a courtesy and two server-side things are the boundary. `requireOwner` refuses every owner,
analytics and control route; and the console is Vite's lazy `OwnerPage-<hash>.js` chunk, which `serveDashboard` hands
only to a request carrying an owner's session (`signedInOwner`), marked `private, no-store` with `Vary: Cookie` so a
cache in front of the bot can never pass the owner's copy on. Somebody else gets a 404 for it, as for any missing
file, and a faked answer then has no console to draw. A session lookup that fails refuses the same way, so the file never answers
with a status that sets it apart; and `OwnerRouteError` sends whoever cannot load it back to their servers with the
owner-only notice, after one reload for a tab left open across a deploy. It is judged on the **resolved** file (`isOwnerChunk`), so no
spelling of the address reaches it — and a file is served only by the exact name the build holds (`builtFiles`, read
once at start-up), because a Windows or macOS disk answered `/assets/ownerpage-…js`, a trailing dot or `::$DATA` with
the owner's file under a name no check recognised. Two things keep it one chunk: nothing outside `features/owner` may import from it
except `routes.tsx`'s lazy import (`ownerChunk.test.ts` — shared pieces live in `components/primitives`, `lib/` and
`app/useOwnerAccess.ts`), and `verifyBundle` fails the build if the chunk is missing or anything imports it
statically. A chunk group of its own is the wrong tool: Rolldown pulls a group's dependencies into it, which
put the shared primitives inside and made every page need the file. `tests/api/ownerPentest.test.ts` attacks all of this
through the real app — forged and injected cookies, a former owner's session, spoofed headers, query and body fields,
every other spelling and method, CSRF from a planted cookie — and each defence was removed in turn to watch it fail.

**A tab whose read fails says so, and offers a retry.** Isolating the tabs is only half of it — every one of
them then found its own way to hide the failure: runtime and control returned a skeleton whenever `data` was
undefined, which is indistinguishable from still loading and never resolves; usage reported a 500 as **"No usage
yet"**, telling an owner their bot is unused; the runner showed an empty command picker; and the blacklist
showed a bare "Blocked accounts" heading, which on a security screen reads as nobody being blocked. The rule
that falls out: **`isPending` and `data === undefined` are not the same condition**, and a fallback like
`data?.lines ?? []` is where an unread answer becomes an empty one. `ErrorState` takes `as="h2"` for this, because
the console owns the page's `<h1>` and a tab that brought its own would make two — which is also why
`CommandsPage` picks its heading level from `scope`. `OwnerReadFailures.test.tsx` fails one endpoint per tab and
was proved to go red for each tab's branch separately.

**The same class bit four guild screens, through ordering rather than a fallback.** Audit logging, treasure,
tickets and lottery each edit a draft held in `useState` and filled from the answer by a `useEffect`, and each
checked `isPending || draft === null` **above** `isError`. The draft never fills when the read fails, so the
skeleton returned and the error branch under it could not be reached — a blank page, for ever. Branch on
`isError` first. The members page had the mirror image: an `ErrorState` rendered _beside_ its `PageHeader`
rather than instead of it, so the page carried two `<h1>`s. An early `return` keeps the default `h1`; an
inline one takes `as="h2"`. `GuildReadFailures.test.tsx` pins both halves, and all five were proved to go red.

**A refused write has to say so too, and beside the control that caused it.** The read audits above have a
mirror: a mutation whose `.error` nothing renders. Three screens had one. The settings page rendered a `Warning`
only for its own local validation, so a 400 from the API said nothing at all — and the page has seven
independent sections, which is why `Section` now takes a `failure` prop rather than each section growing its own
block: the refusal lands inside the card whose switch caused it, and the six that saved are left alone. The
command switches roll back optimistically on a refusal, which on its own is indistinguishable from the click not
registering. **Shut down was the worst of the three**, because success and failure look identical there — the
page just sits — and an owner who believes the bot is off while it is still serving is the one wrong belief that
control can produce.

The rule: **`onError` rollback is not a message.** Reverting a control tells the reader what the state is, never
why it moved. Every `useMutation` handle a component holds should have its `.error` read somewhere in that
component, and a probe that fails one write endpoint per screen and looks for the message in the rendered page
is what finds the gaps — `npm run check` cannot, because a mutation with no error branch type-checks perfectly.

**Ownership is `DISCORD_OWNER_IDS` and nothing else.** `requireOwner` calls `client.isOwner(session.userId)`,
which reads the env array on every request — so removing an ID revokes the console on that person's next click
rather than at their next sign-in, and no flag on the session document can grant it. There are tests for the
whole shape of that, including that a near-miss ID cannot match.

**Usage is read from Shardlens, and no model of the bot's stores anything analytic.** `/analytics/usage`, `/analytics/guilds/:id`,
the server list's counts and one server's detail each ask the collector through `ShardlensReader` (see
[analytics](../decisions/analytics.md)). Five things
about it are load-bearing:

- **Slash runs and prefix runs are one set of figures.** The collector counts the SDK's message commands in the same
  `interactions` rollups as slash commands and right-click actions, so each command's runs and failures, each
  server's runs and each day's, a server's chart included, cover both. The surfaces are told apart by grouping on
  `kind`, where `message_command` is a prefix run and every other kind is an interaction. The collector files a
  right-click action under its own name, in the category of the command its `switchedBy` names, and its row carries
  `menu`, so it is drawn with no slash and no link: it has no page of its own to open.
- **Only the dashboard's figures reach no further than raw events.** Its screens and servers are custom events read
  with `eventProps`, top 50 values at a time, for as long as the collector keeps raw events; the rollups behind every
  command figure last much longer. `detailDays` is that shorter reach, and the page says so when the window passes
  it.
- **The slowest commands are Discord's wait, not the handler's.** `slowMs` is the p95 of how long Discord waited for
  the bot's first reply and `typicalMs` the p50, for slash commands and right-click actions; a prefix run has no reply
  Discord waits on, so it adds runs but no time.
- **Shardlens being away costs figures, never pages.** The Usage tab answers 503 `analytics_off`, `analytics_refused`,
  `analytics_audit_off` or `analytics_unreachable` and the console words each one, offering a retry only when one could
  help; a section read with the activity key names that key in its reasons (`AnalyticsState`'s `why`). The server
  list and a server's detail still answer, with their counts `null` and the reason in `analytics`; the inactive
  filter then lists nobody, since nobody can be told apart as inactive.
- **Who ran what is in the console only with an activity key.** Collector 1.2 answers `/v1/audit/log` and
  `/v1/audit/top-users` to a Discord session of the application's owner or team or to an activity key, refuses a read
  key with `activity_key_required`, and logs every read, a lookup of one person as `lookup_user` — read out of its
  `requireActivityReader` and `logRead`, not assumed. Without the key the section says how to add one; with it the
  section reads the log `RUN_LIMITS.perPage` (25) at a time, newest first, with the collector's own `nextBefore`, under
  the same numbered `Pager` as Cases and Changes. The collector gives no total, so `Pager`'s `more` reads "of 3 or
  more" and leaves Last off until a page answers with no cursor after it, and `CursorTrail` in `lib/paging.ts`
  (`trailPages`, `turnTo`, `cursorAt`) keeps every cursor met so a page number goes back without asking again — the
  member directory pages through the same trail; changing the window or a filter starts again from page one. The
  collector's own Activity page and the server's page are still linked with `collectorPage`, which only ever builds a
  link from an `http`/`https` origin. A server's own figures open the log narrowed to it, handing the server over in
  history state (`runsInFrom`, which takes only a snowflake and a name from it) rather than in the address, and a run
  that failed in a server links the logs searched for that server's id at `error` (`logsFor`). A failure outside any
  server has no such link, since the only thing to search by would be the person's id.

**The Usage tab has nine sections, and each reads its own owner-only route**, so one the collector cannot answer
leaves the rest working: Commands, People (`/analytics/audience`), Servers (`/growth`), Buttons and forms (`/panels`),
Bot activity (`/activity`), Reliability (`/reliability`), Journeys (`/funnel`, `/retention`) and Setup (`/setup`),
built by `usageSections.util.ts`, and Who ran what (`/runs`, `/runs/top`), built by `runLog.util.ts`, chosen with
`?view=`. A command named in any Commands list opens that command in depth (`?command=`, read from
`/analytics/commands/:name` by `commandReport`): its outcomes, answer times as the collector's 40 log-scale buckets,
subcommands, options, the fixed choices picked, who ran it and where, and its own buttons and forms. Between them the
sections ask every query `@shardlens/client` offers but `servers`, which the owner's server list already answers from
Discord's own cache, and `premium`, since the bot sells nothing. **Right now** sits above them all, read from
`/analytics/live`, and says nothing while Shardlens is off. Five things about them are load-bearing:

- **Hours, funnels and returns are read in the reader's own time zone.** The page sends `tz`, and the route takes only
  an IANA zone the runtime knows (`analyticsZoneQuery`); every daily chart stays in UTC like the Commands section.
- **A funnel or a return asks only about the bot's own commands.** The steps are names in the address, checked against
  `client.commands` and refused as `unknown_command` otherwise, and sent as `{ type: "command" }` steps, so nothing
  typed there becomes a custom event name. The page asks nothing until two steps are chosen.
- **Buttons and forms are read only for the bot's own handlers**, by the first two parts of each custom ID, because the
  rest is whatever a handler packed into it. The collector files a form opened from a button under the button's ID and
  a submitted one under its own, so a handler's forms are summed on both sides.
- **A newer figure an older collector does not send reads as none, never as a refused answer.** Every row
  `ANSWERS` reads that collector 1.2 added is `later(…)` (an empty list by default) or optional, so a section keeps
  working on 1.1 and fills in once the collector is upgraded; a shape it cannot read at all is still refused.
- **The way a dashboard change was made is the page's word for it.** Put back and Bring in send `x-testify-via`
  (`CHANGE_WAY_HEADER`) as `put_back` or `backup`, setup steps are told by their action, and anything else reads as a
  save. It is a label on a count and decides nothing.

**Screen views are counted bot-wide by route pattern, and the server only for its own managers.** `routePattern` in
`useScreenView.ts` puts every matched parameter back as its name, so no member id is ever sent and the pattern names no
server. A pattern must be one of `SCREEN_ROUTES`, and `useScreenView.test.ts` pins that list to `routes.tsx`. The
browser sends the server beside the pattern (`screenView`), and `/api/screens` passes it on only when the sender is a
member with Manage Server there, checked live like `requireGuild` (`managesGuild` in `routes/screens.ts`): anybody
signed in can post a guild id, and an owner browsing a server is not that server using the dashboard. Neither event
names anybody, and the privacy notice says so (`legal.dashboardP4`, `legal.dashboardP6`).

**No IP address, no geolocation, no device or browser string.** Not an oversight: an admin panel that records
where its users connect from is keeping personal data, and this bot's privacy notice promises it does not. If a
self-hoster ever needs that, it belongs in their reverse proxy's access log where they own the retention
decision, not in the bot's database.

**Least-used is ranked over `client.commands`, not over what the collector answers.** A command nobody has ever run
has no figures at all, and it is exactly what that list exists to surface.

**Commands can be switched off, in one server or everywhere.** `commandtoggles` holds one row per scope, keyed
by guild id with `GLOBAL` as the bot-wide row — a Discord id is 17-20 digits, so the sentinel cannot collide.
Four things about it are load-bearing:

- **`checks.ts` is the gate.** Hiding a switch is not access control and neither is a greyed-out control; the
  refusal runs before the command body on both surfaces, and there are tests proved able to fail.
- **Nobody bypasses it, the bot owner included.** "Off" that quietly still runs for one person is a much worse
  thing to debug than one that is simply off, and the dashboard is one click away for whoever turned it off.
- **Off everywhere reads as maintenance, not as a fault.** `checkSwitchedOff` answers a bot-wide switch with a
  `TitledRefusal` — "under maintenance", and that the command may come back — which `refusalEmbed` shows as a
  warning with its own heading; `refusalText` flattens it where a surface has no heading to give it.
- **`ALWAYS_ENABLED` cannot be switched off anywhere.** `/help` is how somebody finds out what is left; a server
  that turned it off would have no way back inside Discord. `/delete-my-data` and `/privacy` are there because no
  server may keep somebody from deleting their own data or opting out of analytics. The API refuses rather than
  trusting the form.
- **A manager's list can never contain an owner command.** They are filtered out on the way in _and_ on the way
  out, so a hand-written request cannot make one visible or switch one off.

**The command runner is the one place a `CommandInput` adapter is right, and it runs over an allowlist.**
`DashboardInteraction` in `src/lib/bot/commandRunner.util.ts` captures replies instead of sending them, and the form
is generated from the same metadata `buildSlashCommand` registers — so a command gaining an option gains a field
with no frontend work. Four things about it are load-bearing:

- **`ALLOWED_IN_DASHBOARD` is opt-in, and `NEVER_IN_DASHBOARD` is the backstop.** A command added six months
  from now must not become web-reachable by accident, and `/eval` must stay unreachable even if somebody adds it
  to the first list by mistake. A test walks the real registry so a name that is not a command fails the build.
- **A getter can only read an option the command declared.** Arguments are filtered against the command's own
  option list before `run()` is called, so a hand-written request cannot smuggle a value the form never showed.
- **What cannot cross the gap is named, not dropped.** A button posts back to Discord's interaction endpoint and
  is meaningless in a browser; the response says the reply carried one rather than quietly showing less.
- **A switched-off command is off here too**, and every run is audit-logged with the arguments it was given.

**The blacklist is bot-wide, and the rule about who may be on it lives in one place.**
`src/lib/moderation/blacklistActions.util.ts` holds `blacklistProblem`, which both `/blacklist add` and the route call — an
owner able to blacklist another owner could lock every one of them out of their own bot, and a rule written
twice is a rule that will eventually be written differently. The list is an id field rather than a picker
because somebody worth blocking is usually in no server the bot can still see, and a row whose account Discord
no longer knows still renders: an entry nobody can read is an entry nobody can lift. A link with `?block=<id>`
opens this tab with the id filled in and the reason focused — it never blocks on its own, because the entry is
bot-wide and the owner should say why.

**The server list and one server's detail say what is set up the same way**: both call `configuredIn` in
`routes/owner.ts`, which answers with the overview's feature keys, and the console names them through the overview's
own labels (`featureLabel`), falling back to the key for one it does not know.

**Leaving a server is confirmed by name, and the server is what compares it.** Rejoining needs a fresh invite
from somebody still inside, so the browser asking for the name is the warning and `confirm !== guild.name` is
the gate. What the audit record says is read **before** `guild.leave()`, because afterwards the name is gone from the
cache, and it is written only once Discord has let the bot go, so the trail never says it left a server it is still in.

**There is no "start the bot", and that is structural.** The HTTP server lives inside the bot process, so a
stopped bot has nothing left to serve a start button. What exists instead:

- **Pause** sets `client.paused`, which `checkCommand` and `runMessageHandlers` both honour, and drops the presence
  to invisible. Reversible from the same screen. A flag rather than `client.destroy()`, because destroy nulls
  the token and tears down the websocket workers, and whether the same instance can log back in is not a thing
  to find out on somebody's live bot.
- **Shut down** really ends the process, behind a typed confirmation, and says on screen that only the host can
  start it again.

**The bot's username is global; only its nickname is per-server.** `PATCH /api/control/identity` is owner-only and
application-wide, while `PATCH /guilds/:id/settings/nickname` is what a manager gets. Its picture is changed in the
Discord developer portal: a request may be at most 128 KB, which most pictures pass, and Discord has no per-guild
avatar for bots, so do not add a control for one — it cannot work.

**The logs are kept per run, six runs at a time, and redacted on the way in.** `src/core/logRing.ts` holds this
run's lines at **every** level, fed by a pino `logMethod` hook rather than a second transport — pino never calls the
hook below its own level, so `LOG_LEVEL` still decides what exists at all, and the console says so rather than
showing an empty list. A dashboard page is a much easier thing to read over someone's shoulder than a terminal, so
any context key matching `token|secret|password|credential|authorization|cookie|session|uri|url|dsn|key$` is
replaced before the record is stored, not before it is served. Values are scrubbed too, the message included, because
a secret is usually inside an error's text rather than under a telling key: `scrubSecrets` replaces every configured
secret `main()` hands to `hideInLogs` (`secretValues` in `env.ts`) and anything shaped like a Discord token, a
`/webhooks/<id>/<token>` path, an `Authorization` value, a login inside a URL or an API key. An error keeps its name,
message, whole stack, every field it carries and its `cause`, except `requestBody`: what a failed request was sending
can be words somebody wrote. The same redacted context is what the terminal and pino print, so the terminal and a host's log
collector never see more than the console — pino's own error serializer printed a failed reply's `url`, with the
interaction's token in it, and its `requestBody`. Six things about the history are load-bearing:

- **Each start is a run, named by a UUID the ring makes.** `LogArchive` in `src/lib/bot/logArchive.util.ts` records
  the run with `beginLogRun`, which deletes every run past `LOG_LIMITS.runsKept` (6) with its lines, so a seventh
  start drops the oldest. It then hands the database the lines it has not had every five seconds, and once more at
  shutdown with the time the run ended. A run with no end recorded is one that stopped without shutting down, and
  the Logs tab says so in red.
- **A line is written once whatever happens.** Each carries a `seq` that counts up within its run, and
  `appendLogLines` upserts on `{ run, seq }`, so a batch sent again after a failed write is not stored twice. A batch
  the database refuses goes back to the ring, which bounds what it waits to send by `linesPerRun` (2,000), and the
  warning is said once per outage, because it is itself queued for the database that just refused it.
- **The run going now is read from memory.** The Logs tab is the screen you open when something is wrong, and the
  database may be the thing that is wrong, so `/analytics/logs` without a `run` reads the ring and
  `/analytics/logs/runs` lists this run first whatever the database says, answering `pastUnavailable` when it
  cannot read the rest. A history that could not be started costs the history, never the bot. **Refresh**
  reads the run shown and the list again at once and says so; a read that fails, by hand or on the timer, says why
  beside it while the lines already read stay on screen (`RefreshLogs`), since an error page in their place would hide
  them exactly when they are wanted.
- **Search is literal and spans every run.** The ring and `readLogLines` both match the message and the stringified
  context, so a guild id or an error reference finds every line about it, and a search is escaped before it becomes
  a pattern, so `(` or `.*` finds those characters. The list shows a field as its name and its value, so
  `logFieldPattern` in `shared/src/logs.ts` lets `guildId=9…` find the `"guildId":"9…"` it is kept as. The runs list counts what the search finds in each run at the
  level chosen (`matched`), which is how an old failure's reference is found without opening six runs.
- **Lines that say the same thing are shown once, with a count, until Every line is chosen** (`?lines=all`). The same is
  one rule, `logGroupId` in `src/lib/bot/logGroups.util.ts`, for lines in memory and stored ones: the level, the tag and
  sentence, and the first error's name, code, status and message and those of its `cause`, once ids, references, dates,
  numbers and durations are taken out. Fields never split a group, or each `[API_REFUSED]` line would be a group of its
  own; the exceptions are in `ABOUT`: the part of the bot a line is about (`command`, `event`, `handler`, `step`,
  `where`) and why it was written (`code`, `status`, `reason`), since a sentence often says to read that field. A number
  that names a failure stays: an HTTP status, an error's code, a port. The count is of lines, so a throttled failure
  happened more often than it says (`repeatedSince`). `/analytics/logs/groups` groups every matching line of the run,
  never the page shown, and `/analytics/logs?group=&until=` reads one group's lines up to the one its row shows, which
  the tab asks for, naming the run, when it is opened and again when it has a newer one. The id is a hash, so an open group survives the refresh. It is worked out once a line: 2,000 lines
  take about 15 ms the first time and under 1 ms after.
- **Deleting goes through `UndoProvider`, and Delete my data reaches every run.** `DELETE /control/logs/:runId`
  deletes a past run whole and empties the run going now, and is audit-logged as `logs.delete`. `eraseAccount` drops
  every line that mentions the person's id from the ring, from what it has not sent, and from every stored run
  (`forgetInLogs`). The privacy notice says all of this (`legal.logConsoleP1`, `legal.retentionL22`) and
  `LegalPage.test.tsx` pins both numbers to `LOG_LIMITS`.

**The audit trail records what was done with the bot and the dashboard, for 30 days.** One `activitylog` row per
command run or refused, button, menu or form, dashboard change and console action, deleted by a TTL index after
`ACTIVITY_LIMITS.keepDays`. It is bot-wide on purpose, like the blacklist: a row names its server when it has one,
but only the bot's owners read it, on the Audit trail tab. It is not the per-server audit log a server's managers see.

- **Recording never costs a command.** `activityRecorder` in `src/lib/bot/activityLog.util.ts` queues each entry in
  memory, synchronously, and writes the queue every five seconds through `client.timers`, and once more at shutdown.
  The switches are read once a flush, not once an entry: reading them per entry once made a dashboard save wait on
  the database. A write the database refuses goes back to the front of the queue, which drops its oldest past
  `ACTIVITY_RECORDER.maxWaiting`, those a switch governs first, so a flood of clicks cannot push out an attempt at
  an owner-only command; the warning is said once per outage and the recovery once. A refused command is queued
  before the refusal is sent, since an expired interaction or a channel the bot cannot write in refuses the answer.
  The driver gives each entry its `_id` as it sends it, so `appendActivity` counts a duplicate key as written: a
  batch that landed in part would otherwise be refused on every retry and never leave the queue.
- **Four switches, and three things no switch turns off.** Commands, buttons and forms, dashboard changes and direct
  messages are switched on the Control tab and kept in the global `botsettings` row, read through
  `getActivitySettings`, which fills a missing switch from `ACTIVITY_DEFAULTS` in that one place. An owner-only
  command, anybody's refused attempt at one and everything done in this console are recorded whatever they say:
  knowing who tried `/eval` is the reason the trail exists.
- **What was sent is kept, within limits.** A command's options come from `givenOptions`, the same reader the command
  log uses, so an `unlogged` option is named and its value never is. A value is cut at `ACTIVITY_LIMITS.maxValue`
  characters, or `maxCode` for an owner-only command, whose code is the thing to read. A button, menu or form is
  kept as its custom ID's prefix and action, never its arguments, and never what was typed into a form.
- **A refused or failed entry says why.** `reason` is a code from `ACTIVITY_REASONS`: one of `REFUSAL_REASONS`, which
  the usage figures count as well, `not_yours` for a press on somebody else's panel, or one of `FAILURE_REASONS`, kept
  apart so a failure never counts as a refusal. `detail` is what the code leaves out, in English, such as the
  permission that was missing or how long a cooldown had left; with no code, a feature refused in its own words and
  `detail` is them. `reference` finds an unexpected failure in the Logs tab, and the entry links there. Every gate in
  `checks.ts` answers with a `Refusal` holding all of it, a button or form throws one with `refusalError` rather than
  answering it, which once recorded the press as having worked, and `runCommand`, `runButton` and `answerFailure` hand
  back how it ended as a `Why` (`src/core/why.ts`). What the dispatchers stop themselves is recorded too: a
  switched-off feature, the database away, a right-click's gate.
- **Why is kept in plain words, without what was typed.** `keptWhy` in `src/lib/bot/whyText.util.ts` is the one place it
  is made, for the trail and the command log alike. A feature's message can repeat an `unlogged` option, what a form was
  given or who a custom ID names, so those come back out of it as `[not kept]`: IDs and names anywhere, and typed words
  inside quotes, bold or code, or five in a row. **So a refusal repeats what was typed only in one of those**; a lone word
  taken out of a fixed sentence would show by its gap what was typed. Then mentions,
  times, commands and emoji are written out as words (`spelledOut`), since the page would show an ID and a unix time,
  secrets are scrubbed and it is cut at `ACTIVITY_LIMITS.maxDetail`. Only an entry that has a `detail` or a `reference`
  stores the field; `activityPage` reads a missing one as null, as it does for entries from before they were kept.
- **The dashboard is mirrored at one point.** `write()` in `src/api/audit.ts` records the trail entry after the
  server's own audit entry is written, so a route cannot record one and forget the other, and an entry made by a
  command is not recorded twice. A change with no server is a console action.
- **Who and where stay off the address bar.** The tab narrows to a person or a server from component state, never
  the URL, the same as the run history. Its last-day figures are a second read, so their failure leaves the trail.
- **Direct messages are kept 90 days, never from mod mail.** `directMessageLog` stores a direct message
  (`recordDirectMessage`) while the Direct messages switch is on or `CHANNEL_DM_LOG` is set, and skips one sent in an
  open mod mail conversation, which belongs to that server's staff. A TTL index on `createdAt` deletes it after
  `DIRECT_MESSAGE_LIMITS.keepDays`. A new row's `messageId` is the message's own ID and `postId` the log channel post;
  a row from before this kept the post's ID in `messageId`, so `findDirectMessage` looks for either. A row the
  JavaScript bot wrote has `timestamp` and `attachmentsData` and no `createdAt`, `authorTag` or `attachmentUrls`, so
  every read goes through `shownDirectMessage`; a page that read `createdAt` raw answered 500 for every owner who had
  one. Start-up gives such a row a `createdAt` (`dateUndatedDirectMessages`), since the TTL index never sees a row
  without one and would keep it for ever. A reply from the console goes through `replyToDirectMessage`, answers 409
  `dms_closed` when the person takes no direct messages from the bot or Discord no longer has the account, and is
  audited as who was answered, never the words.
- **Delete my data reaches both.** `eraseAccount` deletes the person's `activitylog` rows and the entries still
  queued (`activityRecorder.forget`), and their direct messages with the rest of `dmlogs`. A write already under way
  leaves them out, it is waited for (`activityRecorder.settled`) before the deletion, and a refused batch is not held
  for them, so nothing of theirs can land after the erasure. For `ACTIVITY_RECORDER.quietAfterErasureMs` afterwards
  nothing of theirs but an owner-only command is recorded: the form that erased them is recorded once its handler
  returns, and a record of who erased themselves is the one that must not be left. The privacy notice says
  all of this (`legal.auditTrailP1`, `legal.messagesP3`, `legal.retentionL6`, `legal.retentionL25`), and
  `LegalPage.test.tsx` pins both numbers to `ACTIVITY_LIMITS` and `DIRECT_MESSAGE_LIMITS`.

**The runtime tab checks what a host gets wrong without knowing it.** `HostChecksCard` shows `DASHBOARD_BASE_URL`,
any problem `addressProblems` finds in it (a local address while the dashboard listens on the network, or plain
`http` on a public name), the names requests were refused under, and whether cards can draw emoji and Chinese,
Japanese or Korean (`cardFontStatus`: the host's own fonts, the bundled fallback, or neither). Start-up warns about the
address too, so a host that never opens the console still hears of it.

**Bot activity shows the hosting partner link's clicks by placement** when a partner is set or a click was counted:
the home page, the sidebar, `/bot info`, `/help`, the greeting and the mention reply, read from `partner_click`'s
`from` property. They are the copy's own numbers, whatever the partner's reporting says.

**Testify never phones home.** The runtime tab reports the version it is running and links the releases page; it
does not check for a newer one. A self-hosted bot that contacts a server on a timer is not something to ship by
default, and the tab says so in as many words.

**No chart library.** `DayBars` is a `<span>` per day with a height, read out through `ChartReadout`, and the numbers
behind it are a real `<table>` in a `sr-only` `<figcaption>`. The first load is already past the 200 kB gzipped it
was held to — the vendor and React chunks are about 209 kB, and the English dictionary another 60 — which is the reason,
and a bar is a div with a width.

`UsageBars` puts its bar **behind** the row rather than beside it, so a long label is never squeezed by the
value — but a proportional fill then ends wherever the number says, which on a short bar is the middle of a
word: "Prefix commands" read as "Prefix" being highlighted and the rest clipped. The bar's last 24px are masked
to transparent (`mask-r-from-[calc(100%-1.5rem)]`), so it fades out instead of cutting. The length still encodes
the value; the ranking and the printed number are what carry it precisely. A row's label and its detail wrap rather than
truncate, because on a phone the ellipsis took the detail line's failure count. Every usage panel is `min-w-0`: as a
grid item it otherwise took the width of its longest unbroken label, which held the console at 586px on a 320px phone.
