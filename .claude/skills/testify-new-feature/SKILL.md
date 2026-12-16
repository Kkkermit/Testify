---
name: testify-new-feature
description: Checklist of every registry, generated file, translation, privacy note, access list and test a Testify change has to reach when it adds or changes a command, panel, right-click action, event, job, stored setting, environment variable or dashboard screen. Use when building or extending a feature, before opening its pull request, or when a convention test names something left unregistered.
---

# Adding to Testify, end to end

Most lines below have a test that fails when they are missed; this list saves finding them one red test at a time. Each
names the file in `docs/conventions/` that owns the rule. Read the feature's file in `decisions/` first if it has one.

## A command

- [ ] One `src/commands/<category>/<name>.command.ts`, `export default defineCommand({ … })`; near Discord's 100, fold
      it in with `asSubcommand` (`adding-a-command.md`). Gates are fields: `guildOnly`, `permissions`, `botPermissions`,
      `cooldown`, `ownerOnly`, `private`.
- [ ] `reply()`, `embed()`, `containerMessage()`; a reader's mistake is a `UserFacingError` (`errors.md`).
- [ ] Posts where told: `requirePostable` first; typed text, members or roles in a post: `withoutPings` or explicit
      `allowedMentions` (`components-v2.md`). Bounded options declare `min`/`max`/`choices`/`maxLength`; text the
      privacy notice says is not kept is `unlogged: true` (`logging.md`).
- [ ] `npm run docs:commands`, `npm run i18n:commands`, then translate the new keys (`testify-i18n`).
- [ ] Switchable by a host: listed under its feature in `shared/src/botFeatures.ts` with its buttons, events, jobs,
      routes, screens and articles (`decisions/feature-switches.md`).
- [ ] A help article in `assets/support/` if people will ask, and a paraphrase in the support eval
      (`decisions/support.md`). The dashboard's runner only through `ALLOWED_IN_DASHBOARD`, never an owner command
      (`dashboard/owner-console.md`).

## A panel, button or form

- [ ] Pure renderer in `src/lib/<domain>/`, handler in `src/buttons/`; copy the nearest row of `structure.md`'s panel
      table.
- [ ] State in the custom ID or re-read; re-read before every write; presser's id last when `ownerOnly` (`panels.md`).
- [ ] Pressable by anybody: `checkOpenControl`. Writes a restorable setting: wrapped in `recordsSettings`
      (`dashboard/changes.md`).

## Stored data

- [ ] Schema with `guildId` plus a repository; nothing else touches the model; money and slots move atomically
      (`multi-guild.md`, `data.md`).
- [ ] `purge<Feature>` called from `purgeGuild`, with a test, unless kept on purpose and the notice says so (`data.md`).
- [ ] Every field naming a person in `ERASURE` (`accountRepository.ts`); the privacy notice (`legal.*` in the dashboard
      locales) says what is kept and how long; `LegalPage.test.tsx` pins it.
- [ ] Read per message: a `ReadCache`; a new module-level cache resets in `tests/setup.ts`; a field added later is
      normalised on read (`data.md`, `testing.md`).

## Events, jobs, configuration

- [ ] `defineEvent`, client first (`adding-an-event.md`); a message handler's `order` relative to the prefix commands.
- [ ] A job in `src/jobs/`, started in `events/ready/scheduleJobs.event.ts`, listed by timer name in `botFeatures.ts`.
- [ ] An env variable: `src/config/env.ts`, both `.env*.example`, `scripts/setupQuestions.ts` if asked,
      `docker-compose.yml` (`config.md`). Non-secret per-copy settings: `testify.config.json`, then
      `npm run config:schema`.
- [ ] A limit both surfaces check lives in `shared/src`.

## A dashboard screen

- [ ] The six edits (`dashboard/adding-a-screen.md`): shared schema → route → one line in `src/api/routes/guilds.ts` →
      `dashboard/src/features/<name>/` → `routes.tsx` and `config/navigation.ts` → `FEATURE_SOURCES`,
      `config/features.ts`, `commands.utils.ts`.
- [ ] The route asks its command's permission; asking more than Manage Server goes in `ASKS_MORE`
      (`tests/api/accessWalk.test.ts`). Grantable: `ACCESS_AREAS` (`shared/src/access.ts`), `AREA_ROUTES`
      (`src/api/middleware/access.ts`) and `GRANTED`.
- [ ] Restorable: `RESTORABLE` (`shared/src/restore.ts`), its reader in `SETTING_READERS`, recorded with
      `auditSettings`.
- [ ] Strings in all eight locales, dates and numbers through `lib/datetime.ts` and `lib/intl.ts`, no colour or radius
      in a component; `PageHeader`'s `server`; read and write failures shown beside their control.
- [ ] Looked at in a real browser: `testify-screen-check`.

## Before the pull request

- [ ] Each new test proved able to fail, `npm run check`, and `dist-check.cjs` if a file name or `define*` changed
      (`testify-verify`).
- [ ] The rule's file in `docs/conventions/` updated where a rule changed; a new feature's load-bearing rules as one new
      file in `decisions/` (or `dashboard/`), listed in that folder's `README.md`. `AGENTS.md` only if every change
      needs the rule.
