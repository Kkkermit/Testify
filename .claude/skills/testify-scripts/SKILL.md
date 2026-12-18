---
name: testify-scripts
description: What each npm script in Testify reads and writes, which connect to Discord or a database, which are destructive, and which generated files must be regenerated rather than edited. Use when running, choosing or adding a script, or when docs/commands.md, a locale file, the config schema or the card images are out of date.
---

# Testify's scripts

All run with `tsx` from `scripts/`. `docs/conventions/verifying.md` is the short list. **Never run one marked live
unless the person asked**: it connects to Discord or a database.

## Generated files: regenerate, never edit by hand

| Script                   | Writes                            | When                                                                                          |
| ------------------------ | --------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run docs:commands`  | `docs/commands.md`                | any command, option, alias or description changed. **No test catches it going stale**         |
| `npm run i18n:commands`  | `assets/locales/commands/en.json` | the same; then translate the new keys (`testify-i18n`)                                        |
| `npm run config:schema`  | `testify.config.schema.json`      | the zod schema in `src/config/instance.ts` changed                                            |
| `npm run docs:images`    | `docs/images/bot/*`               | a card renderer in `src/lib/canvas/` changed                                                  |
| `npm run fonts:fallback` | `assets/fonts/fallback/*`         | a Noto or Twemoji version is bumped in `scripts/fallbackFonts.ts`; downloads ~120 MB from npm |

The first two load every command with nothing switched off (`scripts/registry.ts`). The suite fails when `en.json` or
the schema drift from the code.

## Live, or destructive

| Script                    | Does                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev` / `dev:all` | the development bot (reads `.env.development`); `dev:all` adds Vite on :5174, the API on :3000                                                               |
| `npm start`               | the production bot from `dist/`, reading `.env`                                                                                                              |
| `npm run commands:clear`  | deregisters every slash command. **Reads `.env`, so it clears the production bot** unless run as `npx cross-env NODE_ENV=development npm run commands:clear` |
| `npm run db:wipe`         | empties a database after its name is typed back; `-- --dev` or `-- --prod` skips the first question                                                          |
| `npm run db:wipe:dev`     | the same against `.env.development`'s database                                                                                                               |

`npm run dashboard:fixtures` is **not** live: Vite on fixture data, signed in as an owner, with no bot, database or
Discord. It is the safe way to look at a screen (`testify-screen-check`).

## Everything else

| Script                                                                   | Notes                                                                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `check`, `typecheck`, `lint`, `format`, `test`, `test:coverage`, `build` | see `testify-verify`. `lint -- --cache` is off by default on purpose                                 |
| `build:shared`                                                           | by hand after editing `shared/src`, before any `tsx` run but the dev bot                             |
| `verify:bundle`                                                          | `build:dashboard` runs it: two Reacts, source maps, the owner chunk, Zod's `jitless`, `light-dark()` |
| `commit`                                                                 | the guided commit; refuses a header past 100 characters as it is typed                               |
| `audit`                                                                  | `better-npm-audit` at high, reading `.nsprc`                                                         |
| `setup` (`-- --dev`)                                                     | interactive; writes `.env` (or `.env.development`) and optionally `testify.config.json`              |
| `secret`                                                                 | prints a session secret; `-- --write` puts it in `.env`, `-- --write --dev` in `.env.development`    |
| `music:setup`                                                            | downloads yt-dlp into `bin/`; re-runnable                                                            |
| `release:bump -- 2.7.0`                                                  | the five version files (`testify-release`)                                                           |

Never print, log or paste a value from `.env`; name the variable instead.

**Adding a script**: `scripts/<camelCase>.ts` with a one-line `/** */` header; export the pure parts and end with
`if (require.main === module) main();` so `tests/scripts/<name>.test.ts` can import them (`release.ts`,
`createSecret.ts`); add it to `package.json` and `docs/conventions/verifying.md`. Anything that downloads is opt-in,
never part of `npm ci`.
