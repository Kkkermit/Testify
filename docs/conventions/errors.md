# Errors

```ts
import { UserFacingError } from "@core/errors";

if (!account) throw new UserFacingError("You do not have an account yet. Use `/economy create`.");
```

- **`UserFacingError`** — the message is shown to the user verbatim. Use it for anything they did wrong or can
  fix. Write it as advice, not an accusation.
  Discord's bold and code marks are fine in it: the API takes them off (`withoutMarks` in `@lib/format`), since
  the dashboard shows a message as plain text.
  The audit trail keeps the message as why it was refused. A refusal with a reason of its own, or worded in the reader's
  language, gives one as the second argument (`because("bot_lacks", needsPermissions(missing, channel))`), and a gate's
  `Refusal` is thrown with `refusalError`. A panel redrawn with the refusal on it throws `toldInPanel`, which answers
  nothing more; returning instead records the press as having worked. Repeat what somebody typed only in quotes, bold or
  code, which is where the trail looks for it to take it out.
- **Any other throw** is a bug: caught by `runCommand`, logged with its stack and with who ran it, where and how long it
  took as fields, and the user gets a generic apology.
- **Never interpolate a raw error into a user-visible embed.** It leaks internal paths and can exceed the
  4096-character description limit.
- **Never swallow an error into a `.catch()` that only logs** and then continue on a possibly-undefined value.

**Every error reaches only the person who ran the command.** `tell` in `src/core/errors.ts` is the one way a
failure is answered, and it picks the private route for whatever has already happened: an ephemeral reply, an edit
of a deferral that was already ephemeral, or — when a public "thinking…" is showing — deleting it and following up
ephemerally, because editing it put the error in front of the channel. A button's deferred update is left alone
and followed up privately, since editing it would replace the message the button sits on. `ephemeral` is null
until a reply is deferred and stays null after `deferUpdate`, which is how the three are told apart — read out of
discord.js's `InteractionResponses.js`, not assumed. A prefix command has no private reply at all, so its errors and
refusals use `replyBriefly`, a reply that deletes itself.

**An unexpected failure tells the reader it was not their doing and gives them a reference.** `errorReference()`
is six characters, written into the log line and the error channel post beside the stack, and shown to the reader
with a pointer to `/bug-report` — so a report can be matched to the failure it describes.

**An outside service that fails is a `ServiceError`.** One that did not answer, refused at a limit or answered 5xx is its
own to put right, so it is a `warn` tagged `[SERVICE]`; any other answer, or one in a shape the bot does not know, means
the bot's request is wrong and is an `error` tagged `[SERVICE_ERROR]`.

## The database goes away

**Nobody waits on a database that is not there.** The driver looks for one for ten seconds, and Discord closes an
interaction after three. So the listeners ask first: `databaseBack()` gives a lost connection a second and a half to
return, as it does while a cluster picks a new primary, and then answers every command, button, form and right-click
action with `databaseDown`. Message handlers wait the same way, then do not run at all, except one that sets
`withoutDatabase`. The API answers a signed-in request with a 503, `database_unreachable`, but the website's own public
routes sit before the session and stay open. `ReadCache` goes on serving what it last read.

**An outage is one line, whatever fails with it.** Every place that catches a failure asks `reportDatabaseTrouble`
(`src/core/databaseDown.ts`) first: it logs `[DATABASE_ERROR]` once every ten minutes with how much has failed since, and
does the same for a database that is full. A full one still reads, so nothing that only reads may fail with it: the
dashboard stays open and a write answers 503, `database_full`.

## The process stays up

**Nothing after startup may end the process.** A bot serving many servers must not go dark because one handler threw,
and the dashboard must not disappear because one request did. `uncaughtException`, `unhandledRejection`, the client's
own `error` and `shardError` events, and every scheduled job all route into `reportSurvivable()` in
`src/core/resilience.ts`, which writes the failure down and returns. Only a signal, or the owner console's Shut down,
calls `shutdown()`. **Shutting down is a list of steps, each on its own and each given `SHUTDOWN_STEP_MS` (three
seconds), within `SHUTDOWN_MS` (seven) for them all**, so one that throws or never settles is logged as
`[SHUTDOWN_ERROR]` and the rest still run: `server.close()` waits for every open request, so a single slow one could
hold the dashboard step until Docker's kill ten seconds later, leaving the database open and the command log and audit
trail unwritten. The limit on all of them is for a database that is away, which holds several steps at once.

Node's warning about `uncaughtException` — that the process may be left holding state nothing can vouch for —
is real, and this is a deliberate trade: for a bot, an instance that is mostly working beats one that is off.

Four things follow, and they are what keep this from being the anti-pattern it looks like:

- **Contained is not unnoticed.** Anything caught here is logged at `error` with its stack and a scope, and the
  line says the bot is still running so a reader knows the state they are in. A background job that catches and
  says nothing is still wrong — `TimerRegistry` reports every failure under `JOB_<NAME>`. The one exception is a
  gateway handshake Discord answers with a 5xx (`gatewayRefusal`): that is Discord's outage, discord.js reconnects
  on its own, so it is one `warn` saying so, throttled like the rest. A 4xx stays an error, because it is ours.
- **Repeats collapse.** A broken gateway handler can throw hundreds of times a second, and the same line that often
  buries the cause. `ErrorThrottle` (`src/core/errorThrottle.ts`) logs the first occurrence, then a summary carrying how
  many were swallowed: after a minute, then two, then four, up to an hour, since a job that failed every minute wrote
  the same line 1,440 times a day. An hour without it starts it again. It is bounded, so a message embedding a unique id
  cannot grow it forever.
- **Startup is the exception.** `main().catch()` in `src/index.ts` still exits. A bot that never connected has
  nothing to keep alive, and a process that stays up looks healthy to a supervisor while answering nobody.
- **Optional things retry rather than give up.** A busy port takes the dashboard down for one restart, not for
  the rest of the run: `startApi` retries `EADDRINUSE` five times before it reports the advice.
