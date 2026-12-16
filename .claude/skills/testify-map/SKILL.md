---
name: testify-map
description: Finding your way around the Testify Discord bot repository. Where a command, button, event, right-click action, helper, repository, job, API route or dashboard screen lives, how to find the file behind a slash command, a custom ID or a dashboard URL, and which part of AGENTS.md covers which subject. Use when starting work in this repository, when asked where something is or how something works, or before adding or moving a file.
---

# Finding your way around Testify

`AGENTS.md` is the authority, and it is 4,000+ lines. Read §1–§7 once, then jump to the section a task needs. This
skill is the index: it says where to look, never what the rule is.

## Jump to a section

Section titles are stable; line numbers are not. Find one with `grep -n "^## \|^### " AGENTS.md`, then read from it.

| Subject                                                       | AGENTS.md                                                       |
| ------------------------------------------------------------- | --------------------------------------------------------------- |
| Setup, env, `testify.config.json`                             | §2, §14                                                         |
| Every npm script                                              | §3 (and the `testify-scripts` skill)                            |
| Folder layout, "where do I go to…"                            | §4, "Where to look for a given job"                             |
| Startup order, dispatch, sharding                             | §5                                                              |
| File suffixes the loader globs on                             | §6                                                              |
| Aliases, barrels, which side imports what                     | §7                                                              |
| Commands, events, panels, Components V2                       | §8–§11                                                          |
| Per-guild data, money, repositories, caches                   | §12, §13                                                        |
| Logging, log channels, startup output                         | §15                                                             |
| Errors and what the reader sees                               | §16                                                             |
| Tests, MongoDB suites, mutation                               | §17                                                             |
| Lint, comments, style                                         | §18                                                             |
| Branches, commits, pull requests                              | §19 (and `testify-branch-and-pr`)                               |
| CI, nightly, release, wiki workflows                          | §20 (and `testify-release`)                                     |
| Why a feature works the way it does                           | §21: one `###` per feature, titled with its rule                |
| Defects that must not come back                               | §22                                                             |
| The dashboard: security, screens, design, i18n                | §24, then `docs/dashboard/guide.md`                             |

Before changing a feature, find its `###` in §21 (`grep -n "^### " AGENTS.md | sed -n '/## 21/,/## 22/p'` or just
grep for the feature's name) and read it whole. Most of those bullets name a bug that already happened once.

## The layers

```
src/index.ts          entry: env → logger → client → database → loadEverything → publish commands → login
src/core/             framework: loader globs, command/button/menu/event contracts, checks, prefix, errors, logger
src/config/           constants and env.ts (the only reader of process.env); no runtime logic
src/commands/<cat>/   *.command.ts, one object for slash and prefix; subcommands/ folders are not scanned
src/buttons/          component handlers keyed by custom-ID prefix (no suffix)
src/menus/            *.menu.ts right-click actions
src/events/<group>/   *.event.ts; message/ holds message handlers only
src/lib/<domain>/     helpers behind a barrel per folder; pure renderers (*Panel/*Screen.util.ts) live here
src/database/         models/*.schema.ts and repositories/*.ts; nothing else touches a model
src/jobs/             scheduled jobs, started by events/ready/scheduleJobs.event.ts
src/api/              Hono: middleware/ (the security boundary), routes/, the website and dashboard API
shared/src/           @testify/shared: zod schemas, limits, botFeatures.ts, used by the API and the dashboard
dashboard/src/        Vite + React SPA: features/<name>/, components/, config/navigation.ts, i18n/
assets/support/       help articles; assets/locales/commands/ the command menus' translations
scripts/              tooling run with tsx (see testify-scripts)
tests/                mirrors src/; dashboard tests sit beside their code
```

## Finding the file behind something

| You have                         | Find it with                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------- |
| `/ban` or `t?ban`                | `grep -rln 'name: "ban"' src/commands`; an alias: `grep -rn '"ban"' src/commands` |
| `/fun dad-joke` (a subcommand)   | the parent's `asSubcommand(...)` import, under `src/commands/<cat>/subcommands/` |
| A custom ID such as `shop:buy:…` | `grep -rn '= "shop"' src/lib src/buttons` names its constant (`SHOP_ID`); the handler in `src/buttons/` has `id:` set to it |
| A right-click action's name      | `grep -rn 'name: "Warn"' src/menus`                                              |
| A gateway event                  | `grep -rln 'Events.GuildMemberAdd' src/events`                                   |
| A collection name                | `grep -rn 'model(' src/database/models` then the repository of the same name     |
| A dashboard URL                  | `dashboard/src/routes.tsx` for the page, `src/api/routes/guilds.ts` for its API  |
| An `/api/...` path               | `src/api/server.ts` and `src/api/routes/`                                        |
| A string on the dashboard        | `grep -rn "the text" dashboard/src/i18n/locales/en.json`, then its key            |
| A refusal every command shares   | `src/config/replies.ts`                                                          |
| Which feature owns a part        | `shared/src/botFeatures.ts` (`BOT_FEATURES`)                                     |
| A help article                   | `assets/support/<id>.md`                                                         |
| A scheduled job                  | `src/jobs/` and the timer name in `events/ready/scheduleJobs.event.ts`           |

`docs/commands.md` is the generated list of every command, option and alias: the quickest way to see the surface.

## Rules that decide where a new file goes

- **Suffix or it is never loaded.** `.command.ts`, `.event.ts`, `.menu.ts`, `.util.ts`, `.schema.ts`,
  `.types.ts`, `.constants.ts`; buttons, core and config are unsuffixed. `tests/core/conventions.test.ts` enforces it.
- **Import by alias, never `../../`.** Commands, buttons, events, routes and jobs import a domain's barrel
  (`@lib/music`); `src/lib`, `src/core` and `src/database` import the module itself; tests import the module
  under test by its own path.
- **Logic shared by a command and a button** goes in `src/lib/<domain>/*Actions.util.ts`; a panel is a pure
  renderer in `src/lib` plus a handler in `src/buttons`.
- **A limit both the bot and the dashboard check** lives in `shared/src`, not `src/lib`.
- **Nothing reads `process.env`** but `src/config/env.ts`.

## Other documents

`docs/README.md` indexes `docs/`. `docs/dashboard/guide.md` is the dashboard's practical detail (§24 wins where they
overlap). `docs/security.md` holds why each `overrides` pin exists. `docs/customising.md` covers
`testify.config.json`. `docs/wiki/` is published to the GitHub wiki and is a map into the rest, not a copy.
