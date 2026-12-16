# AGENTS.md — working on Testify

Everything needed to work on this repo: how the bot is built, how to run and test it, the conventions, and the
rules that have been agreed over time. Read this first. It is written so that anyone — a person or a coding agent —
arriving with no memory of previous sessions can make a correct change and commit it. `CLAUDE.md` only points
here, so every agent reads the same rules.

> [!IMPORTANT]
> Two companion documents, both authoritative in their own area:
>
> - [`docs/dashboard/guide.md`](docs/dashboard/guide.md) — the dashboard's practical detail: its layout, the edits
>   a new screen takes, its components and how a screen is checked. [§24](#24-the-dashboard) wins where they overlap.
> - [`docs/commands.md`](docs/commands.md) — the command list. **Generated. Never hand-edit it**; run
>   `npm run docs:commands`.

**The `testify-*` skills in [`.claude/skills`](.claude/skills/README.md) turn this file into procedures**: finding
your way around, what a new feature has to reach, the scripts, verifying a change, branches and pull requests,
dependencies, releasing, translations and checking a screen in a browser. Most carry a script that does the job in one
call (`find.mjs` for the file behind a command or URL, `ci.mjs` for a branch's failing jobs, `prove-red.mjs` for a
mutation). They point back here rather than repeating it, so this file stays the authority; when a rule here changes,
change the skill that walks through it.

---

## Contents

1. [What this project is](#1-what-this-project-is)
2. [Getting set up](#2-getting-set-up)
3. [Running, testing, verifying](#3-running-testing-verifying)
4. [Project structure](#4-project-structure)
5. [How a command runs, end to end](#5-how-a-command-runs-end-to-end)
6. [Naming conventions](#6-naming-conventions)
7. [Import aliases and barrels](#7-import-aliases-and-barrels)
8. [Adding a command](#8-adding-a-command)
9. [Adding an event](#9-adding-an-event)
10. [Adding an interactive panel](#10-adding-an-interactive-panel)
11. [Components V2](#11-components-v2)
12. [Multi-guild rules](#12-multi-guild-rules)
13. [Data layer](#13-data-layer)
14. [Config and environment](#14-config-and-environment)
15. [Logging](#15-logging)
16. [Errors](#16-errors)
17. [Testing](#17-testing)
18. [Lint, format, style](#18-lint-format-style)
19. [Committing and branching](#19-committing-and-branching)
20. [CI](#20-ci)
21. [Decisions already made — do not relitigate](#21-decisions-already-made--do-not-relitigate)
22. [Anti-patterns that must not come back](#22-anti-patterns-that-must-not-come-back)
23. [Working style expected here](#23-working-style-expected-here)
24. [The dashboard](#24-the-dashboard)

---

## 1. What this project is

**Testify v2** — a multi-purpose Discord bot, written as a full TypeScript rewrite of the original JavaScript
bot. discord.js v14, MongoDB via Mongoose, Node ≥ 24.11.

The defining architectural decision: **one command object serves both the slash and the prefix surface.** The
original had two near-duplicate implementations of every command; here a command is written once against the
`CommandInput` contract, and `src/core/prefix.ts` is the only file that knows prefix commands exist. Keep it
that way — it is the reason the rewrite exists.

Current size (verify with the commands in [§3](#3-running-testing-verifying) rather than trusting these
numbers, which drift):

| Thing                | Count                             |
| -------------------- | --------------------------------- |
| Commands             | 98, across 14 categories          |
| Command files        | 119 (incl. folded-in subcommands) |
| Subcommands          | 158                               |
| Prefix aliases       | 107                               |
| Button handlers      | 53                                |
| Right-click actions  | 4                                 |
| Events               | 36, in 6 groups                   |
| `src/lib` helpers    | 253, in 34 domain folders         |
| Schemas/repositories | 51 / 52                           |
| Scheduled jobs       | 11                                |
| Switchable features  | 17                                |
| Tests                | 4,283 across 614 suites           |

**The music system was removed and later rebuilt** on a different architecture — see
[§21](#21-decisions-already-made--do-not-relitigate) before changing it.

---

## 2. Getting set up

```bash
nvm use                 # or install Node >= 24.11
npm ci                  # ALWAYS ci, never install, unless changing dependencies
npm run setup           # interactive: writes .env
npm run setup -- --dev  # writes .env.development instead
```

**A dependency that runs an install script is named in `allowScripts`** in `package.json`. npm warns about every one
that is not, and its own documentation says such scripts will be blocked by default; add the new package there in
the same change that adds it.

`npm run setup` asks for each value and checks each answer as it is typed, so a malformed ID is caught on its
own question rather than after the last one. To do it by hand, copy `.env.example` to
`.env` (or `.env.development.example` to `.env.development`) and fill it in.

**Required env:** `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_OWNER_IDS` (comma-separated), `MONGODB_URI`.
**Optional:** `NODE_ENV`, `LOG_LEVEL`, `DISABLED_FEATURES` (what the bot runs without — see
[§21](#a-host-switches-a-feature-off-with-one-setting-and-each-feature-is-declared-once)), `DISCORD_DEV_GUILD_ID`,
the `CHANNEL_*_LOG` channels (error, guild, DM, slash command, prefix command, bug report, suggestion and eval — see
[§15](#15-logging)), `SUPPORT_AI_API_KEY` and `SUPPORT_AI_MODEL` (the support assistant's
optional matcher — see [§21](#the-support-assistant-answers-with-articles-never-with-generated-text)),
`SHARDLENS_MONGODB`, `SHARDLENS_PORT` and `SHARDLENS_AUDIT_KEY` (analytics in a collector inside the bot, on its MongoDB), or
`SHARDLENS_URL`, `SHARDLENS_INGEST_KEY`, `SHARDLENS_READ_KEY` and `SHARDLENS_ACTIVITY_KEY` (to a collector the owner runs
elsewhere), with the owner console's usage read back from it — see
[§21](#analytics-go-to-a-shardlens-collector-the-owner-runs-and-only-the-owners-see-how-it-is-doing)),
`SITE_ENABLED` and `SITE_GITHUB_TOKEN` (the website, on unless switched off — see
[§24](#the-website-is-on-by-default-and-the-dashboard-is-a-part-of-it)), and the `DASHBOARD_*` block — off unless
you want the web dashboard, and covered in [§24](#24-the-dashboard).

Then:

```bash
npm run dev     # development bot, hot reload, reads .env.development
npm run build   # compile to dist/
npm start       # production bot from dist/, reads .env
```

> [!WARNING]
> **`npm run dev` must never start the production bot.** It sets `NODE_ENV=development` via `cross-env`, which
> is what makes `loadEnv()` read `.env.development`. This was a real bug once — the script had no `cross-env`,
> so `dev` silently ran production. There is a regression test for it. Do not remove `cross-env`.

Never commit real tokens, snowflakes, database passwords or cluster hostnames. `.gitignore` covers `.env*`
except the `.example` templates. Use `cluster0.example.mongodb.net` in any documentation.

---

## 3. Running, testing, verifying

| Command                  | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `npm run dev`            | Development bot with hot reload                                      |
| `npm run dev:all`        | Bot and dashboard together — see [§24](#24-the-dashboard)            |
| `npm start`              | Production bot from `dist/`                                          |
| `npm run build`          | shared → `tsup` to `dist/` → dashboard. `tsc-alias` rewrites `@`s    |
| **`npm run check`**      | **typecheck → lint → format:check → test. Run before every commit.** |
| `npm run typecheck`      | `tsc --noEmit`                                                       |
| `npm run lint`           | ESLint via `scripts/lintRunner.ts` (errors fail, warnings never do)  |
| `npm run lint:fix`       | Same, with `--fix`                                                   |
| `npm run format`         | Prettier write                                                       |
| `npm test`               | Jest                                                                 |
| `npm run test:coverage`  | Jest with the 75/75/75/75 thresholds enforced                        |
| `npm run test:watch`     | Jest watch                                                           |
| `npm run docs:commands`  | Regenerate `docs/commands.md`                                        |
| `npm run i18n:commands`  | Regenerate `assets/locales/commands/en.json`, what translators read  |
| `npm run docs:images`    | Redraw the card images in `docs/images/bot/` from the real renderers |
| `npm run music:setup`    | Fetches yt-dlp into `bin/`, and reports whether FFmpeg is there      |
| `npm run secret`         | Generate `DASHBOARD_SESSION_SECRET`. `-- --write` puts it in `.env`  |
| `npm run commit`         | Guided commit wizard (enforces the message format)                   |
| `npm run release:bump`   | Writes a version into the five files a release bumps                 |
| `npm run commands:clear` | Deregister all application commands                                  |
| `npm run db:wipe`        | Destructive. Asks development or production, then which collections  |
| `npm run db:wipe:dev`    | The same, against `.env.development`'s database without asking       |
| `npm run audit`          | `better-npm-audit --level high`, reading `.nsprc`                    |

### The verification discipline — this part matters

`npm run check` passing is **necessary but not sufficient**. A broken loader glob compiles perfectly, passes
every test, and registers nothing. Several real bugs in this repo's history were invisible to the type checker.
So after any change to the loader, the build, file names, or a `define*` contract, also:

**1. Build and smoke-test the loader against the real `dist/`:**

```bash
rm -rf dist && npm run build
cat > loadcheck.cjs <<'EOF'
const { loadEverything } = require("./dist/core/loader.js");
const { Collection } = require("discord.js");
const stub = { commands:new Collection(), prefixCommands:new Collection(), aliases:new Collection(),
 buttons:new Collection(), modals:new Collection(), selects:new Collection(), contextMenus:new Collection(),
 messageHandlers:[], on:()=>stub, once:()=>stub,
 logger:{debug(){},info(){},warn(){},error(){},trace(){}} };
console.log(loadEverything(stub));
console.log("buttons:", [...stub.buttons.keys()].sort().join(", "));
console.log("aliases:", stub.aliases.size);
EOF
node loadcheck.cjs; rm -f loadcheck.cjs
```

Expect counts that match what you expect, and no missing handler. This has caught more real breakage than the
test suite has.

**2. Check `dist/` has no unrewritten aliases.** `tsup` runs with `bundle: false`, so esbuild does **not**
rewrite `@core/…` specifiers; `tsc-alias` does, in `onSuccess`. If that breaks, `dist/` will not start.

```bash
grep -rl 'require("@core\|require("@lib\|require("@commands' dist   # must find nothing
```

`@napi-rs/canvas` and other real scoped packages will still show up in a looser grep — that is fine.

**3. If you touched dependencies, prove a clean install works:**

```bash
rm -rf node_modules && npm ci
```

`npm install` and `npm ci` disagree about lockfiles in ways that only show up in CI. A malformed lockfile once
broke CI with `EUSAGE` while local `npm install` was perfectly happy.

**4. If you added an enforcement test, prove it can fail.** Introduce the violation, watch the test go red,
then revert. A convention test that passes vacuously is worse than none, because it grants false confidence.

---

## 4. Project structure

Grouped by **technical role first, then domain**. One feature is spread across layers; that is intended.

```
src/
├── index.ts              Entry point. One async main() that awaits each step in order.
├── core/                 The framework. 21 files, no domain logic.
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
│   ├── errors.ts         UserFacingError, toError, runCommand wrapper
│   ├── logger.ts         pino transport
│   ├── shutdown.ts       Graceful shutdown + signal handlers
│   ├── paths.ts          Path resolution from __dirname (never the CWD)
│   └── index.ts          Barrel
├── config/               Constants. Zero runtime logic.
│   ├── env.ts            EVERYTHING from process.env, zod-validated. Nothing else reads env.
│   ├── categories.ts     The category union — single source of truth
│   ├── constants.ts      Fixed operational values (ECONOMY, cooldowns …)
│   ├── theme.ts          Colours, emoji, repo URL
│   ├── languages.ts      The bot's eight languages and the Discord locales each answers
│   ├── replies.ts        The refusals and apology every command shares, in each language
│   ├── permissionNames.ts What each language calls the permissions a refusal names
│   └── strings.ts        User-facing copy
├── commands/<category>/  119 files. Deeper `subcommands/` folders are NOT auto-loaded.
├── events/               36 handlers in command, community, create, logging, ready and message
├── buttons/              53 component handlers, keyed by custom-ID prefix
├── menus/                4 right-click actions, on a member or a message
├── lib/                  253 helpers in 34 domain folders, each behind its own index.ts barrel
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
│       site/ notices/ account/ appeals/ modmail/ invites/
├── database/
│   ├── connection.ts
│   ├── models/           51 Mongoose schemas, one file per feature
│   ├── repositories/     52 query layers, one per feature. Commands never touch a model directly.
│   └── readCache.util.ts, duplicateKey.util.ts, recordFilter.util.ts — what every repository shares
├── jobs/                 11 scheduled jobs (lottery, income, bot stats, softbans, heartbeat, casino hands, reminders,
│                         scheduled messages, join-to-create channels, birthdays, music download folders)
└── api/                  The website's and the dashboard's HTTP API — see §24.

tests/                    Mirrors src/. 411 suites; the dashboard's 203 sit beside its code.
└── helpers/              mocks.ts, mongo.ts, containers.ts (shared harness — not tests)
scripts/                  One-off tooling. `no-console` is off here.
shared/                   npm workspace @testify/shared — types and zod both surfaces import
dashboard/                npm workspace — the Vite + React SPA
docs/                     Every document except this one. Start at docs/README.md
├── commands.md           Generated by `npm run docs:commands`. Never hand-edited
├── images/bot/           The bot's card images. Generated by `npm run docs:images`
└── dashboard/            The dashboard's guide and the README's screenshots (§24)
```

**Categories:** `community`, `economy`, `casino`, `fun`, `games`, `info`, `levelling`, `moderation`, `settings`,
`music`, `tickets`, `giveaway`, `developer`, `owner`. Defined `as const` in `src/config/categories.ts` with a derived
union type, so a mistyped category is a **compile error**. Adding a category there is all that is needed for
`/help` to pick it up.

### Where to look for a given job

| I want to…                                 | Go to                                                                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| Add or change a command                    | `src/commands/<category>/*.command.ts`                                              |
| Let a host switch a feature off            | `shared/src/botFeatures.ts` — one declaration per feature, see §21                  |
| Add or change a right-click action         | `src/menus/*.menu.ts` — see [§21](#right-click-actions-ask-what-their-command-asks) |
| Change how commands are found              | `src/core/loader.ts` (the globs)                                                    |
| Change a permission or cooldown gate       | `src/core/checks.ts`                                                                |
| Change how prefix commands parse           | `src/core/prefix.ts` — the only file that knows they exist                          |
| Build a button/select/modal                | `src/lib/discord/components.util.ts`                                                |
| Check the bot can post in a channel        | `src/lib/discord/channels.util.ts` — `missingToPost`, the one rule for it           |
| Build a Components V2 message              | `src/lib/discord/containers.util.ts`                                                |
| Build an embed                             | `src/lib/discord/embeds.util.ts` (nothing else may `new EmbedBuilder()`)            |
| Draw an image card                         | `src/lib/canvas/canvas.util.ts`, then a `*Card.util.ts` beside it                   |
| Put text on a card                         | `src/lib/canvas/text.util.ts` — bundled fonts, per-character fallback               |
| Change how XP or level rewards work        | `src/lib/levelling/levelling.util.ts` — pure rules, no database                     |
| Reply to an interaction                    | `src/lib/discord/reply.util.ts`                                                     |
| Format a number, duration, time            | `src/lib/format/format.util.ts`                                                     |
| Query the database                         | `src/database/repositories/*.ts` — never a model directly                           |
| Add an env variable                        | `src/config/env.ts` + both `.env*.example` + `scripts/setupQuestions.ts`            |
| Change user-facing copy                    | `src/config/strings.ts`                                                             |
| Translate a command's menu text            | `assets/locales/commands/<lang>.json`, after `npm run i18n:commands`                |
| Change a refusal every command shares      | `src/config/replies.ts`, in all eight languages at once                             |
| Add or change a help article               | `assets/support/*.md` — the suite checks it against the real bot                    |
| Change a colour or emoji                   | `src/config/theme.ts`                                                               |
| Add a scheduled job                        | `src/jobs/*.util.ts` + `events/ready/scheduleJobs.event.ts`                         |
| Change what the status page checks         | `src/lib/bot/status.util.ts`, thresholds in `shared/src/status.ts`                  |
| Change how the owners' notifications work  | `src/lib/notices/` — `/bot-notifications`, the hint and the web share it            |
| Share logic between a command and a button | `src/lib/<domain>/*Actions.util.ts` (e.g. `economyActions.util.ts`)                 |
| Change what a music control does or says   | `src/lib/music/musicControls.util.ts` — `/music` and the buttons share it           |
| Change how a ticket opens or closes        | `src/lib/tickets/ticketFlow.util.ts` — the button handler only answers              |
| Change a casino game's odds or payouts     | `src/lib/casino/<game>.util.ts` — pure rules, randomness passed in                  |
| Draw a casino animation                    | `src/lib/canvas/*.util.ts`, encoded by `gif.util.ts`                                |
| Cache a read that many callers share       | `src/lib/infra/timedCache.util.ts`; a setting read per message: `ReadCache`         |

### The panel renderers in `src/lib`

Each is a pure state→message function paired with a handler in `src/buttons/`. Copy the closest one.

| Renderer                      | Handler                        | Pattern it demonstrates                                    |
| ----------------------------- | ------------------------------ | ---------------------------------------------------------- |
| `shopScreen.util.ts`          | `buttons/shop.ts`              | Paged catalogue, per-item buttons, confirm step            |
| `auditPanel.util.ts`          | `buttons/auditLog.ts`          | Draft edits in a bit-packed custom ID, then Save           |
| `levelPanel.util.ts`          | `buttons/levelling.ts`         | Tabs, per-row cycle buttons, pre-ticked role/channel menus |
| `balancePanel.util.ts`        | `buttons/balance.ts`           | Hub panel, read-only mode for other users                  |
| `moneyPanel.util.ts`          | `buttons/money.ts`             | A step that returns to the panel it was opened from        |
| `inventoryScreen.util.ts`     | `buttons/inventory.ts`         | Per-row action button, paging in the custom ID             |
| `settingsPanel.util.ts`       | —                              | Generic settings rows + pre-filled modal editors           |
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

**Two panels, two different answers about when to write.** Copy whichever fits:

- **Save-button panels** (`auditPanel`) batch edits into a draft carried in the custom ID and write once. Use
  this when the settings are one decision — the audit picker is "which events, where", and half of it applied is
  not a state anyone wants.
- **Apply-immediately panels** (`levelPanel`, `settingsPanel`) write on every press and re-read before each one.
  Use this when each control is independent, which is most config: there is nothing to batch, and a Save button
  would just be a step between the admin and the thing they already decided.

One exception worth knowing: `buttons/treasure.ts` keeps its `treasurePanel` and `settingsOf` in the handler file
rather than a separate renderer (it composes `settingsPanel.util.ts` instead). It is fine; new panels should prefer
the split.

---

## 5. How a command runs, end to end

Worth understanding before changing anything in `core/`.

**Startup** (`src/index.ts`) — the order is load-bearing, and every step of it fixes a real bug in the original:

```ts
async function main(): Promise<void> {
	const env = loadEnv(); // 1. env first, validated, fail-fast
	const logger = createLogger(env.LOG_LEVEL); // 2. then the logger
	const client = new TestifyClient(env, logger);
	handleProcessSignals(client); // registered exactly once
	await connectDatabase({ uri: env.MONGODB_URI, logger });
	const counts = loadEverything(client, client.featuresOff); // registers all but what a switched-off feature owns
	await publishCommands(client); // AWAITED, before login
	await client.login(env.DISCORD_TOKEN);
}
```

**One process runs every shard.** `TestifyClient` passes `shards: "auto"`, so discord.js asks Discord how many shards
the bot needs and runs them all here. Discord refuses an unsharded bot once it is in 2,500 servers, and keeping every
shard in one process is what lets the dashboard go on reading one live cache; a `ShardingManager` that split them
across processes would take that away.

**The image asks the bot whether it is serving.** `src/healthcheck.ts` is the `Dockerfile`'s `HEALTHCHECK`: it asks
`/api/health` and passes only on `ok`, which needs Discord ready and the database connected. With the website and the
dashboard both off there is no listener to ask, so it passes rather than marking every such install unhealthy.

**Command registration scope** — this is the single-guild vs multi-guild switch:

- `DISCORD_DEV_GUILD_ID` **set** → commands register to that guild only, so a half-built one is not live everywhere.
- `DISCORD_DEV_GUILD_ID` **blank** → commands register globally.

**Neither takes an hour.** Registration is immediate on both paths; it is the Discord _client_ that caches the
list it was last handed, so a command that has not turned up needs a client reload (Ctrl+R, Cmd+R on macOS)
rather than a wait. Do not write the old "up to an hour to propagate" line back into the docs.

**Dispatch:**

- Slash → `events/command/interactionCreate.event.ts` → `checks.ts` gates → `command.run(input, client)`
- Prefix → `events/message/…` → `core/prefix.ts` resolves name or alias → **the same** `command.run`. The prefix matches in
  any case, so `T?help` — what a phone's auto-capitalisation types — runs `t?help`. A prefix run naming no
  subcommand the command has is refused by `runChecks` in the reader's language, before a cooldown starts
- Components → the one `interactionCreate` listener → `client.buttons` registry keyed by the custom-ID prefix →
  `button.run(interaction, { client, action, args })`
- Right-click → the same listener → `client.contextMenus` by name → `checkContextMenu` → `menu.run(interaction, client)`

There is **exactly one** `interactionCreate` listener of the bot's own. The original had 27. Shardlens, when it is on,
adds one of its own that only watches, and is not this rule's concern.

---

## 6. Naming conventions

**camelCase basename + a domain suffix.** The suffix makes the kind of module visible in an editor tab, a stack
trace and a `git log` line — and for commands and events it is **load-bearing**, because the loader globs on it.
A file that misses its suffix is silently never registered.

| Suffix          | For                              | Example                              |
| --------------- | -------------------------------- | ------------------------------------ |
| `.command.ts`   | a command, on both surfaces      | `commands/moderation/ban.command.ts` |
| `.event.ts`     | a gateway event handler          | `events/ready/ready.event.ts`        |
| `.menu.ts`      | a right-click action             | `menus/warn.menu.ts`                 |
| `.util.ts`      | a shared helper                  | `lib/format/duration.util.ts`        |
| `.types.ts`     | a domain's shared types          | `lib/music/music.types.ts`           |
| `.constants.ts` | a domain's shared constants      | `lib/music/music.constants.ts`       |
| `.schema.ts`    | a Mongoose model                 | `database/models/economy.schema.ts`  |
| `.test.ts`      | a test (drops the source suffix) | `tests/core/loader.test.ts`          |

Loader globs: `commands/*/*.command.{js,ts}`, `events/**/*.event.{js,ts}` and `menus/*.menu.{js,ts}`.
`tests/core/conventions.test.ts` enforces the suffixes.

**Unsuffixed, deliberately:** `src/index.ts`, everything in `src/core/` and `src/config/`, everything in
`src/buttons/`, everything in `scripts/`, and `*.config.ts` at the root.

**There is no `.slash.ts` or `.prefix.ts`, and reintroducing either would be a mistake.** Commands were renamed
from `.slash.ts` to `.command.ts` precisely because one object serves both surfaces — a suffix naming one surface
describes an architecture this codebase does not have. There has never been a single `.prefix.ts` file.

The original's `.function.js` layer has **no counterpart here and must not be introduced** — that job is
`core/loader.ts`, and a typed loader beats a set of files that mutate the client.

---

## 7. Import aliases and barrels

Always import by alias. Never a relative path that climbs (`../../`).

```ts
import { theme } from "@config/theme";
import { embed } from "@lib/discord";
import { defineCommand, type CommandInput } from "@core/command";
```

| Alias                                                                                  | Points at               | Barrel? |
| -------------------------------------------------------------------------------------- | ----------------------- | ------- |
| `@core`                                                                                | `src/core/index.ts`     | yes     |
| `@config`                                                                              | `src/config/index.ts`   | yes     |
| `@lib`                                                                                 | `src/lib/index.ts`      | yes     |
| `@lib/<domain>` — `@lib/music`, `@lib/discord`, …                                      | `src/lib/*/index.ts`    | yes     |
| `@database`                                                                            | `src/database/index.ts` | yes     |
| `@commands/*`, `@events/*`, `@buttons/*`, `@menus/*`, `@jobs/*`, `@root/*`, `@tests/*` | direct                  | no      |

**One alias map only** — `tsconfig.json` `compilerOptions.paths`. `jest.config.ts` derives its mapper from it;
`tsup` reads it and `tsc-alias` rewrites the build from it. Never write a second literal copy. Each aliased
directory is declared twice: bare for the barrel, wildcard for a single module, because a bare specifier does
not match a wildcard path.

**Every target starts `./`.** There is no `baseUrl` — it is deprecated in TypeScript 6 and gone in 7 — so path
targets resolve relative to `tsconfig.json` itself and a bare `src/…` is a compile error. Only `//` line
comments may be added to that file: `jest.config.ts` strips those before `JSON.parse`, and a `/* */` block would
break the test run.

`module` is `Preserve` and `moduleResolution` is `Bundler`, because `tsc` only type-checks here — `tsup`/esbuild
does the emit. `Node` is deprecated, and `Node16` would be right if `tsc` emitted, but it rejects dual packages
that ship a single `.d.ts` (`mathjs`) even though `require()` of them works. That was verified against the real
build, not assumed.

**`src/lib` has one import rule on each side of its barrels, and `no-restricted-imports` enforces both.**

- **Commands, buttons, events, API routes and jobs import a domain's barrel** — `@lib/music`, never
  `@lib/music/musicQueue.util`. That is what lets a module move or split inside its folder without touching a
  single command.
- **`src/lib`, `src/core` and `src/database` import the module itself**, never a barrel. A barrel loads every
  module behind it, so inside the layers the barrels are built from, a barrel import is how a harmless dependency
  becomes a cycle.
- **Tests import the module under test by its own path**, because `jest.mock` of a module is what a test
  controls, and a barrel over a partial mock hands the rest of the folder `undefined`.

`tests/core/conventions.test.ts` pins the layout: nothing loose in `src/lib` but the root barrel, a barrel in
every folder, every module in its folder's barrel, one level deep and no further. The move itself surfaced two
different types both called `PetRarity` and two `pageCount` functions — neither had been in the old root barrel,
so nothing had ever put them side by side. `@core`, `@config` and `@database` likewise name every module of their
own, which `tests/core/barrels.test.ts` pins.

> [!WARNING]
> Barrels plus `import-x/no-cycle` still need care — `src/lib/` and `src/core/` reference each other. Let the
> lint rule (configured at `maxDepth: 6`) be the check. Do **not** work around a cycle with a `require()` inside
> a function body; that is a smell, not a pattern.

---

## 8. Adding a command

Create **one file**. The loader finds it, `/help` lists it, and it works as both `/name` and `t?name`.

```ts
// src/commands/fun/coinflip.command.ts
import { defineCommand } from "@core/command";
import { reply, successEmbed } from "@lib/discord";

export default defineCommand({
	name: "coinflip",
	description: "Flips a coin.",
	category: "fun",
	aliases: ["flip", "cf"],
	async run(interaction) {
		const side = Math.random() < 0.5 ? "Heads" : "Tails";
		await reply(interaction, { embeds: [successEmbed(`🪙 ${side}!`)] });
	},
});
```

Full `Command` shape: `name`, `description`, `category` (required); then optional `options`, `subcommands`,
`aliases`, `permissions`, `botPermissions`, `cooldown` (ms), `guildOnly`, `ownerOnly`, `nsfw`, `private`, `run`,
`autocomplete`. `run` is optional when the command is nothing but subcommands.

Rules:

1. **`export default defineCommand({ … })`.** The loader fails start-up and names the file otherwise.
2. **`category` must be a key of `CATEGORIES`.** A typo is a compile error.
3. **Use `reply()` from `@lib/discord`**, never `interaction.reply` directly — it picks `reply` vs
   `editReply` vs `followUp` based on `deferred`/`replied`. Calling reply twice throws
   `InteractionAlreadyReplied`.
4. **Build embeds with `embed()` / `successEmbed()` / `errorEmbed()` from `@lib/discord`.** A
   `no-restricted-syntax` lint rule blocks bare `new EmbedBuilder()` outside the three files allowed to build
   them.
5. **Throw `UserFacingError` for anything the user did wrong.** See [§16](#16-errors).
6. **Guard with the declarative fields** (`guildOnly`, `permissions`, …) rather than hand-rolled checks in
   `run`. `checks.ts` handles them uniformly and the failure messages stay consistent. A permission is judged in the
   channel the command ran in, overrides included, as Discord judges it: `memberPermissions` is Discord's own figure
   on a slash command and `permissionsIn` on a prefix one, because a role's permission alone let the bot act where the
   channel had taken it away.
7. **Use `inGuild(interaction)` / `asMember(interaction)` / `inTextChannel(interaction)`** from `@core/command`
   to narrow types after `guildOnly: true`. They throw a `UserFacingError` rather than returning null.
8. Run `npm run docs:commands` afterwards, and `npm run i18n:commands`, then add the new strings to each file in
   `assets/locales/commands/`. The suite names every one missing.
9. **If it belongs to a feature a host can switch off, name it under that feature in `shared/src/botFeatures.ts`**,
   with its buttons, jobs and help articles. A command, button or event that imports a switchable feature's own
   `src/lib` folder without being declared under it fails `botFeatures.test.ts`.

**A command that posts where it is told checks the bot can post there first.** `botPermissions` is asked of the
whole server and `isSendable()` only of the channel's type — `'send' in this`, read out of discord.js — so a channel
the bot cannot see passed both and Discord refused the post with 50001, which reached the reader as an unexpected
failure. `requirePostable(channel, readerLanguage(interaction), [what the post needs])` refuses first, naming the
channel and each permission missing (`iNeedIn`). `missingToPost` is the one rule behind it and behind
`canPostInChannel` and the panels' `pickedChannelId`: View Channel, then Send Messages, or Send Messages in Threads for
a thread. A panel's channel picker asks the same of the person choosing (`memberMissingToPost`), because the bot then
posts there for them: a manager could otherwise aim a greeting or a log into a staff channel they cannot write in,
which the dashboard's `requireReach` already refuses.

**A reason that reaches Discord's audit log goes through `auditReason`** in `src/lib/moderation/`, which cuts it to
Discord's 512 characters: past that Discord refuses the kick, ban, timeout or lock itself, and a moderator's name in
front of a 500-character reason is already past it.

**A bounded option is held on every surface.** Discord refuses a slash command's value outside its `min`, `max`,
`choices` or `maxLength`, but the prefix and the dashboard's runner read text, so `OptionReader` refuses it there
instead, and a choice typed in any case reads as the declared value. Nothing held the prefix to `min: 1` once, so
`t?lottery enter -1000` cost minus a thousand fees and paid the buyer. `prefix.test.ts` walks every bounded option
in the registry, just past its bound and on it, so a new command is covered with no edit.

**`private: true` is how a command answers only the person who ran it**, set on the command or on one
subcommand and applied by `dispatch` — never a hand-written `MessageFlags.Ephemeral`. On a slash command every
reply, deferral and follow-up goes out ephemeral. A message cannot be private, so a prefix run instead deletes its
reply and the message that ran it after `PRIVATE_TIDY_MS` (20 seconds), with a `<t:…:R>` countdown saying so. The
prefix side drops only the ephemeral flag: dropping every flag took Components V2 with it, and Discord refused every
panel run with the prefix. `tests/core/privateCommands.test.ts` pins the list. Anything the bot edits through the
channel later — the music panel, the casino's card tables — stays public, because a private message can only be
edited through its own interaction.

**Discord caps top-level commands at 100.** When close to it, group: move the file into a `subcommands/` folder
(which the loader does **not** scan) and expose it from a parent with `asSubcommand`:

```ts
// src/commands/fun/fun.command.ts
import { asSubcommand, defineCommand } from "@core/command";
import dadJoke from "@commands/fun/subcommands/dadJoke.command";

export default defineCommand({
	name: "fun",
	description: "Jokes, generators and other nonsense.",
	category: "fun",
	subcommands: [asSubcommand(dadJoke, ["dadjoke"])],
});
```

The folded-in file stays an ordinary command file — nothing inside it changes, and it keeps its own name as a
prefix alias, so `t?dad-joke` still works alongside `/fun dad-joke`.

---

## 9. Adding an event

```ts
// src/events/create/guildCreate.event.ts
import { defineEvent } from "@core/event";

export default defineEvent({
	name: "guildCreate",
	once: false,
	async run(client, guild) {
		client.logger.info({ guildId: guild.id }, "[GUILD] Joined a new server");
	},
});
```

**The client comes first, then the event payload.** `defineEvent` is generic over the event name, so the payload
is correctly typed for whichever event you named — and a handler whose parameters are in the wrong order is a
compile error. In the original JS bot two features were silently dead for exactly that reason.

Group it into `ready/`, `command/`, `community/`, `create/`, `logging/` or `message/`. Any depth under
`src/events/` is scanned. `message/` holds only message handlers, which the loader registers differently, so an
event about messages that is not one — the starboard's reactions and deletes — goes in `community/`.

`once: true` for start-up work. Never register a handler both in a file and by hand elsewhere — the original
did, so every signal fired twice. An event that belongs to a feature a host can switch off is declared under it by its
file name, without `.event.ts`.

---

## 10. Adding an interactive panel

This is the dominant UI pattern in the repo. Every panel is **two pieces**:

**1. A pure renderer in `src/lib/<domain>/<name>Panel.util.ts` or `<name>Screen.util.ts`** — state in, message out. No
database calls, no interaction object. This is what makes it unit-testable.

**2. A handler in `src/buttons/<name>.ts`** — `defineButton({ id, ownerOnly, run })`.

Both call the same renderer, so the first render and every re-render cannot drift. Examples to copy:
`shopScreen.util.ts` + `buttons/shop.ts`, `auditPanel.util.ts` + `buttons/auditLog.ts`,
`balancePanel.util.ts` + `buttons/balance.ts`, `inventoryScreen.util.ts` + `buttons/inventory.ts`.

A handler shows the next state with `redrawPanel` from `@lib/discord`, which edits the panel in place and answers
privately instead when its form was opened from somewhere the panel cannot be edited. A settings panel's on and off
button is `switchAction(enabled, ready)`, so every switch reads, colours and refuses the same way.

### Custom IDs

`customId(id, action, ...args)` builds `id:action:arg1:arg2`. `parseCustomId` splits it back. `id` selects the
handler and must be unique bot-wide; `action` and `args` arrive in the handler's `context`.

`customId()` **throws** if a part contains `:` or the result exceeds Discord's 100 characters — deliberately, so
you find out while writing rather than when Discord rejects the whole message.

### Two absolute rules about state

- **Never store per-interaction state on the client or in a module-level variable.** The original had
  `client.helpData` — global, single-slot, shared across every guild and user, so two people using `/help` at
  once corrupted each other's session.
- **Either encode the state in the custom ID, or re-read it from the database.** Encode small things (page
  number, selected id, section, tab). Re-read anything that will not fit — and re-read the stored config
  regardless before a write, so two admins with the panel open cannot overwrite each other.

  **100 characters goes further than it looks.** The audit panel needs a draft of up to 18 chosen event names,
  which will not fit as names — but it fits as 18 bits: one per event at its index in `AUDIT_EVENTS`, written in
  base 36, four characters for the lot (`encodeEvents` / `decodeEvents`). That is what makes a Save button
  possible there. The rule when you pack state this way: **the database still stores names.** A mask only ever
  travels inside a live message, so reordering the source array can at worst misread a panel left open across a
  deploy, rather than silently corrupting a stored config.

### `ownerOnly`

Set `ownerOnly: true` on the handler and **put the invoking user's ID last** in every custom ID it builds. The
router compares the last argument, and refuses everybody a custom ID with nothing after its action. This is a convention the router depends on; test it
(`expect(parseCustomId(id).args.at(-1)).toBe(OWNER)`).

### Re-read before you write

Every handler branch that changes data must re-read the record rather than trusting what the message was
rendered with. A balance shown 30 seconds ago may already be spent.

### Never offer someone else's data as actionable

If a panel can display another user (`/balance @someone`, `/inventory @someone`), render it **read-only**. A Use
or Buy button beside their items that spends _your_ balance is a real bug — it happened, and there are tests
pinning it now.

---

## 11. Components V2

`src/lib/discord/containers.util.ts` is the helper layer. Prefer V2 whenever a control belongs **beside** the thing it
acts on — a Buy button next to an item, a Use button next to an inventory row — instead of a row of buttons under
a list where the reader has to count to match them up.

```ts
import { button, row } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	type ContainerPart,
	divider,
	sectionWithButton,
	text,
} from "@lib/discord/containers.util";

const parts: ContainerPart[] = [text("## 🛒 Shop"), divider()];
parts.push(sectionWithButton("**🎣 Fishing Rod** — 2,500", button({ id, label: "Buy" })));

return containerMessage(container({ category: "economy", parts }));
```

Helpers: `text`, `divider({ large?, spacer? })`, `sectionWithButton`, `sectionWithThumbnail`, `gallery`,
`container({ category?, parts })`, `containerMessage`.
Also in `components.util.ts`: `button`, `row`, `select`, `selectRow`, `option`, `channelSelect`, `roleSelect`,
`confirmRow`, `navRow`, `quickAmountRow`, `modalForm`, `disableAll`.

**Pre-tick a select and it becomes the list, not just an add box.** `roleSelect({ defaultRoleIds })` and
`channelSelect({ defaultChannelIds })` render the current selection as already chosen, so removing something is
deselecting it — no second "remove" control to build, and no way for the menu and the list above it to disagree.
Pair it with `minValues: 0`, or emptying the list is impossible. The levelling panel's boost roles and ignore
lists both work this way.

**Two rules Discord enforces, both easy to get wrong:**

1. A V2 message **must** set `MessageFlags.IsComponentsV2`.
2. That flag makes `content` and `embeds` **illegal** on the same message.

`containerMessage()` handles both, so a caller cannot send a half-converted payload. The practical consequence:
**you cannot attach a loose action row next to a container.** A confirm step has to be rendered _inside_ the
container — see `sellConfirmScreen` in `shopScreen.util.ts`.

**A button can only turn a message into the same kind:** once a message is V2 it cannot be edited back into
embeds, so every screen a V2 panel leads to has to be V2 too. Deposit on `/balance` swapped in an embed chooser and Discord refused the whole update;
`balanceButtons.test.ts` now presses every button on that panel and fails on an update that is not V2. Where a step
is opened from a hub, it carries that in its custom ID and offers a way back — the shop's `from: "balance"` and the
money chooser's `-bal` action both lead to the balance panel's own `refresh`.

Gotchas found the hard way:

- **Type `parts` as `ContainerPart[]` explicitly.** TypeScript otherwise narrows the array from its initial
  literal and rejects sections and rows appended later.
- `container()` resolves `categoryColour`'s named colour to the number `setAccentColor` needs, so every panel's
  stripe says which part of the bot it is; a colour discord.js cannot read falls back to `theme.colours.default`
  rather than throwing. A colour is never worth failing a message over.
- **Component text is cut to Discord's caps in `components.util.ts`** — button labels, placeholders, option text,
  modal titles and labels (`CAPS`) — because discord.js throws on longer text and the whole message fails.
- Discord caps a V2 message at 40 components. Page long lists (the shop uses 5 entries per page), or, for a list
  capped at 25, pick from one select menu (the auto-responder and scheduled message panels).
- **A panel that shows typed text, or names a member or a role, goes out through `withoutPings`.** A container's
  text pings whoever it mentions, and a prefix run posts the panel where everybody can see it, so a reply reading
  `@everyone` would ping them all — and so would the music panel's requester, the levelling panel's reward roles, a
  role menu, an idea or a reminder.
- **A message pings a role or everyone only when it says so.** `TestifyClient` sets `allowedMentions` to
  `{ parse: ["users"] }`, so a send that names no mentions of its own pings the people it names and nothing else; a
  giveaway's prize once pinged `@everyone` through its win message, which Manage Server alone could not otherwise do.
  A message that pings a role names it in its own `allowedMentions`: a ticket's staff role, mod mail's and a report's
  chosen role, a raid alert's and an announcement's. Each of those roles is one its chooser could ping themselves: a
  role members cannot mention needs Mention Everyone (`pingProblem` in `src/lib/roles/`), on Discord and the dashboard
  alike, and a role already chosen is kept whoever saves the other settings. A ticket's staff role is never @everyone.

Embeds are still correct for one-shot results — `/beg`, `/rob`, `/work` — where buttons would add noise. Do not
convert something just to convert it.

---

## 12. Multi-guild rules

**The bot is multi-guild.** The only single-guild behaviour is command _registration_ when
`DISCORD_DEV_GUILD_ID` is set, which is a development convenience.

Rules:

1. **Every schema carries `guildId`, and every query filters on it** — `{ guildId, userId }`. Never query by
   `userId` alone for per-guild data.
2. **Five deliberate exceptions:** the blacklist (a bot-owner-level ban list, global by design), the user
   profile (about the person, not the server), reminders (somebody's own, so `/remind list` shows every one
   they have wherever they set it, and every lookup filters on `userId` instead), when somebody last read the
   bot's notifications (which are about the bot, not a server) and an analytics opt-out (which covers the person
   everywhere). Do not "fix" these.
3. **In-memory state must be guild-keyed.** `gameKey(guildId, userId)`, and command cooldowns are keyed
   `guildId:command:userId`. A global cooldown key was a real bug: since the economy is per-guild, `/beg` in one
   server blocked `/beg` in another.
4. **Never cache a guild-specific setting in a module-level variable.** Read it per interaction.
5. **A job that scans across guilds is correct** — `lotteryDraw` finding every due draw is the intended shape. So
   is Delete my data, which is about one person everywhere.

---

## 13. Data layer

`src/database/models/*.schema.ts` define Mongoose schemas. `src/database/repositories/*.ts` hold every query.
**Commands and handlers use repositories, never models directly.**

Rules:

1. **Money is atomic.** `$inc`, `findOneAndUpdate`, and `debitWallet()` returning a boolean you must check.
   Never read-modify-`save()` a balance — the original could duplicate money that way. A debit below zero would be
   a credit, so `debitWallet` and `debitBank` throw on a negative or non-finite amount before the query. A deposit
   or a withdrawal is one update that moves both sides, and the dashboard's take from a member (`changeMoney`) goes
   through the same conditional debits, so a balance spent since it was read is refused rather than overdrawn.
   **A cooldown or a one-of slot is claimed in the update that checks it**: `claimCooldown` for `/beg`, `/work` and
   `/rob`, `fillSlot` and `emptySlot` for a house or a pet, `addBusiness`, `updatePet` (which writes only while it is
   the same pet), and a `$ne` guard on the push behind `addInventoryItem` and the lottery's `addEntry`, so two presses
   at once can neither pay twice nor charge twice.
2. **Debit before you deliver.** Every purchase branch takes payment first and only writes the goods on success,
   so a failed payment can never hand out the item.
3. **`getOrCreate*` never returns null.** Use it when absence should mean "start them off"; use `find*` when
   absence is meaningful.
4. **One collection per shape.** Two models sharing a collection with different shapes was the single worst
   finding in the audit of the original.
5. **A feature's settings have their own schema and repository, and leaving a server forgets them.** Each
   repository exports a `purge<Feature>(guildId)`, and `purgeGuild` in `guildRepository.ts` calls every one when
   the bot is removed. A new feature adds its purge there, and a test that writes its settings, calls
   `purgeGuild` and finds nothing left — `guildRepository.test.ts` does it for the smaller settings at once.
   **The levelling, ticket, verification, lottery and giveaway setup is kept on purpose**, with every member record,
   so a server that adds the bot back finds its standings and the setup they hang on; the privacy notice promises
   exactly that (`legal.retentionL2`). Do not add them to `purgeGuild` without changing the notice with them.
   **A field that names a person is listed in `ERASURE`** in `accountRepository.ts`, saying what Delete my data does
   to it; the coverage test fails on a new one that is not (see
   [§21](#delete-my-data-wipes-what-is-theirs-at-once-and-for-good)).
6. Use `mongodb-memory-server-core` (`tests/helpers/mongo.ts`) when the query itself is under test, and a mocked
   model when it is not.
7. **Mongoose applies defaults on write, not to documents already on disk.** A field added to a schema today does
   not appear on records written yesterday, however `required: true` it is — so the type the schema declares is a
   promise about new writes, not a description of what a `find()` returns. When you add a field, normalise on
   read and type the input for what can actually arrive: `normaliseSettings` in `src/lib/levelling/levelling.util.ts` does
   this, and its `StoredLevelSettings` marks the fields added later as optional. That function is also where the
   levelling system's old single `roleId`/`multiplier` pair is folded into the `boosts` array, so no other file
   knows the old shape existed. **Migrate on read, in one place, with a test per field.**
8. **A setting read on every message or command is cached in a `ReadCache`** (`src/database/readCache.util.ts`):
   the prefix, the blacklist, the casino, music, tuning, toggles, raid, invites, mod mail, auto-responders, notices
   and away notes. A repository calls `set` or `forget` **after** its write, never before, and a read that a write
   overtook is answered but not kept, so a save can never be undone by a slow read putting the old value back.
   `isDuplicateKey` and `recordIn` (one record in one server) beside it are the other two helpers every repository
   shares.

---

## 14. Config and environment

**`src/config/env.ts` is the only file that reads `process.env`.** Everything else takes `client.env` or a
parameter. The zod schema is the single declaration of every variable, its format (`/^\d{17,20}$/` for Discord
IDs) and its default.

- **Validate once, at startup, and fail with a list** of everything wrong — not one error at a time.
- **`SCREAMING_SNAKE`, `DISCORD_` prefix** for Discord-owned values.
- **Blank means absent.** `KEY=` is an empty string, not an absent one; optional settings are meant to be left
  blank, and `withoutBlanks()` handles it.
- **One source of truth for ownership:** `DISCORD_OWNER_IDS`. The original had two competing ones.
- **The constants modules read zero environment variables.** `constants.ts` / `theme.ts` / `strings.ts` /
  `categories.ts` hold only values identical for every deployment, exported `as const` so `embedColor` is the
  literal `"Blurple"` and not `string`.
- **`theme.colours` is the only place a colour name is written, and every category has its own.** Two
  categories shared Blurple and two more shared Aqua, so for four of the twelve the stripe down the embed said
  nothing — and ten audit handlers each spelled out their own `colour: "Green"`. The audit log now names a
  **tone** (`created`, `restored`, `updated`, `deleted`, `left`, `moderated`) which `auditLog.util.ts` maps to
  `theme.colours`, so its colour language is one table. `tests/config/palette.test.ts` fails on a duplicated
  category colour or on a colour name written outside `src/config/`; both halves were proved able to fail.
- **No committed snowflakes.** Every ID goes through `env.ts`.
- **The bot's name is its Discord username, and nothing sets it.** There is no `BOT_NAME`: a name in `.env` was
  a second place to rename the bot, and it drifted from the one Discord shows. `resolveBotName` in
  `shared/src/brand.ts` takes the username and falls back to `DEFAULT_BOT_NAME` only before Discord has said — the
  only place the word "Testify" is written as a name. The bot calls `botName()` from `@core/brand`, which reads the
  username live, so an embed footer with no client to ask still gets it right. **The name is known before the
  gateway is ready:** while it connects, `botIdentity` reads the bot's own user over REST with the token
  (`client.restName`), so `/api/bot` answers from the start rather than 503-ing the sign-in screen into showing the
  built-in name. The dashboard's strings write `{{bot}}`, which i18next fills from `defaultVariables` and
  `useBot()` updates once the answer lands; the answer is also kept in `localStorage` (`rememberedBotName`, and
  the picture with it — see [§24](#the-dashboard-wears-the-bots-face)), and with nothing remembered the sign-in
  screen shows a placeholder rather than a name the bot may not have. A help
  article writes `{bot}`. `tests/config/brand.test.ts` fails on the name written anywhere else in `src`,
  `shared/src`, `dashboard/src`, the articles or `index.html`.
- **Every variable reaches every way of running the bot.** `tests/config/setupFiles.test.ts` fails on a variable
  missing from either `.env*.example` or from `docker-compose.yml`, where one missing is set in `.env` and
  silently ignored by `docker compose up` — which is exactly how the support key went missing.

Adding a variable: add it to the zod schema, to **both** `.env.example` and `.env.development.example` with a
comment explaining it, and to `scripts/setupQuestions.ts` if it should be prompted for (`scripts/setupEnv.ts` only
asks the questions it holds).

### What makes a copy someone's own is `testify.config.json`, not code and not `.env`

`.env` holds secrets and switches. Everything else that differs between copies and that a reader sees — the
repository the Source code buttons open, the support server, who `/bot info` names, who runs the copy, the default
prefix and whether the bot greets whoever adds it — is `testify.config.json`, read by `src/config/instance.ts`.
[`docs/customising.md`](docs/customising.md) is the reader's guide to it. Six things about it are load-bearing:

- **Every key is optional and the defaults are the original's** (`INSTANCE_DEFAULTS`), so a copy with no file behaves
  as it always did. It sits beside `.env`, one file for `npm run dev` and `npm start` alike, and it is gitignored like
  `.env`; a fork that deploys from git adds it with `git add -f`.
- **It is read once, in `main()` straight after `loadEnv`, and fails start-up with a list**, unknown keys included
  (`z.strictObject`), so a misspelt setting never silently does nothing. `explainStartupFailure` turns an
  `InstanceError` into the same kind of box as a bad `.env`. Everything else reads `instanceConfig()`, which is the
  defaults until then — what the tests and the scripts see. **Never read it at import time:** `index.ts` imports
  every module before `main()` runs, so a module-level constant built from it holds the defaults for ever. `FACTS`'s
  `prefix.default` is a getter for exactly that reason.
- **Docker mounts the folder, not the file.** `docker-compose.yml` mounts the folder it runs from at `/app/instance`,
  read-only, and sets `TESTIFY_CONFIG` to the file there. Mounting a file that does not exist makes Docker create a
  folder in its place, and `instanceFile` reads a folder as no file, so the defaults apply either way. **A host that
  builds the `Dockerfile` gets the file in the image:** Railway has nowhere else to put one, so the runtime stage copies
  `testify.config.jso[n]` into `/app` beside `package.json`, because the legacy builder refuses a pattern that is a
  `COPY`'s only source. The published image is built from a checkout without one, so it never carries anybody's.
- **The links live nowhere else.** `theme.ts` no longer holds `author`, `repository` or `supportServer`, and
  `tests/config/instance.test.ts` fails on the original's repository, its support invite or `DEFAULT_PREFIX` written
  anywhere in `src` but `instance.ts`. `projectLinkButtons` draws Source code and Support, leaving Support out when the
  host set `supportServer` to `null`, so nobody is sent to somebody else's.
- **`testify.config.schema.json` is generated** by `npm run config:schema` from the same zod schema, so an editor
  completes and checks the file as it is typed; the suite fails when the two drift. The setup wizard asks its
  questions with the schema's own rules (`instanceFields`) and writes only what was answered.
- **The operator is shown, never assumed.** With `operator` set, the privacy notice and the terms open with a card
  naming them; `contactHref` in `@testify/shared` turns the contact into a link only for an email address or an
  `https` page, which is also all the schema accepts.

**A server's prefix is stored only when it is not the default.** `prefix.schema.ts` has no default, and `setPrefix`
unsets the field when it is given the default, so changing `defaultPrefix` reaches every server that never chose one.
A record written before this kept `t?` even for a server that only switched prefix commands off; it keeps that until
the prefix panel's Reset, and the guide says so.

---

## 15. Logging

Two separate jobs. Keep them apart.

**Transport — `src/core/logger.ts`.** `pino`, level from `LOG_LEVEL`, pretty and colourised when
`process.stdout.isTTY`, structured JSON when it is not.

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

- **Never log a token, a connection string, or a full env dump.**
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
reply speaks as the bot.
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

**Owner-only commands refuse everybody else before anything else is asked, and say so.** `runChecks` tests
`ownerOnly` first — ahead of the pause, the blacklist and the switches — so an attempt is always refused as that and
always recorded: `reportOwnerAttempt` logs it at `warn` as `[OWNER_COMMAND]` with the options tried, and posts it to
`CHANNEL_EVAL_LOG`, falling back to `CHANNEL_ERROR_LOG`, at most once a minute per person and command with a count of
the tries held back. `/eval` checks `client.isOwner` again inside `run`, so nothing that reaches it by another road can
run code, and every run it does make is logged as `[EVAL]` and posted with its full code — attached as a file when it
is too long for the embed — the redacted output and the time taken. An owner-only command is registered with
`default_member_permissions` of `0`, so only a server's administrators see it in the slash menu at all, and they are
refused like anybody else. None of this is a bypassable layer: `DISCORD_OWNER_IDS` is the only thing that opens it.

Glyphs: `✓` done, `↻` in progress, `⚠` warning, `➜` a measurement. Rules are `"═".repeat(n)` heavy,
`"─".repeat(n)` thin. Emoji in the banner must be **2 columns wide** or the alignment breaks — 🗃 (U+1F5C3) is
text-presentation and 1 column, which is why it was swapped for 📂. There is an `ICONS` map and a test.

---

## 16. Errors

```ts
import { UserFacingError } from "@core/errors";

if (!account) throw new UserFacingError("You do not have an account yet. Use `/economy create`.");
```

- **`UserFacingError`** — the message is shown to the user verbatim. Use it for anything they did wrong or can
  fix. Write it as advice, not an accusation.
- **Any other throw** is a bug: caught by `runCommand`, logged with its stack, and the user gets a generic
  apology.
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

### The process stays up

**Nothing after startup may end the process.** A bot serving many servers must not go dark because one handler
threw, and the dashboard must not disappear because one request did. `uncaughtException`, `unhandledRejection`,
the client's own `error` and `shardError` events, and every scheduled job all route into
`reportSurvivable()` in `src/core/resilience.ts`, which writes the failure down and returns. Only a signal, or
the owner console's Shut down, calls `shutdown()`.

Node's warning about `uncaughtException` — that the process may be left holding state nothing can vouch for —
is real, and this is a deliberate trade: for a bot, an instance that is mostly working beats one that is off.

Four things follow, and they are what keep this from being the anti-pattern it looks like:

- **Contained is not unnoticed.** Anything caught here is logged at `error` with its stack and a scope, and the
  line says the bot is still running so a reader knows the state they are in. A background job that catches and
  says nothing is still wrong — `TimerRegistry` reports every failure under `JOB_<NAME>`. The one exception is a
  gateway handshake Discord answers with a 5xx (`gatewayRefusal`): that is Discord's outage, discord.js reconnects
  on its own, so it is one `warn` saying so, throttled like the rest. A 4xx stays an error, because it is ours.
- **Repeats collapse.** A broken gateway handler can throw hundreds of times a second, and the same line that
  often buries the cause. `ErrorThrottle` logs the first occurrence, then one summary a minute carrying how many
  were swallowed. It is bounded, so a message embedding a unique id cannot grow it forever.
- **Startup is the exception.** `main().catch()` in `src/index.ts` still exits. A bot that never connected has
  nothing to keep alive, and a process that stays up looks healthy to a supervisor while answering nobody.
- **Optional things retry rather than give up.** A busy port takes the dashboard down for one restart, not for
  the rest of the run: `startApi` retries `EADDRINUSE` five times before it reports the advice.

---

## 17. Testing

`tests/` mirrors `src/`. Tests drop the source suffix (`shopScreen.util.ts` → `shopScreen.test.ts`).
`tests/setup.ts` runs via `setupFilesAfterEnv` and empties every module-level cache between tests, but only in a suite
that loaded the module: loading discord.js and Mongoose just to empty a cache cost most of a second per suite, half of
the whole run. A new cache adds its reset to the list there. Coverage thresholds are **75% statements / lines /
functions / branches**, enforced by `npm run test:coverage` in CI. No git hook runs the tests.

Shared harness in `tests/helpers/` (these are not tests):

- **`mocks.ts`** — `createMockInteraction()`, `createMockMessage()`, `createMockClient()`, `createMockModel()`.
  Every method is already a `jest.fn()`, `overrides` spread last, and the factories are typed so a mock that
  drifts from the real Discord shape is a compile error. `createMockModel` is `hasOwnProperty`-aware so an
  override of `null`/`0`/`false` is honoured rather than falling through to the default.
- **`mongo.ts`** — `mongodb-memory-server-core` setup. The core package runs no install script, so `npm ci` fetches
  no MongoDB; the first test run does, into `~/.cache/mongodb-binaries`, where every later run and checkout finds it.
- **`containers.ts`** — `idsOf()`, `buttonsOf()`, `textOf()` for walking a Components V2 tree. A container nests
  sections inside containers and buttons inside sections, so asserting on one means walking it.
- **`apiHarness.ts`** — `ask()` against the real app, and for a route mounted on its own, `withSession()` for the
  context the middleware would set and `answerLikeTheApp()` for the boundary's own error mapping (`asProblem`).

What good tests here look like:

- **Test the pure renderer, not the handler.** That is the whole reason panels are split in two.
- **Name the behaviour, not the implementation** — `"disables Use on an item that cannot be used"`.
- **A comment above a test should explain _why it matters_**, ideally naming the bug it prevents.
- **Cover the degenerate cases**: empty list, page past the end, stale id, zero quantity, someone else's data.
- **Inject randomness** (`useItem(..., roll)`) rather than fighting it.
- **A test must be able to fail.** If you add an enforcement test, prove it goes red.
- **A test earns its place by checking something no other test does.** The suite went from 7,253 tests to 3,469 by
  removing every test that covered no line or branch the rest did not, except a test that pins what coverage cannot
  see: a doc comment naming a bug, an axe check, nobody pinged, an ephemeral reply, a Discord limit, a refusal or a
  security rule. Add the test that covers the new branch rather than a fifth variant of one already there, and put a
  table of cases in one test that names every failing row, not in an `it.each` that is a test per row.
- **Every test runs on Windows, macOS and Linux.** Build an expected path with `join` and `delimiter`, never a POSIX
  literal. A fake binary is a script Node runs, because Windows cannot execute a `#!/bin/sh` file —
  `musicSource.test.ts` shims `spawn` to run a `.cjs` path with `process.execPath`. Pin `process.platform` around a
  branch that acts on the machine, or `devAll.test.ts` would run `taskkill` against a real pid.
- **A suite whose dependency is missing must _skip_, not pass.** `describeWithMongo` decides between `describe`
  and `describe.skip` **before the suite is built**, from a database started once in Jest's `globalSetup`. The
  previous shape discovered it in `beforeAll` and returned early from each test instead — so a run without
  MongoDB reported **41 passing tests that asserted nothing**, and a mutation replacing an atomic `$inc` with
  `$set` survived all of them. `tests/core/conventions.test.ts` refuses the early-return pattern, and CI sets
  `REQUIRE_DB_TESTS=1` so a runner that cannot start a database fails rather than going quietly green.
- **The test database never runs MongoDB's TTL sweep.** `mongoGlobal.ts` starts it with `ttlMonitorEnabled=false`,
  because fixtures carry fixed dates: the command run log's are dated 1 August 2026, so they expired on 31 August
  and the sweep, which runs once a minute, deleted them partway through a test on CI. A test checks that an expiry is
  set, never that MongoDB acted on it, and `testDatabase.test.ts` pins the setting.
- **A suite connects through `connectOptions`, which hands the driver Node's `os`.** Driver 7.9 loads `os` with a
  dynamic `import()`, which Jest refuses without `--experimental-vm-modules`; the driver swallows that, sends the
  server empty client metadata, and the server refuses every connection, so all 39 database suites failed on CI after
  the Mongoose 9 upgrade while the bot itself, in plain Node, connected fine. `testDatabase.test.ts` reads the
  handshake from a server that answers nothing, so it runs with no MongoDB and was proved to go red.
- **A worker's database outlives each suite.** Every test starts on emptied collections, but the database is not
  dropped between suites, because dropping it made the next suite build every collection and index again: 464
  collection creations a run instead of 137, and on the Windows runner five suites once timed out together while
  building them.
- **On CI every worker's database is built before the first suite.** Building collections during the run still
  stalled the shared server: one `deleteMany` on a single collection outlasted its 20-second hook while two other
  workers built theirs. So when Jest knows it is on CI (`globalConfig.ci`, which the `CI` variable sets),
  `mongoGlobal.ts` runs `buildTestDatabases.ts` under tsx — the schemas import `@config` aliases, which Node alone
  cannot resolve there — and it creates every model's collection and indexes in each worker's database, one database
  at a time: 186 collections before the run, none during it, about 3 seconds on Linux. A local run builds lazily, so
  one test file pays for one collection rather than for every worker's. A builder that fails is fatal under
  `REQUIRE_DB_TESTS`, since the run would quietly be back to stalling, and a warning elsewhere. The emptying hook has
  the setup hook's 60 seconds, because a stall on the shared server is not the suite's doing.

**Mutation is how you find a test that cannot fail.** Coverage says a line ran, never that anything checked it.
Changing one operator and re-running the suite that should care is the only cheap proof: it is what found the
`$inc` gap above, and it cleared `checks.ts`, `csrf.ts`, the `returnTo` schema and the command runner's
allowlist in the same pass.

> [!NOTE]
> When a test disagrees with the code, **the code is not automatically wrong.** Three times in this repo's
> history the test was the thing at fault: `humanisePermission` lowercases deliberately,
> `buildSlashCommand` does not reorder required options, and pets deliberately cost more to feed than they earn.
> Read the code and decide which is right before changing either.

---

## 18. Lint, format, style

**Prettier is fully decoupled from ESLint** — `eslint-config-prettier` last, no `eslint-plugin-prettier`.
`.prettierrc` is exactly:

```json
{ "useTabs": true, "printWidth": 120, "trailingComma": "all", "arrowParens": "always" }
```

`eslint.config.mjs` is a flat config with type-aware rules via `projectService`. The ones that shape the code:

| Rule                                          | Why                                                          |
| --------------------------------------------- | ------------------------------------------------------------ |
| `no-console: "error"`                         | Use `client.logger`. Off in `scripts/` and tests.            |
| `no-floating-promises`, `no-misused-promises` | An un-awaited registration once raced `client.login()`       |
| `import-x/order`                              | Node builtins → packages → aliases, alphabetical             |
| `import-x/no-cycle` (`maxDepth: 6`)           | Barrels plus cross-references make cycles easy               |
| `switch-exhaustiveness-check`                 | Adding a shop section becomes a compile error, not a bug     |
| `no-restricted-syntax`                        | Bans bare `new EmbedBuilder()` outside the three embed files |
| `no-extraneous-dependencies`                  | The original resolved packages through transitive hoisting   |

**Every text file is LF on every OS**, which `.gitattributes` enforces rather than `.editorconfig` requests. Git
for Windows checks files out as CRLF by default, and a CRLF clone fails `format:check` on every file and breaks
the husky hooks, whose shebang line then ends in a carriage return.

**Every override in that config carries a comment explaining why.** Keep that — an unexplained override rots.

`scripts/lintRunner.ts` drives the ESLint Node API: colourised per-file report, and **exits non-zero on errors
only — warnings never fail the build.** `--cache` reuses results by content (`LINT_CACHE`), and is off by default:
ESLint judges each file on its own while the type-aware rules read others, so adding a shop section can break the
`switch-exhaustiveness-check` in a file nobody touched, and a cached result for that file would hide it.

### Code

- **No number Discord defined.** discord.js exports an enum for nearly everything — `ButtonStyle.Primary`, not
  `1`; `AutoModerationRuleEventType.MessageSend`, not `1`. A duration is a named constant in `constants.ts`, never
  an inline `86400000`.
- **Async is awaited, all of it.** `await Promise.all(items.map(fn))`, never `items.forEach(async …)`, which awaits
  nothing. A loop that runs in order says why.
- **Every repeating timer goes through `TimerRegistry`** on the client, so shutdown can clear it, a job cannot
  overlap its own previous run, and a failure is reported under `JOB_<NAME>`.
- **A regex that reads what people type runs in one pass.** The link filter reads every message the bot sees, in
  every server, and its old pattern took five seconds over one long run of `a-`. `containsLink` needs one letter
  before the domain rather than a run of them, and `parseDuration` refuses anything longer than a real length.

### Comments

**This is a standing instruction for the repo: do not write AI-flavoured commentary.** The default is no comment.
Fewer, shorter, and only where the code genuinely cannot speak for itself.

Hard rules:

- **One sentence.** A doc comment is `/** … */` on a single line unless a second sentence is truly load-bearing.
  Multi-paragraph blocks are for `AGENTS.md`, not for source files.
- **Never narrate the change.** No "the original did X", "this used to be Y", "three fixes failed before this".
  That is what `git log` is for, and it rots the moment the code moves on.
- **Never restate the identifier.** `/** Formats a number. */` above `formatNumber` earns nothing and is deleted
  on sight.
- **Never explain your own reasoning to the reader.** "The panel is an ordinary message, so the permission is the
  gate" is a note to a reviewer, not a comment.

What still earns one:

- A constraint a reader could not infer, stated flatly:
  `// A V2 message cannot carry an embed, so the confirm row goes inside the container.`
- A magic value or an API quirk: `// 10026 is "unknown ban" — already unbanned, which is not a failure.`
- A one-line file header saying what the module is for.
- A `/** */` above a test naming the bug it pins.

Match the surrounding density. Measured over non-blank lines with tests excluded: `dashboard/src` sits at
**0.7%** comment lines, `src/` at **4.0%** and `shared/src` at **7.3%**. The higher figures in `src/api/` and
`shared/` are deliberate, because a security constraint and a two-surface contract are exactly the things a reader
cannot infer. Outside those, a new file well above the local figure is a signal to cut rather than a sign of
thoroughness. `npm run check` will not catch a comment that only restates its identifier; read it back and ask
what the signature already said.

---

## 19. Committing and branching

**Format: `type: Capitalized subject`.** No scopes, no bodies, no `!`, no trailers. Enforced by a `commit-msg`
hook running commitlint — not by asking nicely. Eleven types:

| Type       | Meaning                             |
| ---------- | ----------------------------------- |
| `feat`     | A new feature                       |
| `fix`      | A bug fix                           |
| `docs`     | Documentation changes               |
| `style`    | Code style (formatting, etc)        |
| `refactor` | Refactoring with no feature change  |
| `perf`     | Performance improvements            |
| `test`     | Adding or updating tests            |
| `chore`    | Maintenance, dependency updates     |
| `add`      | Adding new features or files        |
| `update`   | Updating existing features or files |
| `remove`   | Removing features or files          |

`add`, `update` and `remove` are house-style extensions beyond Conventional Commits.

```
feat: Added Components V2 panels for economy and audit logging
fix: Try every unencrypted SoundCloud transcoding before failing
remove: Removed the music system
refactor: Renamed command files from slash to command
```

`npm run commit` is a guided wizard. It uses `execFile("git", ["commit", "-m", msg])` with an argv array — never
interpolate a message into a shell string, or a `"`, backtick or `$` breaks or injects. It refuses a header past
100 characters as the subject is typed, from the same rules `commitlint.config.mjs` holds, so a message is never
written only for the hook to turn it away.

**Hooks:**

| Hook         | Runs                                |
| ------------ | ----------------------------------- |
| `pre-commit` | `npm run typecheck` + `lint-staged` |
| `commit-msg` | `commitlint`                        |

`lint-staged` runs ESLint and Prettier on the staged files and nothing else. `typecheck` is in `pre-commit` because
staged-only linting cannot see a type error introduced in an unstaged file. There is no `pre-push` hook: the tests
run in CI, not on the way out of somebody's machine.

**`main` is what runs; `develop` is where work lands.** `main` is protected and is the code deployed to the bot,
so nothing is pushed to it directly. Every change is a pull request into `develop`, and every few days a release
pull request from `develop` into `main` ships what has gathered there.

**Every piece of work gets its own branch, cut from the latest `develop`:** `testify/<type>-<nn>`, where the type
says what the work is and the number counts up per type, two digits until it needs three.

| Type      | For                                       | Example              |
| --------- | ----------------------------------------- | -------------------- |
| `feature` | A new feature, or a change to one         | `testify/feature-01` |
| `bugfix`  | A bug fix                                 | `testify/bugfix-01`  |
| `chore`   | Dependencies, CI, tooling and maintenance | `testify/chore-01`   |
| `docs`    | Documentation only                        | `testify/docs-01`    |

The next number is one past the highest that type has used, counting the pull requests as well as the remote
branches, because a merged branch may since have been deleted. A branch is never reused once its pull request has
merged; follow-up work takes the next number.

```bash
git fetch origin develop
git checkout -b testify/bugfix-02 origin/develop
```

Push with `git push -u origin <branch>`; on a network failure retry up to four times with exponential backoff
(2s, 4s, 8s, 16s).

**Do not open a pull request unless explicitly asked**, and when asked, open it against `develop` — never `main`,
which only takes the release pull request.

**Before committing:** `npm run check`, plus the loader smoke test from [§3](#3-running-testing-verifying) if you
touched loading, naming or the build. Regenerate `docs/commands.md` if the command surface changed. Commit related
work together — a rename sweep is one mechanical commit, not 100.

---

## 20. CI

`.github/workflows/ci.yml` — five jobs (`check`, `test`, `dashboard-test`, `build`, `audit`), triggered on
`branches: ["**"]` for push so a feature branch is verified before a PR exists. Node version comes from `.nvmrc`, not a
hardcoded string. **`test` and `dashboard-test` run on Windows**, side by side and each against its own coverage
threshold, because that is what most people clone this onto; Linux and macOS are tested every night. The `build` job
**verifies the `dist/` artifact**, which is what catches the unrewritten alias problem. Four things about it are
load-bearing:

- **A pull request from a branch here runs nothing of its own.** The push already checked that commit, and its checks
  show on the pull request, so every job asks `head.repo.fork` and only a fork's pull request runs. Without it each
  push to a branch with an open pull request ran the whole workflow twice.
- **Only `test` runs install scripts.** `musicVolume.test.ts` runs the real FFmpeg, and skips itself when
  `ffmpeg-static` has none, so a script-free install there would quietly drop it. The other four install with
  `--ignore-scripts`, each proved to pass that way from a clean checkout with no `shared/dist`.
- **The type check starts from the last run's state** (`--incremental`, kept in `node_modules/.cache/tsc`), restored
  from any earlier commit, because `tsc` re-checks everything a change can reach. An error in an untouched file, and
  one left unfixed between runs, were both proved to still be reported. Cold 55 seconds, warm 6.
- **Lint results are reused only for an identical tree.** The cache key hashes every linted file, configuration and
  the lockfile, with no fallback key, for the reason under `lintRunner.ts` above; a re-run or a docs-only push lints in
  seconds, and any code change lints everything. The test MongoDB is cached in `~/.cache/mongodb-binaries` too.

`.github/workflows/nightly.yml` — `cron: "37 3 * * *"` plus `workflow_dispatch`, four jobs: `unit-tests` on
Windows, Linux and macOS, `npm-audit`, `snyk` (`continue-on-error: true`, so a transient 403 cannot raise a false
alarm, and skipped with a notice while the `SNYK_TOKEN` secret is unset, since it can only answer 401 without one;
it runs the CLI from npm, because Snyk's own action pulls a Docker image and Docker Hub answering 500 failed it), and
`notify-on-failure` which opens a labelled issue. Permissions default to `contents: read` at the top and are
escalated to `issues: write` on that one job only. **The schedule sits off the hour on purpose.** At `0 0 * * *` the
runs started two and a half hours late and then stopped arriving at all for three weeks, while the workflow still
showed as active: GitHub delays scheduled runs at the start of an hour, when its queue is busiest, and drops them
under enough load. A schedule only takes effect from `main`, so a change to it waits for the next release.

`.github/workflows/prepare-release.yml` — **a release is prepared from Actions → Prepare release, with the
version.** It refuses a version that is not newer than `develop`'s or is already tagged, and a `develop` with nothing
new, then cuts the next `testify/chore-<nn>`, merges `main` into it, writes the version into the five files every
release bumps — the three manifests, the lockfile's four version fields and the bug report's placeholder — and opens the
bump into `develop` and the release pull request into `main`, or rewrites the one already open, with notes drafted from
the titles of the pull requests merged since the last release, sorted by branch type. `scripts/release.ts` holds every
rule it applies, and `npm run release:bump -- <version>` is the same bump by hand. Three things about it are
load-bearing:

- **A push or a pull request made with the job's own token starts no workflow**, so it starts CI on the bump branch
  itself (`gh workflow run`, which is all `actions: write` is for). The release pull request's image check runs once
  the bump merges, because that merge is a person's push.
- **It needs "Allow GitHub Actions to create and approve pull requests"** under Settings → Actions → General. Without
  it the step fails naming the setting and the compare link to open the pull request by hand.
- **It decides nothing.** Merging stays a person's call, bump first, and the drafted notes are titles, so they are
  rewritten for the people running the bot before the release merges. GitHub offers a manual workflow only from the
  default branch, so a change to it takes effect once it reaches `main`.

`.github/workflows/release.yml` — **a push to `main` is a release.** Two jobs, each with only the permission it
needs:

- **`release` tags and publishes it.** It reads the version from `package.json` and, when `release/v<version>` does
  not exist yet, creates the tag and a GitHub Release named `v<version> Testify` on the pushed commit. The text is
  the merged release pull request's `## Release notes` section, up to the next level-two heading, so a release pull
  request is written with that section; without one GitHub's generated notes stand in. A push whose version is
  already tagged releases nothing, so **bumping the version is what makes a release**, and the bump pull request is
  what has to merge before the release pull request.
- **`image` publishes `ghcr.io/kkkermit/testify`** for `linux/amd64` and `linux/arm64`, tagged with the version,
  `latest` and `sha-<commit>`, with layers cached in GitHub's cache. A pull request into `main` builds the `amd64`
  image without publishing it, so a broken `Dockerfile` fails the release pull request rather than the release. The
  `Dockerfile`'s first stage runs on `$BUILDPLATFORM`, since everything it hands on is JavaScript and CSS, so only
  the second stage is emulated for `arm64`; the second picks yt-dlp's build for `$TARGETARCH`.
  `docker-compose.image.yml` runs the published image in place of a local build (`build: !reset null`).

`.github/workflows/wiki.yml` — **the GitHub wiki is `docs/wiki/`, published.** A push to `main` that touches the
folder, or a manual run, copies it into the repository's wiki with the job's own token and commits only when a page
changed, so a page edited on GitHub is overwritten by the next run. GitHub makes the wiki's repository only when its
first page is saved in the browser; until then the job fails saying so. The wiki is a map that links into `docs/`, the
README and the website rather than repeating them, and `tests/config/wiki.test.ts` holds it to the code: it fails on a
link to a wiki page, section, repository file, help article, docs page or website route that does not exist, on a
page missing from `_Sidebar.md`, and on an invite in the wiki or the README asking for other permissions than
`INVITE_PERMISSIONS` — the README's once asked for Administrator. Each check was proved to go red.

**Suppressions expire, and `tests/config/suppressions.test.ts` is what makes that true rather than a wish** —
it fails on an active entry with no reason, no fixing version, a lapsed expiry, or one more than a year out.
`.nsprc` and `.snyk` each require three things: a written reason, the version that
fixes it, and a hard expiry — so a suppression cannot rot silently into a permanent blind spot. When no fixed
release exists, the entry says `no fixed release yet` rather than inventing a version, and must then expire within
90 days, because there is nothing else to prompt a second look. Every `overrides`
pin in `package.json` needs the same treatment.

---

## 21. Decisions already made — do not relitigate

### The music system, and why the removal notice is gone

It was deleted in `9541ec6` and rebuilt in September 2026 on a different architecture. The old conclusion —
"SoundCloud serves DRM, so this cannot work" — was **not right**, and the reasoning is worth keeping so it is
not reached again:

- **yt-dlp refuses DRM formats by design.** Its SoundCloud extractor marks only `ctr-`/`cbc-` protocols as
  protected and skips them, keeping `progressive`, `hls` and `hls-aes`. Nothing is decrypted, and nothing here
  ever will be. The old stack simply asked for the wrong transcoding.
- **The FFmpeg segfault is real and now irrelevant.** `ffmpeg-static` still dies with SIGSEGV on any hostname
  (re-verified on 5.3.0, glibc 2.39: loopback exits 183, a hostname exits 139). It only fires on DNS, so
  **yt-dlp owns every HTTP request and FFmpeg only ever reads `pipe:0`**. The old loopback `StreamRelay` is
  gone with the bug it worked around.

**Opus can pass straight through, which is what makes this small.** Discord wants Opus at 48 kHz and both
sources already offer it, so at the track's own level nothing is decoded: YouTube's WebM/Opus goes to
`StreamType.WebmOpus`, SoundCloud's progressive Opus to `StreamType.OggOpus`. That is why there is **no Opus
library** — `@discordjs/opus` and `opusscript` are both unnecessary — and **no sodium**, because
`@discordjs/voice` reaches Node's own `aes-256-gcm`. One new dependency, `@discordjs/voice`, and no native
modules.

**Both binaries are optional dependencies, resolved at runtime.** `ffmpeg-static` and `youtube-dl-exec` are in
`optionalDependencies`, which is the whole trick: npm installs them on a normal machine and **skips them
without failing** when the download cannot happen, so `npm ci` in CI is never hostage to GitHub being
reachable. Proved rather than assumed — with them as ordinary dependencies a blocked download aborts the whole
install; as optional ones the install succeeds and the packages are simply absent.

Lookup order is `MUSIC_*_PATH` → `PATH` → the npm package → `bin/`, resolved from `repoRoot()` rather than the
working directory. **For yt-dlp that order is only the tie-break: the newest copy that runs wins, wherever it
lives.** A first-found order made `npm run music:setup` useless — it writes to `bin/`, which came last, so while
`youtube-dl-exec`'s copy existed the fresh one never ran. That package downloads the latest yt-dlp once, in its
`postinstall`, and never again — read out of its `scripts/postinstall.js`, not assumed — so its copy is exactly as
old as the last `npm ci`. A configured `MUSIC_YTDLP_PATH` still wins outright, because it is an explicit choice.
`/music status` prints the version and its age, and warns past `STALE_AFTER_DAYS`.

**A refusal from YouTube is not a stall, and is not retried like one.** `classifyProblem` reads what the dying
downloader said: a 403 earns one fresh try (it is sometimes an address that expired between asking and
downloading), a bot check, a refused session or an unavailable video earns none. Retrying either three times meant six more requests
to YouTube, and request volume is part of what gets a host flagged in the first place. Descriptions are cached for
ten minutes for the same reason — a volume change used to cost two extractions — and a refused track's entry is
dropped so its one retry looks afresh. The reason lands on the panel for a minute (`NOTICE_MS`), because the log
is not where anybody in the voice channel looks. **The warning waits for the give-up.** YouTube refuses a first
download now and then and the fresh try plays it, so a refusal is noted at `debug` and only a track actually
skipped is logged at `warn` — warning on every 403 told the host to update a yt-dlp that was working.

**"The page needs to be reloaded" is YouTube refusing the host's session, not a crash** (`session`). It is YouTube's
own `playabilityStatus` reason, which yt-dlp passes through untouched because it rewrites only the sign-in, captcha
and rate-limit reasons — read out of `_video.py`, not assumed. It is handled like the bot check: no retry, a plain
search falls back to SoundCloud under "both", and `hostAdvice` tells the host to update yt-dlp or to set `/play` to
SoundCloud only.

**A search asks for one result, because only one is played.** `queueRequest` passes `results: 1`; the old
`ytsearch8:` extracted all eight in full, so a host YouTube had flagged was bot-checked eight times per `/play`, and
request volume is what gets a host flagged. The typeahead keeps its eight, but as a `--flat-playlist` search, which
reads the results page and extracts nothing. A refusal `classifyProblem` recognises leaves `resolveTracks` as a
`MusicProblemError` — a `UserFacingError` carrying the advice, not yt-dlp's text logged as a failure — and a bot check
also logs one `warn` for the host with the same advice.

**The bot never signs in to YouTube, and nothing works around a refusal.** yt-dlp runs with no account and nothing
that makes it look like a browser. A host YouTube refuses is told to update yt-dlp or to set `/play` to SoundCloud
only, which the owner console does in one click. Do not add a way to sign the bot in: getting past YouTube's bot
check is not this project's to do.

**`/play` can never be pointed at the host's own network.** yt-dlp's generic extractor fetches whatever address it is
handed, so `http://127.0.0.1:27017` or a cloud metadata address was a request the bot made for anybody in a voice
channel. Every run passes `--use-extractors default,-generic` (`SITE_EXTRACTORS`), which leaves only the site
extractors, and a site extractor that hands a link on to the generic one by name finds it missing too — read out of
`YoutubeDL.py`'s `extract_info` and `add_default_info_extractors`, not assumed. A link whose host is an address
literal, a bare name or `.local`/`.internal`/`localhost`, with or without the root's trailing dot, reads as search
text before anything runs (the dot is stripped before the sources check too), and a link to a
plain file on some other site no longer plays, which is the price. The artwork and avatars the cards draw go through
`fetchPicture`: `https` only, no redirect, five seconds and 8 MB at most, counted as the body arrives rather than taken
from its declared length. **Nothing is decoded until its header says it is small enough** (`safeToDecode`, through
`image-size`): a PNG, JPEG, WebP or GIF no more than `MAX_PICTURE_SIDE` (4,096) pixels a side. A few kilobytes of PNG
can claim 50,000 pixels a side, which decodes to gigabytes and ends the process where no handler can catch it, so a
welcome background is refused on upload and checked again before every card.

> [!WARNING]
> **The two binaries take different version flags.** `ffmpeg -version` exits 0 and `ffmpeg --version` exits 8;
> `yt-dlp --version` exits 0 and `yt-dlp -version` exits 2. One hardcoded flag in the probe hid FFmpeg on every
> machine, and it looks exactly like the binary being absent. `VERSION_FLAG` holds the pair, with a test.

**The container installs them itself**, because both npm installs in the `Dockerfile` run `--ignore-scripts` —
so the optional packages would install there and stay empty. FFmpeg comes from apt, yt-dlp from its releases.
That is also the answer for Railway and anything else building the `Dockerfile`: nothing to configure. Vercel
and other serverless hosts cannot run this bot at all — a gateway client needs a persistent socket.

**FFmpeg is optional**: without it, a track that is not already Opus is refused by name rather than played as
silence, which is exactly how the old system failed.

**The download is buffered, and without that nothing plays for more than a few seconds.** Discord consumes at
real time, so with only a 64 KB pipe to write into, yt-dlp spends the whole track blocked on a full pipe — and a
downloader that has stopped reading its own socket gets the connection dropped under it, which arrives as
`ERR_STREAM_PREMATURE_CLOSE` three to five seconds in, every track, on every source. `BUFFER_BYTES` (16 MB, over
a quarter of an hour of Opus) is a `PassThrough` between the last process and the player, so an ordinary track is
downloaded once and played out of memory. On the transcoding path it goes **after** FFmpeg, because FFmpeg reads
eagerly and is what keeps yt-dlp off the pipe. `tests/lib/music/musicSource.test.ts` proves it with a downloader that
writes a megabyte and then touches a file: without the buffer the file never appears.

Two things go with it. `ytDlpStreamArgs` passes `--no-playlist` — a YouTube link copied out of a playlist carries
`&list=`, and the whole list would otherwise go down one pipe — plus `--retries` and `--socket-timeout`, so one
dropped connection costs a retry rather than the track. And **stderr is captured rather than discarded**: a
downloader that dies now says why through `onProblem`, which is the difference between a log line naming
"Sign in to confirm you are not a bot" and one saying a stream closed.

**Every download runs in a temporary folder of its own.** yt-dlp writes a stream that arrives in pieces — SoundCloud's
HLS, any `m3u8` — to `--Frag<n>.part` in its working directory, and ignores `--paths` when the output is stdout, which
it says itself ("--paths is ignored when an outputting to stdout", read out of `YoutubeDL.py`). The container runs as
`USER node` in a `/app` that root owns, so every such track failed with `[Errno 13] Permission denied: '--Frag1.part'`
and then "The downloaded file is empty", reproduced with the real yt-dlp against a local HLS stream. `openStream` now
spawns it in a fresh `mkdtemp` folder, removed when the process closes, so two downloads at once never write pieces
with the same names either. Without a temporary folder a stream that arrives whole still plays, and a write that fails
anyway is the `disk` problem, which gets no retry because every try would fail alike. Only one piece is on disk at a
time — `--concurrent-fragments` defaults to 1 and each is deleted once appended — and a song is never a file. A bot
that dies mid-track cannot clear its folders, so each is named with the process id that made it and
`sweepScratchFolders` runs once after start-up, removing a folder only when that process is gone, or, for its own id,
when the folder predates this start: a container is process 1 every time, and a development and a production bot can
share one `/tmp`.

**A stall and an ending arrive as the same event, and that distinction is the whole design.** `decideOnIdle` in
`musicQueue.util.ts` compares `AudioResource.playbackDuration` against the track's stated length: short by more
than `EARLY_TOLERANCE_MS` means it came apart, so it retries up to `MAX_TRACK_ATTEMPTS` rather than advancing.
Skip and Stop set flags that beat the check, and a live stream reports no duration so it can never be judged
short. It is pure arithmetic, so every branch is a test rather than a live stall.

**The volume is an FFmpeg filter, and it is not `inlineVolume`.** That option decodes Opus to PCM, scales it
and encodes it again, which needs `@discordjs/opus`, `node-opus` or `opusscript` — read out of `prism-media`'s
`opus/Opus.js`, none of which is installed — and it would undo the passthrough on every track whether or not
anybody touched the level. So `/music volume` and the panel's two buttons instead re-open the current track
with `-af volume=`, and FFmpeg is the only thing in the stack that can do it. Four things follow:

- **The player starts at 50%, so FFmpeg is on the normal path wherever it is installed.** `DEFAULT_VOLUME` (50)
  is where a session starts and `UNITY_VOLUME` (100) is the track's own level. `planStream` takes `filtered`,
  and only a level other than `UNITY_VOLUME` or a seek sets it — so a player turned up to 100 still passes Opus
  straight through. A host with no FFmpeg starts at 100 rather than claiming a level it cannot apply, keeps
  playing, and is told plainly that the control needs one (`requireVolumeControl`, written once because both
  the command and the button ask it).
- **The re-open seeks, and the seek has to be added back.** `-ss` sits before `-i` so packets are discarded
  rather than decoded, and `MusicSession` carries the offset in `playedMs` — without it a resource that starts
  counting from zero makes every changed track look like it came apart, and `decideOnIdle` replays it.
- **Nothing waits for it.** yt-dlp takes longer than the three seconds Discord gives a button, so `setVolume`
  records the level, answers, and re-opens in the background.
- **The player falling idle mid-swap is not the track ending.** `play` marks itself as re-opening before it
  yields, and `#onIdle` returns while that is set.
- **Only the newest `play` opens a stream.** An older one still waiting on yt-dlp, or one whose session was destroyed
  meanwhile, opens nothing, so no download is left blocked on a pipe nobody reads; a level set while a track is
  opening is read once the open is ready, rather than starting the track again from 0:00.

**A queue where nothing opens ends rather than walking itself.** Each failure to open steps past the track, and
under `loop: "queue"` that is a circle — so `#failures` bounds it at one pass and then ends the queue. Without
it the loop is microtasks, which starves the event loop rather than merely spinning.

**The panel is live: `PANEL_REFRESH_MS` rewrites it while a track plays**, so the bar moves on its own. Five
seconds is a fifth of what Discord allows a channel, and it edits through `channel.messages.edit` rather than the
interaction, because an interaction token dies after fifteen minutes and queues outlive that. An edit that fails
drops the panel instead of retrying a message that will 404 for ever, and the ticker stops when the queue does.

**Between the edits the panel still moves, because `<t:…:R>` is counted down by the reader's own client.** That
is the only animation a Discord message has, and it costs nothing. The bar beside it is drawn in box characters
inside a code span rather than in emoji: an emoji bar reflows as the head moves through it, so the whole line
appears to twitch rather than to progress.

**A finished queue sits past its end.** `#endQueue` moves the index to `tracks.length` (`finished`), where Stop
already left it, and a new request asks `session.active` — playing, paused or opening a track — rather than whether
a track is current. A queue that ended on its own used to keep its last song as the current one, so the next `/play`
queued behind a song that had already finished while the panel kept counting it down. `addTracks` is the one rule
for where new tracks go, and `queueRequest` is the one path to it, shared by `/play` and the panel's Add to queue.
It joins the channel before it decides where the tracks go, so two requests on an idle player start one track and
queue the other.

**A paused track shows "Paused · 2:13 left", never `<t:…:R>`**, because a relative timestamp keeps counting in every
reader's client whatever the player is doing.

**Add to queue is its own handler, `musicadd`, and is not `ownerOnly`**, because anybody in the channel may add a
song. The panel's owner having passed the gates says nothing about the person pressing, so `checkMusicControl` in
`checks.ts` applies what `/play` would — pause, blacklist, the `play` switch, the music switch and the DJ roles — on
the press and again on the submit, since a form can sit open while a role changes.

**The now-playing card is drawn once per track and uploaded once.** `musicCard.util.ts` draws it, as a JPEG because
the blurred artwork behind the text is a photograph. `panelMessage` attaches it the first time a message shows the
track, and `rememberCard` reads back the address Discord stored it at, so the five-second refresh refers to that
address rather than sending the picture again. An edit with no `files` leaves a message's attachments alone —
discord.js's `MessagePayload` sends no `attachments` field then, read rather than assumed. A card that cannot be
drawn falls back to the thumbnail layout with `attachments: []`, so no stale picture lingers on the message.

**The re-encode is 160 kbps, and that was measured, not guessed.** Every level but 100% decodes and re-encodes.
Through the real FFmpeg arguments, against a 160 kbps Opus source at the same level, 128 kbps scored 28.1 dB SNR,
160 kbps 31.3 and 256 kbps 31.7; adding `-vbr on -compression_level 10 -application audio` gave a byte-identical
file, so libopus's defaults already are those. 100% remains the only path that loses nothing. **The voice is chosen before the bitrate:** a dubbed video lists
every language at every bitrate, and yt-dlp's `language_preference` (10 for the original, 5 for the default, lower
for a dub) decides first, so a machine-translated track can never win on quality. `bestFirst` breaks a
bitrate tie by yt-dlp's own order, which lists formats worst to best — a stable sort over missing bitrates used to
pick the worst format on offer.

Things that are deliberately **not** there: DisTube and its plugins (the yt-dlp and SoundCloud ones were two
years stale), and Spotify playback. `open.spotify.com` is on yt-dlp's `KnownDRMIE` list beside Disney+; a
Spotify link is refused with an explanation rather than played.

**Autocomplete answers inside three seconds or not at all.** A `/play` search spawns yt-dlp, which regularly
runs past the window Discord keeps the interaction open — and replying after that is `DiscordAPIError[10062]`,
logged as an error with nothing offered to pick. `Suggester` in `musicSearch.util.ts` races the search against
the budget left on **that** interaction, answers a slow one with the literal "search for what I typed" row, and
lets it finish into the cache for the next keystroke; a burst of keystrokes on the same text is one process. The
dispatcher notes 10062 at `debug` rather than `error`, because an expired interaction is somebody typing fast.

A fixed budget was not enough, because it ignores how long the interaction had already been open before the
handler ran. `interactionAge` measures from the snowflake — Discord's clock — **and** from the moment this
process received it, and takes the longer: a host whose clock is behind Discord's reads every interaction as
brand new and searches straight past the window. The snowflake is dropped altogether when the two disagree by
more than the window it is measuring. When nothing is left, the answer is skipped rather than sent, because a
refused request and a log line buy nothing the reader can see.

**Only the newest keystroke is answered.** Discord drops a keystroke's interaction once the next one arrives, so
`Keystrokes` remembers each person's newest interaction and an older search that finishes late stays quiet. An
answer already on its way when the next key lands still meets 10062, which cannot be prevented from this side, so
it is logged at `trace` as one line with its age. **Do not widen `RESPONSE_MARGIN_MS` to chase those.** Raising
it to 1.5 seconds left a Windows host's yt-dlp no time to finish any search, so the menu only ever offered the
literal row. What makes a slow host usable instead is `SearchCache.nearest`: a search that misses the window
answers with the literal row first and the results for the longest earlier text this one extends under it, so
songs appear while somebody is still typing.

**The music system has a switch and a guest list, and `checks.ts` is the gate for both.** `musicsettings` holds
one row per server — `enabled`, and `djRoleIds` — read before every music command and cached exactly like the
prefix. Four things about it are load-bearing:

- **A server with no record is on and open**, so a fresh install plays music without anybody finding a switch.
- **`/music system` is exempt from the gate**, by name, because it is the way back in for a server that turned
  the system off. Renaming the subcommand without `MUSIC_SYSTEM_SUBCOMMAND` would lock that server out, which is
  what the test on the constant pins.
- **Manage Server always reaches the player**, whatever the DJ roles say — a server could otherwise pick a role
  nobody holds and lock itself out. The switch is not like that: off is off, for the manager too, because a
  switch that quietly still works for one person is a worse thing to debug.
- **`Subcommand.permissions` exists for this.** `/music` is open to everybody and `/music system` is not, and a
  permission on the whole command would have locked the player to managers. `runChecks` merges the two lists.

`/music system` takes an autocompleted `action`, and the autocomplete reads the current settings so the rows say
what they will do **and** where things stand — "Turn the music system off (it is on)", "Choose who may use it
(2 roles)". Static choices could not do that. The roles themselves are a pre-ticked role select on the panel
rather than anything typed, which is anti-pattern 19.

**Which services feed `/play` is the owner's choice, bot-wide: both, YouTube only or SoundCloud only.** It is one
row in `botsettings` (keyed `GLOBAL`, cached like the prefix), set from the owner console's control tab through
`PUT /control/music`, and read by `queueRequest` — the one path every request takes, so the panel's Add to queue
obeys it too. There is deliberately **no separate SoundCloud command**; `/play` is the only way in, and the
setting decides what feeds it. Four things about it are load-bearing:

- **`withinSources` runs before yt-dlp is spawned.** A plain search goes wherever the owner points, and a link or
  a `yt:`/`sc:` search naming a switched-off service is refused by name. Turning YouTube off therefore also stops
  every request to YouTube, which is the point on a host YouTube has flagged. Links to any other site are not the
  owner's to switch and are never refused by it.
- **Under "both", a plain search YouTube refuses or finds nothing for is asked of SoundCloud** (`findTracks`), and
  the note on the panel says so. A link is never swapped for a search, because a different song from another
  service is not what was asked for; the refusal points at `sc:` instead. An unavailable video does not fall
  back, because YouTube answered.
- **The typeahead asks both services at once and interleaves them**, each row led by its service
  (`choiceFor(track, labelled)`), so the service survives truncation. `Promise.allSettled` is what keeps SoundCloud's
  songs on screen when YouTube refuses: `Promise.all` loses both, and a test goes red for it.
- **`TrackTypeahead` keeps a cache per set of services**, so switching the setting cannot offer the other service's
  songs for the next five minutes.

**Some SoundCloud uploads are DRM-protected, and they are refused, never decrypted.** yt-dlp raises "This video is
DRM protected" for a track offered only as encrypted streams — read out of `report_drm` in its `extractor/common.py`
— so `classifyProblem` names it (`drm`) and `aboutTheTrack` treats it like an unavailable video: no retry, no
fallback, not held against the service on the status page, and advice rather than a stack. A SoundCloud search
therefore reads `SOUNDCLOUD_SEARCH_DEPTH` results with `--ignore-no-formats-error`, which makes yt-dlp return a
protected result without formats instead of failing the whole search, and plays the first with formats
(`isPlayable`). YouTube searches stay at one result, and a flat typeahead search is left alone because it reads no
formats to judge by.

**Keeping yt-dlp current is the standing cost.** YouTube changes often and yt-dlp's releases follow it. Never pin
yt-dlp, keep `npm run music:setup` re-runnable, and `/music status` reports which binaries the host actually has.

### Warnings escalate, and every surface escalates the same way

A server can say what each warning does: `WarnStep` in `shared/src/warnings.ts` is a plain warning, a timeout
from a fixed list of lengths, a kick or a ban, and the list is stored per server in `warnpunishments`.
`issueWarning` in `src/lib/moderation/warnActions.util.ts` is the **one path** a warning takes — `/warn create`,
the dashboard and the link filter all call it — so a second warning mutes whichever surface gave it. Five things
about it are load-bearing:

- **The Nth warning takes the Nth step, and past the end the last step repeats** (`stepFor`). A fifth warning on
  a four-step list is not a free pass. N is counted by `recordWarning` from the very write that adds the warning,
  so two warnings given at once count two and three rather than both counting two.
- **The DM goes before the step**, because a member who has been kicked or banned can no longer be messaged.
- **A step that cannot be carried out does not fail the warning.** The warning is recorded, and `applyWarnStep`
  answers with a `WarnProblem` code — `left`, `outranked` or `refused` — that each surface words for itself:
  `warnProblemText` in English for Discord, a translation key on the dashboard.
- **The panel puts the warning number in every option's label**, so a step costs two components rather than
  three and ten of them fit Discord's 40 with room to spare. The test counts them.
- **A warning can stop counting, and nothing is deleted when it does.** A server may pick `expireAfterDays` from
  `WARN_EXPIRY_DAYS`, and `countsSince` is the one boundary: `issueWarning` counts only the warnings on or after it,
  and `warningExpired` marks the older ones in `/warn list`, `/warn info` and on the dashboard, so a list can never
  disagree with the step a warning took. A record from before the window existed, or one with a length the panel does
  not offer, counts every warning (`expiryOf`). The put body may leave the window out, which keeps what is stored.

**Each warning stores the step it took**, as `step` and `stepProblem` on the entry, written after the step runs, so
`/warn list`, `/warn info` and the dashboard say what a warning did rather than guessing from today's list, which
may have changed since. Records written before the field existed read as a plain warning (`storedStep`), and a step
that was refused reads as not carried out rather than as done. The dashboard's list shows the five most recent
and hides itself when there are none; a search by name, ID or `<@mention>` (`warningMatches`, ID exact and name
anywhere in the stored username) pages through one person's warnings instead.

Kick and ban reach the dashboard through `kickMember` and `banUser` in `sanctions.util.ts`, the same functions
`/kick` and `/ban` call. **The username or Discord ID typed back is the confirmation, and the server compares it**
(`confirmsName`), so a hand-written request cannot skip it. A ban reaches somebody who has already left, which a
kick cannot. Editing, removing and clearing warnings on the web keep the role hierarchy check while the member is
still in the server — stricter than `/warn`, deliberately — and drop it once they have left, when there are no
roles to compare and the record still needs tidying. Warning somebody from the dashboard is a search
(`GET /members/search`, registered before `/:userId` so "search" is never read as a member id): a name searches,
and a pasted ID or `<@mention>` (`idFromQuery`) fetches that one member. **Prefix commands take IDs the same
way:** `PrefixOptions.prepare()` fetches anybody given by ID or mention that the cache does not hold before the
command runs, because `getUser` is synchronous and would otherwise miss everybody who has left or not spoken since
start-up — `t?ban <id>` needs to reach exactly those people.

### One command object, both surfaces

No `SlashCommands/` / `PrefixCommands/` folder split, and no `.slash.ts` / `.prefix.ts` suffixes. Both would
describe an architecture this codebase deliberately does not have, and would undo the deduplication the rewrite
exists to achieve.

### Every folder under `src/` is lowercase

`commands/<category>/` and `events/<group>/` both, matching the rest of `src/`, which is uniformly camelCase.
Two casing regimes inside one tree is a rule to remember rather than a distinction the reader gains anything
from — and the event groups were the last holdout, PascalCase beside a lowercase `message/` sibling.

### No dedicated `types/` directory — and what a domain's `.types.ts` is for

Measured rather than assumed: 46% of exported types never leave the file that declares them. Types live beside
the code that owns them.

A `src/lib` domain folder has a `<domain>.types.ts` and a `<domain>.constants.ts` **only for what more than one
module uses** — `Track`, `QueueState`, `DEFAULT_VOLUME`, every `*_PANEL_ID` a renderer and its button handler
share. That is the domain's vocabulary, and one place to read it. Anything only its own module reads stays in
that module, which is the measurement above still being respected. The split was made with the type checker
rather than by eye: every exported type and constant, attributed through the barrels to the file declaring it,
counted by the other files that import it. Catalogues (`SHOP_ITEMS`, `PETS_BY_RARITY`) and label tables
(`AUDIT_EVENT_LABELS`, `COLOUR_CHOICES`) are content rather than vocabulary and stay with the functions that
look them up. A `.types.ts` file emits no JavaScript and a `.constants.ts` file holds no functions; the
conventions test fails on either, and both halves were proved to go red.

### One leaderboard command, and no command that only forwards to another

`/leaderboard` serves both the economy and the levelling board as `economy` and `levels` subcommands. There is
deliberately no `/levelling leaderboard` — a second name for the same screen is the overlap this pass removed, not a
convenience.

**Each board is the top ten and nothing else — there are no pages.** The reader's own row is drawn under the ten
when they are further down (`standingOnBoard`, which reads their figures and their rank in one query), and a note
takes its place when they are not ranked at all — except on an empty board, which already says so. The picture's
alt text carries the same facts, since that is all a screen reader gets.

**The money board has buttons; the levels board does not.** One row switches this server and every server, one
switches total, wallet and bank, and each button carries the whole board it leads to plus the owner's id, so
`buttons/leaderboard.ts` needs no state and only the person who asked can press them. The board showing is the
disabled one. **The edit passes `attachments: []` beside the new file** — without it Discord keeps the old picture
and stacks the new one under it, which is why an earlier version had no buttons at all. Every server means every
server the bot is in **now**, passed from `client.guilds.cache` and never named by a request, so a server the bot has
left stops counting with nothing to clean up. Somebody on that board who is not in this server is named through
`client.users.fetch`, and on the dashboard has no member link and no "Left" badge — they never were here.

The same reasoning deleted `/use` (the inventory panel's per-row Use buttons do it better), `/rehome` (now
`/pet rehome`, with `t?rehome` kept as a prefix alias) and `/pet buy` (the shop sells pets with a button; `/pet
rename` covers the one thing `/pet buy` could do that the shop could not), and `/how smart` (a copy of `/fun iq`).
A command whose whole body is
"do what that other command does" should be an alias or a subcommand, not a command.

**`/levelling setup` and `/levelling edit` are the exception, and it is deliberate.** They open the same panel
because the panel shows the current configuration — setting up and changing it are one gesture — and people look
for both names. One line each, delegating to one function; not two implementations.

### The support assistant answers with articles, never with generated text

`/ask` and the Help page's **Ask a question** card are one desk, `SupportDesk` in `src/lib/support/`. It exists to
answer questions about the dashboard, adding the bot, setting it up and its commands, and nothing else. The design
is what makes it safe, so four things about it are load-bearing:

- **Every answer is a written article or nothing.** The reply is one of the Markdown files in `assets/support/`, or
  a page generated from a command's own metadata, looked up by id. No model writes a word the reader sees, so a
  prompt injection has nothing to steer: the worst any question can do is choose the wrong article. Do not add a
  mode that lets a model compose or summarise — that is the one change that turns this into an injection target.
- **The model only picks an id, and the server checks it.** With `SUPPORT_AI_API_KEY` set, Claude receives the
  question fenced in `<question>` tags and the list of article ids and titles — nothing else, and nothing secret —
  and returns `{ article }` under a JSON schema whose `enum` is exactly those ids plus `none`. `readPick` refuses
  anything else, and any failure, refusal or unknown id falls back to search. The default model gets Anthropic's
  server-side fallbacks; another one gets a plain request. At most `MODEL_CALLS_PER_HOUR` (120) questions reach
  it, identical questions are answered from a ten-minute cache, and each call is recorded against the Anthropic
  API on the status page. Without a key it answers by BM25 search alone and contacts nobody, which keeps "Testify
  never phones home" true by default.
- **Nothing secret can leave, checked three times.** `findLeak` refuses a text holding any configured secret
  value, the password inside `MONGODB_URI`, a token or key shape, an email, a Discord id, an IP address, an
  environment variable name, `.env` or an absolute path. It runs on every article and command page at load,
  on every answer on the way out, and over the real corpus in `supportGuard.test.ts` — so an article that mentions
  a variable name fails the suite before it can reach anybody. Owner commands never become pages, and the
  question itself is never logged or stored; the privacy notice says so, and `LegalPage.test.tsx` pins it.
- **Search refuses what it cannot place.** Coverage — the share of the question's weight any article matched —
  is what turns away "what is the capital of France". The thresholds in `CONFIDENT` were tuned against the
  paraphrase, typo and off-topic sets in `supportEval.test.ts`. On 30 phrasings written after that tuning and
  never tuned against, search alone found 22; the misses need understanding rather than vocabulary, which is what
  the model is for. Report that kind of number honestly rather than the tuned set's.

**The search lives in `@testify/shared`**, so the dashboard's typeahead runs the same `SupportSearch` in the
browser and a suggestion appears on every keystroke without a request. `GET /api/support` hands it the catalogue —
titles, topics, keywords and example questions, never the bodies. Four things in it are easy to break:

- **A corrected typo earns half credit towards coverage.** Correction makes "levling" find levelling, but it also
  nudges off-topic words towards article vocabulary; full credit let "tell me the mongodb password" pass as a
  question about signing in.
- **`partial` completes only the last word**, for typing. An answer never completes, or "tick" would answer
  about tickets when somebody meant something else.
- **`PHRASES` and `KEEP_WHOLE` exist because stems collide.** "Counting" stemmed is "count", which put the
  counting game under member count channels; "how does X work" marks an explainer, rather than dropping the word.
  A fix here belongs to a class of question, never to one test case.
- **Pairs of words score, but do not count towards coverage**, so a phrase in an article's order ranks it higher
  without making an off-topic question look on-topic.

**`/ask` autocompletes.** Its first choice is always what was typed, because Enter picks the first row; the rest
are articles, whose value is `article:<id>` and which open without a search. A choice's value is capped at 100
characters by Discord, so the option is too.

**The articles are checked against the bot they describe.** `supportAccuracy.test.ts` loads the real command
registry and fails on an article naming a command, subcommand or `{prefix}` alias that does not exist, a
dashboard path `routes.tsx` does not declare, a `commands:` or `related:` link to nothing, or an answer longer
than Discord's 4,000 characters. Each check was proved to go red.

**Numbers come from the code.** `{fact:levelling.xpCooldown}` and the rest are filled from `supportFacts.util.ts`,
which reads the constants and limits themselves, so an article cannot state a cooldown or a cap the bot no longer
has. An unknown fact refuses the article at start-up.

**Command pages are generated**, from the same metadata Discord is given: usage with `<required>` and
`[optional]`, every option's description and choices, aliases, the permissions each side needs, where it works and
its cooldown. A command's page links to the guides that list it under `commands:`, and back.

**Adding an article** is one file in `assets/support/`: frontmatter with an `id` matching the file name, a
`title`, a `topic` from `SUPPORT_TOPICS`, comma-separated `keywords`, `questions` separated by `|` (weighted like
the title, so write them the way people ask), and optionally `commands`, `related` and `featured: true`. The body
is Markdown read line by line — `###` headings, `-` and `1.` lists, `>` tips, `**bold**`, `` `code` `` and links —
and needs no blank line before a heading or a list, because Discord needs none either. A link is followed only if
it is a dashboard path or `https` to a host in `SUPPORT_LINK_HOSTS`. `{bot}`, `{prefix}`, `{repository}` and
`{fact:…}` are filled per reader. Add a paraphrase to the eval, then run the suite.

### The casino takes the stake first, and the picture shows what already happened

`/casino` holds six games: roulette, blackjack, slots, hi-lo, coinflip and dice. It replaced `/gamble` and
`/game blackjack` rather than sitting beside them, which is anti-pattern 21; `t?gamble` and `t?bj` are aliases into
it. Five things about it are load-bearing:

- **The money moves before anything is drawn.** `takeStake` checks the table's limits, then debits with the
  conditional `debitWallet`, so a bet can never overdraw and a limit is refused before a coin moves. The game is
  then settled and paid in the same request, before the reply is even deferred, and only after that is the
  animation rendered. A crash between the payout and the picture, or an interaction that expired, costs a picture,
  never a stake or a win.
- **The animation is replaced by the result, not trusted to stop.** A GIF is written to play once (`repeat: -1`),
  but a client that loops it would spin the wheel for ever, so `playInstant` edits the message to the settled
  still once the animation has had `durationMs` plus `CASINO_TIMING.revealMarginMs` to run. The wheel is static and
  only the ball and the turret move, and `gif.util.ts` sends each frame's unchanged pixels as the transparent slot:
  that is what keeps a 66-frame spin near 220 KB and a second to render.
- **A card hand lives in the database, not in memory.** `casinohands` holds one row per player per game, with a
  unique index, so two starts cannot both open a hand and the loser is refunded. Every press moves the hand with
  `advanceHand` from the version it read, and a hand is settled by `claimHand`, which deletes it; whoever gets the
  row back is the one who pays, so a double click cannot pay twice. A double down takes its second stake first and
  hands it back if the press loses the race.
- **Nothing a player walks away from is lost.** `settleIdleHands` runs every minute and plays out anything idle past
  `CASINO_TIMING.handIdleMs`: blackjack stands, hi-lo cashes out, and the table message is edited to say so.
- **The odds are real and tested.** Roulette is single-zero; blackjack pays 3 to 2 and stands on every 17; the slot
  machine's exact return is computed over every line it can show and pinned between 94% and 97%; hi-lo pays each
  call's odds less 3% and caps the pot. Change a paytable and `rules.test.ts` says what it did to the edge.

**Roulette is a shared round, and the table waits for its first bet.** `/casino roulette` posts a board anybody in the
channel can bet on, through `buttons/roulette.ts` — a handler that is deliberately **not** `ownerOnly`, and runs
every press through `checkCasinoPlay`. There is a button per outside bet, a **Number…** form that takes one number or
several, chip-size buttons and **Clear mine**. The countdown starts on
the first bet, not on the post: `startClock` sets `closesAt` only while it is null, so only the call that started it
sets the spin's timer, and later bets never push it back. The command asks for no amount: the table opens at
`openingChip` (100, moved inside the server's bet limits) and each player picks their own size from
`ROULETTE_ROUND.chips` or **Other…**. A chip the wallet cannot cover is refused as it is picked, and a bet as it is
pressed, each naming the balance, because the buttons are the same for everybody. Its one option,
`table`, is public by default; a **private** table is still posted in the channel, since the timers edit it through
the channel, but `openTable` refuses every bet but the host's, and its New round carries the host's id so it stays
theirs. Its host also gets **Spin now** once a chip is down: `spinNow` stops the countdown's timer and spins through
the same claim, so a timer that fired anyway would find the round already taken. Every message on the table says
which it is (`accessLine`). The result groups players by where they finished
overall — winners, broke even, losers — so a player whose one winning bet was outweighed by the rest is a loser; each
entry leads with the profit or loss, then the stake, what came back and a line per spot with its odds. Six things about it are load-bearing:

- **A round lives in `rouletterounds`, because stakes leave the wallet as each chip lands.** A press takes the stake
  with `takeStake`, then `addBets` pushes it with the open status, the close and the player's room all in the
  update's filter, so ten presses cannot land eleven bets; a push that fails hands the stake straight back.
- **One spin, one payout.** `claimRound` turns the round from betting to spinning with its pocket in the same update,
  and only the call that gets the round back pays, so a timer and the sweep arriving together cannot both pay.
- **A restart cannot strand a stake.** The timer is in memory, so `spinOverdueRounds` runs every minute and spins any
  round still open `overdueMs` past its close.
- **Play again opens a fresh round on the same message**, and a partial unique index on `messageId` for open rounds
  means two presses cannot start two there.
- **Every player's chips are drawn in their own colour** (`SEAT_COLOURS`, in the order they sat down), stacked with
  the spot's total on top. Rows are 72px so a chip can be big enough to read at the width Discord shows it, and
  `chipSpot` keeps each chip inside its own spot — pinned by tests.
- **The wheel and the table are stacked, not side by side**, so neither is shrunk to half the width.
- **The last spins come from settled rounds in the same channel**, newest first (`recentPockets`), drawn as a strip
  of coloured discs above the table and written under it for a screen reader. A round nobody bet on is settled
  with its pocket cleared (`finishRound(id, false)`), so a table that never really spun never shows as a spin.
  `spinRound` reads the history before it settles, so the result puts this spin first without a second query.

**Play again edits the message it sits on** for every game, rather than stacking a new one under the old.

**Every settled game is counted once, after it is paid.** `casinostats` holds one row per server, player and game,
added to with `$inc` and `$max` through `recordCasinoPlays` wherever a game settles — `playInstant`, the blackjack and
hi-lo settlements (a double down counts both stakes) and `spinRound`, one play per roulette player. A press that
loses the race to settle plays nothing, so it records nothing. A win is a play that came out ahead, a push one that
broke even. `/casino stats` reads it with one `$facet` aggregation (`readCasinoStats`) for the whole casino or one
game, with the reader's own record beside the server's; like `/casino settings` it is reachable while the casino is
closed, since it only looks back.

**The switch works like the music system's.** `casinosettings` stores `enabled`, the games switched off (so a game
added later starts open) and the bet limits. `checks.ts` refuses every `/casino` subcommand while the casino is
closed except `/casino settings`, the way back in, and a Play again button passes the same gates through
`checkCasinoPlay`. A hand already dealt may always finish, closed or not, because its stake has already left the
wallet. The dashboard's `/guilds/:id/casino` screen writes through the same `applyCasinoSettings`.

**A settled message leads with what the money did.** `resultHeadline` is its first line, in Discord's largest
type — a win congratulates by the profit, a loss names what it cost — and `container({ accent })` turns the stripe
green, red, or yellow for a bet that came back even. Only a settled message is coloured; a spin or a live hand keeps
the casino's own colour, because nothing has been decided yet.

**Every piece of canvas text goes through `drawText` in `src/lib/canvas/text.util.ts`, never `fillText` with a
family name.** Skia resolves a family through the host, which gave one host a serif board and a Windows host a
blackjack table with grey digits and no letters at all, and it never falls back per character, so a single character
the font lacked — the `ツ` in a name — became a box. `wrapLines` wraps with the same fonts it will draw in.
`text.test.ts` fails on `fillText`, `strokeText`, a `.font =` or `sans-serif` anywhere else in `src`. The helper draws in Inter and Space Grotesk from
`assets/fonts` (OFL, licences beside them) and hands any character they lack to an installed font that has it,
emoji fonts first for pictographs and flags; a missing glyph is recognised by measuring exactly like U+FFFF.

**Everything is drawn, nothing is a glyph.** The container ships only DejaVu Sans, which has no card suits worth
using and no star, so suits, slot symbols and the pips are paths. A `★` in a title rendered as a missing-glyph box
and is why the slot machine draws its stars.

### Role menus hand out only what the person making them could, and nothing that moderates

`/role-menu` and the dashboard's **Role menus** screen make menus members pick their own roles from. The post is
the same for everybody — one **Choose your roles** button — and pressing it opens a private string select
pre-ticked with the roles that member already holds, so unticking is how a role is given back. Four things about it
are load-bearing:

- **The grant rule lives in one place.** `grantProblem` moved out of `src/api/middleware/reach.ts` into
  `src/lib/roles/roleReach.util.ts`, so the dashboard's `requireGrantable` and the Discord editor ask the same
  question: below the person's own highest role unless they own the server, below the bot, never managed, never
  `@everyone`. `offerProblem` adds the one rule a menu needs on top: **no role carrying `POWERFUL_PERMISSIONS`**
  (Administrator, Manage Server, Kick Members and the rest), even for the server's owner, because a self-assigned
  role that kicks lets anybody kick. `RoleSummary.powerful` greys those out on the dashboard before a save.
- **A pick is checked again on every press** (`pickProblem`): a role can be moved above the bot or given Kick
  Members after the menu was made. A role that is not on offer right now is neither given nor taken away.
- **Every post goes out with `allowedMentions: { parse: [] }`.** The role list is mentions, and pinging them would
  ping every holder of every role on the menu.
- **The same rule holds wherever the bot hands a role out by itself.** On Discord, choosing a role on join, the
  verified role or a level reward asks `chooserProblem` — Manage Roles, then the grant rule — exactly as the
  dashboard's `requireGrantable` does; `/verify` and `/levelling` asked only Manage Server, so somebody without Manage
  Roles could make Admin the prize for pressing Verify, and `/auto-role` let a role above its chooser go to whoever
  joined next, an alt included. Roles on join and the verified role go to everybody, so they also refuse a role that
  moderates (`offerProblem`) and are checked again as they are given (`isPowerful`, `pickProblem`), since a role can
  gain a permission after it was chosen. A level reward may be a staff role, because it is earned.
- **A change to a posted menu follows to its post, and a post that cannot follow is a note, not a failure**
  (`changeRoleMenu`), because the change did happen. Moving the channel takes the old post down first, so two
  copies never hand out roles side by side. Deleting a menu takes its post down and takes nobody's role away.

### Reminders are delivered at least once

`/remind me` stores a reminder in `reminders` and the `reminders` job delivers it. Three things about it are
load-bearing:

- **A reminder is claimed with a lease and deleted only once it is sent** (`claimDueReminder`,
  `REMINDER_LIMITS.leaseMs`), so a restart mid-send sends it again rather than losing it, and two runs cannot both
  send it. A failure that may pass is retried when the lease runs out; one still failing a day after it was due is
  dropped, so a broken route cannot retry for ever.
- **It pings where it was set, and falls back to a DM** when its owner has left the server or the bot can no
  longer post there. The channel post mentions its owner and nobody else (`allowedMentions: { users: [...] }`),
  since the text is whatever somebody typed. Discord's answers that mean a route will never work —
  `CannotSendMessagesToThisUser`, `MissingPermissions` and the like — move on rather than retry.
- **The text is `unlogged`**, so the operator's command logs name the option and never its value, and the privacy
  notice says so (`legal.storedL8`).

### The idea board is the server's own, and is not `/suggest`

`/idea submit` posts to a channel a manager chose with `/idea settings`; members vote 👍 or 👎 on the post and
staff with Manage Server accept, decline or reopen it with a reason, which is DMed to its author. `/suggest` is a
different thing — it goes to the bot's developers — and the article and both panels say so. Four things about it
are load-bearing:

- **Votes are a set of user ids per side, toggled atomically** (`voteOnIdea`): a second press on the same side takes
  the vote back and a press on the other side moves it. That list of who voted is the one personal record the
  board keeps, and the privacy notice names it (`legal.storedL9`).
- **An idea's number comes from one `$inc` counter** in `ideasettings`, with a unique index on `{ guildId, number }`,
  so two ideas posted at once cannot share one.
- **An idea that could not be posted is deleted again** (`submitIdea`), because an idea nobody can see is not one.
- **The post carries no owner.** Anybody may vote, so every press goes through `checkOpenControl` — the pause, the
  blacklist and `/idea`'s own switch — and the staff buttons check Manage Server on the press **and** on the reason
  form, since a role can change while the form is open.

`checkOpenControl` in `checks.ts` is the gate every control anybody may press passes; the role menu's button, the
idea board's and `checkMusicControl` and `checkCasinoPlay` all start with it.

### The starboard reposts without pinging, and only once

`/starboard` and the dashboard's **Starboard** screen choose a channel, a number of ⭐ and whether the author's own
star counts; the `community` events do the rest. Five things about it are load-bearing:

- **A repost is claimed, not checked for.** `claimStarPost` inserts the `starposts` row under a unique
  `{ guildId, messageId }` index, and only the call that inserted it posts, so two stars landing together cannot
  post twice. Every way out short of a repost lets the claim go again — a board that is gone, a send Discord
  refuses — and a claim still unposted after `STALE_CLAIM_MS` was left by a run that died, so the next star takes it
  over (`releaseStaleClaim`). A claim that was kept used to hold its message off the board for good, silently.
- **Every repost goes out with `allowedMentions: { parse: [] }`**, because it quotes somebody's message and its
  mentions would otherwise ping everybody again.
- **A repost a moderator deletes stays off the board** (`removed`), and deleting the original deletes its repost
  and its record. Nothing from an age-restricted channel reaches a board that is not one.
- **Who starred is read, never kept.** The voters are fetched only for a message at or past the line, to leave out
  bots and, unless it is allowed, the author; past `VOTER_PAGE` the raw count stands. Discord lists super reactions
  apart from the rest (`ReactionType.Burst`), so they are asked for when the first list is short of the count. Only
  the count is stored, and the privacy notice says so (`legal.storedL10`).
- **Every quiet way out says why at `debug`**, and one the operator can fix — a channel the bot cannot read, a board
  it cannot post on — at `warn`, with the permission to grant. A ⭐ that did nothing is then one log line away.

### Right-click actions ask what their command asks

A member's right-click menu has **Warn** and **Time out**, and a message's has **Report message** and **Add to
starboard**, under **Apps**. Each is one `.menu.ts` file in `src/menus/`, exported with `defineContextMenu`, which the
loader finds and registers beside the commands. Five things about them are load-bearing:

- **Each belongs to a command and goes off with it.** `switchedBy` names the command (`warn`, `mute`, `modmail`,
  `starboard`), and `checkContextMenu` in `checks.ts` asks its pause, blacklist and switches through
  `checkOpenControl`, then the action's own `permissions` and the bot's `botPermissions`. Discord hides an action from
  anybody without its default permissions, but a server can hand it to anybody in its own settings, so the gate is
  asked here too. The loader test fails on a `switchedBy` that names no command.
- **A form is asked the same again on submit**, because a role can change while it is open. Warn and Time out open a
  form (`buttons/moderationForm.ts`), Report message one of its own (`buttons/messageReport.ts`), and both are
  `ownerOnly` with the person last.
- **They do exactly what the command does.** Warn goes through `issueWarning`, Time out through `timeoutMember`, and
  both answer with the command's own embed (`warnedEmbed`, `timedOutEmbed`), so the case is numbered and the step is
  taken as `/warn create` and `/mute` would. Add to starboard is `addToStarboard`, which claims the post like a star
  would, so two moderators cannot post it twice, and puts back a repost that was taken down because a moderator asked.
- **A report is posted, never stored.** `sendReport` reads the message again and posts it to the mod mail channel with
  `allowedMentions` letting through only the role the server chose, since the quote is somebody's own words. Each
  person may report a message once and `REPORT_LIMITS.perHour` messages an hour, remembered in memory only
  (`clearReports`). The privacy notice says so (`legal.messagesP5`).
- **Discord takes five of each kind**, and a sixth refuses every command in the same registration, which the loader
  test pins. A menu has a `description` that Discord never shows; `docs/commands.md` lists them from it.

### The bot speaks eight languages in its menus and its refusals, and English everywhere else

The dashboard's eight languages — English, German, Spanish, French, Italian, Russian, Dutch and Japanese — reach the
bot in two places. Four things about it are load-bearing:

- **Discord's menus are translated, the names never are.** Every command, subcommand and option description and every
  right-click action's name is registered with Discord's localisations, so a reader whose Discord is in German sees
  German in the slash menu and under **Apps**. Names stay English, because a prefix command and its aliases are typed
  and a name that changed per reader would not be one command. `commandStrings` files each description under a key —
  `warn`, `warn create`, `warn create --reason`, `menu: Warn` — and `npm run i18n:commands` writes them to
  `assets/locales/commands/en.json`, which translators work from. Owner commands are left out; only owners see them.
- **A translation is checked against the bot, not trusted.** `commandLocales.test.ts` fails when `en.json` no longer
  matches the registry, when a language misses or keeps a stale key, when a string passes Discord's 100 characters (32
  for an action's name), or when a code span such as `` `all` `` or `` `/automod list` `` was translated, since those
  are typed as written. Spanish is registered for Spain and Latin America alike (`DISCORD_LOCALES`).
- **The replies every command can give are translated; a command's own replies are not, yet.** `REPLIES` in
  `src/config/replies.ts` holds the gates' refusals, the cooldown, the blacklist notice and the apology with its
  reference, typed `Record<BotLanguage, Record<ReplyKey, string>>` so a language missing a key is a compile error.
  `say(language, key, values)` fills `{name}`; `replies.test.ts` fails on a placeholder or code span a language
  changed. What is filled in is in the reader's language too: `permissionName` reads `PERMISSION_NAMES` in
  `src/config/permissionNames.ts`, and `durationIn` writes a cooldown with `Intl`, so a German refusal never reads
  "manage roles" or "12s". `commandLocales.test.ts` walks every permission a command, subcommand or action declares
  and fails on one a language has no name for. Everything else a command says is still English.
- **The reader's language comes from Discord.** `readerLanguage` takes an interaction's `locale` — the reader's own
  Discord language — and falls back to the server's `preferredLocale`, which is all a prefix command has, then to
  English for any language the bot does not speak. Nothing is stored and nothing is asked.

### Join to create deletes only what it made

`/temp-voice` and the **Join to create** screen pick a lobby, or make one, and say what each new channel is called,
where it goes and how many it holds. Four things about it are load-bearing:

- **Only a channel in `tempvoicechannels` is ever deleted.** `closeIfEmpty` asks the record first, so a lobby, or
  any voice channel somebody made by hand, is never touched however empty it is.
- **One channel per member, and a pause between them.** Somebody who already has one is moved back into it, and
  `MAKE_PAUSE_MS` is keyed `guildId:userId`, so hopping in and out of the lobby cannot fill a server.
- **A new channel is made with no overwrites**, so it takes its category's; the owner's Manage Channels is added
  after, and needs the bot's Manage Roles, so it fails quietly rather than failing the channel.
- **A restart cannot strand a channel.** `tempVoiceSweep` runs thirty seconds after start-up and every ten minutes,
  deleting recorded channels that emptied while the bot was away and forgetting those Discord no longer has.
  Tidying runs while the bot is paused; making does not.

### Auto-responders and scheduled messages post what somebody typed, and never ping

`/auto-responder` and `/schedule` and their two screens share one rule set with the starboard: every post goes out
with `allowedMentions: { parse: [] }`, and a server has a cap (`AUTO_RESPONDER_LIMITS`, `SCHEDULE_LIMITS`). Four
things about them are load-bearing:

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

### Away notes and goodbyes

- **`/afk` is a message handler at order 2**, ahead of the prefix commands, so a member is welcomed back before
  anything they typed is answered, and the message that sets a note is not the one that clears it. Who is away is
  cached per server, so a message costs no query, and a note nobody came back to clear expires after `AFK.keepDays`.
  The note is `unlogged`.
- **A goodbye pings nobody**, because the member has already left. It uses the greeting's placeholders and
  `fillTemplate`, `/welcome goodbye` opens its panel, and the dashboard shows it as a second card on the Welcome
  screen, reading on its own so a failure there leaves the greeting working.

### Birthdays are shared twice, and never with a year

`/birthday` and the **Birthdays** screen. Four things about them are load-bearing:

- **A member shares their own, with one server.** `/birthday set` stores a day and a month under that server and
  nothing else: there is no year anywhere, so no server can learn an age, and the bot-wide profile's birthday is
  never read, because a server announcing it needs the member's say-so in that server. Leaving forgets it
  (`forgetLeaver`), and so does `purgeGuild`.
- **The server has its own switch** and posts nothing until a manager picks a channel and turns it on.
- **One post per member per year, at least once.** The hourly `birthdays` job claims each one with `claimBirthday`,
  which sets `postedYear` only where it is not this year, so two runs cannot both post it; a post that fails is
  handed back with `releaseBirthday` for the next run. The date is UTC's, and 29 February is posted on the 28th in
  other years (`birthdaysOn`).
- **It pings the member and nobody else** (`allowedMentions: { users: [member.id] }`), because the rest of the text is
  whatever a manager typed.

### Moderation cases number every action, wherever it came from

`/case` and the **Cases** screen. Four things about them are load-bearing:

- **`recordCase` is the one write.** `kickMember`, `banUser`, `unbanUser`, `timeoutMember`, `removeTimeout`,
  `issueWarning` and the step it takes, the softban and `revokeSoftban` all call it, so `/kick`, the dashboard and a
  warning's automatic step number the same way. The number comes from one `$inc` counter in `modcasecounters`, with
  a unique `{ guildId, number }` index, so two actions at once cannot share one.
- **A case never fails the action it records.** The kick has already happened, so `recordCase` catches every
  failure, logs it and returns null. Its post to the log channel goes out with `allowedMentions: { parse: [] }`.
- **Warnings written before cases existed are migrated on read.** `readCases` merges in every warning with no
  `caseNumber` as a case numbered `null`, so the list is whole with no migration script, and a warning written since
  carries the number of its case.
- **Cases are member records, kept like warnings.** `purgeCaseSettings` forgets only where cases are posted, and the
  privacy notice says so (`legal.storedL15`, `legal.retentionL16`).

### Raid protection holds and tells, and never kicks or bans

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

### A ban appeal is written on the web, decided in either place, and never pings

`/appeals` and the **Appeals** screen choose a channel only staff can see and how long a refusal holds back the next
appeal; banned members write theirs on the dashboard's `/appeals` page, which the ban's direct message links to
(`appealLink`). Five things about it are load-bearing:

- **Only somebody the server has banned can appeal it, asked live.** `submitAppeal` looks up the ban with
  `guild.bans.fetch` on every send, over only the servers that take appeals (`appealGuildIds`), so a session cannot
  name a server it was never banned from and post into its staff channel. The list, `readOwnAppeals`, keeps each
  answer a minute (`listedBans`), because it asks once per server and a reload would otherwise be that many requests
  to Discord; only the send takes the strict `APPEAL_LIMITS.perMinute`. The route takes the person from the session
  alone. Appeals cannot be turned on without the dashboard (`takesAppeals`), because there would be nowhere to write
  one.
- **One waiting per person per server, and a refusal holds back the next.** A partial unique index on
  `{ guildId, userId }` for open appeals decides, not a read, and `appealAgainAt` is the wait a refusal sets, from
  `APPEAL_LIMITS.cooldownChoices`. A decided appeal is kept `keepDays` (180) under a TTL so the wait can still be
  read, and the privacy notice says so (`legal.storedL17`, `legal.retentionL18`).
- **The decision is claimed before the unban.** `decideAppeal` moves only an open appeal, so two staff pressing
  together cannot both act; an unban Discord refuses hands it back (`reopenAppeal`), and a ban lifted some other way
  meanwhile still records the appeal as accepted. A refusal needs a reason, on the form and in `appealDecision`.
- **Deciding asks Ban Members, everywhere.** The post's buttons ask it on the press and again on the form, and the
  dashboard's list and decision routes sit in `ASKS_MORE`; the settings ask Manage Server.
- **Every post goes out with `allowedMentions: { parse: [] }`**, because it quotes what a banned person typed. A post
  that cannot be sent deletes its appeal, which staff would otherwise never see and which would block the next one.
  Delete my data removes the person's appeals and takes their posts down, and keeps a decision with the decider's
  name taken off.

### Mod mail relays both ways through direct messages, and keeps none of the words

`/modmail` and the **Mod mail** screen pick a staff-only channel, a role to ping when a conversation opens, and
whether replies are signed by name. A member starts one with `/modmail open`, or by messaging the bot and picking the
server from `offerPanel`; each gets a public thread in that channel. Five things about it are load-bearing:

- **One open conversation per person, across every server.** A direct message has to go somewhere, and a partial
  unique index on `{ userId }` for open conversations is what makes "the one that is open" a single answer. The claim
  goes before the thread is made, and a thread that cannot be made gives the claim back (`dropConversation`).
- **Nothing anybody wrote is stored.** `modmailthreads` holds the server, the member, the thread, whether a reply is
  owed and when it opened and closed; the words live in the thread and the direct messages. A closed conversation
  expires after `MODMAIL_LIMITS.keepDays` (90). The privacy notice says so (`legal.messagesP4`, `legal.retentionL19`),
  and a direct message in an open conversation is not posted to the operator's DM log — `directMessageLog` asks
  `openConversationOf` first.
- **Both handlers run after the prefix commands** (`modmailDirect` at 11, `modmailReplies` at 15), so a command typed
  in a direct message or in the thread runs rather than being sent on. A staff message starting with
  `MODMAIL_NOTE_PREFIX` (`//`) stays in the thread. A thread that is gone or locked ends its conversation on the next
  message from the member, so staff closing it by hand cannot leave somebody writing into nothing.
- **Every relay goes out with `allowedMentions: { parse: [] }`**, and the opening post pings only the chosen role,
  never `@everyone`, which `applyModmailSettings` refuses as a ping role. Closing asks Manage Messages on the button,
  the command and the dashboard's route (`ASKS_MORE`).
- **The dashboard lists and closes conversations only for a reader who can see the channel** (`readerSees`), as
  Discord would hide its threads; otherwise the list answers `visible: false` and the page says why. Offering the servers in a
  direct message reads the member cache first and fetches at most `maxServersOffered` more, once per
  `offerEveryMinutes`, because each fetch is a request to Discord.

### Invite tracking credits an invite only when it can tell, and never guesses

`/invites` and the **Invites** screen record which invite each member joined with, and rank inviters by the members
who stayed. Four things about it are load-bearing:

- **A join is told apart by comparing every invite's use count before and after it** (`usedInvite` in
  `@testify/shared`). Exactly one invite that went up is the one; an invite that vanished is one Discord deleted on
  its last use; anything else — two that went up, or nothing seen since a restart — is recorded as unknown, because a
  wrong guess credits somebody with a member they never brought. Joins in one server are compared one at a time
  (`inOrder`), so two at once cannot read the same "before".
- **The counts live in memory and are read once at start-up** (`primeInvites` in `ready/primeInvites.event.ts`, in
  turn, because each read is a request to Discord), and kept current by `inviteCreate` and `inviteDelete`. Discord lists
  a server's invites only to Manage Server, so the switch refuses to turn on without it. The intent is `GuildInvites`,
  which is not privileged.
- **A join is a member record, and it expires.** `invitejoins` keeps the member, the inviter, both usernames, the code
  and when they left, for `INVITE_LIMITS.keepDays` (365) under a TTL, and `purgeGuild` takes it all. The privacy
  notice says so (`legal.storedL18`, `legal.retentionL20`). Delete my data removes the person's joins and takes their
  name off the joins their invites brought.
- **The announcement pings nobody** (`allowedMentions: { parse: [] }`), and the board ranks by members who stayed, so
  a burst of joins that left again cannot top it.

### A server tunes its economy and XP by rates, never by rewriting the numbers

`/economy settings`, the **Economy settings** screen and two rows on the Levelling page change one record, `servertuning`:
a pay rate, the starting wallet, whether `/rob` works, an XP rate and the XP cooldown. Three things about it are
load-bearing:

- **The bot's own numbers stay the source; a server only scales them.** A rate is a percentage from `TUNING_RATES`
  and `atRate` applies it, never below one where there was anything to scale, so `/daily`'s streak, a job's pay and a
  boost role's multiplier all keep working on top. `DEFAULT_TUNING` must equal `ECONOMY` and `LEVELLING`, which
  `tuning.test.ts` pins, so a server that tuned nothing plays by the numbers the help articles quote.
- **It is read on every message that earns XP, so it is cached** like the prefix and replaced on every write, and a
  stored value no list offers reads as the default (`tuningOf`), so a hand-edited record cannot hand out 1,000% XP.
- **It asks Manage Server, not Administrator.** It changes rates for everybody rather than one member's balance or
  level, which is what `/give` and the member page's money and level controls ask Administrator for.

### A role sold in the shop is paid for first, and never one that moderates

`/economy shop-role`, the shop's **Roles** tab and **Roles for sale** on the Economy settings screen sell a server's
roles for coins. Four things about it are load-bearing:

- **Only Manage Roles changes what is on sale, on every surface.** `/economy shop-role` asks it, the dashboard's
  `PUT` and `DELETE` ask it, and `sellShopRole` and `withdrawShopRole` ask it of the person again, so a button or
  panel added later cannot skip it. The read answers `canManage`, and a Manage Server manager without Manage Roles
  sees the list with no price fields, no Put on sale and no remove, and a line saying what they lack.
- **Only what a role menu could offer can be sold.** `sellShopRole` asks `offerProblem` of the person putting it on
  sale, and the dashboard's write asks Manage Roles and `requireGrantable` with the same rule, because a role with
  Kick Members sold for coins lets anybody with enough money kick. At most `SHOP_ROLE_LIMITS.max` (10) are for sale.
- **Debit before you deliver, and give it back if Discord refuses.** `buyShopRole` checks `pickProblem` on the press,
  takes the price with the conditional `debitWallet`, then adds the role, and refunds with `adjustWallet` if the add
  fails, so nobody pays for a role they never got.
- **The roles for sale are read with every shop screen** (`balancesFor` in `buttons/shop.ts`), since a role can be
  moved above the bot or deleted while the shop is open; a role that has gone is left off the tab and still listed on
  the dashboard, so it can be taken off sale. The Roles page counts a role on sale as one of its uses.

### The owners' notifications are mentioned once, and only the owners change them

`/bot-notifications` and the dashboard's **Notifications** page show what the bot's owners want everybody to know —
music being down, say. The owners post, edit and remove them from the same command's panel and from the owner
console's Notifications tab (`/owner?tab=notifications`), both through `src/lib/notices/`. Five things about it are load-bearing:

- **Only `DISCORD_OWNER_IDS` can change one, on either surface.** The panel's handler is `ownerOnly` and also asks
  `client.isOwner` on every press and every form, so a panel somebody else can reach changes nothing; everybody else
  is shown the board without its controls. The web routes sit under the owner router and answer 404.
- **Each new notification is mentioned once, after a command has answered, never instead of it.**
  `mentionNoticesAfterCommand` runs at both dispatch sites without being awaited: a private follow-up on a slash
  command, a reply that tidies itself away on a prefix one. Somebody is told only when the newest notification was
  published after they last read or were told (`readerState`), and an in-memory note (`told`, bounded) keeps a burst
  of commands from asking the database each time. A hint that cannot be given — a command that answered with a form —
  is not recorded, so the next command tries again.
- **Editing tells nobody again; Tell everybody again does.** `publishedAt` moves only when a notification is posted
  and on `notifyAgain`, so fixing a typo does not interrupt everybody who already read it, and music coming back can.
- **At most `NOTICE_LIMITS.maxActive` (5) are up or waiting at once.** The owners' board shows every one whole in one
  Components V2 message, five at their longest stay inside Discord's 4,000 characters (a test pins it), and a sixth is
  refused on both surfaces. Every post goes out through `withoutPings`, so `@everyone` in a notification pings nobody.
- **One can wait to go up, and can take itself down.** A `publishedAt` in the future is a scheduled one, and
  `liveNotices` keeps it from readers, from the hint and from the dashboard's feed until then, so nobody is told before
  it goes up; the owners' lists show it marked, with **Post now** in place of **Tell everybody again**. `endsAt` carries
  a TTL index, so MongoDB deletes one once it passes, and every read filters on it as well because the sweep runs a
  minute or so late. `noticeTimingBlocked` in `@testify/shared` is the one rule — at most `maxAheadDays` ahead, at most
  `maxUpDays` up, an end after the start — and the start of one already up cannot move, because moving it would take
  it down until then. Discord takes lengths (`2h`, `3d`, as `/remind` does) and the dashboard a time in the reader's
  own zone; how long it stays up counts from when it goes up while it waits, and from now once it is up, on both.
- **A reader is two times and nothing else.** `noticereaders` holds a user id, when they last read the notifications
  and when they were last told about one, and expires `NOTICE_LIMITS.readerDays` (90) after the later of the two. The
  privacy notice says so (`legal.storedP3`, `legal.retentionL17`).

On the dashboard, `NoticeBanner` sits above every screen in `AppShell` while anything is unread and never on
`/notifications`, which marks them read once they are on screen and keeps the "New" badges from its first answer, so
they do not vanish while being read.

### Delete my data wipes what is theirs, at once and for good

Anybody can delete everything the bot keeps about them, in every server: on the **Your data** tab of the dashboard's
account page (`/account?tab=data`)
or with `/delete-my-data` in Discord, both ending in `eraseAccount`. Each asks for their username or Discord ID back
(`confirmsName`, compared on the server) before anything goes. Nothing is held for a grace period and nothing can bring
it back, which both say before the button. Six things about it are load-bearing:

- **`ERASURE` in `src/database/repositories/accountRepository.ts` is the contract**, one line per field that names a
  person, saying whether its record is deleted, its id pulled from a list, its id and name replaced, or the record
  kept. `accountRepository.test.ts` walks every Mongoose schema, subdocument arrays included, and fails on a field
  ending `Id`, `Ids`, `By` or `Voters` that the map does not name, so a new feature cannot forget it. It was proved to
  go red. The integration half, which writes a record to every collection and erases it, needs MongoDB, so it runs on
  CI.
- **Moderation records about them are kept.** Warnings, cases, softbans and a blacklist entry protect the servers
  they are in, and deleting them would let anybody wipe their own record. The privacy notice says so
  (`legal.removalP3`) and `LegalPage.test.tsx` pins the claim to the `keep` lines in the map.
  **A blacklist entry above all:** only `/blacklist` and the owner console's Blacklist tab may add or lift one, both
  owner-only. `blacklistWriters.test.ts` fails on any other module that touches the model or imports `addToBlacklist` or
  `removeFromBlacklist`, the deletion included. Each of its guards was proved to go red.
- **What they did for a server stays, without them.** A case they opened, a ticket, a giveaway they hosted or a
  setting they changed keeps its place in the server's record, with the id replaced by `DELETED_USER_ID` ("0", which
  no Discord id is) and the name by `DELETED_USER_NAME`, because a required field would refuse an empty one.
  `mentionOf` writes that name where Discord would show `<@0>`, and the dashboard's `personName` translates it.
- **Everything that remembers them in memory is told too.** `eraseAccount` drops their pending activity counts, the
  notifications hint and the away-note cache, takes down the idea posts the bot made for them (a post Discord will
  not delete is not worth failing over), and the route then ends every session they have and clears the cookies.
- **It writes no audit record**, since a record of who erased themselves is the one thing that must not be left, and
  `/api/auth/erase` has a rate limit of its own (three a minute), because one request touches every collection.
- **The command answers only the person who ran it, and deletes nothing until the third step.** It is `private`, so a
  slash run is ephemeral, and a prefix run, which would answer in the open, sends the panel to their direct messages
  instead. The panel (`erasePanel`) says what goes and what stays, with **Cancel** and **Delete**; Delete only opens a
  form (`eraseConfirmForm`) saying it is the last step and asking for the username, and only a submit that matches
  calls `eraseAccount`. Discord's forms cannot hold buttons, which is why the warning with its buttons is a message
  and the form is the confirmation. `buttons/deleteMyData.ts` is `ownerOnly` and checks the presser again. The
  command is in `ALWAYS_ENABLED`, so no server can switch it off, and it is the one command `runChecks` lets a
  blacklisted account run (`OPEN_TO_THE_BLACKLISTED`): the blacklist entry stays. Its refusal of every other command
  says so, and names the owners Discord can find (`ownerContacts`) as the people to ask.
  `deleteMyData.test.ts` pins every step, and Delete erasing straight away was proved to turn it red.

### A blacklisted account may only see why, sign out and delete its data

The dashboard keeps exactly what Discord keeps for a blocked account, and the server is what enforces it.
`refuseBlacklisted` in `src/api/middleware/blacklist.ts` runs after the session loads on every `/api/*` request and
answers 403 `blacklisted` unless the path is one `openToTheBlacklisted` matches whole: the public routes, which
anybody signed out can read anyway, `GET /auth/me`, and `POST /auth/logout`, `/auth/logout-all` and `/auth/erase`.
Three things about it are load-bearing:

- **It is one middleware with an allowlist, not a check per route**, so a route added later is closed to a blocked
  account until somebody lists it. `accessWalk.test.ts` asks every route as a blocked account and fails on any
  that does not refuse it, and on any kept route that does; `blacklistGuard.test.ts` pins that each pattern matches
  whole, so `/auth/me` opens nothing beside it. Unmounting the guard, closing erase and dropping an anchor were each
  proved to go red.
- **`/auth/me` says why.** It carries `blacklist` — the reason, since when and the owners to ask — and an empty
  server list, so Discord is not asked for servers the account could not open. `RequireAuth` then draws
  `BlockedPage` in place of every signed-in screen: the reason, the owners with a link to each one's Discord
  profile, Sign out and Delete my data. It says, as the Discord refusal does, that deleting the data leaves the
  block in place and that asking an owner is the only way to have it lifted. The page is a courtesy; the guard is
  the boundary.
- **A block made mid-session shows on the next click.** `createQueryClient` asks `/auth/me` again whenever any
  query or write is refused as `blacklisted`, so the page turns into `BlockedPage` rather than a screen of errors.

### A host switches a feature off with one setting, and each feature is declared once

`DISABLED_FEATURES=music,casino` runs the bot without them. `BOT_FEATURES` in `shared/src/botFeatures.ts` is the one
place that says what each of the seventeen owns: its commands (or `command subcommand`, for `/leaderboard`, `/give`
and `/reset`, which two features share), buttons, right-click actions, message handlers, events by file name, jobs by
timer name, API routes, dashboard screens, help articles and overview rows. Six things about it are load-bearing:

- **Off is gone, not refused.** `loadEverything(client, off)` never registers what an off feature owns, so
  `publishCommands` hands Discord a list without it, and `/help`, the prefix and the help desk never see it. A command
  left with no subcommand goes too, since its own `run` is only the prefix's fallback. The scripts load with nothing
  off, so `docs/commands.md` and `en.json` always list everything. A command toggle is a different thing: a switch at
  runtime that refuses a command Discord still lists.
- **What arrives anyway is answered.** A button on an old message, or a command Discord's client had cached, gets
  `featureOff` in the reader's language from `interactionCreate` and the prefix handler, rather than silence.
- **The jobs, routes and shared events ask too.** `scheduleJobs` skips an off feature's timers by name;
  `refuseSwitchedOff` answers 404 `feature_off` for every route it declares, whoever asks; `guildMemberAdd` and
  `guildMemberRemove` ask `client.featuresOff` before tracking invites, as `takesAppeals` does before a ban's appeal
  link. The overview, inbox, week, setup checklist, roles page and member page leave out what an off feature would
  show, and the Changes page offers no Put back that its route would refuse.
- **The page learns it from `/api/site`.** `useFeaturesOff` reads `featuresOff` there, and `navigationFor` — so the
  sidebar, quick search, the help page and the access picker — `RequireGuild`, which draws a notice for an off screen
  and asks the API nothing, backups, the boards, the owner console's music card, the landing page and the docs'
  command list (`withoutSwitchedOff`) all follow it.
- **A feature that needs another goes with it.** Casino, lottery and treasure take their money from the economy, so
  `switchedOff` adds them and the start-up log names each. An unknown name fails start-up with the list of real ones.
  The setting names what is off rather than what is on, so a feature added in a later release is on for an install
  that never mentioned it.
- **Nothing is deleted.** Every record an off feature wrote stays, so turning it back on finds the setup where it was,
  and `purgeGuild` and Delete my data still reach every collection.

`tests/core/botFeatures.test.ts` holds the declaration to the bot: every part it names exists, nothing has two owners,
an article only about one feature is listed under it, a part that imports a feature's own `src/lib` folder is declared
under it, switching each feature off removes exactly its parts and nothing else, and every declared route answers 404.
`navigation.test.ts` does the same for screens. Each was proved to go red.

**The giveaways manager starts with the bot.** `discord-giveaways` only ends a giveaway on a timer its manager starts
when something creates it, and only `/giveaway` and its route did, so a giveaway running across a restart never ended
until somebody touched one. The `giveaways` job creates it five seconds after start-up. **It finds a giveaway by
message id in every server**, so `endGiveaway`, `rerollGiveaway` and `deleteGiveaway` take the guild and refuse a
giveaway from another one, and `/giveaway` offers this server's giveaways by prize rather than asking for an id.

### Analytics go to a Shardlens collector the owner runs, and only the owners see how it is doing

`@shardlens/discordjs` is attached by `startShardlens` in `src/lib/bot/shardlens.util.ts`, before login, and only
when `SHARDLENS_MONGODB=true` or `SHARDLENS_URL` or `SHARDLENS_INGEST_KEY` is set: an install that never asked gains
no listener, no timer and no warning. [`docs/analytics.md`](docs/analytics.md) is the reader's guide to both ways. **It is the bot's only analytics.** No model of the bot's writes anything analytic: the
owner console's Usage tab, its per-server drill-down and the server list's counts are read back from the collector
(see [§24](#the-owner-console-and-what-it-is-allowed-to-know)), which on MongoDB keeps its own `shardlens_`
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
  Who ran what needs `SHARDLENS_AUDIT_KEY`, which Shardlens never keeps in the database, so it is a setting; without
  one, or with one that is not 32 bytes, nobody is named. The console says its own dashboard opens only on the bot's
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
  (`dashboard_change`, written beside the audit record in `api/audit.ts`), and the eight `AUTOMATIC_ACTIONS`, each
  counted only once it has happened. One name per thing is what keeps its total in the collector's long rollups; a
  breakdown by property reads raw events. A track counts as played on its first open only: a retry or a volume change
  re-opens it with `resumed`, and `openSession` listens once, as a session opens. `refreshGuildCounts` keeps member
  counts current at one server every two seconds of the bot's REST budget.
- **Nothing here is wrapped in a `try`.** The SDK never throws into the bot and counts its own failures; its lines go
  to the logger tagged `[SHARDLENS]`.
- **Shutdown flushes it before the archive closes and the client goes**, and Delete my data calls
  `client.shardlens?.forgetUser`, which asks the collector to delete what it holds under the person's hashes and, in
  audit mode, under their user id.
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
  no failure. A `ShardlensClientError` becomes `AnalyticsUnavailable` with `off` (`invalid_options`: a key or an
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

### Whoever adds the bot gets one message, and nothing about it can fail the join

`guildCreate` runs `greetInviter` beside the log post, and neither waits on the other. Four things about it are
load-bearing:

- **The adder is read, never guessed, whichever way they added it.** An invite link, the Add App button on the bot's
  profile and the App Directory all write the same `BotAdd` audit entry, so `findInviter` reads that first, asking once
  more after `AUDIT_RETRY_MS` because Discord writes it a moment after the join arrives; `pickBotAdd` takes only the
  newest entry for this bot that is under ten minutes old, since a bot added before has older ones. Without View Audit
  Log it reads the bot's own integration, whose `user` is the adder, and without Manage Server either it writes to the
  owner. The entry can carry a partial user, so the person written to is fetched whole.
- **Closed direct messages are the person's choice.** `CannotSendMessagesToThisUser` is a `debug` line and anything
  else a `warn` saying the bot joined normally; nothing is thrown into the event.
- **Bots, blacklisted accounts and a host who set `greetInviter: false` get nothing.** Nothing about the greeting is
  stored, and the privacy notice says so (`legal.messagesP6`).
- **The message is built by `inviterGreeting`, a pure function**: `/help` and the server's prefix, the dashboard's
  setup checklist when the dashboard is on and every feature's setup command when it is not, `/prefix`, and the
  project's links from `projectLinkButtons`.

### Global by design

The blacklist, the user profile, reminders, the notifications' read state and analytics opt-outs are intentionally not
guild-scoped. See
[§12](#12-multi-guild-rules).

---

## 22. Anti-patterns that must not come back

These are the classes of defect found in the original JavaScript bot — a 100-finding audit, kept in `git log` —
and the conventions above exist to prevent them:

1. Reading `process.env` before the env file loads, and trusting `dotenv` to override an already-loaded value
   (it does not). One validated `loadEnv()` first, always.
2. Un-awaited async registration, so login races the command deploy.
3. Handlers registered twice because a directory scan re-invokes a module that was already called directly.
4. A circular import back into the entry point, resolving to `{}` and being used as a client.
5. Properties bolted onto the client at runtime — 20 of them in the original. Declare fields on `TestifyClient`.
6. Global single-slot state for per-interaction data (`client.helpData`).
7. A handler whose parameters are in the wrong order, so its first guard always returns and the feature is
   silently dead. Two features in the original never ran once.
8. `catch` blocks calling `interaction.reply()` with no `replied`/`deferred` guard.
9. Raw errors interpolated into user-visible embeds.
10. Swallowing an error into a `.catch()` that only logs, then continuing on a possibly-undefined value.
11. Read-modify-`save()` on balances with no atomic operation — money can be duplicated.
12. Two models sharing one collection with different shapes.
13. Directory scans resolved against the CWD (`readdirSync("./src/…")`), which breaks `dist/` and any start from
    another directory. Use `core/paths.ts`.
14. `console.*` as the log path, and a logger that drops the error object it was handed.
15. Undeclared dependencies resolving through transitive hoisting.
16. An alias map duplicated across several files, and a category enum whose values drift from the folder names.
17. A commit convention with nothing enforcing it.
18. A README describing features and scripts that do not exist. Regenerate `docs/commands.md`.
19. **A user-facing flow that requires typing an ID.** `/shop buy <id>` made people read an ID out of one message
    and retype it. If the bot knows the catalogue, the user should be picking from it. `/use <item>` and
    `/pet buy <species>` were both deleted for this — the inventory panel and the shop already put a button
    beside each thing, and `/use`'s autocomplete was a hardcoded list of three items that did not even match the
    real catalogue.
20. **A control that acts on data it is not showing.** A Use button beside someone else's item that spends yours.
21. **Two commands that do one job.** `/leaderboard`'s top-level `run` was a verbatim copy of its `economy`
    subcommand, and the levelling board was hidden as a second subcommand of an economy command. One command,
    one implementation, and a button to swap boards.

---

## 23. Working style expected here

Behaviour that has been asked for repeatedly in this repo, recorded so it does not need asking again.

**Verify, do not assume.** Read the actual source of a dependency before theorising about it. Twice in this repo
a confident diagnosis was wrong in a way five minutes of reading `node_modules` would have caught: the yt-dlp
plugin's `update` option already defaulted to `true`, and its `getStreamURL` hardcoded a format that could not be
overridden.

**Say what you could not verify.** If a fix cannot be tested in the current environment — no network, no live
Discord, no database — say so plainly and name which part is proven and which is inference. Do not present a
plausible fix as a confirmed one.

**Own mistakes plainly and move on.** State the correction in a sentence, fix it, continue. No ceremony, no
re-litigating.

**Do the whole task.** If part of it is blocked, finish everything else and say explicitly what was left and why.
Scaling the work down is the user's call.

**Prefer the fix with no setup cost.** This is an open-source bot that has to work on macOS, Windows and Linux
with minimal installs. "Install this system-wide" is a last resort, and if it is genuinely needed, it should
degrade automatically rather than fail.

**Read the log the user pasted, all of it.** The line that mattered in a 900-line FFmpeg dump was the last one.

**Regenerate, do not hand-edit.** `docs/commands.md` comes from `npm run docs:commands`, the English command
strings in `assets/locales/commands/en.json` from `npm run i18n:commands`, and the card images in
`docs/images/bot/` from `npm run docs:images`, which draws them with invented members so no real account appears.

---

## 24. The dashboard

A web dashboard for controlling the bot. This section holds the reasoning and the security model;
[`docs/dashboard/guide.md`](docs/dashboard/guide.md) is the practical detail — the layout, the six edits a screen
takes, the components, the traps and the per-screen checklist; **this section wins where the two overlap.**

**It is off by default.** `DASHBOARD_ENABLED` is the switch, and while it is false a bot-only install needs none
of the other dashboard variables. Enabling it without `DISCORD_CLIENT_SECRET`, `DASHBOARD_BASE_URL` and
`DASHBOARD_SESSION_SECRET` fails at startup naming all three at once. The website it sits inside is the opposite, on
by default, and has [its own part of this section](#the-website-is-on-by-default-and-the-dashboard-is-a-part-of-it).

### Three workspaces, one repository

```
src/api/       Hono routes, inside the bot process so they can read the live client cache
shared/        @testify/shared — types and zod schemas the API and the SPA both import
dashboard/     Vite + React + Tailwind SPA
```

Inside `dashboard/src`, the same rule as the bot: technical role first, then domain.

```
app/            AppShell, RequireAuth, ErrorState, and layout/ for the sidebar
components/
  brand/        BotMark and BotBanner — the bot's own picture and banner, FlagIcon
  primitives/   Button, Card, Badge, Skeleton, StatTile, EmptyState, PageHeader, GuildIcon, TabBar,
                SegmentedControl, DataList/Figure, Tooltip
  form/         ChannelPicker, RoleChecklist, CheckList, Toggle, SavingIndicator, Warning, Refusal, ConfirmField,
                FIELD/LABEL
  ui/           reserved for shadcn's CLI — excluded from coverage, so keep your own out of it
config/         navigation and feature registries — see "Adding to the dashboard" below
features/<name>/  the page, its components/, its use<Name>.ts, its <name>.utils.ts and .types.ts
hooks/          usePageTitle, usePrefersReducedMotion, useDocumentVisible, useDebounced, useDocumentMutation,
                useOptimisticMutation, useDraft
lib/            api, cn, datetime and intl, colour and customAccent, paging, queries, redirect, tint, and tokens
                for reading a colour in JavaScript
```

A page holds routing, loading and error branches and nothing else. Anything with a rule in it — which tab a URL
means, what a page count is, which channels can be posted in — belongs in a `.utils.ts` beside it where it can
be tested without rendering. `features/levelling/` is the worked example: a 416-line file became a 45-line page,
four tabs, three shared components and two testable modules.

**Every screen below is built.** A new one follows the six edits in [Adding to the dashboard](#adding-to-the-dashboard).

| Route                             | Screen                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `/`                               | The landing page; signing in is its main button. Public                                     |
| `/docs`, `/docs/:slug`            | The docs, read out of the repository's Markdown at build time. Public                       |
| `/source-code/*`                  | The repository at the running release, its numbers and traffic. Public                      |
| `/sign-in`                        | One button; also the setup screen for a half-install                                        |
| `/guilds`                         | Picker, with an invite card for guilds without the bot                                      |
| `/guilds/compare`                 | Two to four servers side by side, feature by feature, each read through its own overview    |
| `/guilds/:id`                     | Stat tiles, a setup checklist, feature grid, permission warnings, changes                   |
| `/guilds/:id/channels`            | What the bot does in each channel, then what works across the whole server                  |
| `/guilds/:id/inbox`               | Unclaimed tickets, ideas waiting, missing permissions and channels a feature cannot post in |
| `/guilds/:id/week`                | What the bot will do in the next seven days, a day at a time, in the reader's time zone     |
| `/guilds/:id/roles`               | Every role and how many features give or read it, deleted roles a setting names first       |
| `…/roles/:roleId`                 | One role and everything that gives or reads it: what deleting it would stop                 |
| `/guilds/:id/channels/:channelId` | What the bot does in one channel, its posts drawn as Discord draws them and edited there    |
| `/guilds/:id/invites`             | Whose invites brought members in, the switch, and how each recent member joined             |
| `/guilds/:id/insights`            | Server facts, messages a day, busiest hours, top channels and members                       |
| `/guilds/:id/levelling`           | Four tabs, optimistic writes, hierarchy warnings                                            |
| `/guilds/:id/welcome`             | Greeting and goodbye templates, live previews, saved on blur                                |
| `/guilds/:id/birthdays`           | Where birthdays are posted and in what words, and whose come next                           |
| `/guilds/:id/audit-log`           | Grouped event checklist held as a draft until Save                                          |
| `/guilds/:id/warnings`            | The five latest warnings and a search, the steps, warning a member by name                  |
| `/guilds/:id/cases`               | Every numbered case, searched and filtered, and where new ones are posted                   |
| `/guilds/:id/bans`                | Everybody banned, searched, with Unban beside each                                          |
| `/guilds/:id/appeals`             | Where appeals are posted, the wait after a refusal, and every appeal with Accept and Refuse |
| `/guilds/:id/modmail`             | Where conversations become threads, who is pinged, and every one open now with Close        |
| `/guilds/:id/channel-tools`       | Lock a channel or set its slowmode, and every channel restricted now                        |
| `/guilds/:id/raid-protection`     | The minimum account age, the spike alert and who it pings                                   |
| `/guilds/:id/changes`             | Two weeks of changes, from the dashboard and Discord's audit log, searched                  |
| `/guilds/:id/automod`             | Discord's own filters — no database behind it                                               |
| `/guilds/:id/role-menus`          | Menus members pick roles from; nothing above you or that moderates                          |
| `/guilds/:id/ideas`               | The idea board's channel and switch, every idea, and the decision on it                     |
| `/guilds/:id/starboard`           | Where starred messages go, the stars it takes, and the author's own star                    |
| `/guilds/:id/temp-voice`          | The lobby, made here if need be, and what each new voice channel is like                    |
| `/guilds/:id/sticky`              | A list keyed by channel; `PUT` upserts                                                      |
| `/guilds/:id/auto-responders`     | Trigger words and their replies, each edited in its own row                                 |
| `/guilds/:id/scheduled-messages`  | Posts for later, timed in the reader's own time zone, soonest first                         |
| `/guilds/:id/announcements`       | A message posted as the bot, previewed, pinging nobody unless chosen                        |
| `/guilds/:id/economy`             | Pay, the starting wallet, robbing and roles for sale; the XP rate sits on Levelling         |
| `/guilds/:id/treasure`            | Random money drops; ranges validated as pairs                                               |
| `/guilds/:id/music`               | The music kill switch and the DJ roles                                                      |
| `/guilds/:id/tickets`             | Destinations, panel wording, explicit publish, and every open ticket                        |
| `/guilds/:id/bot-stats`           | The self-updating statistics message: post, move, remove                                    |
| `/guilds/:id/member-count`        | People, bots and recent joins, counted at most once a minute                                |
| `/guilds/:id/lottery`             | Pot, schedule, freeze, and a confirmed end                                                  |
| `/guilds/:id/casino`              | Open or close it, switch single games off, and the bet limits                               |
| `/guilds/:id/giveaways`           | Start, end early, reroll and delete — each keyed to its own row                             |
| `/guilds/:id/members`             | Everybody, searched and filtered, acted on one at a time or 25 at once; the boards a tab    |
| `…/members/:userId`               | One member: standing, roles, nickname, warnings, timeout, softban, kick, ban                |
| `/guilds/:id/settings`            | Prefix, nickname, link filtering, roles on join, verification, counting                     |
| `/guilds/:id/backup`              | Download the settings, or bring a backup or another server's in, matched by name            |
| `/guilds/:id/access`              | Who else may use the dashboard and which screens; one person's page shows what they did     |
| `/guilds/:id/commands`            | Per-command switches for this server                                                        |
| `/commands`                       | Every command, searchable, with the coverage tile                                           |
| `/status`                         | Online or not, uptime, speed and outside services, 30 days back. Public                     |
| `/notifications`                  | What the bot's owners want everybody to know; opening it reads them                         |
| `/account`                        | The reader's own: profile, changes, reminders, sign-ins and Delete my data                  |
| `/appeals`                        | Appeal a ban: every server that banned the reader and takes appeals, and past appeals       |
| `/help`                           | Getting started, and the support assistant that answers from help articles                  |
| `/terms`, `/privacy`              | Public — outside the sign-in gate, deliberately                                             |
| `/appearance`                     | Theme, an accent or a colour of your own, motion and language; public, in any frame         |
| `/owner`                          | Nine tabs: fleet, usage, commands, logs, run, blacklist, notifications, runtime, control    |

| Command                      | What it does                                                     |
| ---------------------------- | ---------------------------------------------------------------- |
| `npm run dev:all`            | Bot and Vite together. The page is on :5174, the API on :3000    |
| `npm run dashboard:dev`      | Just Vite                                                        |
| `npm run dashboard:fixtures` | Vite on fixture data, signed in as an owner — see the guide's §3 |
| `npm run build`              | shared → bot → dashboard, in that order                          |
| `npm run build:shared`       | Only needed by hand after editing `shared/src`                   |
| `npm run test:coverage`      | Both projects, each against its own thresholds                   |

In development Vite proxies `/api` to the bot, so the browser only ever talks to one origin and session cookies
work with no CORS configuration at all. In production the API serves `dashboard/dist` from the same port.

**`dev:all` starts Vite only once the API answers.** `startApi` runs after `client.login()`, so for the twenty-odd
seconds the bot spends connecting there is nothing on the port — and the proxy answers every poll in that window
with a stack trace that reads like a broken install. `scripts/waitForApi.ts` polls `/api/health` first (no
`wait-on`; it is a `fetch` in a loop, and one fewer install matters for a self-hosted bot), and refuses with a
sentence naming the cause when the website and the dashboard are both off, or the bot never comes up. `tsx watch`
restarts the bot on every save, which the ordering cannot help with, so the proxy's own error handler is replaced
with one line per outage — Vite registers its handler immediately **after** calling `configure`, so the replacement
waits a tick, and that ordering was read out of `vite/dist/node/chunks/node.js` rather than guessed.

**The dev bot runs `@testify/shared` from its source.** `npm run dev` and `BOT_WATCH` pass `--conditions=development`,
which the `exports` in `shared/package.json` answer with `src/index.ts`, so a change there restarts the bot like any
other and nothing has to be built first. Building it first was the old answer, and both halves of it went wrong: on
macOS the watcher saw that write and restarted the bot a second in, and a branch switched under a running `dev:all`
left it on a build without an export the new code read. **A synced
folder is named, not left to look like a bug:** iCloud Drive, Dropbox and Google Drive touch files as they sync, which
restarts the bot over and over, and macOS cancels a read of a file still downloading, which crashes it with
`ECANCELED`. `dev:all` recognises that line (`syncedFolderRead`) and says once to move the project or name its folder
`.nosync`; the README's troubleshooting table says the same for `npm run dev`.

### `@testify/shared` is a real package, not an alias

**It is deliberately absent from `tsconfig.json`'s `paths`, and adding it there would break the build in a way
nothing catches.** `tsc-alias` rewrites every alias in that map to a relative path inside `dist/`, and nothing
outside `src/` is emitted there — with the alias present it resolved `@testify/shared` to `dist/index.js`, which
is the bot's own entry point. That is anti-pattern 4 in [§22](#22-anti-patterns-that-must-not-come-back), it
type-checks, and the only symptom is an empty object at runtime.

So the workspace resolves like any other package, and each consumer reads what suits it:

| Consumer          | Reads                                    | Needs a build? |
| ----------------- | ---------------------------------------- | -------------- |
| `tsc`             | the `types` export, `src/index.ts`       | No             |
| Jest              | an explicit source mapper                | No             |
| Vite              | an alias to source                       | No             |
| The dev bot       | the `development` export, `src/index.ts` | No             |
| The bot's `dist/` | the `require` export, `dist/index.js`    | **Yes**        |

`prepare` builds it after any install, so a fresh clone works. Editing `shared/src` and then running the built
bot is the one case that needs `npm run build:shared` by hand.

> [!WARNING]
> **Anything that runs without the `development` condition reads `shared/dist`, and it is gitignored.** That is the
> built bot and any other `tsx` run — `npm run setup`, the docs generators. Pull a commit that adds an export to
> `shared/src`, run one of those without reinstalling, and that export is `undefined` at runtime: a schema read from
> it dies on `Cannot read properties of undefined (reading 'safeParse')`, naming nothing that points at the cause.
> The dev bot once did exactly that, mid-session, after a branch switch.

`shared/` stays dependency-light: zod and nothing else. No discord.js, no React.

### The security layer

Built before the first screen, deliberately: retrofitting a guard into fifteen routes is much harder than
writing it once. Every piece has a test proven able to fail.

| Where                     | What it does                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| `middleware/security.ts`  | CSP, `frame-ancestors 'none'`, `nosniff`, `no-referrer`, `no-store`, HSTS                  |
| `middleware/csrf.ts`      | Double-submit on every mutating verb, compared with `timingSafeEqual`                      |
| `middleware/host.ts`      | A public name other than `DASHBOARD_BASE_URL`'s is refused, so DNS rebinding reads nothing |
| `middleware/rateLimit.ts` | Fixed window per session, falling back to address. Bounded, so it cannot leak              |
| `middleware/reach.ts`     | The command's own permission, and every channel and role kept within reach                 |
| `middleware/blacklist.ts` | A blacklisted session reaches only who it is, signing out and Delete my data               |
| `validate.ts`             | `parseParams` / `parseQuery` / `parseBody`, all zod, all 400 with field issues             |
| `cookies.ts`              | The only place a cookie is set, so none can be written without its flags                   |
| `errors.ts`               | `ApiProblem` — a status and a stable `code`, never a stack                                 |
| `lib/secretBox.util.ts`   | AES-256-GCM over the OAuth tokens, keyed by HKDF from the session secret                   |

Rules that are easy to break and silent when broken:

- **Nothing reads `c.req.param()` or a raw body.** Everything goes through `validate.ts`, so an unvalidated
  snowflake can never reach a Mongo filter and a page number can never become a negative skip.
- **`script-src` has no `'unsafe-inline'` and no `'unsafe-eval'`.** That single directive is what makes an
  injected `<script>` or `onerror=` inert. A lint rule bans `dangerouslySetInnerHTML`, `innerHTML`, `eval()`
  and `new Function()` so the CSP is the last line rather than the only one.
- **`returnTo` rejects `//evil.example`.** A protocol-relative URL is an absolute one to a browser, so a check
  that only looks for a leading `/` is an open redirect. Backslashes go too — browsers normalise them. The
  **path and the query are checked separately**, because `RequireAuth` carries `pathname + search` through the
  sign-in and a single pattern that refused `?` made signing in impossible from every tabbed page. A `//` inside
  a query _value_ is data — the browser still resolves the path to this origin — and the one place a value
  becomes a redirect target is `returnTo` itself, which is parsed by the same schema on the way through. The query
  allows `*`, which `URLSearchParams` never encodes, and the sign-in page checks the address with the same schema
  and falls back to `/guilds`, because a character typed raw into the address bar ended the sign-in on a 400.
- **`Secure` on cookies is conditional on `NODE_ENV`.** Setting it unconditionally breaks every
  `http://localhost` install, which is the most common self-hosting trip-up there is. Outside development each
  cookie's name also starts `__Host-` (`cookieName`), which a browser takes only from this host, with no Domain, so a
  site on a subdomain cannot plant a session or a CSRF token. The server reads only the name its environment sets, and
  the page echoes the prefixed CSRF cookie before a plain one.
- **A request is answered only under a name the bot can vouch for** (`servesHost`): `DASHBOARD_BASE_URL`'s, an
  address, a one-word name such as a Docker service, or a private suffix like `.local`. A site that points its own
  domain at the bot's address reaches it through a visitor's browser under that domain, which is DNS rebinding, so
  any other public name answers 421 `unknown_host`, the first few named once in the log. `/api/health` is exempt,
  because a host's own check asks by whatever name reaches the port, and with no base URL nothing is refused.
- **`DASHBOARD_BIND` defaults to `127.0.0.1` and `DASHBOARD_TRUST_PROXY` to false.** Binding everywhere puts an
  admin panel on the internet; trusting `x-forwarded-for` with no proxy in front lets anyone forge their
  rate-limit bucket.
- **Rotating `DASHBOARD_SESSION_SECRET` signs everybody out**, because the sealed tokens no longer open. That
  is the intended behaviour after a leak, and `npm run secret -- --write` is the whole procedure.
- **A session is stored as a digest of its cookie** (`storedSessionId`, SHA-256 in hex), and `findSession` takes the
  cookie and hashes it. The cookie was once the document's `_id`, so anybody holding a copy of the database could
  sign in as anybody, an owner included; every other session function takes the stored id a found session carries.

### `requireGuild` is the security boundary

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
5. **`.catch(() => null)` on the fetch.** An unknown member throws, and an unhandled throw would be a 500 that
   looks like a bug rather than a 403 that looks like a denial.
6. **Somebody without Manage Server gets in only by being given screens.** `findAccess` is read on every request, so
   access taken away is gone on the next click, and `accessOpens` in `src/api/middleware/access.ts` admits them only to
   their screens' routes and the reads every screen shares; anything else answers `not_granted`. It is an allowlist,
   so a route added later is closed to them until a screen lists it, and each listed route still asks its own
   permission.

`serveDashboard()` is registered in `startApi`, **after** every route, because it is a catch-all — anything
registered behind it silently never runs.

### Nothing on the web reaches further than Discord would

Manage Server is what opens a server's screens, or a grant from its admins one screen at a time, and neither is what
Discord asks for most of what those screens do.
The dashboard once let a Manage Server manager kick, ban, warn and hand out roles, because the bot has those rights
and was doing it for them. `src/api/middleware/reach.ts` holds the rule, and five things about it are load-bearing:

- **An action asks what its command asks.** `requirePermission` sits on the route: Kick Members for a kick, Ban
  Members for a ban or a lifted softban, Moderate Members for warnings, Manage Roles for roles on join, level
  rewards and the verified role, Manage Nicknames for the bot's nickname, and Administrator for setting a balance or
  a level, which is what `/give` asks — a level hands out its role rewards. A new write that does more than change
  the bot's own settings takes the permission its command already declares.
- **So does a read of anything Discord itself would hide.** `/case list` and `/warn list` ask Moderate Members, so
  `GET /cases` and `GET /warnings` do; a member's page leaves out their warnings without it and their softban
  without Ban Members (`holdsPermission`), and the dashboard's own records of warnings, timeouts, kicks and bans
  (`AuditAudience`) are left out of the overview, `/audit` and `/changes` the same way. Discord shows its audit log
  only to View Audit Log, so `/changes` asks the reader's, not just the bot's, and says which one was missing
  (`discordWithheld`, `moderationWithheld`).
- **A channel its person cannot see is named nowhere.** `/channels` keeps such a channel's id with `name: null`, so
  a setting pointing there reads as "a channel you can't see" rather than as deleted, and no picker offers it
  (`seenChannels`, `channelLabel`). Channel tools leave it out and answer an id for it exactly as a missing one, and
  insights leave it off the top channels. `readerSees` is the one rule: discord.js does not drop a member's other
  permissions in a channel they cannot view, as Discord does, so Manage Channels there is asked beside View Channel.
- **Every channel and role a write names is checked, whatever the route.** `requireReach` runs on every write under
  `/guilds/:guildId/*` and walks the body for snowflakes under a key naming a channel, category or role: each must
  be in this server, and a channel must be one its person can see — and post in, when the key is singular and the
  bot will post there. Without it a manager could aim this server's welcome text at another server's channel by
  id. Keying on names means a new field is covered with no edit, which is the point; a field whose name does not
  say channel or role is not. It walks no deeper than `MAX_DEPTH`: a body nested ten thousand deep overflowed the
  stack, and a deeper one is now a 400.
- **A role the bot hands out sits below its person's own highest role** (`requireGrantable`), as Discord's own
  Manage Roles rule does, unless they own the server — and never above the bot, never managed, never `@everyone`,
  even for the bot's owner. Boost roles, ignore lists and DJ roles are never handed out, so they only need to exist.

- **The page says so before the server has to.** The overview carries `yourPermissions`, which of
  `READER_PERMISSIONS` its reader holds, from the same `holdsPermission` the routes ask, so the two cannot disagree.
  A screen asks `useLacks` and draws `NeedsPermission` — "You need the Ban Members permission in this server to use
  this." — where the control would be, and a read that asks a permission waits on `useHolds`, so nothing is sent only
  to be refused. The member directory names each action it leaves out and the permission it needs
  (`withheldActions`), and the server picker says which servers are listed and why. The routes are still the boundary;
  this is the page telling the reader first.

A refusal names what was missing and comes before anything is read. `tests/api/reach.test.ts` covers each rule and
`tests/api/accessWalk.test.ts` builds the real app and asks every route as somebody signed out, somebody in the
server who can neither manage nor moderate it and somebody not in it; a route added without its gate fails the build.
Somebody given two screens must reach exactly the routes in `GRANTED`, so widening what a screen opens is a line in
that list. It also asks
every server route as a manager holding Manage Server and nothing else, and the routes that refuse them must be
exactly `ASKS_MORE`, so gaining or losing a gate is a line in that list. Every write is sent a body nested ten
thousand deep and one aimed at `Object.prototype`, and none may crash or pollute anything. The gate list and the
deep body were proved to go red; nothing merges a body into an object today, so the pollution check has nothing to
break yet.

**What is deliberately not narrowed.** A manager sees every sticky, scheduled message, giveaway, idea and open ticket
the bot keeps in the server, including ones in channels they cannot see, because `/sticky-message`, `/schedule`,
`/giveaway` and `/ticket` show them to Manage Server too, and Manage Server can point the bot anywhere already.
Narrowing those is a change to the commands as well, not to the dashboard alone.

**The page asks too, and never trusts the guild list it was given.** `RequireGuild` wraps every
`/guilds/:guildId/*` screen and draws nothing until the overview answers; signed out, not a member or without
Manage Server sends the reader to `/guilds` with a notice, and any refusal later re-asks, so losing the role
mid-session ejects. A refusal about one action — `missing_permission` — re-asks and finds access intact, so a
manager without Kick Members stays where they are. `useRecheckOnRefusal` is the one mechanism both gates share.

### Anybody else is given screens, one at a time, by the server's admins

Manage Server, Administrator, the server's owner and the bot's owners see every screen. The owner, the admins and the
bot's owners give anybody else some of them by user ID on **Dashboard access** (`/guilds/:id/access`), where they also
change them, take them away and see what each person did. Seven things about it are load-bearing:

- **A grant stands in for Manage Server on its screens and nothing more.** The routes each screen calls are
  `AREA_ROUTES` in `src/api/middleware/access.ts`, plus `SHARED` (the overview, the channel and role lists, and Send me
  a test, which checks the kind of post against the screens), and every one of them still asks its own permission, so
  a grantee given Bans still needs Ban Members to ban. `under` refuses a `.` or `..` segment even though the URL
  parser would have resolved one. Inbox, This week, Backup and the access screen itself are never given.
- **Only Administrator hands screens out.** Every `/access` route asks it, which the owner holds in discord.js and
  `holdsPermission` grants the bot's owners; Manage Server sees every screen but cannot widen anybody's reach, and
  `ASKS_MORE` lists all five routes. Nobody who already sees everything, no bot and nobody outside the server can be
  given access, and a server holds at most `ACCESS_LIMITS.maxPeople` (50). The panel's pages draw `NeedsPermission`
  for anybody else and ask the API nothing (`mayGrant`), which `accessGate.test.tsx` pins.
- **`ACCESS_AREAS` in `@testify/shared` names a screen by its path**, and the dashboard's `mayOpen` in
  `config/navigation.ts` reads the same names off the sidebar, so the sidebar, quick search, the switcher and
  `RequireGuild` agree with the API. `access.utils.test.ts` fails if the picker and the list drift, which is what
  caught Commands living in the sidebar's top group. A screen that is not theirs draws `NotGranted` and asks the API
  nothing.
- **A part that needs another screen says so, and the server leaves it out too.** A member's warnings and the
  directory's Warn need Warnings; a channel's welcome, goodbye and birthday posts are edited there only with those
  screens; `NotGiven` names the screen, as `NeedsPermission` names a permission. A page hiding a part is a courtesy, so
  the routes ask `opensArea` as well: a member's warnings, the directory's warning counts and its warned filter are
  withheld from a grantee without Warnings, whatever Discord lets them see.
- **A stored grant is data, never trusted.** `requireGuild` drops any screen `isAccessArea` does not know before it
  judges a request, `accessOpens` reads `AREA_ROUTES` by own property only, so a hand-edited `constructor` or
  `__proto__` opens nothing and crashes nothing, and `changeAccess` runs the schema's validators, which an update
  otherwise skips. `tests/api/accessPentest.test.ts` attacks all of it as raw HTTP to the real server: every caller on
  every panel route, 27 spellings of its address under four methods, rewrite and override headers, hostile bodies and
  path ids, another server's admin, CSRF, a grant changed mid-session and a stored screen nobody knows. The router and
  the gate read the same decoded `context.req.path`, which is what keeps a spelling from judging as one route and
  running as another. Each of its twelve defences was removed in turn to watch it fail.
- **The record is `dashboardaccess`**, one per person per server: the screens, who gave them and when, and when the
  person last opened the overview, at most once every ten minutes (`markAccessSeen`). Leaving the server deletes it
  (`guildMemberRemove`), so does `purgeGuild`, and Delete my data deletes theirs and takes their name off the ones they
  gave. The privacy notice says so (`legal.storedL19`, `legal.retentionL21`).
- **What a grantee did is the audit record everybody's changes go into**, read per person with `auditsBy` and
  counted with `changesBy`; the panel's own changes are `access.grant`, `access.update` and `access.revoke`.

### The moderation screens ask what Discord would

Bans, channel tools, announcements, open tickets and the member page's timeout, roles and nickname each call the
function their command calls, so a case is numbered and a refusal is worded the same from both. Five things about
them are load-bearing:

- **Bans are read live and never stored.** `readBans` asks Discord for at most `BAN_LIMITS.maxRead` (1,000, its own
  ceiling for one read) and says when the list was cut short. Reading them asks Ban Members, because Discord shows a
  server's bans only to somebody who could lift them. A softban is lifted through `revokeSoftban`, never as a plain
  unban, or its record stays active and the job unbans them again later.
- **Roles are judged role by role, not by who outranks whom.** `grantableRoles` lists only what the reader could hand
  out in Discord, and `PUT /members/:userId/roles` replaces the whole set within that reach, so a role above the
  reader can never be taken away by being left off the list. The card stays when the member outranks the reader,
  because Discord allows that too; the timeout and the nickname do not, since both ask the hierarchy.
- **discord.js does not update its cache for a member edit or a permission overwrite.** `GuildMemberManager.edit`
  patches a clone and `PermissionOverwriteManager.upsert` returns before Discord's channel update arrives, while a
  channel edit is patched through `ChannelUpdate` as it returns — read out of their source, not assumed. So the
  member routes re-read with `force` after a timeout or a rename, `setMemberRoles` returns the member `roles.add`
  hands back, and the channel tools answer a lock with the state that was asked for.
- **An announcement pings only what was chosen, and nobody by default.** `announcementMessage` lets only `@everyone`
  or `@here` through `allowedMentions`, and `mentionProblem` asks Mention Everyone of the person and of the bot in
  that channel. `/announce` once let anybody with Manage Server ping everybody, which Discord itself would not have
  let them do; it goes through the same rule now.
- **Closing a ticket asks for the staff role**, as its Close button does for somebody else's ticket, so Manage Server
  can see the queue but not close it. The closer is the person signed in, fetched from Discord, because the
  transcript names them.

`/clear` is left out on purpose: deleting a hundred messages from a browser tab is a worse tool than doing it in the
channel, where they can be seen.

### The member directory reads Discord a page at a time, and acts on one member at a time

`…/members` opens on everybody in the server, with the money and levels boards a tab beside it; a `?board=` link
still opens the boards (`tabFrom`). `readDirectory` in `src/lib/moderation/memberDirectory.util.ts` is the read and
`actOnEach` in `memberBulk.util.ts` the write, and nothing new is stored. Five things about it are load-bearing:

- **Never one big list, and paged like every cursor list.** The page turns through the numbered `Pager` over a
  `CursorTrail`, as Who ran what does, and a filter change starts again at page one.
  `guild.members.list` is read a thousand at a time from a cursor, a search is
  `guild.members.search` (prefix only, at most a thousand, and the page says when it hit that), and a role filter
  reads the members themselves rather than `role.members`, which knows only the cached ones. A filter that matches
  little stops after `DIRECTORY_LIMITS.maxScan` members and hands back a cursor, so no page can stall on a server
  of 100,000. The warned filter reads the warned ids from the database and fetches only those, and asks Moderate
  Members, as `/warn list` does; so do the counts on each row.
- **A row offers what Discord would.** `moderationBlock` is `moderationProblem` as a code, so the page words why a
  member cannot be acted on, and roles are only those `grantableRoles` allows. The reader, the server's owner and
  the bot are never acted on by a bulk request, even for roles, where Discord asks no role order of the member.
- **A bulk request is at most `DIRECTORY_LIMITS.maxBatch` (25) members, acted on in turn.** Each is answered for
  (`BulkOutcome`): done, or skipped with a `BulkSkip` code, because a kick that has happened cannot be rolled back,
  so the request is never all or nothing. One Discord refusal is logged at `debug` and the rest carry on.
- **Confirmation scales with reach** (`bulkConfirmed`, checked on both sides): one member by their username or ID,
  as on their own page; a kick or ban of several by typing how many. Each kick, ban and timeout still records its
  own numbered case, and one audit record (`member.kick.bulk` and the rest) lists everybody touched.
- **The bulk routes are `/members/bulk/*`, mounted before `/:userId`**, each asking its command's permission, and
  `ASKS_MORE` in `accessWalk.test.ts` names all four. A single warning from a row goes through `POST /warnings`;
  there is no bulk warning, because a warning's step can kick or ban and would skip the typed count.

### Rules that carry over

- **The dashboard owns no logic.** It is a third surface onto the same domain — repositories and
  `*Actions.util.ts` — exactly as commands and buttons are. A validation rule that exists only in a route
  handler is how the two surfaces start disagreeing. `GET /levelling` is literally
  `normaliseSettings(await getLevelSettings())`, so the web inherits the migration off the old `roleId` shape
  rather than reimplementing it.
- **Limits live in `@testify/shared`, not in `src/lib/`.** `LEVEL_LIMITS` moved there and `levelling.util.ts`
  re-exports it, because the browser form and the API have to validate against the same numbers — the web
  accepting a sixth boost role the Discord panel cannot render is exactly the drift this prevents.
- **A list is replaced whole, not patched.** `PUT /boosts` takes the entire array, because the control is a
  multi-select whose value _is_ the list: one request, and no add-then-remove race between two open tabs.
- **A whole-document answer is only trusted while it is the only write in flight.** The settings sections and the
  command toggles each answer with the entire list, and the order those answers arrive in says nothing about the
  order the server applied them — a slow one carries a snapshot taken before a later click and would put that
  click's control back where it was. Every mutation that writes a shared cache key therefore goes through
  `useDocumentMutation`, which declares the key as its `mutationKey` and guards `setQueryData` with
  `client.isMutating({ mutationKey }) === 1`, ending the burst in an `invalidateQueries` so a read decides. A
  mutation is counted as pending across `onMutate`, `onSuccess` and `onSettled` — verified in
  `@tanstack/query-core`'s `mutation.ts`, not assumed. `useDocumentMutation.test.tsx` pins both guards, and each
  was proved to go red without it. A write that shows its change before the answer lands is `useOptimisticMutation`,
  which keys itself the same way: a write started while another was on its way never puts its snapshot back, because
  that snapshot is the other write's optimistic value, and a refusal at the end of a burst is settled by a read.
- **A field saved when it is left is left only when focus goes outside it and its own buttons.** `savesOnLeave` goes
  on the element holding the field, its placeholder tokens and its Save and Discard, and holds a press on one of
  those from blurring the field first, which Safari does without focusing the button. Pressing Save once was two
  writes, and Discard saved what it then threw away; a button busy with that save swallowed the press. A button in
  another row takes `holdsFocus` and sends the unsaved value with its own write, as the verification panel's Post
  does. A `MessageEditor` whose `onSave` returns the write puts what was
  typed back when it is refused, since the rollback puts the stored text back in the field.
- **A changed filter shows a skeleton where its results go, never the last filter's results.** A list's query keeps
  its previous answer (`keepPreviousData`) so the filters' own options and the pager stay where they are, and the
  results read `currentData` from `lib/queries.ts`, which is undefined until the answer for the filters as they now
  stand arrives. Showing the kept answer instead looked as if the filter had done nothing until the new list
  replaced it. `MembersDirectory.test.tsx` holds an answer back and fails on the last filter's rows.
- **A refused write is drawn by `Refusal`**, which shows the server's own wording when it gave one and the fallback
  otherwise; `refusalText` is the same rule for a place that needs the string. It goes beside the row whose action
  caused it, matched on `mutation.variables`, never at the foot of the page or beside every row.
- **A draft that edits a saved value is `useDraft(saved)`**, never `useState` copied from the answer in a
  `useEffect`, which overwrote what was being typed whenever another setting on the page saved and the page refetched.
- **A control that is typed into does not write the URL per keystroke.** `?q=` is written with `replace: true`,
  or Back walks the user back through every character, and the request behind it is debounced (`useDebounced`) so
  a five-character search is one query rather than five. Confirmed in a real browser, not in jsdom.
- **Every mutation writes an audit record, after the change succeeds.** If the audit write itself fails it is
  logged and the request still succeeds — the change did happen, and failing over the bookkeeping is worse.
- **The API starts after `client.login()`** and closes in `src/core/shutdown.ts`. Both matter: before login the
  cache is empty, and a listener left open holds the port against a restart.
- **Every route runs behind an error boundary**, so a throw becomes a 500 with a code rather than a request that
  never answers. A busy port retries before it gives up, and giving up costs the dashboard rather than the bot.
- **Discord failing is not the bot failing.** `/me` asks Discord for the person's guild list, an endpoint Discord
  limits tightly, so right after start-up and a fresh sign-in it can answer 429. `authed` in `src/api/discord.ts`
  waits out a `Retry-After` of up to `MAX_RETRY_WAIT_MS` once; `GuildListCache` reuses a list for 30 seconds and
  stands in with one up to 15 minutes old while Discord refuses; and whatever still fails is an `UpstreamProblem`,
  logged as one `warn` line naming Discord's status rather than as an `[API_ERROR]` with a stack.
- **No `GET` may mutate anything.** CSRF protection exempts them.
- **`/eval` is never exposed.** It turns a stolen session cookie into a remote shell.
- **`DISCORD_CLIENT_SECRET` never reaches a browser.** The API holds it and nothing else does.
- **Every free-text field goes through `plainText` / `plainLine` in `@testify/shared`.** Not an HTML sanitiser —
  nothing renders these as HTML, and stripping tags would break the `<@123>` and `<#456>` Discord itself needs.
  What it strips is what a markup sanitiser would miss: control characters, and the bidi overrides and
  zero-width characters that make a stored string read as something other than what was typed. The length bound
  runs **after** the strip, so a value padded to the minimum with zero-width spaces is refused rather than
  stored short.

### The dashboard's Jest config earns its comments

Three things there are load-bearing and non-obvious, all commented in place:
`jest-fixed-jsdom` (plain jsdom deletes the `fetch`/`Request`/stream globals MSW needs), a
`transformIgnorePatterns` allowlist (MSW 3 and react-router 8 ship only ESM, as do several of their dependencies —
and swc's optimizer replaces react-router's `import.meta.hot` with `undefined`, which CommonJS could not parse), and a
`moduleNameMapper` pinning React to the workspace copy (`discord-html-transcripts` drags React 18 into the root
`node_modules`, and elements built by 19 rendered by 18 fail with "Objects are not valid as a React child").

**jsdom loads no stylesheet, so `src/test/setup.ts` gives it the display rules an accessible name depends on.** A
name is joined from its parts with a space only where a part is not `display: inline`. jsdom 26 called every element
a block, so every name had its spaces; jsdom 27 and later call a `<span>` inline, as a browser does without CSS, and
`Failed AB12CD` read as `FailedAB12CD`. In the real page those parts are flex items or `block`, and Chromium with the
built CSS reads all four names that failed with their spaces, so the setup makes the children of `flex`, `inline-flex`,
`grid` and `inline-grid` and anything `block` block-level, as the browser does. A name built from plain inline spans
still runs together, which is what a browser would read too. jsdom itself is held at 29 by an override, because
`jest-environment-jsdom` still asks for 26 (see `docs/security.md`).

### Adding to the dashboard

Three registries exist so the common changes are data rather than edits to a screen. Reach for these first — a
new `if` in the shell is nearly always the wrong answer.

| To add…              | Edit                                    | And nothing else changes                                |
| -------------------- | --------------------------------------- | ------------------------------------------------------- |
| a sidebar section    | `config/navigation.ts`                  | icon rail, tooltips, active marker, mobile drawer       |
| a bot feature's look | `config/features.ts`                    | the overview grid, and anywhere else a feature is shown |
| a levelling tab      | `features/levelling/levelling.types.ts` | the tab bar, its icon, and `?tab=` in the URL           |

`featureLook` falls back to a neutral icon for a key it has never seen, so the API can ship a feature before the
dashboard knows about it and the grid renders a row rather than a hole. There is a test pinning that.

**A whole settings screen is six edits, in this order.** Audit logging is the most recent worked example — copy
it rather than starting from a page.

1. `shared/src/<name>.ts` — the limits, the response shape and the zod schema, exported from `shared/src/index.ts`.
   Anything the bot already knows (an event list, a label map, a shorthand like audit logging's `all`) **moves**
   here and is re-exported from `src/lib/`, rather than being copied.
2. `src/api/routes/<name>.ts` — read and write through the repository, `auditChange` after the write succeeds.
3. `src/api/routes/guilds.ts` — one `guilds.route("/:guildId/<name>", …)` line, so it inherits `requireGuild`.
4. `dashboard/src/features/<name>/` — `use<Name>.ts`, `<name>.utils.ts` for the rules, then the page.
5. `dashboard/src/routes.tsx` and `config/navigation.ts` — one lazy import and one nav entry.
6. `src/lib/settings/featureStatus.util.ts`, `config/features.ts` and `features/commands/commands.utils.ts` — one
   entry in `FEATURE_SOURCES` says what the overview shows for it, the tile links to it, and the command it
   replaces stops counting as Discord-only. If a host can switch the feature off, its route and screen go under it in
   `shared/src/botFeatures.ts` too.

Step 3 is the one that fails silently: an unmounted sub-app falls through to the SPA catch-all and lands the
browser back on the guild picker. A request cannot tell that apart from a refusal, because `requireGuild`
answers first — so `tests/api/server.test.ts` reads Hono's route table instead.

**Two write shapes, the same split as the Discord panels ([§4](#the-panel-renderers-in-srclib)).** Levelling and
welcome write on every control and re-read before each one, because each control is an independent decision.
Audit logging holds a whole draft and writes once, because a channel and a set of events are one decision and
half of it applied is not a state anyone wants. Pick by that test, not by which is less code.

**Native controls are restyled once, in `index.css`'s base layer, never per call site.** The scrollbars
(`scrollbar-width` for Firefox _and_ `::-webkit-scrollbar` for WebKit — both, or a dark page gets a bright strip
down the side of every list), the checkbox and radio metrics, and the select's chevron all live there. Two
consequences worth knowing: a Tailwind utility beats a base-layer rule, so the room for the chevron is the
`SELECT` class rather than the base `padding-right`; and `scrollbar-none` is a utility for a scroller whose bar
would draw over the thing it scrolls — the tab underline is the case it exists for.

**The design skills in `.claude/skills` lead the visual direction.** They are vendored rather than installed so
they load in every session, including the remote ones. `docs/dashboard/guide.md` §19 records the palette, type
scale and spacing as they stand today, and is a baseline to rewrite against rather than a contract to defend —
where a skill disagrees with it, the skill wins and §19 is updated. What does **not** move: tokens stay the
single source, the accessibility floor only rises, and the CSP is untouchable.

**No component writes a colour, a radius or a duration.** They come from `@theme` in `index.css` — including the
`--color-hue-*` colours and the radius scale — which is what makes a fork's rebrand one file. A hex value in a
`.tsx` is a review comment.

**Nothing moves on load, and a colour names a part of the bot rather than decorating it.** A page arrives whole;
motion is kept for a change somebody caused — a dialog, a tab, a warning — and for a skeleton's sheen. Each feature
and command category wears one of the six `--color-hue-*` colours **on its icon only**, over the neutral `bg-muted`
tile, grouped as the sidebar groups the bot: green community, blue messages, stats and information, red moderation and
support, amber money, pink entertainment, violet games, grey the bot's own settings. `features.test.ts` fails if the
categories collapse into fewer hues or reach for one `contrast.test.ts` does not measure. Stat tiles colour their icon
the same way, and the owner console's usage panels each draw their bars in a hue at a fifth of its strength. A wash
behind the icon is what made a page of twenty tiles loud, and it stays gone. A figure is the page's face with
`tabular-nums`; mono is for what is typed literally. A label is sentence case, never letterspaced capitals. The guide's
§19.3, §19.4 and §19.8 hold the detail.

**The radius scale is four tokens and nothing else**: `--radius-chip` (6px) for inline chips, bars and the
segmented control's buttons, `--radius-field` (8px) for inputs, list shells and rows, `--radius-card` (10px) for
cards and panels, `--radius-tile` (16px) for the brand tile. `rounded-full` stays, because a pill is a shape
rather than a size. Seventeen call sites reached for Tailwind's own `rounded`, `rounded-sm`, `rounded-md`,
`rounded-lg` and `rounded-2xl` — 4px, 2px, 6px, 8px and 16px, so the page carried five corner sizes nobody
chose, two of them barely rounded at all. `src/test/radius.test.ts` sweeps `.ts` **and** `.tsx`, because
`fieldStyles.ts` is a class string on every input in the app and a `.tsx`-only sweep missed it.

**Nor does one write its own padding.** `Card` takes `padding="none" | "compact" | "default"`, and all three use
the same 24px inline padding so every card's content starts on the same column whatever its density — a card
that reaches for `p-4` puts its text 8px left of the rest of the page. Vertical rhythm is one `gap-6` on the
content column in `AppShell`, not a margin per section. Both are pinned by tests, and both were found by
measuring the rendered page rather than by looking at it.

A margin between siblings is nearly always the wrong tool — a flex column with a `gap` is the right one, because
it cannot leave a stray margin behind when a sibling is conditionally absent. **A grid of panels wants
`items-start`** unless the cards genuinely should match heights: without it the shorter card stretches, and the
dead space inside its border is the "massive gap" that keeps getting reported. The one legitimate margin is
inside a CSS `columns` layout, where `gap` does not apply between items at all (`EventGroup`'s `mb-5`).

**A two-column layout needs enough cards, of similar enough size, or it leaves holes.** Both mechanisms fail
the same way and neither can be reasoned around:

- **A `columns` balancer can only give a column a _prefix_ of the DOM order**, so with one card much taller than
  the rest, source order decides how big the void is. It is the right tool with five panels of roughly one size
  — the audit log's event groups balance to within 80px — and the wrong one with two.
- **A `grid` with an odd number of cards orphans the last one**, leaving half a row empty under it. Give it
  `col-span-2` when it is genuinely the odd one out, as the usage tab's screens panel is.
- **A grid item defaults to `min-width: auto`, so the widest card sets the whole track.** One guild card in the
  picker carried a `shrink-0` "No permission" badge, and its min-content pinned the page at 391px: at a 320px
  viewport every other card shrank and that one did not, so a phone got a horizontal scrollbar on the first
  screen after signing in. `[&>li]:min-w-0` on the `<ul>` is the fix, and `FeatureGrid` already had it.
  Measured in a real browser at 320px and 390px across all seventeen routes, because nothing in jsdom can see
  a layout.
- **A name with no spaces wraps rather than pushing the page sideways.** `body` has `overflow-wrap: break-word`,
  which wraps a long word without changing how anything is sized, so a flex item holding a name still needs
  `min-w-0` with `wrap-anywhere` or `truncate`. A 32-character bot name, which Discord allows, pushed the phone
  header's menu and account buttons off every page until `MobileNav`, `PageHeader` and the site header had both.

**The settings page is the worked example of getting this wrong.** Seven cards over four groups meant a group
with one card left half the page blank, and a short card beside a tall one left a 300px void — reported as
"massive gaps", and correctly. Two columns of cards was the wrong container for it. Every feature page is now
`SettingRows`: full-width panels of hairline-divided rows, each the setting's name in a fixed 18rem column on the
left and its control on the right, under a `Summary` sentence saying what the feature does right now. `Field`,
`Toggle`, `CheckList`, `FieldGroup` and `RowActions` become rows by themselves inside a panel, so no screen lays out a
row by hand. No arrangement of heights can leave a hole, the names all start on one column, and each page reads as the
list of settings it is. Reach for that shape before a masonry whenever the cards are forms rather than tiles; the
guide's §11 has the rules.

**No two modules may differ only by case.** `Field.tsx` beside `field.ts` is two files on Linux and one on
macOS or Windows, so `@/components/form/Field` resolves to the class strings there and the page dies at start-up
with `does not provide an export named 'Field'`. Nothing local catches it — Linux is case-sensitive and so is
CI — so `tests/core/conventions.test.ts` walks `src`, `shared/src` and `dashboard/src` and names the pair. The
class strings are `fieldStyles.ts` for exactly this reason.

**A required picker shows a placeholder, never its first option.** A `<select>` whose value matches no option
displays the first one anyway, so a `ChannelPicker` with `allowNone={false}` and nothing saved looked filled in
while holding `null` — and choosing the channel it showed fired no change, so the ticket form refused what it
displayed until every picker was changed away and back. It now renders a disabled "Choose a channel" for `null`
and names a deleted channel rather than showing another. A form with several required fields names every one
still missing (`ticketMissing`), not only the first, so they can be filled in any order.

**Nor does one format its own dates, numbers or units.** `lib/datetime.ts` holds `shortDate`, `dateAndTime`,
`dayAndMonth`, `calendarDate`, `monthName`, `clockTime`, `numericDateTime`, `since` and `formatUptime`, and `lib/intl.ts` holds `formatNumber`, `formatPercent` and `formatUnit`.
All of them write in the language the reader chose and never in the browser's own region: a bare
`toLocaleString()` renders `7/30/2026` for one admin and `30/07/2026` for another, and the two are unreadable as
each other. English is British (`formattingLocale` maps `en` to `en-GB`), so `30 Jul 2026` cannot be misread, and
every other language gets its own month names, separators and unit symbols — `30. Juli 2026`, `7,2 ko`, `42 мс`.
The month is always a word, which matters most on an audit trail, with one exception the owner asked for: each line
in the owner console's logs is stamped `30/11/2026 14:03:07` (`numericDateTime`), day first in every language. **A stored `YYYY-MM-DD` day goes through
`calendarDate` or `dayAndMonth`, never `shortDate`**: read as a time it is UTC midnight, which every reader west of
UTC sees as the day before — the status page, traffic, insights and the privacy notice's date all did. Formatters are cached per locale, so switching
language never reuses the old one. **No other file builds an `Intl` formatter or calls `toLocaleDateString`**, because
only `formattingLocale` is guaranteed a tag the browser accepts: four screens passed `i18n.language` instead, which is
whatever the browser reported, and Chromium's `en-US@posix` made `Intl.DateTimeFormat` throw and took the birthdays page
down. `src/test/formatters.test.ts` fails on one anywhere else, and was proved to name all four. **i18next's own
`{{count, number}}` is one of these too**: its built-in formatter is built from `i18n.language`, so the same tag left
every count in the dashboard ungrouped — `1234 members` — and wrote `lang="en-US@posix"` onto the page. The language
detector now hands i18next `readableTag` of what the browser said, the `number` format is `formatNumber`, and `lang`
is the resolved locale. `src/i18n/index.test.ts` pins both, and reproduces `1234` without the fix.

**Repeated markup becomes a primitive, not a copy.** Three files with their own segmented control is three
places to fix an `aria-pressed` bug: `SegmentedControl`, `DataList`/`Figure`, `TabBar`, `Card` and the `FIELD` /
`LABEL` / `CHECK_ROW` class strings exist so a control's semantics and its type scale are each written once.
Before writing a local `Row`, `Figure` or picker in a feature directory, check `components/primitives`.

`SwitchTrack` is the worked example of why. `Toggle` and the per-command switch each had their own copy of the
same track and knob, so one wrong colour was two bugs — and the copy had also drifted, rendering a raw
translation key into the description a screen reader reads. Two things about it are load-bearing:

- **It has to stay a sibling of the `<input>` that drives it.** The track colour is a `peer-checked:` rule, and
  a general sibling combinator cannot reach a descendant — which is also why the knob takes the state as a prop
  rather than a `peer-checked:` class of its own. Wrapping the track in a positioning `<span>` silently stops it
  ever turning on; it takes a `className` instead.
- **Neither half of the knob may be `foreground`.** That token inverts with the theme, so a knob using it is
  white on the filled track in dark and near-black in light, where it reads as a hole punched through the
  switch. White on the fill, the field-border colour on the card — both already measured by `contrast.test.ts`.

### The accessibility floor is automated, the rest is not

`jest-axe` runs on every page-level test through `src/test/axe.ts`, with `color-contrast` disabled — jsdom
computes no styles, so that one rule can only report false negatives there. It is a floor, roughly 40% of
issues; the guide's checklist for a screen lists the manual passes for the rest.

Four things it does not catch, all built deliberately:

- **`RouteAnnouncer`** reads the new `document.title` into a polite live region after a navigation. Without it a
  screen reader gets no signal that an SPA changed page at all.
- **Role colours are swatches.** `RoleSwatch` puts the colour on a bordered dot and leaves the name at full
  contrast — a role set to `#1a1a1a` as text is invisible on this background.
- **Sidebar groups are labelled lists, not headings.** A heading there would put "Testify HQ" into the page's
  heading outline twice; the `<ul aria-label>` names the group without competing with the page.
- **`prefers-contrast: more`** swaps dividers for the interactive border and muted text for white.

`eslint-plugin-jsx-a11y` is deliberately absent: its latest release peers on ESLint ≤9 and this repo is on 10,
so installing it needs `--force` and breaks `npm ci`.

### Tooltips describe, they never name

`components/primitives/Tooltip.tsx` is the only place tooltips are configured. The rule it exists to enforce:
**anything a tooltip says must be an addition to a control that already has its own accessible name.** A tooltip
is a pointer affordance; a control labelled only by one is unreachable to anybody arriving another way.

Five things follow, and all five have tests proved able to fail:

- It opens on `focusin` as well as hover, so a keyboard reaches it.
- **It never opens for touch input** (`touch: false`). A tap already follows the link, and a box that appeared
  under a finger stopped the mobile drawer scrolling mid-swipe — measured with real touch events, where three swipes
  in fourteen died exactly when a tooltip was showing.
- It sets `aria-describedby`, never `aria-labelledby`.
- **Escape closes it without moving focus.** tippy binds no key handler of its own — read out of
  `tippy.cjs.js`, not assumed — so a box covering the control underneath it had no way out but tabbing away.
  That is WCAG 2.2 1.4.13, dismissible.
- **`interactive: true` and a 120ms hide delay** let the pointer reach the box, which is the same criterion's
  other half. With the default `[350, 0]` it vanished before a pointer could arrive.

It drives `tippy.js` directly rather than through `@tippyjs/react`, which reads `element.ref` — removed in React
19, so the wrapper warns on every render and is one release from breaking. Popper positions with inline styles,
which the CSP allows under `style-src 'unsafe-inline'`; that combination is verified against the real built
page, not assumed. **It hands its child's own `ref` the element too.** It once replaced it, so a button inside a
tooltip that a caller focused by ref was never focused — the server switcher's Escape found nothing to return to.

### A chart reads out through `ChartReadout`, never a native title

`ChartReadout` in `components/primitives` is the tooltip for a chart: one tippy box in the same `testify` theme for
the whole chart, rather than a `title` on each bar. A native title is unstyled, waits a second and a half, and never
shows on a phone, so every day, hour and status bar was out of reach of anybody without a mouse. Each cell carries what
it says in `data-readout`. Five things about it are load-bearing:

- **Hover, a tap, a finger sliding sideways and the arrow keys all pick a cell.** The chart is one tab stop,
  `role="group"` named by its caption. Left and Right step, Up and Down move a row in a grid (`columns`), and Home and
  End go to a row's ends (`nextCell`). Escape closes it without moving focus, and a tap elsewhere closes it on a phone.
- **A touch that turns into a scroll shows nothing.** A tap opens the box when the finger lifts, not when it presses,
  and `slide` sets `touch-action: pan-y`, so a swipe up or down still scrolls the page and only a sideways one scrubs.
  A touch stays with the element it began on, so a sliding finger is found with `elementFromPoint`.
- **The cells stay hidden from a screen reader.** The `sr-only` table in the `<figcaption>` is still what one reads;
  the group adds only the chart's name, and the box is attached with `aria-describedby`.
- **The box catches no pointer, unlike `Tooltip`'s.** It sits over the cells, and a pointer moving on to the next bar
  has to reach that bar. `column` points at the cell's column from above the chart, so a bar chart's box never covers
  a bar.
- **Its text is written in place.** `setContent` goes through `setProps`, which rebuilds the popper — read out of
  `tippy.esm.js` — so the box holds one `<span>` whose text changes as the pick moves, and new figures under a picked
  cell are read out at once.

A chart fits its card on a phone rather than scrolling sideways: the hour heatmap is 24 columns of 7px at 320px, read
by tapping and sliding, because a sideways scroll hid most of the week with nothing saying it was there.
`ChartReadout.test.tsx` covers each way in, and taking away the tap, the keys, Escape, the slide, the refresh or the
tap elsewhere, or showing on the press, each turned it red.

### Getting around, and not losing work

Five pieces make the common journeys shorter, and four things in them are load-bearing:

- **The server switcher keeps the screen and only the tab.** The server group's heading in the sidebar is a
  disclosure listing every other server the bot is in, each linking to `switchedPath` — the same screen, with
  `?tab=` kept and everything else dropped, because a search or a member id belongs to the server it was typed in.
- **Quick search is built from the sidebar, not beside it.** `searchEntries` reads `navigationFor`, the servers
  in `/auth/me` and the command catalogue, and a command with a screen goes to it through `configurableAt`, named
  as the sidebar names that screen — so a new screen is searchable with no edit. Ctrl+K or ⌘K opens it from
  anywhere; the sidebar and the phone header each have a button too, because a shortcut alone is undiscoverable
  and a phone has no keyboard. A command with no screen opens `/commands?q=`, which the Commands page now keeps
  in the address with `replace`.
- **The setup checklist's defaults are the server's, and it never guesses.** `GET /guilds/:id/setup` says, before
  anything is pressed, exactly where each start would post; `POST /setup/:step` does that and nothing else.
  `setupChecklist.util.ts` only picks a channel its person could post in themselves, **never reuses a log
  channel `@everyone` can read** (a log carries deleted messages), makes a private `#audit-log` only when both the
  bot and the person hold Manage Channels, and refuses a step already done, so a stale page cannot overwrite a
  choice somebody made. Hiding it is per browser, because it is advice rather than state.
- **A delete waits in `UndoProvider`, and nothing is sent until the window closes.** The provider sits above the
  `Outlet`, so the countdown survives moving to another screen; hovering or focusing the notice holds the clock
  (WCAG 2.2.1), a keyboard delete hands focus to Undo, and closing the tab sends it at once — DELETEs go out with
  `keepalive`, the one kind of request that outlives the page. A waiting delete still holds its channel and its
  place against the limit, so nothing can be added into the gap and then deleted with it. `schedule` takes an
  optional `refusal(error)`, so a page words its own refusal; AutoMod's rule removal goes through it. `LeaveGuard` is the
  other half: a screen that holds a draft until Save asks before a navigation to another path (`useBlocker`) and
  before a reload or a closed tab (`beforeunload`); a tab on the same screen is not leaving it.

### Two themes, one token per line

Every colour in `index.css` is `light-dark(light, dark)`, so a token is one line holding both schemes and the
two can never drift into different sets. `color-scheme` on `:root` is the only thing the switch moves —
`useTheme` writes `data-theme` for an explicit choice and **removes** the attribute for `system`, which is what
lets the CSS follow the device on its own.

**Three preferences share one mechanism.** Theme, accent and motion are each a `Preference` in
`hooks/rootPreference.ts`: an attribute on `document.documentElement`, a `localStorage` key, an option list and
a fallback. The fallback **removes** the attribute rather than writing it, so an unmarked page is already
correct before any script runs — which is the only option the CSP leaves, and is what makes all three
flash-free. The element is the state, not a React store, so CSS and JavaScript cannot end up disagreeing:
`usePrefersReducedMotion` reads `data-motion` first and the media query second, in the stylesheet's own order,
and watches the attribute with a `MutationObserver` so a change reaches what is already on screen without a reload.

`applyStoredPreferences()` runs once in `main.tsx`, **before** the app mounts. Without it the choices were only
applied while the appearance page itself was mounted, so a reader who picked light and then landed on `/guilds`
got the system theme back — remembered, and never applied. `preferences.test.ts` pins it.

**An accent is a block of four tokens, and every one is measured.** `--color-primary`, `--color-accent`,
`--color-accent-wash` and `--color-ring` move — the wash too, or a chip of blue text sat on plum's pink tint; `success`, `warning` and `destructive` never do, so Delete stays red whatever is chosen.
`contrast.test.ts` reads the blocks out of `index.css` and checks all twelve accents against both backgrounds, and
each one's text on its own wash — an
accent nobody measured is worse than no accent, because a control invites everybody to try it. **A dark fill has
a narrow band to sit in**: at least 3:1 against the dark ground, so a button is seen, and at least 4.5:1 under
white, so its label is read. That is a relative luminance between about 0.15 and 0.18 whatever the hue, so each
dark fill is its light fill moved into that band. A new accent is a block in `index.css`, a name in `ACCENTS` and a
label in every locale; the test tells you if its colours fail.

**`primary` is a fill and never a text colour.** It only ever wears white, and as text on the dark ground it reads at
3.3:1; `accent` is the cut for links, live state and anything else written in the accent. `src/test/accentText.test.ts`
fails on `text-primary` anywhere, and was proved to. **Nor is anything faded to say it is not in effect**: an `opacity`
on a card takes its muted text below AA with it, which is what the browser sweep found on the server picker and the
command switches. A card that is not in effect has a dashed border and keeps its text; only a disabled control may be
faded, since WCAG exempts an inactive one.

Two things about the blocks are load-bearing:

- **The selector is `[data-accent="…"]`, not `:root[data-accent="…"]`.** A swatch carries its own attribute and
  paints itself in that accent while the page wears another — the same trick `ThemePreview` plays with
  `color-scheme`. Verified in a real browser: an amber swatch reads `rgb(180, 83, 9)` on a teal page.
- **Plum restates the base palette instead of relying on it.** Choosing plum leaves the page unmarked, but the
  swatch still needs a block or it inherits whatever the page is wearing — which shipped once as a swatch drawn in
  amber, caught by a screenshot rather than by any test. The two copies are pinned equal.

**A reader's own colour is fitted, never trusted.** Appearance takes any colour, picked or typed as a hex code, RGB or
HSL (`parseColour` in `lib/colour.ts`), and `customAccent` in `lib/customAccent.ts` keeps its hue and saturation and
moves its lightness only as far as each token's luminance band needs — the bands that hold every preset to the same
thresholds, the wash included. The shades go onto the root as
`--custom-*` properties, which `[data-accent="custom"]` reads with plum as the fallback, and the colour is stored apart
from the accent (`testify:accent-colour`), so choosing a swatch does not forget it. Three things are load-bearing:

- **The thresholds are proved over the colour space, not over one colour.** `contrast.test.ts` puts a sweep of hues,
  saturations and lightnesses through `customAccent` and measures every result against the real grounds in
  `index.css`; widening a band goes red.
- **Only six hex digits ever reach a style property or storage, whatever the way in.** The field keeps only the
  characters a colour is written with (`sanitiseColourText`), `parseColour` refuses anything outside that allowlist
  before reading it, and the picker, `setColour`, `applyCustomColour` and the read back from storage each pass the
  value through `readHex`, so the only string written is the one `toHex` makes from three integers. What was typed is
  only ever an input's value, never markup. `colour.test.ts`, `useAccent.test.ts` and the page's test feed it script,
  markup and CSS, and loosening the allowlist or the check in `setColour` goes red.
- **It is applied before the app mounts**, with the other preferences, so a reader who made one lands in it.

That shape is forced by the CSP, and is better for it. `script-src` has no `'unsafe-inline'`, so the usual
no-flash bootstrap script cannot run at all; with the system preference answered in CSS there is nothing to
flash, before any JavaScript loads.

**`light-dark()` must reach the browser uncompiled, and `build.cssTarget` is what guarantees it.** Below
Chrome 123 / Safari 17.5 / Firefox 120 — the releases that shipped the function — Lightning CSS rewrites it
into a pair of variables flipped by `color-scheme`. A custom property is substituted **where it is declared**,
so every token then resolves against `:root` and two things break, both only in a build and never in
development:

- **A nested `color-scheme` stops doing anything.** The theme samples on the appearance page each rendered in
  the page's own theme, so the Light sample was black on a dark page. An element cannot opt into the other half
  of a token that was already resolved above it.
- **`pickScheme` can no longer read a token**, because `getComputedStyle` hands back
  `var(--lightningcss-light,…)var(--lightningcss-dark,…)` rather than `light-dark(…)`. `themeColour()` then
  falls through to its hard-coded fallback, and the console greeting is drawn in colours the page is not wearing.

`npm run verify:bundle` fails the build if the polyfill returns **or** if `light-dark()` vanishes altogether,
and `build:dashboard` runs it. Proved both ways: removing `cssTarget` exits 1, restoring it exits 0.

**A sample of one theme inside another is `data-scheme`, never an inline `style`.** `[data-scheme="light"]` and
`[data-scheme="dark"]` are declared in `index.css` so the cascade knows about them; jsdom cannot tell an
inline `color-scheme` apart from the attribute, so a unit test pins the attribute and a browser check confirms
the sample actually renders in the other theme.

**Both palettes are measured.** `contrast.test.ts` reads each half out of the token and checks it against WCAG,
so a light value nobody looked at fails the build rather than shipping. An unverified light theme is worse than
none. Two things it caught that are worth keeping in mind:

- **A pair can pass for the wrong reason.** The destructive button renders `text-white` literally, so checking
  it against `foreground` only worked while `foreground` happened to be white. Check the colour the component
  actually draws.
- **Elevation is a colour and a line, never a shadow.** A card is the surface colour and a 1px border in both
  themes. A shadow reads as a smudge on the dark ground and a highlight is invisible on the light one, and either
  one is what made every card look lifted off the page.

**`getComputedStyle` never resolves a custom property**, so anything reading a token in JavaScript receives
`light-dark(…)` as source text. `lib/tokens.ts` splits it by the resolved `color-scheme`, for the console greeting,
which styles text with values rather than classes.

### Every string comes from i18next

`src/i18n/` holds the setup and eight JSON dictionaries. English is the source; Spanish, German, French, Italian,
Russian, Dutch and Japanese sit beside it. Keys are typed by declaration merging (`i18next.d.ts`), so `t("nav.serrvers")` is a compile error,
and `TranslationKey` is exported for the places that store a key rather than call `t` — `NavItem.labelKey` and
every module-level lookup table.

Rules that keep it from rotting, each with a test:

- **A module-level map cannot call `t`.** It is built once, before a locale exists. Hold `TranslationKey`s in
  the table and translate at the call site — the log levels, automod actions and command availability all do.
- **No template-literal keys.** `t(\`appearance.${name}\`)` typechecks and then hides the key from every search,
  including the unused-key check. Write a lookup table with the keys spelled out.
- **A pure helper takes `t`, it does not return keys.** `describe()` in `ErrorState` stays one function whose
  output is the sentence a reader sees, so its tests assert on prose rather than on a key nobody reads.
- **`locales.test.ts` fails on drift**: a key English has and a locale does not, a stale key after a rename, a
  changed `{{placeholder}}`, and any key nothing renders. Dead copy in one file is dead copy in four. It also fails
  on a plural missing a form its language picks — Russian's `_few` and `_many`, the `_many` Spanish, French and
  Italian use for a round million — because i18next answers a missing form from English, not from `_other`, so
  "1 234 members" sat on the Russian server picker.
- **`voice.test.ts` reads `en.json`**, so the British spelling, curly apostrophe and second-person rules now
  apply to the dictionary rather than to scattered literals.
- **`@testify/shared` names a refusal, it does not write one.** A validator there returns a `Problem` — a
  `ProblemCode` and the raw numbers its sentence interpolates — and each surface renders it: `problemText` in
  `src/lib/` writes the English the bot has always shown, and the one in `dashboard/src/lib/` maps the same code
  to a `TranslationKey`. Both maps are `Record<ProblemCode, …>`, so a code with no sentence or no key is a
  compile error. `shared/` stays zod-only and neither surface reimplements the rule.
- **The same split holds for labels.** `shared/` says which audit events, automod presets and greeting
  placeholders exist and how they group; `src/lib/moderation/auditLabels.util.ts` and `welcome.util.ts`'s
  `PLACEHOLDER_HELP` write the Discord panel's English, and `auditLog.labels.ts`, `automod.labels.ts` and
  `welcome.labels.ts` hold the dashboard's keys. `labels.test.ts` renders every one, so a key with nothing
  behind it fails rather than printing itself on the page.

**Nothing a reader sees or hears is written into a component.** `tests/core/untranslated.test.ts` parses every
dashboard module with TypeScript's own parser and fails on English it finds where a reader would meet it: JSX
text, a read-aloud attribute (`aria-label`, `title`, `placeholder`, `label` and the like), a string an expression
puts on the page through a ternary or `&&`, a template that builds a sentence round a value, and the `label`,
`value` and `sub` of a row handed to a list. It lives in the root suite because the root `package.json` declares
`typescript`. It was proved to fail, and found dozens of such strings when it was written, among them the lottery's
"one dai from now" — the frequency with `ly` cut off. A keycap and Discord's own badge are the allow-list.

**The server sends data, and the page words it.** English assembled on the server cannot follow the reader's
language, so the overview's `FeatureDetail` is a kind and its numbers — `{ kind: "posting", channelId }`,
`{ kind: "count", what: "ticketsSold", count }` — which `describeDetail` words and names the channel in, and
`missingPermissions` and a command's `permissions` are Discord's flag names (`ManageGuild`), which
`permissionLabel` turns into the name Discord's own client uses. The runner's dropped output is a code
(`DroppedOutput`), and a licence GitHub does not recognise is `custom` rather than its English "Other". A label
table falls back to what the server sent for a key it has not seen, so the API can ship first.

**i18next does not touch the document.** `lang` is set from a `languageChanged` listener in `src/i18n/index.ts`
— without it a screen reader narrates French copy in an English voice. Counts use `{{count, number}}` so
grouping follows the chosen language rather than the browser.

**Japanese is written without spaces, and two things follow.** A list is joined with `common.listSeparator`, which is
`、` there and `, ` elsewhere, never with a literal comma — `src/test/listSeparator.test.ts` fails on a `.join(", ")`
and was proved to. And `index.css` gives `:root:lang(ja)` `line-break: strict` and `word-break: auto-phrase`: without
them the landing page's headline broke サーバー in half and started a line with ー, which a browser showed and jsdom
cannot. A language with rules of its own gets them the same way, on its `lang`.

**Adding a language** is four steps: copy `en.json`, translate the values, add the code to `LOCALES` and
`LOCALE_NAMES` in `src/i18n/index.ts`, and draw its flag in `FlagIcon.tsx`, which the `Locale` type demands. The parity
test names anything missed, and the plural test names a form the language needs that English does not have.

### Responsiveness, and the label trap

Three widths: a drawer below `md`, an icon-only rail from `md`, the full sidebar from `lg`.

**A tab strip wider than the screen has to say so, and has to show where you are.** The owner console's nine
tabs are twice the width of a phone, and the strip did neither: it cut mid-word with nothing indicating the
five tabs past the edge, and landing on `?tab=control` showed the strip at its start with no tab marked at all.
`TabBar` now fades whichever end still has content (`edgesOf`, measured on scroll and on resize) and scrolls the
active tab into view with `inline: "nearest"`, which cannot move the page itself. Both are verified in a real
browser at 390px: landing on Control leaves the strip at `scrollLeft: 510` with the left end faded.

**The drawer scrolls itself and holds the page still.** It is `overflow-y-auto` with `overscroll-contain`, and
`MobileNav` sets `overflow: hidden` on the body while it is open: without both, a phone shorter than the drawer
scrolled the page behind it, and Sign out was out of reach. The account block is pinned to the foot only on the
desktop rail — in the drawer it follows the sections, or a tall phone opens a band of nothing above it. Measured
in a real browser at 390×640 and 520×1100, and pinned by `AppShell.test.tsx`.

**At the icon-only width the labels are `sr-only`, never `hidden`.** `hidden` is `display: none`, which removes
them from the accessibility tree and leaves every navigation link named nothing — the exact bug this pattern
exists to avoid. jsdom loads no stylesheet, so a unit test cannot tell the two apart by computing a name; the
unit test pins the class and a real browser check confirms the accessible name survives.

**Every guild-scoped screen names its server, in `PageHeader`'s `server`.** Below `md` the sidebar is a drawer,
so with it closed nothing else on the page says which server is being configured — and "turn levelling off" is a
different decision in each of them. The name sits above the title as a breadcrumb linking to the server's overview.
The overview is the one exception: its `<h1>` _is_ the name, so a breadcrumb there would say it twice. `src/test/pageHeader.test.ts` reads the guild-scoped routes out of `routes.tsx` and
names any screen that stopped passing it, because the prop existed unused on all twelve for as long as it
existed. `useGuildOverview` takes `null` for the screens that serve both a server and the whole bot
(`/commands` is both), so neither has to invent an id to satisfy the hook.

**A server's sidebar names its screens, never its channels.** Overview, Inbox, This week, Channels, Members, Roles,
Settings and Back up and copy come first, then
six collapsible sections, each holding only the screens it names: **Community** (welcome, birthdays, levelling, role
menus, the idea board, the starboard, join to create), **Messages** (announcements, scheduled messages, sticky
messages, auto-responders), **Moderation** (AutoMod, raid protection, warnings, cases, bans, appeals, mod mail, channel
tools, tickets, the audit log, changes), **Stats** (insights, invites, member count, bot statistics), **Economy** (economy settings, treasure,
the lottery, the casino) and **Entertainment** (music, giveaways). There is no catch-all section: a feature is found under what it is
for, and `navigation.test.ts` pins each section's screens so moving one is a decision rather than a drift.
`NavGroup.sections` holds the sections and `SidebarSection` renders one. The sidebar once listed the server's channels,
with a count beside each and features dragged onto them, and both were taken out after review: a real server's
channels turned the sidebar into a scroll, and dragging was the hardest of three ways to choose a channel. Do not put
either back. Six things about it are load-bearing:

- **Channels is one page, `/guilds/:id/channels`.** It lists the channels the bot works in, in Discord's order
  (`channelTree` in `features/channels/channelMap.utils.ts`), each opening that channel's page, then the features
  that work across the whole server. `channelTree` leaves out every channel whose name is `null`, which is how
  `/channels` marks one its reader cannot see, so the page names nothing Discord would not. The entry is
  `exact: false`, so it stays marked on a channel's own page.
- **A feature's channel is chosen on the feature's own page, and nowhere else.** There is no dragging, no Place in
  and no Move to; the page already has the picker, and one way to do a thing is the one people find.
- **A highlight in the sidebar is the surface colour, not `muted`.** The sidebar is already `--color-sidebar`, which is
  the muted grey in the light theme, so a `bg-muted` selection there was invisible.
- **Collapsing only exists where labels do.** At the icon-only rail there is nothing to read and no room for a
  toggle, so the button is `hidden lg:flex` and the items stay flat there whatever the state says. A collapsed
  section at that width would hide the icons and leave nothing to click. The button being `display: none` is
  what keeps `aria-expanded="false"` from contradicting a list the rail is still showing.
- **The section holding the current page opens itself** (`sectionHolds`), so a collapsed section can never hide
  where you are, and it re-opens when a navigation lands inside it.
- **`allNavItems` reaches into sections.** It is what quick search, the help page and the tests read; a screen
  reachable only from a section would otherwise look like it had left the navigation entirely.

`navigation.test.ts` pins the **sorted** set of every server screen's path rather than their order, because which
section a screen sits in is a grouping choice and reachability is the rule. Quick search adds the server's channels
from the same `channelTree`, so a channel found there opens the page the Channels list would.

### The inbox, This week and Roles read what is already stored

Each is one read route under `requireGuild` and keeps nothing of its own: `readInbox` and `readWeek` in
`src/lib/settings/` and `readRoleUses` in `src/lib/roles/` read the repositories each feature's own screen reads, so
none of them asks more of the reader than Manage Server, as those screens do. Four things about them are load-bearing:

- **The inbox lists what needs a person, not everything there is.** A ticket somebody has claimed is being dealt
  with, so only unclaimed ones count; a channel problem is a switched-on feature pointing at a channel that is gone or
  one the bot cannot post in, and only where the bot itself posts (`POSTS`), since a lobby or a counter needs other
  permissions. A failed post is not recorded anywhere, so it is not listed. The sidebar's count and the overview's
  one line read the same query, and say nothing while nothing waits.
- **This week lists only what will happen.** A repeating post is listed once per time it goes out (`scheduleTimes`,
  capped at `WEEK_LIMITS.perSchedule`), a frozen lottery does not draw and is left out, and a birthday appears only
  while the server's birthday posts are on. Days are grouped by the reader's own calendar, never UTC's.
- **A role a setting still names after it was deleted is listed first on Roles**, because that is the one already
  broken; its own page says so in place of the "deleting it would stop" sentence, which cannot be true of it.
- **Every row opens the screen where the thing is set**, and nothing on these pages changes anything itself, so no
  new write has to be gated.

### A channel's page shows its posts as Discord draws them

- **A post is edited where it is shown.** The welcome, goodbye and birthday blocks on a channel page draw the post
  with `DiscordPreview` and open `MessageEditor` beside it, writing through the feature's own update hook. Level-ups
  have no template, so their block says what they do rather than drawing a message.
- **The places query sits under the overview's key**, so every write that already refreshes the overview refreshes
  the Channels page and every channel's page with it.

### Send me a test sends the real post, to its reader and nobody else

**Send me a test** sits beside every preview of something the bot posts: the greeting, the goodbye, a birthday, an
announcement, a sticky, a scheduled message and an auto-responder's reply, on their own screens and on a channel's
page. It sends the draft as it stands, saved or not, through `POST /guilds/:id/test-post`. Four things about it are
load-bearing:

- **There is no recipient field.** The test goes to whoever asked, fetched as a member so the placeholders fill in for
  them, and somebody not in the server — an owner looking round — is refused with `not_a_member`. Nothing a request
  says can make the bot message anybody else.
- **It is built by the function the real post uses** (`testPostMessage` calls `greetingFor`, `farewellFor`,
  `birthdayPost` and `announcementMessage`), so what arrives is what members get, and then `allowedMentions` becomes
  `{ parse: [] }`: a draft reading `@everyone` pings nobody, and an announcement's chosen ping is dropped. A note goes
  first naming the server it came from.
- **Three a minute per person per server** (`TEST_POST_LIMITS.perMinute`), because a direct message is cheap to send
  and easy to flood somebody with. Each one is audit-logged as `test.send` with its kind and never its words, which
  the privacy notice says (`legal.usingDashboardP2`) and a route test pins.
- **Closed direct messages are the reader's setting, not a fault.** `sendTestPost` answers `closed` for
  `CannotSendMessagesToThisUser`, the route answers 403 `dm_closed`, and the line beside the button says which setting
  to change.

Tickets and giveaways have no button: a ticket's Open button and a giveaway's entry cannot work in a direct message,
so a test of either would show a control that does nothing.

### Side by side reads each server as its own page would

`/guilds/compare` puts two to four servers the reader manages in columns and every feature in rows, so somebody running
several servers sees at a glance where one is set up differently. Three things about it are load-bearing:

- **It has no route of its own.** Each column is that server's own `GET /guilds/:id/overview` and `/channels`, so
  `requireGuild` asks about every column live, exactly as on that server's page, and a server the reader can no
  longer manage says so in its column while the others stay readable. It sits outside `RequireGuild` because no one
  server is in its path.
- **What is offered comes from `/auth/me`, and what is shown from each answer.** `comparable` offers servers with the
  bot where the reader could manage it, and `chosenFrom` drops any id in `?servers=` that is not one of them, so a
  typed address cannot ask about a server the reader was never shown.
- **It is read-only.** Every cell links to the feature on that server, and "only where they differ" leaves out which
  channel a feature posts in, because two servers can never share one. Copying a setup across servers is the
  **Back up and copy** screen's job, below.

Its header carries **Back to your servers**, through `PageHeader`'s `back`, which the member, role and channel pages use too:
a phone has no sidebar on screen, so a screen opened from another one names the way back to it.

### A backup is the reader's own reads, and bringing one in is the screens' own writes

`/guilds/:id/backup` downloads a server's settings as a file, brings a file back in, or copies another server's
setup, all over the eighteen sections `RESTORABLE` already lists for Put back. Five things about it are load-bearing:

- **It has no route of its own.** `readServerSettings` asks each section's own read route as the reader, and
  `useApplyBackup` sends each section to its own write route, in turn, so `requireGuild`, `requireReach`, the
  permission each asks and its schema decide every part exactly as they decide the screen. A section the reader may
  not read is left out of a backup and the page names it; a write the route refuses is shown beside its section with
  the server's own words, and the rest still go.
- **A backup holds only what Put back could send** (`restorableFields`), and the names of the channels and roles it
  points at. Nothing that acts rather than stores, no messages and nobody's data.
- **A file is never uploaded, and nothing in it runs.** The browser reads it and `readBackupFile` in
  `@testify/shared` is the only way in, each check before the next part is read: at most `BACKUP_LIMITS.maxBytes`, a
  name ending `.json` with the type `application/json` or none, none of the first bytes of a program, script or archive
  (`PROGRAMS`: `.exe`, ELF, Mach-O, `#!`; `OTHER_FILES`: zip, gzip, rar, 7z, `.msi`, PDF), strict UTF-8, a JSON
  object, and no `__proto__`, `constructor` or `prototype` key anywhere. Then `backupDocument` takes nothing but its
  own keys, a section `RESTORABLE` lists with only that route's fields, and values that are text, a number, a switch or
  a short list of those; names are cleaned like any typed line, so one Discord allows but that reads as HTML, such as
  a role called `<Staff>`, is written with `‹` in place of `<` (`backupName`) and matched the same way, or its own
  download would not read back. What goes to the server is each section as its route's own
  schema made it (`planBackup`), never the file's values, and the route checks it again. There is deliberately no
  virus scanner: an allowlist refuses everything a scanner would and more, a scanner on the server would scan nothing
  because no file reaches it, and sending files to a scanning service would hand somebody's settings to a third party.
  `backup.test.ts` refuses a row of programs, scripts and crafted files, and each of the eleven checks was proved to
  turn it red.
- **Choosing a program or a script tells the owners, and blocks nobody.** The page reads a chosen file's first
  `BACKUP_LIMITS.reportedBytes` (8) before its name or its size, so `setup.exe` or a 100 MB binary is caught as surely
  as one renamed `.json`, and `runsAsProgram` sends those bytes, never the file, to `POST /guilds/:id/backup/program`.
  The route sits behind `requireGuild` and CSRF, judges the bytes again itself, and names `actorOf` and nobody else
  (the body holds only `head`, under a strict schema) in a post to the owners' log channel, at most once a minute per
  person and server (`AttemptThrottle`). It once blacklisted whoever chose one, which made the page a way to have
  somebody blocked by talking them into choosing a file, so the owners now decide with `/blacklist add`. An archive, a
  document or a picture is refused without a report, because those are chosen by mistake. The page says what
  choosing one does under the picker (`backup.programWarning`, `backup.toldToWarning`). `backupPentest.test.ts` attacks
  the route through the real app, fails on any blacklist write, and each of its defences was proved to go red.
- **Ids are moved by name** (`planBackup`): an id this server has is kept, otherwise the name the file stored is
  matched without regard to case against channels the reader can see and roles here, and anything with no match is
  left as it is and named. A list where nothing matched is left alone rather than emptied, and a section with nothing
  left to send is reported as left as it is.
- **Nothing is written before the plan is shown**, and only what is ticked. A section already the same here starts
  unticked, so copying from a server set up alike does nothing until somebody chooses otherwise.
- **Every section saved is an ordinary change**, recorded by its route, so the Changes page can put each one back.

### Your account is the reader's own, and nothing on it is about anybody else

The reader's picture opens `/account`, in the sidebar's foot and in the phone's header; there is no footer link
beside Appearance any more. It has five tabs — **Profile**, **History**, **Reminders**, **Sign-ins** and **Your data**
— over `/api/account`, which sits behind `requireAuth` and reads whose data from the session alone. The first two
tabs and Reminders are the command data that is the person's own rather than a server's: `/profile` and `/remind`.
Seven things about it are load-bearing:

- **The profile is written by the command's rules, in one place.** `PROFILE_LIMITS`, `profileBody` and
  `birthdayFrom` live in `@testify/shared`, and `profileProblem` and `saveOwnProfile` in `src/lib/info/`, so
  `/profile set` and `PUT /account/profile` share the lengths, the word filter and the birthday check. A birthday is
  a real day from 1900 to today: `new Date("2026-02-30")` rolls on to 2 March, which is how the command used to store
  a day nobody chose. The year shows to anybody who runs `/profile view`, and the tab says so.
- **History is the reader's own change records, in every server** (`auditsBy`, on an `{ actorId, at }` index), the
  dashboard's and those made with the bot's commands, for the 90 days the records are kept. Each row is the summary,
  the server and the time, never the before and after; a server the bot has left reads as one, and a row links to
  that server's Changes page only while `comparable` still offers it, so a manager who lost Manage Server is not
  sent into a refusal. Delete my data anonymises the records, so the history empties with it.
- **Reminders are the same records `/remind list` shows**, cancelled, switched and edited through the repository's
  `userId`-filtered lookups, so an id from anybody else's list finds nothing. An edit takes words and a time within
  `REMINDER_RULES` (shared with `/remind me`), and `editReminder` refuses a reminder whose delivery holds its lease,
  so an edit is never lost under a send. The channel a reminder pings in is never named, because the reader may no
  longer be able to see it; only the server is. A reminder set in a direct message has no channel, so it is offered
  no switch and the API refuses one (`canPingHere`). Cancelling goes through `UndoProvider`, and so does deleting
  the profile.
- **A sign-in is named by a digest of its cookie, never the cookie** (`sessionHandleOf`, 24 hex characters of a
  SHA-256), because the list goes to a browser and the cookie is the session. Ending one finds it among the reader's
  own sessions by that digest and refuses the browser asking, which signs out from the sidebar instead; **Sign out
  everywhere else** keeps the one asking. Nothing about a device is stored, so a sign-in is told apart only by its
  times, and the tab says so.
- **A blacklisted account sees none of it.** The server refuses it every route here, as below.
- **Your data is the old page**, unchanged: what goes, what stays, and the typed confirmation. The privacy notice
  still calls it Your data, which is the tab's name.
- **Nothing here writes an audit record.** These are the reader's own things, and the server's Changes page is no
  place for somebody's reminders or browsers.

`tests/api/accountPentest.test.ts` attacks every account route through the real app: forged and stale cookies,
missing and planted CSRF secrets, another person's id in the query and the body, MongoDB operators and arrays in
every field, malformed path ids including the cookie itself, `__proto__`, a body ten thousand deep or past the size
limit, control and direction characters in a public profile, a blacklisted account on every route and every
spelling of one, the wrong method, and
any answer carrying a cookie, a secret or a cacheable header. Taking away the blacklist guard, the id shape, the
text cleaning or the session's own id each turns it red; `requireAuth` and the handlers' own `sessionOf` are two
layers, and only removing both does.

### Getting every command onto the dashboard

The goal is that everything the bot does is reachable from the web, and the conclusion that governs it is: **the
dashboard is a third surface onto the domain, not onto the presentation.** A `DashboardInteraction implements
CommandInput` adapter looks like it would give every command for free, and it does not — the most useful commands open a Components V2 panel whose
work lives in `src/buttons/`, and a panel serialised to JSON is not a settings page.

So each feature is promoted rather than proxied: route → repository or `*Actions.util.ts`, the same layer the
command and the button already call.

`GET /api/commands` is the map of that work. It reads `client.commands` — the same metadata `buildSlashCommand`
registers with Discord — so the page cannot drift from `/help`, and `commands.utils.ts` holds the one list of
which commands have a screen here. The coverage tile on `/commands` is that list counted, which makes the
remaining work visible rather than a note in a document.

Two rules it enforces:

- **Owner commands are filtered out for everyone else**, not shown and disabled. The list of what a bot owner
  can do is not something a server manager needs, and naming them invites probing. There is a test that the
  response does not contain them at all.
- **Metadata only.** The registry holds `run` functions; a test pins the exact key set of a serialised command.

### The owner console, and what it is allowed to know

Nine tabs — overview, usage, commands, logs, run, blacklist, notifications, runtime, control — all behind `requireOwner`, which answers **404** so the API
confirms nothing to somebody probing it. Each tab fetches its own data, deliberately: a failing `/owner/stats` used to blank
the whole console, and the logs tab is precisely the screen you want when something is wrong. Inside the control
tab the music sources card reads on its own too, so a failure there leaves pause and shut down working.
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
statically. A `manualChunks` rule for it is the wrong tool: Rollup pulls a manual chunk's dependencies into it, which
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
was proved to go red for each of the nine branches separately.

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
[§21](#analytics-go-to-a-shardlens-collector-the-owner-runs-and-only-the-owners-see-how-it-is-doing)). Five things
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
the gate. The audit record is written **before** `guild.leave()`, because afterwards the name is no longer
readable from the cache and the record would say only that something was left.

**There is no "start the bot", and that is structural.** The HTTP server lives inside the bot process, so a
stopped bot has nothing left to serve a start button. What exists instead:

- **Pause** sets `client.paused`, which `runChecks` and `runMessageHandlers` both honour, and drops the presence
  to invisible. Reversible from the same screen. A flag rather than `client.destroy()`, because destroy nulls
  the token and tears down the websocket workers, and whether the same instance can log back in is not a thing
  to find out on somebody's live bot.
- **Shut down** really ends the process, behind a typed confirmation, and says on screen that only the host can
  start it again.

**The bot's picture is global; only its nickname is per-server.** Discord has no per-guild avatar for bots, so
`PATCH /api/control/identity` is owner-only and application-wide, while `PATCH /guilds/:id/settings/nickname`
is what a manager gets. Do not add a per-guild avatar control — it cannot work.

**The logs are kept per run, six runs at a time, and redacted on the way in.** `src/core/logRing.ts` holds this
run's lines at **every** level, fed by a pino `logMethod` hook rather than a second transport — pino never calls the
hook below its own level, so `LOG_LEVEL` still decides what exists at all, and the console says so rather than
showing an empty list. A dashboard page is a much easier thing to read over someone's shoulder than a terminal, so
any context key matching `token|secret|password|credential|authorization|cookie|session|uri|url|dsn|key$` is
replaced before the record is stored, not before it is served. An error keeps its name, message, whole stack, every
field it carries and its `cause`, except `requestBody`: what a failed request was sending can be words somebody
wrote. Five things about the history are load-bearing:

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
  a pattern, so `(` or `.*` finds those characters. The runs list counts what the search finds in each run at the
  level chosen (`matched`), which is how an old failure's reference is found without opening six runs.
- **Deleting goes through `UndoProvider`, and Delete my data reaches every run.** `DELETE /control/logs/:runId`
  deletes a past run whole and empties the run going now, and is audit-logged as `logs.delete`. `eraseAccount` drops
  every line that mentions the person's id from the ring, from what it has not sent, and from every stored run
  (`forgetInLogs`). The privacy notice says all of this (`legal.logConsoleP1`, `legal.retentionL22`) and
  `LegalPage.test.tsx` pins both numbers to `LOG_LIMITS`.

**Testify never phones home.** The runtime tab reports the version it is running and links the releases page; it
does not check for a newer one. A self-hosted bot that contacts a server on a timer is not something to ship by
default, and the tab says so in as many words.

**No chart library.** `DayBars` is a `<span>` per day with a height, read out through `ChartReadout`, and the numbers
behind it are a real `<table>` in a `sr-only` `<figcaption>`. The first load is already past the 200 kB gzipped it
was held to — the vendor chunk alone is about 208 kB, and the English dictionary another 60 — which is the reason,
and a bar is a div with a width.

`UsageBars` puts its bar **behind** the row rather than beside it, so a long label is never squeezed by the
value — but a proportional fill then ends wherever the number says, which on a short bar is the middle of a
word: "Prefix commands" read as "Prefix" being highlighted and the rest clipped. The bar's last 24px are masked
to transparent (`mask-r-from-[calc(100%-1.5rem)]`), so it fades out instead of cutting. The length still encodes
the value; the ranking and the printed number are what carry it precisely. A row's label and its detail wrap rather than
truncate, because on a phone the ellipsis took the detail line's failure count. Every usage panel is `min-w-0`: as a
grid item it otherwise took the width of its longest unbroken label, which held the console at 586px on a 320px phone.

### Insights are counted, not logged

`/guilds/:id/insights` answers "who talks, where, when, and who comes and goes" without the bot keeping a word anybody
wrote. Four things about it are load-bearing:

- **A message is a number, never text.** The `activity` message handler (order `0`, so a prefix command still
  counts) calls `activity.count` with a server, a channel and an author — that is all it reads. The text is never
  touched, and the privacy notice says so.
- **Counting is in memory; writing is once a minute.** `ActivityCounter` folds messages into per-day rows and
  `flushActivity` writes them as three `bulkWrite`s of upserted `$inc`s, so a busy server costs no write per message.
  A failed flush is `restore`d and tried again, and `shutdown()` flushes before the database closes.
- **Hours are a map, not an array.** An upsert's `$inc` cannot address an index in an array that does not exist
  yet, so `ServerDay.hours` is keyed `"0"` to `"23"` and `hoursOf` reads it back, ignoring any key that is not an hour.
- **Everything expires after `INSIGHTS_LIMITS.retentionDays`** through a TTL index, which is why the page offers 7
  and 30 days and nothing longer. Joins and leaves keep the username, because somebody who has left can no longer be
  looked up. Counting starts on deploy, so a fresh server says it has not counted anything yet rather than showing
  unexplained zeros.

### The changes page

`/guilds/:id/changes` puts two records in one list: what managers did here and with the bot's commands
(`dashboardaudit`), and what Discord's own audit log says happened in the server. `readServerChanges` in `src/lib/moderation/serverChanges.util.ts` merges them,
and three things about it are load-bearing:

- **Discord's side is read, never stored.** `readAuditWindow` pages back a hundred entries at a time until it passes
  fourteen days or reaches `CHANGE_LIMITS.maxDiscordEntries`, and the result is kept in memory for a minute so a
  search is not five requests to Discord per keystroke. The page says when the cap cut the list short.
- **Without View Audit Log the page says so** (`discordReadable`) rather than showing a Discord that looks quiet,
  and the same goes for the reader's own: Discord shows the log only to View Audit Log, so without it Discord is not
  asked at all (`discordWithheld`), and without Moderate Members the dashboard's moderation records are left out
  (`moderationWithheld`).
- **A Discord entry carries a kind and a verb, not a sentence**, because each surface words it: `discordChange`
  maps discord.js's target and action types, and reads a timeout out of a member update, where Discord hides it.
  The dashboard's `KIND_LABELS` and `VERB_LABELS` are the translated tables.

**A settings change can be put back, through the route that made it, and only while nothing has changed since.**
`RESTORABLE` in `shared/src/restore.ts` lists the eighteen settings writes this covers — welcome, goodbye, birthdays,
levelling, the starboard, the idea board, join to create, raid protection, cases, verification, music, treasure, the
lottery and the settings page's five sections — each with its route, where it is read and the fields it may send.
Four things about Put back are load-bearing:

- **Every one of those writes keeps what it replaced.** `auditSettings` records every restorable field as stored
  before and after, read with the same function the route's `GET` uses, and `auditChange` refuses a restorable action
  at compile time, so a route cannot record one without that snapshot. A field that acts rather than stores —
  verification's `publish`, counting's `reset` — is never one. The privacy notice says a settings change keeps
  what it replaced (`legal.usingDashboardP2`).
- **Only what the change altered goes back** (`restoreOf`), and only when the old values pass the route's own schema,
  so a button is never offered for a write that would be refused as malformed.
- **The setting must still hold what the change left** (`stillAsLeft`), read afresh when the panel opens. A later
  change, from the dashboard or from a command in Discord, is never undone without anybody seeing it; the panel says
  so and links the setting's page instead.
- **The browser sends the old values to the feature's own route**, so `requireGuild`, `requireReach`, the permission
  the route asks and its validation decide a put-back exactly as they decided the change, and the route records it as
  a change of its own, which can itself be put back. Nothing new can be reached this way: the request is one the
  reader could already have made by hand.

**A setting changed with a command or a panel in Discord is recorded the same way**, with `source: "command"` on the
record, so the Changes page lists it, filters it under its own source and can put it back. A record with no source is
the dashboard's, which is every record written before commands were. Four things about it are load-bearing:

- **The handler is wrapped, not the write.** `recordsSettings(["starboard.update"], defineButton({…}))` in
  `src/lib/settings/settingsRecord.util.ts` reads the setting before a press or a run, runs it, and reads it again in a
  `finally`, so a change is recorded even when the reply after it fails. Recording inside each `apply*` function
  would record every dashboard change twice, since the route already records its own, and half the settings —
  the prefix, counting, roles on join — are written straight to their repository with no `apply*` to put it in.
- **It reads with the route's own readers.** `SETTING_READERS` in `settingsReaders.util.ts` is what each route's `GET`
  answers with — the welcome, levelling, verification and settings routes import their readers from there — so a
  record from Discord has exactly the shape Put back expects, and `stillAsLeft` guards it the same way.
- **The words are written, not derived.** `describeChange` names a switch as one ("Turned the starboard on") and every
  other field from `WORDS`, so the page never shows `lobbyChannelId`; `settingsRecord.test.ts` fails on a field with
  no words.
- **A record never fails the change.** A reading that fails records nothing, and a record that cannot be written is
  logged as `[SETTINGS]` and dropped, because the setting has already changed. `settingsWriters.test.ts` names the
  writers of every restorable setting and fails on a button or command that calls one without `recordsSettings`
  naming that setting, which was proved to go red.

### The status page

`/status` is public, on the website as well as in the dashboard, because it names no server and no member — only how
the bot itself is doing. Its API route is mounted with the public ones, so a site-only install has it, and a
blacklisted account may read it like anybody signed out; `routes.test.tsx` pins the pages outside the sign-in gate.
It has never listed package versions, and must not: which versions a host runs is the host's business, not every
visitor's. `GET /api/status` builds it from `statusReport` in `src/lib/bot/status.util.ts`, and every threshold
that decides "slow" lives in `STATUS_LIMITS` in `shared/src/status.ts`. Seven things about it are load-bearing:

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
- **Slow on the gateway starts past 150 ms** (`gatewaySlowMs`). This bot's gateway sits around 100 ms, and
  the colour of each bar in the last day's strip is that heartbeat's level, so the threshold is what turns it amber.
- **The version is the running `package.json`'s**, through the same `botVersion` the owner console reads, and the
  page links the releases rather than asking GitHub for the latest one.
- **The event-loop window is per heartbeat.** `recordHeartbeat` resets the histogram after reading it, so each
  sample covers its own five minutes rather than everything since start-up.

### The website is on by default, and the dashboard is a part of it

`/`, `/docs` and `/source-code` are a public website for whoever runs a copy of the bot: what it is, how to run it
and change it, and its code. They are routes in the same SPA and the same process as the dashboard, under
`features/site/`, `features/docs/` and `features/source/`, wrapped in `SiteShell` rather than `AppShell`.
`SITE_ENABLED` is on unless it says `false`, and the API starts when either it or `DASHBOARD_ENABLED` is on, on the
same `DASHBOARD_PORT` and `DASHBOARD_BIND` — a second set of names would have been a second place to configure one
listener. Five things about it are load-bearing:

- **With the dashboard off, nothing of it is mounted.** `createApi` always mounts the public routes — health,
  `/api/bot`, `/api/site`, `/api/status` and the help articles — and everything else only under `DASHBOARD_ENABLED`, so a site-only
  install answers 404 to `/api/auth` rather than a half-configured sign-in. `GET /api/site` tells the page which it
  is: the header's dashboard link and the landing page's sign-in disappear, and `/sign-in` explains why. The support
  router is split for the same reason: reading articles is public, asking needs a session.
- **The docs are the repository's own Markdown, bundled at build time.** `docs.pages.ts` names a file, or sections
  of one by heading, per page, and `?raw` imports through the `@repo` alias pull them in as their own chunks — so a
  copy's docs describe the code it runs, and nothing is fetched to read them. `docs.pages.test.ts` fails on a section
  that no longer exists, which is what catches a renamed heading. The Dockerfile copies `README.md`, `AGENTS.md`,
  `docs/` and `.env.example` into the build stage for this, and `.dockerignore` keeps only the pictures out.
- **Markdown is lexed by marked and drawn as React elements, never as HTML.** A raw HTML token is dropped and its
  entities decoded; `dangerouslySetInnerHTML` stays banned, and a link with any scheme but `http`, `https` or `mailto`
  is drawn as its text (`SAFE_SCHEME`). A link to a file a docs page shows goes to that page, any
  other repository path to the source browser, and a picture becomes its description with a link. Highlighting is
  lowlight's tree turned into spans, with every colour a token `contrast.test.ts` measures. `marked`, `lowlight` and
  `highlight.js` sit in their own `markdown` chunk, so the first load grew by the routes and the English strings,
  about 6 kB gzipped, and not by the renderer.
- **GitHub is read on request, never on a timer.** `GitHubReader` in `src/lib/site/` asks only when a page does,
  keeps each answer an hour, shares a request already on its way and keeps no failure; every call goes through
  `fetchJson`/`fetchRaw` and lands on the status page as GitHub. The code shown is the running release's tag
  (`release/v<version>`, then `v<version>` or the bare version), and the default branch only without one. A file
  is served only if the tree lists it, and a private repository is refused outright, because a host's token could
  otherwise read it out to anybody. Without `SITE_GITHUB_TOKEN` that is GitHub's 60 requests an hour per address,
  and on a shared host other customers spend the same 60, so the page can be refused before it asks once: the 502's
  log line then names the token (`gitHubAdvice`), as it does when GitHub refuses a token that has expired. The token
  is never sent anywhere but `api.github.com`, and `findLeak` treats it as a secret. **Visitors cannot make it ask
  GitHub without end.** The answers are shared and kept an hour, but each file not already held is a fresh download,
  so at most `SITE_LIMITS.freshFilesPerHour` (200, one cache's worth) are fetched an hour for everybody together,
  judged before the cache is touched so a refusal pushes out no file already held; past it a new file answers 503
  `source_busy`, and one address reads at most 60 files a minute (`SOURCE_LIMIT`). A 429, or a 403 outside the traffic
  calls, stops every request to GitHub for `pauseMinutes` (5), so reloads cannot add to a limit GitHub is enforcing; a
  403 from the traffic calls is a token without Administration read, and pauses nothing.
- **Traffic needs the token and is kept, the numbers do not.** GitHub holds 14 days of views and clones and wants
  Administration read for them; `githubtraffic` keeps a row per day for `SITE_LIMITS.trafficDaysKept` (365) under a
  TTL, written whenever the page reads them, so the chart reaches past a fortnight. Without a token, or with one
  GitHub refuses, the card says how to add one rather than drawing zeros.

**A link to the website unfurls as the bot.** Discord and every other site that previews a link read the page's
HTML and run none of its script, and the brand test keeps the bot's name out of `index.html`, so `serveDashboard`
fills the head as it sends the page (`readLinkPreview`, `withPreview` in `src/lib/site/linkPreview.util.ts`): the
bot's name as the title, the landing page's sentence (`strings.site.preview`), its banner across the card or its
picture beside the text, as PNG because not every unfurler reads WebP, and the page's own address under
`DASHBOARD_BASE_URL`. Three things about it are load-bearing: everything written is escaped, since the name is
whatever the owner typed; the head is filled through replacer functions, so a `$&` in a name stays literal; and the
page waits at most `PREVIEW_WAIT_MS` for Discord, then goes out with the name alone, and a preview that throws costs
the card and never the page.

**Only the website is indexable.** `security.ts` sends `X-Robots-Tag: noindex` on every path but `/`, `/docs`, a
docs page, `/source-code`, `/terms` and `/privacy` (`indexable`), and `robots.txt` says the same; a source file is
GitHub's to be found by, not this copy's. `serveDashboard` answers a path with a file extension under
`/source-code/` with the page rather than a 404, because `src/core/loader.ts` is a route there, not an asset.

**The language is chosen on the site and kept through sign-in.** `LanguageSelect` sits in the site's header and on
`/sign-in`, and writes the same `testify:locale` the Appearance screen does, so somebody who picks German on the
landing page signs in to a dashboard already in German. Everything the site draws is translated; the docs' bodies
are the repository's English, and a page read in another language says so (`docs.englishOnly`).

**Appearance belongs to the reader, so it needs no account.** `/appearance` sits outside `RequireAuth` under
`ReaderShell`, which draws it in the website for somebody signed out, or on a host with no dashboard, and in the
dashboard for somebody signed in; on a host with no dashboard it never asks `/auth/me`, which would only refuse. The
site's header links it with a palette icon and the footer by name. Below 640px the header holds only the links and that
icon, with the language reached through Appearance: measured at 320px in every language, the select did not fit
beside Spanish, Italian or Russian, and a link label that wraps reads as two links. Header links never wrap.

**A link followed out of the docs or the source leaves a way back.** `followTrails` in `lib/trail.ts` subscribes to
the router, so the page a link was followed from is recorded before React renders the page it leads to and
`TrailBack` can show "Back to …" on that page's first render; a trail recorded in an effect would arrive one render
late. Three things about it are load-bearing:

- **The trail belongs to the history entry**, keyed by `location.key` and kept in `sessionStorage`, so Back,
  Forward and a reload all find it again. What is read back must name a docs or source page, so nothing written into
  storage by hand becomes a link off the site.
- **The button goes back through history, not forward to the address** (`navigate(-1)`), which is what returns the
  reader to their place on the page — measured in a browser, a link followed from 7,694px down a docs page comes back
  to 7,694px. A modified click is left alone, so it opens the page afresh as any link would.
- **`ScrollRestoration` is mounted only on the site's pages** (`remembersScroll`), by `ScrollMemory` at the router's
  root. It returns a new page to its top on every change of address, and the dashboard's screens keep their filters,
  pages and tabs in the address, so mounted everywhere it would throw a reader to the top of the members list on each
  keystroke. The site's pages never write their own address.

**The landing page types real commands.** `Composer` is Discord's message box typing `/play`, `/remind me` and
`/warn create`, with the menu filled from the generated `docs/commands.md`. `composer.utils.test.ts` reads each
command's own file and fails on a command, option or prefix alias it types that the bot no longer declares. It holds
still on the finished line under reduced motion, stops while the tab is hidden, and says what it typed in words for
a screen reader, since the box itself is `aria-hidden`.

### The dashboard wears the bot's face

`GET /api/bot` returns the application's own profile and every brand surface reads it, so a fork looks like its
own bot without a line of CSS. Two things about it are easy to get wrong:

- **The banner is not in the READY payload.** `client.user.banner` is undefined until the user is fetched over
  REST, so `botIdentity()` fetches once and caches for an hour. A failed fetch still yields the avatar.
- **The bot's own picture and banner are always what is drawn, never a built-in logo.** There is no logo component:
  a fork's sign-in screen once wore the shield whenever `/api/bot` had not answered, which under `npm run dev:all`
  is every bot restart. `useBotLook()` answers with the live profile, or until it lands the picture, banner and
  colour it last gave, which `rememberBotLook` keeps in `localStorage` beside the name; `rememberedBotLook` reads
  back only `https://cdn.discordapp.com` addresses and a `#rrggbb` colour, because storage holds whatever was last
  written to it. The tab's icon becomes the same picture (`showBotIcon`). With nothing remembered, or a CDN that will
  not load, `BotMark` draws the bot's initial, and a picture that failed is tried again once the address changes.
- **A restart is waited out like a connection.** `useBot` keeps asking every two seconds for a minute while the
  answer is `bot_connecting` or the development proxy's `api_down`, rather than giving up after two quick retries.

The endpoint takes no session because the sign-in screen needs it before one exists; it carries nothing beyond
the public profile, and a test pins the exact key set so nothing private drifts into it.

### The browser is handed the minified bundle, and greeted when it looks

**A build ships no source maps.** `build.sourcemap` is `false`: with maps on, DevTools rebuilt the dashboard's whole
`src/` tree, file by file, from the `.map` beside every chunk. `npm run verify:bundle` fails the build on a `.map`
file or a `sourceMappingURL` comment (proved both ways), and `serveDashboard` refuses any `.map` it is asked for,
judged on the resolved file like the owner chunk. The repository is public, so this is tidiness rather than
secrecy — nothing the browser holds is secret, and the boundary stays server-side in `requireGuild`, `requireOwner`
and `reach.ts`.

**Zod is told not to probe for `eval`.** The first schema it builds tries `new Function`, which `script-src` refuses
with a violation on every page load. `src/lib/withoutEval.ts` sets `jitless`, and `manualChunks` puts it in the vendor
chunk beside Zod, because the shared schemas are built in a chunk that loads before the entry's own body runs;
`verify:bundle` fails if the setting leaves that chunk, and was proved to.

**The console greets, then warns.** `greetTheConsole` in `lib/consoleGreeting.ts` prints a welcome naming the bot, a
pointer to `/bug-report`, and a self-XSS warning: code pasted into DevTools runs with the reader's session and can
change their servers in their name. Three things about it are load-bearing:

- **It waits for i18next's `initialized`**, so a German reader is warned in German rather than in the fallback.
- **`%` is escaped**, because the console reads `%c` and `%s` as format codes and a bot's name is whatever its owner typed.
- **Its labels are filled blocks** in `--color-primary` and `--color-destructive` with white text — pairs
  `contrast.test.ts` already measures — because DevTools has its own light and dark themes that the page cannot see.

It is the one file `no-console` is switched off for.

### Vite has to pin React too, and for a worse symptom

The same hoisting breaks the browser. `discord-html-transcripts` needs React 18, so npm puts **18** at the root
and leaves the dashboard's **19** in `dashboard/node_modules` — and `@tanstack/react-query` and `react-router`,
hoisted to the root beside it, then resolve React 18 while the app renders with 19. Every hook in those packages
reads a null dispatcher: `Cannot read properties of null (reading 'useEffect')`, an "Invalid hook call" warning,
and a blank page. It afflicted `npm run dev:all` and the production bundle alike.

`dashboard/vite.config.ts` fixes it with `resolve.dedupe` plus explicit `react` / `react-dom` aliases resolved
through `createRequire(import.meta.url)`, so they find whichever copy the app itself imports rather than a
hardcoded path that breaks the day the hoisting changes.

**Nothing else catches this.** It type-checks, it lints, and the tests pin React themselves, so all 1567 pass
against a page that cannot mount. `npm run verify:bundle` is the guard: it reads `dashboard/dist/assets` and
fails if more than one React version is in there. `build:dashboard` runs it, so `npm run build` and CI both do.
