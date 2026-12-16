---
name: testify-new-feature
description: Adding or changing a command, subcommand, button panel, right-click action, event, message handler, scheduled job, stored setting, environment variable or dashboard screen in Testify, with every registry, generated file, translation, privacy note and test the change also has to reach. A checklist that points at the AGENTS.md section owning each step. Use when building a feature or extending one, before opening a pull request for it, or when a convention test fails naming something that was not registered.
---

# Adding to Testify, end to end

A feature here is spread across layers on purpose (AGENTS.md §4), and most of the registries below have a test
that fails when one is missed. Work down the list for what the change contains; each line names where the rule
lives. Read the feature's own `###` in AGENTS.md §21 first if it has one.

## A command

- [ ] One file, `src/commands/<category>/<name>.command.ts`, `export default defineCommand({ … })` (§8). Near
      Discord's 100 top-level commands, fold it in as a subcommand with `asSubcommand` instead.
- [ ] Gates are declarative: `guildOnly`, `permissions`, `botPermissions`, `cooldown`, `ownerOnly`, `private`.
- [ ] Replies through `reply()`, embeds through `embed()`/`successEmbed()`/`errorEmbed()`, Components V2 through
      `containerMessage()` (§8, §11); a reader's mistake is a `UserFacingError` (§16).
- [ ] Posting to a channel it was told to: `requirePostable` first (§8). Free text, members or roles in the post:
      `withoutPings` or an explicit `allowedMentions` (§11).
- [ ] Options with bounds declare `min`/`max`/`choices`/`maxLength`; `OptionReader` holds the prefix to them.
      Text the privacy notice promises is not kept is `unlogged: true` (§15).
- [ ] `npm run docs:commands` and `npm run i18n:commands`, then add each new key to the seven other files in
      `assets/locales/commands/` (§21, "The bot speaks eight languages"). Code spans stay untranslated.
- [ ] If a host can switch the feature off, list the command (and its buttons, events, jobs, routes, screens and
      articles) under it in `shared/src/botFeatures.ts` (§21, "A host switches a feature off").
- [ ] A help article in `assets/support/` if people will ask about it (§21, "The support assistant"); add a
      paraphrase to the eval.
- [ ] Should it be on the dashboard's command runner? Only by adding it to `ALLOWED_IN_DASHBOARD`, never an
      owner command (§24, "The owner console").

## A panel, button or form

- [ ] A pure renderer in `src/lib/<domain>/<name>Panel.util.ts` and a handler in `src/buttons/<name>.ts` (§10). Copy
      the closest row of the panel table in §4.
- [ ] State in the custom ID or re-read from the database; re-read before every write; the presser's id last when
      `ownerOnly` (§10). Someone else's data is read-only.
- [ ] A control anybody may press runs `checkOpenControl` (§21, "The idea board").
- [ ] A settings panel that writes a restorable setting is wrapped in `recordsSettings([...], …)` (§24, "The
      changes page").

## Stored data

- [ ] A schema in `src/database/models/<name>.schema.ts` with `guildId` and a repository; commands never touch the
      model (§12, §13). Money and one-of slots move atomically.
- [ ] `purge<Feature>(guildId)` in the repository, called from `purgeGuild`, with a test — unless it is member
      records kept on purpose, and then the privacy notice says so (§13 rule 5).
- [ ] Every field naming a person is in `ERASURE` in `accountRepository.ts` (§21, "Delete my data").
- [ ] The privacy notice (`legal.*` in `dashboard/src/i18n/locales/*.json`) says what is kept and for how long;
      `LegalPage.test.tsx` pins the claims.
- [ ] A setting read on every message is in a `ReadCache` (§13 rule 8); a new module-level cache gets its reset in
      `tests/setup.ts` (§17).
- [ ] A field added later is normalised on read, with a test per field (§13 rule 7).

## Events, message handlers and jobs

- [ ] `src/events/<group>/<name>.event.ts` with `defineEvent`, client first (§9). Message handlers have an order;
      check where yours sits relative to the prefix commands.
- [ ] A job goes in `src/jobs/`, is started from `events/ready/scheduleJobs.event.ts` through `TimerRegistry`, and is
      listed by timer name under its feature in `botFeatures.ts` (§18, §21).

## Configuration

- [ ] An environment variable: the zod schema in `src/config/env.ts`, both `.env*.example` files with a comment,
      `scripts/setupQuestions.ts` if it should be asked, and `docker-compose.yml` (§14;
      `tests/config/setupFiles.test.ts` fails otherwise).
- [ ] Something that differs between copies but is not secret belongs in `testify.config.json`
      (`src/config/instance.ts`), then `npm run config:schema` (§14).
- [ ] A limit both the bot and the dashboard check lives in `shared/src` (§24, "Rules that carry over").

## A dashboard screen

- [ ] The six edits in order (§24, "Adding to the dashboard"; `docs/dashboard/guide.md` §7): shared schema → route →
      one line in `src/api/routes/guilds.ts` → `dashboard/src/features/<name>/` → `routes.tsx` and
      `config/navigation.ts` → `FEATURE_SOURCES`, `config/features.ts` and `commands.utils.ts`.
- [ ] The route asks what the command asks (`requirePermission`), and every channel or role it writes is reached
      by `requireReach` (§24, "Nothing on the web reaches further than Discord would"). A route asking more than
      Manage Server goes in `ASKS_MORE` in `tests/api/accessWalk.test.ts`.
- [ ] Grantable screens: an entry in `ACCESS_AREAS` (`shared/src/access.ts`) and its routes in `AREA_ROUTES`
      (`src/api/middleware/access.ts`), mirrored by `GRANTED` in the access walk.
- [ ] A restorable settings write is in `RESTORABLE` (`shared/src/restore.ts`) with its reader in
      `SETTING_READERS`, and audited with `auditSettings` (§24, "The changes page").
- [ ] Every string in all eight locale files, dates and numbers through `lib/datetime.ts` and `lib/intl.ts`, no
      colour or radius written in a component (§24).
- [ ] `PageHeader`'s `server` on a guild-scoped screen; read and write failures each shown (§24, "The owner
      console" on read failures, and refused writes beside their control).

## Before the pull request

- [ ] Tests for each new branch, each proved able to fail (`testify-verify`).
- [ ] `npm run check`; the loader smoke test and the alias grep if a file name, a glob or a `define*` changed.
- [ ] AGENTS.md updated where a rule changed, and a new feature's load-bearing rules written as one `###` in §21.
- [ ] Then `testify-branch-and-pr`.
