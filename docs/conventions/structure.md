# Project structure

Grouped by **technical role first, then domain**. One feature is spread across layers; that is intended.

```
src/
├── index.ts              Entry point. One async main() that awaits each step in order.
├── core/                 The framework, no domain logic.
│   ├── client.ts         TestifyClient — subclasses discord.js Client, declares its own fields
│   ├── loader.ts         Finds and registers everything from disk. Globs live here.
│   ├── command.ts        Command + CommandInput contract, defineCommand, asSubcommand
│   ├── commandLocales.ts The menus' translations, read from assets/locales/commands
│   ├── language.ts       Which language a reader gets, and `say` for the shared replies
│   ├── prefix.ts         The ONLY file that knows prefix commands exist
│   ├── button.ts         Button contract, defineButton, customId / parseCustomId
│   ├── contextMenu.ts    Right-click action contract, defineContextMenu, buildContextMenu
│   ├── event.ts          defineEvent
│   ├── message.ts        Message-handler contract (automod, counting, levelling XP …)
│   ├── checks.ts         Gates: permissions, cooldowns, guildOnly, ownerOnly, nsfw
│   ├── answered.ts       When a command first answered, which is where its time stops
│   ├── rateLimiter.ts    So many a minute for one key, for the API and anything a press sends
│   ├── errors.ts         UserFacingError, toError, runCommand wrapper
│   ├── errorThrottle.ts  The first of a repeated failure, then one summary a minute
│   ├── logger.ts         pino: JSON for a host, or a drawn line for a person
│   ├── logLine.ts        How a person reads a line: tag, commands, ids and times in colour
│   ├── resilience.ts     Where every unhandled failure lands, logged once and then summarised
│   ├── databaseDown.ts, storageFull.ts   One warning for an outage or a full database, however much it breaks
│   ├── logRing.ts        This run's log lines in memory, redacted, for the owner console
│   ├── terminal.ts       Colour, boxes and step lines for what a person reads in a terminal
│   ├── brand.ts          The bot's display name, for code with no client to ask
│   ├── shutdown.ts       Graceful shutdown + signal handlers
│   ├── paths.ts          Path resolution from __dirname (never the CWD)
│   └── index.ts          Barrel
├── config/               Constants. Zero runtime logic.
│   ├── env.ts            EVERYTHING from process.env, zod-validated. Nothing else reads env.
│   ├── categories.ts     The category union — single source of truth
│   ├── constants.ts      Fixed operational values (ECONOMY, cooldowns …)
│   ├── instance.ts       testify.config.json: links, operator, default prefix, brand colours
│   ├── settingProblem.ts What a wrong setting says to the person fixing it
│   ├── theme.ts          Colours and emoji
│   ├── languages.ts      The bot's eight languages and the Discord locales each answers
│   ├── replies.ts        The refusals and apology every command shares, in each language
│   ├── permissionNames.ts What each language calls the permissions a refusal names
│   └── strings.ts        User-facing copy
├── commands/<category>/  One file each. Deeper `subcommands/` folders are NOT auto-loaded.
├── events/               Handlers in command, community, create, logging, ready and message
├── buttons/              Component handlers, keyed by custom-ID prefix
├── menus/                Right-click actions, on a member or a message
├── lib/                  Helpers in domain folders, each behind its own index.ts barrel
│   ├── discord/          components, containers, embeds, reply, pagination, channel pickers
│   ├── format/           numbers, durations, amounts, and the English for a shared refusal
│   ├── canvas/           the drawing primitives and every image card
│   ├── bot/              runtime, identity, pause/shut down, usage, status, command catalogue and runner
│   ├── infra/            outbound HTTP, what it learns about each service, and the secret box
│   ├── support/          the help desk: articles, search, the leak guard and the optional model picker
│   ├── casino/           the games' rules, the wallet flow, the card hands and every casino message
│   ├── roles/            role menus, and who may have the bot hand out which role
│   └── economy/ levelling/ moderation/ music/ settings/ welcome/ giveaways/ tickets/ info/ games/
│       reminders/ ideas/ starboard/ tempVoice/ afk/ polls/ autoResponders/ scheduledMessages/ birthdays/ raid/
│       honeypot/ site/ notices/ account/ appeals/ modmail/ invites/
├── database/
│   ├── connection.ts, indexes.util.ts
│   ├── models/           Mongoose schemas, one file per feature
│   ├── repositories/     Query layers, one per feature. Commands never touch a model directly.
│   └── readCache.util.ts, duplicateKey.util.ts, recordFilter.util.ts, query.util.ts — what every repository shares
├── jobs/                 Scheduled jobs (lottery, income, bot stats, softbans, heartbeat, casino hands, reminders,
│                         scheduled messages, join-to-create channels, birthdays, music download folders, thumbs up)
├── api/                  The website's and the dashboard's HTTP API — see docs/conventions/dashboard/.
└── healthcheck.ts        What the Docker image's HEALTHCHECK runs

tests/                    Mirrors src/. The dashboard's sit beside its code.
└── helpers/              mocks.ts, mongo.ts, containers.ts (shared harness — not tests)
scripts/                  One-off tooling. `no-console` is off here.
shared/                   npm workspace @testify/shared — types and zod both surfaces import
dashboard/                npm workspace — the Vite + React SPA
docs/                     Every document but AGENTS.md. Start at docs/README.md
├── commands.md           Generated by `npm run docs:commands`. Never hand-edited
├── images/bot/           The bot's card images. Generated by `npm run docs:images`
├── conventions/          The rules behind AGENTS.md, one file per topic; decisions/ and dashboard/ inside
└── dashboard/            The dashboard's guide and the README's screenshots
```

**Categories:** `community`, `economy`, `casino`, `fun`, `games`, `info`, `levelling`, `moderation`, `settings`,
`music`, `tickets`, `giveaway`, `developer`, `owner`. Defined `as const` in `src/config/categories.ts` with a derived
union type, so a mistyped category is a **compile error**. Adding a category there is all that is needed for
`/help` to pick it up.

## Where to look for a given job

| I want to…                                 | Go to                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Add or change a command                    | `src/commands/<category>/*.command.ts`                                                                                 |
| Let a host switch a feature off            | `shared/src/botFeatures.ts` — one declaration per feature, see [switching features off](decisions/feature-switches.md) |
| Add or change a right-click action         | `src/menus/*.menu.ts` — see [right-click actions](decisions/right-click-actions.md)                                    |
| Change how commands are found              | `src/core/loader.ts` (the globs)                                                                                       |
| Change a permission or cooldown gate       | `src/core/checks.ts`                                                                                                   |
| Change how prefix commands parse           | `src/core/prefix.ts` — the only file that knows they exist                                                             |
| Build a button/select/modal                | `src/lib/discord/components.util.ts`                                                                                   |
| Check the bot can post in a channel        | `src/lib/discord/channels.util.ts` — `missingToPost`, the one rule for it                                              |
| Build a Components V2 message              | `src/lib/discord/containers.util.ts`                                                                                   |
| Build an embed                             | `src/lib/discord/embeds.util.ts` (nothing else may `new EmbedBuilder()`)                                               |
| Draw an image card                         | `src/lib/canvas/canvas.util.ts`, then a `*Card.util.ts` beside it                                                      |
| Put text on a card                         | `src/lib/canvas/text.util.ts` — bundled fonts, per-character fallback                                                  |
| Change how XP or level rewards work        | `src/lib/levelling/levelling.util.ts` — pure rules, no database                                                        |
| Reply to an interaction                    | `src/lib/discord/reply.util.ts`                                                                                        |
| Format a number, duration, time            | `src/lib/format/format.util.ts`                                                                                        |
| Query the database                         | `src/database/repositories/*.ts` — never a model directly                                                              |
| Add an env variable                        | `src/config/env.ts` + both `.env*.example` + `scripts/setupQuestions.ts`                                               |
| Change user-facing copy                    | `src/config/strings.ts`                                                                                                |
| Translate a command's menu text            | `assets/locales/commands/<lang>.json`, after `npm run i18n:commands`                                                   |
| Change a refusal every command shares      | `src/config/replies.ts`, in all eight languages at once                                                                |
| Add or change a help article               | `assets/support/*.md` — the suite checks it against the real bot                                                       |
| Change a colour or emoji                   | `src/config/theme.ts`                                                                                                  |
| Add a scheduled job                        | `src/jobs/*.util.ts` + `events/ready/scheduleJobs.event.ts`                                                            |
| Change what the status page checks         | `src/lib/bot/status.util.ts`, thresholds in `shared/src/status.ts`                                                     |
| Change how the owners' notifications work  | `src/lib/notices/` — `/bot-notifications`, the hint and the web share it                                               |
| Share logic between a command and a button | `src/lib/<domain>/*Actions.util.ts` (e.g. `economyActions.util.ts`)                                                    |
| Change what a music control does or says   | `src/lib/music/musicControls.util.ts` — `/music` and the buttons share it                                              |
| Change how a ticket opens or closes        | `src/lib/tickets/ticketFlow.util.ts` — the button handler only answers                                                 |
| Change a casino game's odds or payouts     | `src/lib/casino/<game>.util.ts` — pure rules, randomness passed in                                                     |
| Draw a casino animation                    | `src/lib/canvas/*.util.ts`, encoded by `gif.util.ts`                                                                   |
| Cache a read that many callers share       | `src/lib/infra/timedCache.util.ts`; a setting read per message: `ReadCache`                                            |

## The panel renderers in `src/lib`

Each is a pure state→message function paired with a handler in `src/buttons/`. Copy the closest one.

| Renderer                      | Handler                        | Pattern it demonstrates                                    |
| ----------------------------- | ------------------------------ | ---------------------------------------------------------- |
| `shopScreen.util.ts`          | `buttons/shop.ts`              | Paged catalogue, per-item buttons, confirm step            |
| `auditPanel.util.ts`          | `buttons/auditLog.ts`          | A home screen, one per group and one per event             |
| `levelPanel.util.ts`          | `buttons/levelling.ts`         | Tabs, per-row cycle buttons, pre-ticked role/channel menus |
| `balancePanel.util.ts`        | `buttons/balance.ts`           | Hub panel, read-only mode for other users                  |
| `moneyPanel.util.ts`          | `buttons/money.ts`             | A step that returns to the panel it was opened from        |
| `inventoryScreen.util.ts`     | `buttons/inventory.ts`         | Per-row action button, paging in the custom ID             |
| `settingsScreen.util.ts`      | —                              | Generic settings rows, each with the control that edits it |
| `treasurePanel.util.ts`       | `buttons/treasure.ts`          | Rows whose Change opens a form, and a reset that asks      |
| `musicPanel.util.ts`          | `buttons/music.ts`             | Live state: re-reads the session on every press            |
| `musicSystemPanel.util.ts`    | `buttons/music.ts`             | A switch and a pre-ticked role select, applied immediately |
| `casinoPanel.util.ts`         | `buttons/casino.ts`            | A picture per state, re-read from the database every press |
| `casinoSettingsPanel.util.ts` | `buttons/casinoSettings.ts`    | A switch, a toggle per game and a pre-filled modal         |
| `roulettePanel.util.ts`       | `buttons/roulette.ts`          | A shared post anybody presses, redrawn from the round      |
| `roleMenuPanel.util.ts`       | `buttons/roleMenuAdmin.ts`     | A list of records, each opening its own editor             |
| `ideaPanel.util.ts`           | `buttons/idea.ts`              | A public post anybody presses, with staff-only buttons     |
| `tempVoicePanel.util.ts`      | `buttons/tempVoiceSettings.ts` | A setting with a button that makes the thing it points at  |
| `autoResponderPanel.util.ts`  | `buttons/autoResponder.ts`     | Every record in one select menu, each opening its editor   |

Image cards are the other half of the UI: `canvas.util.ts` holds the primitives, `rankCard.util.ts` draws
`/rank`, `boardCard.util.ts` draws both leaderboards, and `welcomeCard.util.ts` the join card. Each keeps its
layout maths in pure exported functions (`rankCardText`, `barFill`, `boardHeight`) so the parts that can be
wrong are tested without a canvas or a network. `drawAvatarOrInitial` falls back to a lettered circle, so a card
still renders when Discord's CDN is unreachable.
`native.util.ts` is the only file that loads `@napi-rs/canvas`, at the first card, since the library and its fonts take
about 35 MB; everything else imports its types.

**A panel writes on every press** (`levelPanel`, `settingsScreen`, `auditPanel`): it re-reads the record, changes only
what was pressed and redraws. There is no Save button in Discord, because a draft held in a message writes back what
somebody else changed since it was opened.
