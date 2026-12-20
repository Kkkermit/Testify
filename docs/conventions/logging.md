# Logging

Two separate jobs. Keep them apart.

**Transport — `src/core/logger.ts`.** `pino`, level from `LOG_LEVEL`, pretty and colourised when
`process.stdout.isTTY`, structured JSON when it is not. The JSON names the level (`"level":"error"`), not pino's number:
Railway and most collectors read a number as nothing and filed every error as info.

- **`no-console: "error"`** in application code (off in `scripts/` and tests). Use `client.logger`.
- **Pass the error as structured context, never as a second string:**
  `logger.error({ err: toError(error) }, "[BAN] Failed to ban member")`. The original's logger took one argument
  and silently discarded the error object at five call sites, losing every stack trace.
- **Message convention:** `[SCREAMING_SNAKE_TAG]` then a sentence-case sentence that usually ends with
  remediation advice. `[X]` a notice, `[X_ERROR]` a failure, `[X_SUCCESS]` a completion.

  ```
  [DATABASE] No MongoDB URL has been provided. Skipping database connection.
  [BAN] Failed to DM user. This can happen when their DM's are off, or the user is a bot.
  ```

- **Never log a token, a connection string, or a full env dump.** Redaction in `src/core/logRing.ts` is the net, not
  the rule: every line, on the terminal as in the owner console, goes through `redact` and `scrubSecrets`, and the
  error channel's post and the start-up failure box through `scrubSecrets`, so a secret inside an error's text is
  replaced before anybody reads it.
- **Do not put per-frame noise at `warn`.** A broken stream once emitted an error per frame, and matching it at
  `warn` buried the single line naming the cause under hundreds of duplicates. Warn on decisive failures; leave
  the rest at `debug`.

**Presentation — `src/core/terminal.ts`, `src/lib/bot/startup.util.ts` (the boot report),
`src/lib/bot/startupFailure.util.ts` (`explainStartupFailure` and `exitOnFatalClose`) and `src/lib/bot/banner.util.ts`.** What
a person reads while the bot starts is `process.stdout.write`-n directly, **never through the logger**, and every
script draws with the same `painter`, `box`, `badge` and `stepLine`. Three things about it are load-bearing:

- **`colourEnabled()` is the one colour decision.** `NO_COLOR` wins, then `FORCE_COLOR`, then whether the stream
  is a terminal. `npm run dev:all` reads each half through a pipe and sets `FORCE_COLOR`, which is the only reason
  its banner is coloured — and a development bot always prints pretty log lines rather than JSON, whatever the
  colour, while production without a terminal writes JSON for a collector. `docker-compose.yml` sets `tty: true`
  because `docker compose logs` is read by a person.
- **Start-up is a list of steps, and a failure is a box, not a stack.** `BootReport` prints a line per step as it
  finishes — settings, database, modules, commands, dashboard, Discord — so a slow or failing one shows where it
  happens. `explainStartupFailure` turns `EnvError` (each unset variable with where to find it), `SetupError`, and
  Discord's 401, 10002 and 50001 into advice; only an error it does not recognise keeps its stack, because that is
  a bug. `exitOnFatalClose` catches gateway close codes 4004 and 4014: without it a bot missing the privileged
  intents logged one line and then waited for ever, never becoming ready. **A signal partway through start-up ends
  it quietly.** `shutdown()` closes the database while `main()` is still starting, so a reload mid-start used to
  print "connected", then the log history failing and the connection "lost" — what its own shutdown had done. The
  report is built with `stopWhen(isShuttingDown)`: it prints nothing once shutting down, its next step throws
  `StartupStopped`, and `main().catch` leaves the exit to `shutdown()`. A disconnect `disconnectDatabase` asked for is
  never reported as a lost connection.
- **Boxes are measured, not guessed.** `visibleWidth` strips colour codes and counts `\p{Emoji_Presentation}` as
  two columns and everything else as one; counting a range of code points put `➜` at two, which pushed the right
  edge of one line out. Keep every box line under 80 columns, which is why the hints are short.

`bannerLines()` is pure and unit-tested, `printBanner()` writes once.

**Log channels are the third job: posts the operator reads in Discord.** Each `CHANNEL_*_LOG` is optional and off
while blank. `CHANNEL_ERROR_LOG` gets command failures with their reference, `CHANNEL_GUILD_LOG` servers the bot
joins and leaves, `CHANNEL_DM_LOG` direct messages to the bot (never one in an open mod mail conversation), and `CHANNEL_BUG_REPORT_LOG` and
`CHANNEL_SUGGESTION_LOG` what `/bug-report` and `/suggest` send. Each is a channel ID, posted to through
`postToLogChannel`; both feedback commands once handed that ID to `WebhookClient` as a URL, which refused it, so
neither had ever delivered, and `feedback.test.ts` now pins the channel each one uses.
**The DM log's buttons belong to the bot's owners.** `dmLogMessage` in `dmLog.util.ts` draws the post, and
`buttons/dmLog.ts` swaps it for the sender's details and back — rebuilt from the stored message by the post's own id
(`findDirectMessage`), so nothing rides in the custom ID — and sends **Reply** to the sender as the bot. The handler is
not `ownerOnly`, whose last-argument rule would admit only the sender; it checks `client.isOwner` itself, since a
reply speaks as the bot. The same messages are kept for the owner console's Audit trail tab for 90 days, with or
without the channel; [owner-console.md](dashboard/owner-console.md) has the rules.
`CHANNEL_SLASH_COMMAND_LOG` and `CHANNEL_PREFIX_COMMAND_LOG` log every command run, one per surface.
`logCommandUse` queues an entry in memory and `flushCommandLog` posts each queue every five seconds, an embed per
run, within Discord's limits of five messages a flush, ten embeds a message and 6,000 characters across them, and
once more at shutdown. A backlog past `COMMAND_LOG_LIMITS.maxWaiting` drops its oldest entries and says how many.

**Every log post says who and where the same way**, through `logFields.util.ts`: the person's avatar, mention,
username, id and account age, and the server and channel by name and id. The log channel usually sits in another
server, where a mention renders as nobody, so the name is always written out beside it. A run's options are read by
`givenOptions` in `src/core/command.ts` from the command's own declaration, on both surfaces, and appear in the
command log and in an error post. **An option marked `unlogged: true` is named but its value never is** — `/ask`'s
question, because the privacy notice promises it is not kept. The notice names both logs
(`legal.commandsL3`, `legal.commandsL6`); change it with them. The error post carries the triage buttons
(`triageRow`), which recolour it pending, solved or unsolved.

**Owner-only commands refuse everybody else before anything else is asked, and say so.** `checkCommand` tests
`ownerOnly` first — ahead of the pause, the blacklist and the switches — so an attempt is always refused as that and
always recorded: `reportOwnerAttempt` logs it at `warn` as `[OWNER_COMMAND]` with the options tried, and posts it to
`CHANNEL_EVAL_LOG`, falling back to `CHANNEL_ERROR_LOG`, at most once a minute per person and command with a count of
the tries held back. `/eval` checks `client.isOwner` again inside `run`, so nothing that reaches it by another road can
run code, and every run it does make is logged as `[EVAL]` and posted with its full code — attached as a file when it
is too long for the embed — the output, redacted by `scrubSecrets` with every value `secretValues` lists (a name
pattern once missed all four Shardlens keys), and the time taken. An owner-only command is registered with
`default_member_permissions` of `0`, so only a server's administrators see it in the slash menu at all, and they are
refused like anybody else. None of this is a bypassable layer: `DISCORD_OWNER_IDS` is the only thing that opens it.

Glyphs: `✓` done, `↻` in progress, `⚠` warning, `➜` a measurement. Rules are `"═".repeat(n)` heavy,
`"─".repeat(n)` thin. Emoji in the banner must be **2 columns wide** or the alignment breaks — 🗃 (U+1F5C3) is
text-presentation and 1 column, which is why it was swapped for 📂. There is an `ICONS` map and a test.
