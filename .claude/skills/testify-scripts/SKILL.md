---
name: testify-scripts
description: Every npm script and scripts/ tool in the Testify repository, what each one reads and writes, which need a .env, which touch Discord or the database, which are destructive, and which generated files must be regenerated rather than hand-edited. Use when running, choosing, changing or adding a script, when a generated file (docs/commands.md, assets/locales/commands/en.json, testify.config.schema.json, docs/images/bot) is out of date, or when asked what a command in package.json does.
---

# Testify's scripts

Every script is TypeScript run with `tsx`, in `scripts/`, which `no-console` does not cover. AGENTS.md §3 is the
short table; this is the long one, with what each touches.

**Never start the bot, or anything that connects to Discord or a database, unless the person asked.** The rows
marked _live_ below do one or both.

## Working on the code

| Script                  | Does                                                                                     | Notes |
| ----------------------- | ---------------------------------------------------------------------------------------- | ----- |
| `npm run check`         | typecheck → lint → format:check → test                                                   | Run before every commit. Several minutes |
| `npm run typecheck`     | `tsc --noEmit --incremental` for the bot, then the dashboard workspace                   | State kept in `node_modules/.cache/tsc` |
| `npm run lint`          | ESLint through `scripts/lintRunner.ts`; fails on errors, never on warnings               | `-- --cache` reuses results; off by default on purpose (§18) |
| `npm run lint:fix`      | The same with `--fix`                                                                    | |
| `npm run format`        | Prettier, writing                                                                        | `.claude/skills` is ignored |
| `npm run format:check`  | Prettier, checking                                                                       | |
| `npm test`              | Jest over the bot's and the dashboard's projects                                         | One file: `npx jest path/to/file.test.ts` |
| `npm run test:coverage` | Both projects against their thresholds                                                   | CI runs it |
| `npm run test:watch`    | Jest watch                                                                               | |
| `npm run build`         | shared → bot (`tsup`, then `tsc-alias`) → dashboard (then `verify:bundle`)                | Writes `dist/`, `shared/dist`, `dashboard/dist` |
| `npm run build:shared`  | Only `@testify/shared`                                                                   | Needed by hand after editing `shared/src` before any non-dev `tsx` run |
| `npm run verify:bundle` | Fails on two Reacts in the bundle, a source map, an owner chunk missing or imported statically, Zod's `jitless` leaving the vendor chunk, or `light-dark()` compiled away | `build:dashboard` runs it |
| `npm run commit`        | Guided commit in the `type: Capitalized subject` format, passed to git as argv           | Refuses a header past 100 characters as it is typed |
| `npm run audit`         | `better-npm-audit` at `high`, reading `.nsprc`                                           | CI and the nightly run it |

## Generated files: regenerate, never hand-edit

| Script                  | Writes                                         | Run when |
| ----------------------- | ---------------------------------------------- | -------- |
| `npm run docs:commands` | `docs/commands.md`                             | A command, option, alias, permission or description changed |
| `npm run i18n:commands` | `assets/locales/commands/en.json`              | The same; then add the new keys to the other seven languages (the suite names each missing one) |
| `npm run config:schema` | `testify.config.schema.json`                   | The instance config's zod schema in `src/config/instance.ts` changed |
| `npm run docs:images`   | `docs/images/bot/*`, drawn with invented members | A card renderer in `src/lib/canvas/` changed |

Each loads the registry with nothing switched off (`scripts/registry.ts`), so the output always lists every feature.
A test fails when `docs/commands.md`, `en.json` or the schema drift from the code, so regenerating is not optional.

## Running the bot and the dashboard (_live_)

| Script                       | Does |
| ---------------------------- | ---- |
| `npm run dev`                | Development bot, hot reload, `NODE_ENV=development` so it reads `.env.development`. Never remove `cross-env` from it |
| `npm run dev:all`            | Bot and dashboard together: the page on :5174, the API on :3000; Vite waits for `/api/health` (`scripts/waitForApi.ts`) |
| `npm run dashboard:dev`      | Vite alone, proxying `/api` to a bot already running |
| `npm run dashboard:fixtures` | Vite on fixture data, signed in as an owner, with no bot, database or Discord. The safe way to look at a screen |
| `npm start`                  | The production bot from `dist/`, reading `.env` |

To look at a dashboard screen without anything live, use `dashboard:fixtures` (see `docs/dashboard/guide.md` §3).

## Setup and one-off tools

| Script                   | Reads / writes | Notes |
| ------------------------ | -------------- | ----- |
| `npm run setup`          | Writes `.env` (`-- --dev`: `.env.development`) and optionally `testify.config.json` | Interactive; asks the questions in `scripts/setupQuestions.ts` and checks each answer as typed |
| `npm run secret`         | Prints a `DASHBOARD_SESSION_SECRET`; `-- --write` puts it in `.env`, `-- --write --dev` in `.env.development` | Rotating it signs everybody out, which is intended after a leak |
| `npm run music:setup`    | Downloads yt-dlp into `bin/` and reports FFmpeg | Network; re-runnable, never pinned |
| `npm run release:bump -- 2.7.0` | Writes the version into the five files a release bumps | The Prepare release workflow does this; see `testify-release` |
| `npm run commands:clear` | _Live._ Deregisters every slash command globally, and in `DISCORD_DEV_GUILD_ID` when set | Reads `.env`, so it clears the **production** bot unless run with `NODE_ENV=development` (`npx cross-env NODE_ENV=development npm run commands:clear`) |
| `npm run db:wipe`        | _Live, destructive._ Asks development or production, then which collections, then the database's name typed back | `-- --dev` or `-- --prod` skips the first question. Never run it unasked |
| `npm run db:wipe:dev`    | The same against `.env.development`'s database without asking which | |

## Secrets

`.env` and `.env.development` hold the token, the database URI and the session secret. Never print, log or paste
them, not even to debug a script; name the variable and where it is set instead. The examples
(`.env.example`, `.env.development.example`) are what get committed, with every variable explained.

## Adding a script

1. `scripts/<camelCase>.ts` with a one-line `/** */` header saying what it does.
2. Export the pure parts and keep I/O in `main()`, ending `if (require.main === module) main();`, so a test in
   `tests/scripts/<name>.test.ts` imports the functions without running anything (`createSecret.ts` and
   `release.ts` are the models).
3. Add it to `package.json` as `tsx scripts/<name>.ts`, and to the §3 table in AGENTS.md.
4. If it installs or downloads anything, make it opt-in: `npm ci` must never depend on a network fetch.
