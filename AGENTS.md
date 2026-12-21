# AGENTS.md — working on Testify

Testify v2 is a multi-purpose Discord bot: a TypeScript rewrite of the original JavaScript bot, on discord.js v14,
MongoDB through Mongoose and Node ≥ 24.11, with a website and web dashboard served from the same process. Its defining
decision: **one command object serves both the slash and the prefix surface**, and `src/core/prefix.ts` is the only file
that knows prefix commands exist.

This file is the core every agent reads: the rules almost every change needs, and where the rest lives. The detail is in
[`docs/conventions/`](docs/conventions/README.md), one short file per topic. **Before changing an area, read its file
there**, and when a rule changes, change its file in the same commit. `CLAUDE.md` only imports this file.

## Finding your way

| To…                                                                  | Use                                                                               |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| find the file behind a command, alias, custom ID, event, job or URL  | `node .claude/skills/testify-map/scripts/find.mjs <name or path>`                 |
| read the convention on a subject                                     | `node .claude/skills/testify-map/scripts/section.mjs <words>`                     |
| see every convention file and when to read it                        | [`docs/conventions/README.md`](docs/conventions/README.md)                        |
| list everything a new command, panel, setting or screen must reach   | the `testify-new-feature` skill                                                   |
| verify a change, prove a test can fail, read a failing CI run        | the `testify-verify` skill                                                        |
| name a branch, commit, open a pull request                           | the `testify-branch-and-pr` skill                                                 |
| know what an npm script reads and writes before running it           | the `testify-scripts` skill                                                       |
| change a dependency, release, translate, check a screen in a browser | `testify-dependencies`, `testify-release`, `testify-i18n`, `testify-screen-check` |
| see every command, option and alias                                  | [`docs/commands.md`](docs/commands.md)                                            |

## Commands

| Command                 | What it does                                                                 |
| ----------------------- | ---------------------------------------------------------------------------- |
| `npm ci`                | Install. Never `npm install` unless the change is to dependencies            |
| `npm run dev`           | Development bot with hot reload, reading `.env.development`                  |
| `npm run dev:all`       | Bot and dashboard together                                                   |
| `npm run build`         | shared → bot to `dist/` → dashboard                                          |
| **`npm run check`**     | **typecheck → lint → format:check → test. Run before every commit**          |
| `npm run lint:fix`      | ESLint with fixes. Errors fail; warnings never do                            |
| `npm run commit`        | Guided commit that enforces the message format                               |
| `npm run docs:commands` | Regenerate `docs/commands.md` after a command changes                        |
| `npm run i18n:commands` | Regenerate `assets/locales/commands/en.json`, then translate the new strings |

Never start the bot, connect to a database or run a destructive script (`db:wipe`, `commands:clear`) unless asked.
Generated files are regenerated, never edited: `docs/commands.md`, `assets/locales/commands/en.json`,
`testify.config.schema.json` (`npm run config:schema`) and `docs/images/bot/` (`npm run docs:images`).

## Before every commit

1. `npm run check` passes. It is necessary, not sufficient: a broken loader glob compiles, passes every test and
   registers nothing.
2. After touching the loader, the build, file names or a `define*` contract: `npm run build`, then
   `node .claude/skills/testify-verify/scripts/dist-check.cjs`, which loads `dist/` and finds unrewritten aliases.
3. After touching dependencies: `rm -rf node_modules && npm ci` must still work.
4. A new enforcement test is proved able to fail: break the code, watch it go red, put it back (`prove-red.mjs`).

[verifying.md](docs/conventions/verifying.md) has the reasons and the full script list.

## Rules for the code

- **File suffixes are load-bearing.** `.command.ts`, `.event.ts` and `.menu.ts` are how the loader finds a file, so one
  without its suffix is never registered; helpers are `.util.ts`, `.types.ts`, `.constants.ts`, models `.schema.ts`.
  There is no `.slash.ts` or `.prefix.ts`. [naming.md](docs/conventions/naming.md)
- **Import by alias, never `../../`.** Commands, buttons, events, routes and jobs import a domain's barrel
  (`@lib/music`); `src/lib`, `src/core` and `src/database` import the module itself; a test imports the module under
  test by its own path. `tsconfig.json` is the one alias map, and `@testify/shared` is a package, never an alias.
  [imports.md](docs/conventions/imports.md)
- **A command is one file**, `export default defineCommand({ … })`, with its `category` from `CATEGORIES`. Gate it with
  the declarative fields (`guildOnly`, `permissions`, `botPermissions`, `cooldown`, `ownerOnly`, `private`), never
  checks in `run`. A command that posts where it is told calls `requirePostable` first.
  [adding-a-command.md](docs/conventions/adding-a-command.md)
- **Answer with `reply()` from `@lib/discord`**, never `interaction.reply`, and build embeds with `embed()`,
  `successEmbed()` and `errorEmbed()`, never `new EmbedBuilder()`.
- **Throw `UserFacingError` for anything the user can fix**; any other throw is a bug, logged with a reference the
  reader is shown. Never put a raw error in a message, and never swallow one in a `.catch` that only logs. Nothing after
  start-up may end the process. [errors.md](docs/conventions/errors.md)
- **Only `src/config/env.ts` reads `process.env`.** A new variable goes in its zod schema, both `.env*.example` files,
  `docker-compose.yml` and, if it is asked for, `scripts/setupQuestions.ts`. Never commit a token, a real ID or a
  password. [config.md](docs/conventions/config.md)
- **No `console`.** Log through `client.logger` with the error as `{ err: toError(error) }` and a message starting
  `[TAG]`; never log a token, a connection string or the environment. [logging.md](docs/conventions/logging.md)
- **No number Discord defined** (use discord.js's enums), durations as named constants, every promise awaited, every
  repeating timer through `TimerRegistry`. [style.md](docs/conventions/style.md)
- **Comments: none by default.** One sentence where the code cannot speak for itself; never narrate the change or
  restate the identifier. [style.md](docs/conventions/style.md#comments)

## Rules for Discord messages

- **A panel is a pure renderer** in `src/lib/<domain>/` **and a handler** in `src/buttons/`. Its state is in the custom
  ID (`customId()`, at most 100 characters) or re-read from the database, never on the client or in a module variable.
  An `ownerOnly` handler puts the user's ID last; every write re-reads first; someone else's data is shown read-only.
  [panels.md](docs/conventions/panels.md)
- **Components V2 goes through `containerMessage()`**, with `parts` typed `ContainerPart[]`. A V2 message cannot become
  an embed again, and holds at most 40 components. Anything showing typed text, a member or a role goes out through
  `withoutPings`; a role or everyone is pinged only when `allowedMentions` names it.
  [components-v2.md](docs/conventions/components-v2.md)

## Rules for data

- **Every per-server record carries `guildId`, and every query filters on it.** Seven things are global on purpose: the
  blacklist, the user profile, reminders, notification read state and thumbs up, analytics opt-outs, the owner's audit
  trail and the direct messages kept with it. In-memory state and cooldowns are keyed by server.
  [multi-guild.md](docs/conventions/multi-guild.md)
- **Commands and handlers use repositories, never models.** Money moves atomically (`$inc`, `debitWallet` with its
  result checked), the price is taken before the goods are given, and a cooldown or one-of slot is claimed in the update
  that checks it. [data.md](docs/conventions/data.md)
- **A feature's settings have their own schema and repository**, with a `purge<Feature>` that `purgeGuild` calls; a
  field naming a person is listed in `ERASURE`. A field added later is normalised on read, in one place.

## Rules for the dashboard and its API

- **`requireGuild` is the security boundary**: the guild id comes from the path only, and every input goes through
  `validate.ts`. A route asks the permission its command asks, and nothing on the web reaches further than Discord
  would. [require-guild.md](docs/conventions/dashboard/require-guild.md),
  [reach.md](docs/conventions/dashboard/reach.md)
- **The dashboard owns no logic.** It calls the same repositories and `*Actions.util.ts` as the commands, and every
  write records an audit entry after it succeeds. [rules.md](docs/conventions/dashboard/rules.md)
- **Every string comes from i18next in all eight languages**, and every colour, radius and duration from the tokens in
  `dashboard/src/index.css`. [i18n.md](docs/conventions/dashboard/i18n.md),
  [adding-a-screen.md](docs/conventions/dashboard/adding-a-screen.md)

## Rules for tests

`tests/` mirrors `src/`. Test the pure renderer rather than the handler, name the behaviour, cover the empty, stale and
someone-else's cases, and inject randomness. A test must be able to fail. A suite that needs MongoDB skips without it
(`describeWithMongo`) rather than passing, and every test runs on Windows, macOS and Linux.
[testing.md](docs/conventions/testing.md)

## Git

- **Commit messages are `type: Capitalized subject`**, at most 100 characters, with no scope, body or trailers; the
  types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `add`, `update` and `remove`. A hook
  enforces it. [git.md](docs/conventions/git.md)
- **One branch per piece of work**, `testify/<feature|bugfix|chore|docs>-<nn>`, cut from the latest `develop`.
- **Open a pull request only when asked**, and into `develop`; only a release goes into `main`.
  [ci.md](docs/conventions/ci.md) covers the workflows and releases.

## Before changing a feature

Read its file in [`docs/conventions/decisions/`](docs/conventions/decisions/README.md). Each one records what about the
feature is load-bearing, and most points name a bug that already happened. Some decisions are easy to undo by accident
and must not be:

- The help desk answers only with written articles; a model may pick an article, never write the answer.
- The bot never signs in to YouTube and nothing works around a refusal.
- `/eval` is never reachable from the web, and only `DISCORD_OWNER_IDS` opens anything owner-only.
- One command per job: no command that only forwards to another, and no typing an ID the bot could offer as a choice.

A feature a host can switch off declares every part it owns in `shared/src/botFeatures.ts`
([feature-switches.md](docs/conventions/decisions/feature-switches.md)).

## Working style

Verify rather than assume: read a dependency's source before theorising about it. Say plainly what could not be
verified. Own a mistake in a sentence and move on. Do the whole task, and name anything left undone and why. Prefer the
fix with no setup cost, since the bot runs on Windows, macOS and Linux with minimal installs. When a test disagrees with
the code, the code is not automatically wrong. [working-style.md](docs/conventions/working-style.md)
