<div align="center">

# The Testify dashboard

How the web dashboard is put together, how a screen gets built, and how it is proved.

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Hono](https://img.shields.io/badge/API-Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)](https://hono.dev)
[![Eight languages](https://img.shields.io/badge/i18n-8_languages-8b5cf6?style=for-the-badge&logo=i18next&logoColor=white)](#13-copy-and-languages)
[![WCAG 2.2, checked by axe](https://img.shields.io/badge/WCAG_2.2-axe_checked-16a34a?style=for-the-badge)](#15-accessibility)

<img alt="The server overview in the dark theme" src="screenshots/overview.png" width="85%">

</div>

Everything needed to work on the web dashboard: how it is put together, how a screen gets built, how styling
and components work, how the API is reached, how it is built and tested. Written so somebody new to it can make a
correct change.

Re-skinning it or reworking a flow? [§19](#19-the-design-system) is the full token reference and the order
to change things in, [§20](#20-user-journeys) is every journey end to end, and [§22](#22-checking-a-screen) is the
checklist a changed screen is held to.

> [!IMPORTANT]
> **§19 is a baseline, not a contract.** The design skills vendored in [`.claude/skills`](../../.claude/skills/README.md)
> now lead the dashboard's visual direction — where their guidance and the values recorded in §19 disagree, the
> skill wins and §19 is updated to describe what was built. Three things are architecture rather than aesthetics
> and do not move: tokens stay the single source (no hex in a `.tsx`), the accessibility floor in §15 only ever
> rises, and the CSP and security boundary in §9 are untouchable.

> [!IMPORTANT]
> [`../conventions/dashboard/`](../conventions/dashboard/README.md) holds the repo-wide rules, the security model and
> the reasoning behind them. **Where it and this file disagree, it wins.** This file is the practical detail; that one
> is the contract.

## Contents

1. [What it is, and what it is not](#1-what-it-is-and-what-it-is-not)
2. [The three workspaces](#2-the-three-workspaces)
3. [Running it](#3-running-it)
4. [Building it](#4-building-it)
5. [Directory layout](#5-directory-layout)
6. [How a screen is wired, end to end](#6-how-a-screen-is-wired-end-to-end)
7. [Adding a screen — the six edits](#7-adding-a-screen--the-six-edits)
8. [The API layer](#8-the-api-layer)
9. [Security](#9-security)
10. [Data fetching and writes](#10-data-fetching-and-writes)
11. [Components](#11-components)
12. [Styling](#12-styling)
13. [Copy and languages](#13-copy-and-languages)
14. [Navigation](#14-navigation)
15. [Accessibility](#15-accessibility)
16. [Testing](#16-testing)
17. [Traps that have bitten before](#17-traps-that-have-bitten-before)
18. [Current screens](#18-current-screens)
19. [The design system](#19-the-design-system)
20. [User journeys](#20-user-journeys)
21. [What is left out on purpose](#21-what-is-left-out-on-purpose)
22. [Checking a screen](#22-checking-a-screen)

## 1. What it is, and what it is not

A web dashboard for configuring Testify, served **from inside the bot process**. That single fact explains most
of the architecture:

- The API can read the live `discord.js` client cache, so a channel picker can grey out a channel the bot cannot
  post in **before** anybody saves a configuration that would silently do nothing.
- There is no "start the bot" button and there cannot be one — a stopped bot has nothing left to serve it.
- Sessions, OAuth and the bot's token all live in one process, so nothing has to be shared between services.

**It is off by default.** `DASHBOARD_ENABLED` is the switch. While it is false a bot-only install needs none of
the other `DASHBOARD_*` variables. Turning it on without `DISCORD_CLIENT_SECRET`, `DASHBOARD_BASE_URL` and
`DASHBOARD_SESSION_SECRET` fails at startup naming all three at once.

**The dashboard owns no domain logic.** It is a third surface onto the same domain as the slash commands and the
button panels — repositories and `src/lib/<domain>/*Actions.util.ts`. A validation rule that exists only in a route
handler is how two surfaces start disagreeing.

## 2. The three workspaces

```
src/api/       Hono routes, inside the bot process
shared/        @testify/shared — types and zod schemas both surfaces import
dashboard/     Vite + React + Tailwind SPA   ← you are here
```

`@testify/shared` is a real package and never a path alias, and only the built bot reads its build: everything else reads
`shared/src`. [`shared-package.md`](../conventions/dashboard/shared-package.md) says why, and what a stale build looks like.

## 3. Running it

| Command                      | What it does                                                         |
| ---------------------------- | -------------------------------------------------------------------- |
| `npm run dev:all`            | Bot and Vite together. The page is on :5174, the API on :3000        |
| `npm run dashboard:dev`      | Vite only — useful when the API is already up                        |
| `npm run dashboard:fixtures` | Vite on fixture data, signed in as an owner, with no bot or database |
| `npm run check`              | typecheck → lint → format:check → test, both projects                |
| `npm run test:coverage`      | Both projects, each against its own thresholds                       |

In development Vite proxies `/api` to the bot, so the browser only ever talks to one origin and session cookies
work with **no CORS configuration at all**. In production the API serves `dashboard/dist` from the same port.

**`dashboard:fixtures` is for looking, not for testing a change against the bot.** `dashboard/fixtures/server.ts`
starts Vite with a plugin that answers every `/api` call itself: `showcase.ts` first, a made-up busy bot whose owner
console figures follow the window and time zone asked for, then the test suite's own `handlers.ts` for every other
screen. `/auth/me` answers as an owner, so there is no sign-in. Nothing is saved, and a route nothing answers is a 404
named once in the terminal. The fixtures load through Vite, so an edit to one shows on the next request, and none of
it is in the build.

**`dev:all` is one supervisor process, and one Ctrl+C stops everything.** `scripts/devAll.ts` replaced
`concurrently` for a reason worth knowing: concurrently spawns every command through a shell — `cmd.exe /s /c`
on Windows, in `dist/lib/spawn.js` — and each of those batch layers stops to ask "Terminate batch job (Y/N)?"
when the console is interrupted. Two children meant two prompts and a bot left running. The supervisor spawns
the real binaries with `shell: false`, so there is no batch layer left to ask; children are `detached` so one
signal reaches the grandchildren `tsx watch` and Vite spawn, and a 5s grace timer kills anything that will not
go.

**It starts Vite only once the API answers**, and stops with a reason when the API never does.
[`workspaces.md`](../conventions/dashboard/workspaces.md) has the rest, and what a project folder synced by iCloud or Dropbox does to it.

## 4. Building it

```
npm run build
  → build:shared     tsc over shared/src
  → build:bot        tsup to dist/, then tsc-alias rewrites the @ specifiers
  → build:dashboard  vite build, then verify:bundle
```

**`npm run verify:bundle` is not optional.** It reads `dashboard/dist/assets` and fails if more than one React
version is in there — see [§17](#17-traps-that-have-bitten-before). `build:dashboard` runs it, so `npm run build`
and CI both do.

`vite.config.ts` does three things worth knowing:

- **`resolve.dedupe` plus explicit `react` / `react-dom` aliases**, so the page never runs two Reacts
  ([`react-pinning.md`](../conventions/dashboard/react-pinning.md)).
- **`manualChunks`** gives the docs' Markdown renderer and React a chunk each and everything else from `node_modules`
  a `vendor` chunk, so an app change does not invalidate the whole cache and no chunk passes Vite's 500 kB warning.
- An alias from `@testify/shared` to its **source**, so no build step sits between editing shared and seeing it.

## 5. Directory layout

Technical role first, then domain — the same rule as the bot. [`workspaces.md`](../conventions/dashboard/workspaces.md) has the tree and
every screen with its route.

| Folder             | Holds                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `app/`             | The shell, the sign-in and permission gates, the error screens, Undo and the leave guard   |
| `components/`      | `primitives/`, `form/` and `brand/`, shared by every screen ([§11](#11-components))        |
| `config/`          | `navigation.ts`, the sidebar as data, and `features.ts`, each feature's icon, hue and path |
| `features/<name>/` | The page, its `components/`, `use<Name>.ts`, `<name>.utils.ts` and `.types.ts`             |
| `hooks/`, `lib/`   | What more than one feature needs: reads and writes, formatting, paging, queries, tokens    |
| `test/`            | `handlers.ts` (MSW), `fixtures/`, `setup.ts`, `renderWithProviders.tsx`, `axe.ts`          |

**A page holds routing, loading and error branches and nothing else.** Anything with a rule in it — which tab a
URL means, what a page count is, which channels can be posted in — belongs in a `.utils.ts` beside it where it
can be tested without rendering. `features/levelling/` is the worked example: a 416-line file became a 45-line
page, four tabs, three shared components and two testable modules.

## 6. How a screen is wired, end to end

Take treasure as the shape to copy.

```
shared/src/treasure.ts          TREASURE_LIMITS, TreasureSettings, treasurePatch, treasureProblem
        ↓ imported by both
src/lib/economy/treasureActions.util.ts normaliseTreasure, readTreasure, applyTreasure, resetTreasure
        ↑ also called by src/buttons/treasure.ts (the Discord panel)
src/api/routes/treasure.ts      GET / PATCH / POST /reset — thin, no rules of its own
src/api/routes/guilds.ts        guilds.route("/:guildId/treasure", treasure)
        ↓ HTTP
dashboard/src/features/treasure/
    useTreasure.ts              the query and the mutations
    treasure.utils.ts           draftOf, draftProblem, isDirty, describeRate — pure, tested
    TreasurePage.tsx            routing, loading, error, and the form
    components/NumberField.tsx  anything repeated inside this feature
```

The two things that make this shape work:

- **Limits live in `@testify/shared`.** The browser form and the API validate against the same numbers. The web
  accepting a sixth boost role the Discord panel cannot render is exactly the drift this prevents.
- **`*Actions.util.ts` is the shared floor.** The Discord button handler and the HTTP route call the same
  function, so they cannot build two different things.

## 7. Adding a screen — the six edits

In this order. Copy treasure, tickets or the lottery rather than starting from a blank page.

**1. `shared/src/<name>.ts`** — the limits, the response shape, the zod patch schema and a `*Blocked` /
`*Problem` function giving the form its refusal wording. Export it from `shared/src/index.ts`.

Anything the bot already knows (an event list, a label map, a set of defaults) **moves** here and is re-exported
from `src/config/` or `src/lib/`, rather than being copied.

**2. `src/lib/<domain>/<name>Actions.util.ts`** — `normalise*` (defaults for an unconfigured guild), `read*`, `apply*`.
Point the existing Discord command or button at it in the same commit; that is the deduplication the whole
exercise is for.

**3. `src/api/routes/<name>.ts`** — read and write through the repository or the actions util, `auditChange`
after the write succeeds.

**4. `src/api/routes/guilds.ts`** — one `guilds.route("/:guildId/<name>", <name>)` line so it inherits
`requireGuild`, plus an entry in `FEATURE_SOURCES` in `src/lib/settings/featureStatus.util.ts` if the overview
grid should show it.

> [!WARNING]
> Step 4 is the one that **fails silently**. An unmounted sub-app falls through to the SPA catch-all and lands
> the browser back on the guild picker. A request cannot tell that apart from a refusal, because `requireGuild`
> answers first — so `tests/api/server.test.ts` reads Hono's route table instead. Add your paths there.

**5. `dashboard/src/features/<name>/`** — `use<Name>.ts`, then `<name>.utils.ts` for the rules, then the page.
Add the query key to `dashboard/src/lib/queries.ts`.

**6. The registries** — `src/routes.tsx` (one lazy import, one route), `config/navigation.ts` (one entry, in a
section), `config/features.ts` (the overview tile's path), and
`features/commands/commands.utils.ts` (so the command stops counting as Discord-only on `/commands`). If a host can
switch the feature off, the screen's path and its routes go under it in `shared/src/botFeatures.ts`, and the sidebar,
quick search and the route gate follow.

Then: a fixture in `src/test/fixtures/`, its MSW handler in `src/test/handlers.ts`, a `.utils.test.ts`, a page
test, and the API route test.

## 8. The API layer

`src/api/` is Hono, one file per feature in `routes/`.

**Every guild-scoped route is mounted under `guilds.ts`** so it inherits `requireGuild`. Owner routes sit behind
`requireOwner`.

The browser reaches it through `src/lib/api.ts`, which:

- prefixes `/api`
- sends `credentials: "include"` so the session cookie goes
- attaches the CSRF token on every mutating verb
- throws `ApiError` carrying the server's `code` and `message`, which pages render directly

```ts
import { api, ApiError } from "@/lib/api";

const settings = await api.get<TreasureSettings>(`/guilds/${guildId}/treasure`);
await api.patch<TreasureSettings>(`/guilds/${guildId}/treasure`, { enabled: false });
await api.delete<StickyList>(`/guilds/${guildId}/sticky/${channelId}`);
```

**`DELETE` carries its key in the path, never a body.** A proxy is free to drop a body on `DELETE` and some do.

## 9. Security

The rules live in three files, and a change to `src/api/` starts by reading them:

- [`security-layer.md`](../conventions/dashboard/security-layer.md) — headers, CSRF, the host check, rate limits, validation, cookies and
  sessions, and what breaks silently when each is changed.
- [`require-guild.md`](../conventions/dashboard/require-guild.md) — the boundary every server route sits behind: the guild id comes from the
  path only, the member is read live, and 404 comes before 403.
- [`reach.md`](../conventions/dashboard/reach.md) and [`access.md`](../conventions/dashboard/access.md) — each action asks what its command asks, and what somebody
  given single screens can reach.

What a screen's author meets most often:

- **Nothing reads `c.req.param()` or a raw body.** Everything goes through `validate.ts`, and every free-text field
  through `plainText` or `plainLine` from `@testify/shared`.
- **Every browser input goes through `sanitiseInput`** in `src/lib/sanitise.ts`: DOMPurify, with Discord's `<@123>` and
  `<#456>` held out as placeholders so they survive.
- **No `GET` may mutate anything**, because CSRF protection exempts them.
- **No user IDs in a response that does not need them.** `tests/api/noSecrets.test.ts` sweeps every response for
  secret-shaped keys.

## 10. Data fetching and writes

TanStack Query v5. Keys live in **`src/lib/queries.ts`** and nowhere else, so a rename cannot silently miss one.

```ts
export const keys = {
	guild: (id: string) => ({
		treasure: () => ["guild", id, "treasure"] as const,
		// …
	}),
};
```

### Writing a shared key

Every mutation writing a shared cache key goes through **`useDocumentMutation`** in `src/hooks/`, or
**`useOptimisticMutation(key, send, applyPatch, stale)`** when it shows its change before the answer lands. Each write
answers with the whole document, and the order those answers arrive says nothing about the order the server applied
them, so an answer is trusted only while it is the only write in flight:

```ts
return useDocumentMutation(keys.guild(guildId).treasure(), send, [keys.guild(guildId).overview()]);
```

The third argument is every other key the write makes stale.

### Three write shapes. Pick by the question, not by which is less code

| Shape                | When                                                   | Example               |
| -------------------- | ------------------------------------------------------ | --------------------- |
| **Write on change**  | Each control is an independent decision                | levelling, settings   |
| **Draft, then Save** | The settings are _one_ decision, half-applied is wrong | audit log, treasure   |
| **Explicit publish** | The write has a side effect in a public channel        | verification, tickets |

The third is the one people get wrong. Choosing a channel must **not** post a panel into it — posting is its own
button carrying `publish: true`, and those pages are never optimistic, because a control that moved before the
server agreed would be claiming a message had been sent that may not have been.

[`rules.md`](../conventions/dashboard/rules.md) has the rest: lists replaced whole, `useDraft` for a draft of a saved value, `savesOnLeave` for a
field saved when it is left, a refusal beside the row that caused it, and an audit record after every write.

## 11. Components

**Before writing a local `Row`, `Figure` or picker in a feature directory, check `components/primitives`.**
Three files with their own segmented control is three places to fix an `aria-pressed` bug.

### Primitives

| Component                                                    | Notes                                                                      |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `Card`                                                       | `padding="none" \| "compact" \| "default"`. `cardClass()` for an `<li>`    |
| `Button`                                                     | `variant="primary" \| "secondary" \| "ghost" \| "destructive"`             |
| `Badge`                                                      | `tone="muted" \| "success" \| "warning" \| "danger"`                       |
| `StatTile`                                                   | Takes an **icon component**, not an element: `icon={Coins}`                |
| `PageHeader`                                                 | `title`, `subtitle`, `action`, `server` — a breadcrumb, `back` — a link up |
| `EmptyState`                                                 | Takes an **element**: `icon={<History size={28} />}`                       |
| `Skeleton`                                                   | What `isPending` returns                                                   |
| `Avatar`                                                     | Circular image with a lettered fallback — servers and people alike         |
| `Pager`                                                      | Numbered pages with First and Last; `more` for a list with no total yet    |
| `CursorTrail` (`lib/paging`)                                 | A cursor list's pages for `Pager`: `trailPages`, `turnTo`, `cursorAt`      |
| `Summary`                                                    | The one sentence under a page's header saying what the feature does now    |
| `TabBar`, `SegmentedControl`, `DataList`/`Figure`, `Tooltip` |                                                                            |
| `ChartReadout`                                               | Wraps a chart's cells; each says what it shows in `data-readout`           |

### Form

| Component                    | Notes                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Field`                      | The one labelled-control wrapper. `htmlFor` given → `<div>` + sibling `<label>`; omitted → wrapping `<label>` |
| `ChannelPicker`              | Filters to postable kinds, disables what the bot cannot post in                                               |
| `RoleChecklist`, `CheckList` | Multi-select lists                                                                                            |
| `Toggle`                     | A real checkbox with `role="switch"`; `hideLabel` for a labelled row                                          |
| `SavingIndicator`            | `savingStateOf(busy, succeeded)`                                                                              |
| `Warning`                    | Every refusal and hierarchy warning                                                                           |
| `SettingRows`                | One panel of rows divided by hairlines; `title`, `description`, `action`, and `onSubmit` to make it a form    |
| `FieldGroup`                 | A row's name over several controls; `named={false}` when the control inside already carries the name          |
| `RowActions`                 | A panel's buttons, under the controls; centred when nothing sits above them but the heading                   |
| `fieldStyles.ts`             | `FIELD` `LABEL` `SELECT` `FIELD_GROUP` `CHECK_ROW` `SCROLL_LIST`                                              |

### A feature page is a summary over rows

Every server screen reads the same way: `PageHeader`, then a `Summary` saying in one sentence what the feature does
right now, then its settings as `SettingRows`, one panel per decision. A list page keeps its list and gains only the
summary. Five things about the rows are easy to get wrong:

- **Inside `SettingRows`, `Field`, `Toggle`, `CheckList`, `FieldGroup` and `RowActions` become rows by themselves**,
  through the `RowLayout` context: the name in an 18rem column on the left, the control on the right. Nothing is
  passed to them. `RowLayout.Provider value={false}` puts a form back to stacked fields inside a row.
- **The panel pads and divides its direct children**, so each child is one row. A bordered list — a `DividedList`, a
  table — goes inside a plain `<div>`, or it is padded and divided twice; a `<form>` as a child is one row however
  many fields it holds, which is why the panel takes `onSubmit` instead.
- **The summary is a rule in `<name>.utils.ts`**, tested like any other, because it is where a page states a fact
  the reader acts on. It leads with the gravest state that is still true, and it is written as a sentence in every
  language — a count alone ("1 switched off here") is a fragment.
- **A refusal lands in the panel that caused it.** A page with several panels tracks which one wrote last and renders
  the error there, never once per panel and never at the foot of the page.
- **Anything that posts shows the post beside its editor**, through `PostPreview`, in the bot's own name and
  picture. A post whose words are the bot's own, like a giveaway's, reads them from `@testify/shared`, where the bot
  reads them too, so the preview cannot drift from what is sent.
- **Beside the preview, `SendTest`** sends the draft to the reader's own direct messages. It reads the server from
  the route, takes a `TestPost` and disables itself while the message is blank; the line beside it is its status and
  every refusal (`sendTestStatus`). A post whose controls cannot work in a direct message, a ticket panel or a
  giveaway, does not get one.

### Tooltips and charts

**Anything a tooltip says is an addition to a control that already has its own accessible name**
([`tooltips.md`](../conventions/dashboard/tooltips.md)). A chart's cells are not controls, so it takes `ChartReadout` instead, one box for the
whole chart: give each cell `data-readout="14 Nov: 1,115"`, the chart a `label` (its caption), `column` for bars, `slide`
unless the chart scrolls sideways itself, and `columns` for a grid. Never a `title` on a cell: a phone never shows one.
[`charts.md`](../conventions/dashboard/charts.md) has the rules.

### Deleting and leaving

| Piece          | Use it for                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `useUndo()`    | Any delete: `schedule({ key, label, commit })`, and filter rows by `isHidden(key)`. Never `mutate` |
|                | An optional `refusal(error)` words a refusal the page knows better, as AutoMod's rule removal does |
| `<LeaveGuard>` | Any screen that holds a draft until Save: `<LeaveGuard when={dirty && !saving} />`                 |

A key is unique across the app — `role-menu:${guildId}:${id}` — and a waiting delete still counts against a limit
or a taken channel until it has gone.

## 12. Styling

Tailwind v4, CSS-first. **Everything comes from `@theme` in `src/index.css`**: no component writes a colour, a radius, a
duration or its own card padding, which is what makes a fork's rebrand one file. [§19](#19-the-design-system) is the
reference, and [`adding-a-screen.md`](../conventions/dashboard/adding-a-screen.md) says what went wrong wherever one of these was broken:
margins between siblings, a grid of panels without `items-start`, native controls restyled per call site.

`cn()` in `src/lib/cn.ts` is clsx + tailwind-merge — use it wherever classes are conditional or merged.

## 13. Copy and languages

Every string the dashboard renders comes from `src/i18n/locales/*.json`. English is the source; Spanish, German,
French, Italian, Russian, Dutch and Japanese are translated from it. Keys are typed, so a mistyped one is a compile error rather than a screen
rendering `nav.serrvers`.

Writing a screen:

```tsx
const { t } = useTranslation();
…
<PageHeader title={t("levelling.title")} subtitle={t("levelling.subtitle")} />
```

[`i18n.md`](../conventions/dashboard/i18n.md) has the rules, each with a test behind it, and the steps for adding a language. The four that catch
people first:

1. **A module-level map holds keys, not text**, because it is built before a locale exists. Type the table
   `Record<X, TranslationKey>` and translate where it is read.
2. **Spell keys out.** ``t(`section.${name}`)`` compiles and then hides the key from every search.
3. **Counts use `{{count, number}}`**, and plurals are `_one` / `_other` keys, with `_few` and `_many` where a language
   needs them.
4. **Dates, numbers and units go through `lib/datetime.ts` and `lib/intl.ts`**, never `toLocaleString()`.

**What is deliberately not translated:** anything a server has typed itself — a welcome message, a ticket panel,
a role name — and the repository's own Markdown on the docs pages, which say so in any other language.

## 14. Navigation

`config/navigation.ts` is the sidebar **as data**. A new screen is one entry there and one route; the icon rail,
tooltips, active marker and mobile drawer all follow.

```ts
export interface NavGroup {
	heading?: string;
	items: NavItem[]; // always visible
	sections?: NavSection[]; // collapsible
}
```

[`responsiveness.md`](../conventions/dashboard/responsiveness.md) says which screens each section holds, why the sidebar never lists a server's
channels, and what each width does: a drawer below `md`, an icon-only rail from `md`, the full sidebar from `lg`. At the
rail the labels are `sr-only`, never `hidden`, or every link there is named nothing. `navigation.test.ts` pins the full
set of paths, refuses a section of one screen, and refuses two screens in one section sharing an icon.

## 15. Accessibility

`jest-axe` runs on every page-level test through `expectNoViolations`, which catches perhaps 40% of issues.
[`accessibility.md`](../conventions/dashboard/accessibility.md) lists what it does not catch and was built by hand — the route announcer, a
field's problem tied to its field, where focus goes — and the manual passes are in [§22](#22-checking-a-screen).

## 16. Testing

Jest + Testing Library + MSW. Coverage thresholds **75/75/75/75**.

- **`src/test/fixtures/`** — the fake answers, one file per section of the sidebar (`community.ts`,
  `moderation.ts` …) plus `session.ts`, `owner.ts` and `bot.ts`, each typed against `@testify/shared`.
- **`src/test/handlers.ts`** — the default MSW handlers that serve them. Add a screen's fixture and its handler;
  page tests override with `server.use(...)` for the case under test.
- **`src/test/renderWithProviders.tsx`** — `renderWithProviders(<Page />, { route, path })`, returning the
  query `client` so a test can await `client.isMutating()`.
- **`src/test/axe.ts`** — `expectNoViolations(container)`.

What good tests here look like:

- **Test the `.utils.ts`, not the rendering**, wherever the rule can be lifted out.
- **Name the behaviour, not the implementation.**
- **A comment above a test should name the bug it prevents.**
- **Cover the degenerate cases**: empty list, unconfigured server, page past the end, someone else's data.
- **A test must be able to fail.** Introduce the violation, watch it go red, revert. A convention test that
  passes vacuously is worse than none.

> [!NOTE]
> **`npm run check` passing is necessary but not sufficient.** jsdom evaluates no CSS, so every breakpoint,
> `sr-only`-vs-`hidden` and overflow question needs a real browser.
> `.claude/skills/testify-screen-check/scripts/sweep.mjs` walks screens on fixture data wherever Playwright is
> installed ([§22](#22-checking-a-screen)). For a check of your own, route `**/api/**` to fixtures, listen for
> `pageerror`, and assert on `getClientRects().length` for "is it actually visible".

## 17. Traps that have bitten before

**React gets hoisted, and it breaks the browser silently.** The page goes blank with
`Cannot read properties of null (reading 'useEffect')`, while everything type-checks and every test passes.
**`npm run verify:bundle` is the only guard** ([`react-pinning.md`](../conventions/dashboard/react-pinning.md)).

**Two modules differing only by case** are one file on macOS and Windows, two on Linux and CI.
`tests/core/conventions.test.ts` names the pair.

**An unmounted sub-app looks exactly like a permission refusal**: [§7](#7-adding-a-screen--the-six-edits), step 4.

**The dashboard's Jest config earns its comments**: [`jest-config.md`](../conventions/dashboard/jest-config.md) before changing it.

**Prettier reflows what a script inserted.** When patching a file programmatically, re-read it afterwards —
indentation you matched on may already have changed.

**A component mounted in two parents inherits the rhythm of neither reliably.** A page returning a bare
fragment gets its vertical spacing from `AppShell`'s `flex flex-col gap-6` content column. `TabContent` is a
plain `<div>`, so the same component mounted as an owner console tab gets **zero** — `CommandsPage` shipped
that way and every gap on the commands tab collapsed while `/commands` looked right, which is the confusing
half: one component, two mounts, only one of them wrong.

The rule: **anything mounted in more than one place owns its own rhythm.** Wrapping the page's fragment in
`flex flex-col gap-6` is invisible under `AppShell` — a single child of a gap column spaces identically — and
supplies the gaps everywhere else. `OwnerPage.test.tsx` asserts every tab's panel root carries a `flex-col` and
a gap; jsdom computes no styles, so it pins the class and a browser measurement confirmed the 24px.

## 18. Current screens

[`workspaces.md`](../conventions/dashboard/workspaces.md) lists every route and what it shows. Verification has its own API route and
`useVerification.ts` but no page of its own: it is a section of `/settings`, one of the seven in
`features/settings/sections/`, because a join gate is one control rather than a screen.

A screen nested under another (`…/members/:userId` under `…/members`) needs `exact: false` on the parent's nav entry, or
the sidebar section collapses the moment you open it.

The owner console, and what it is allowed to know, is [`owner-console.md`](../conventions/dashboard/owner-console.md). Every surface that wears
the bot's own picture, banner and name follows [`bot-face.md`](../conventions/dashboard/bot-face.md): there is no built-in logo to fall back to,
and one must not be added.

## 19. The design system

§12 is the short rule — everything comes from `@theme` in `src/index.css`. This section is the reference behind
it: every token that exists, what each one is for, and the order to change them in. **If you are re-skinning the
dashboard, work through [19.10](#1910-re-skinning-the-order-to-do-it-in) rather than grepping for hex values.**

### 19.1 Where each visual decision lives

One place per decision. If you find yourself editing a screen to change how something looks, you are probably in
the wrong file.

| Decision                        | Lives in                                              | Blast radius                            |
| ------------------------------- | ----------------------------------------------------- | --------------------------------------- |
| Any colour                      | `@theme` in `src/index.css`                           | Everything                              |
| Corner radius                   | `--radius-*`                                          | Everything                              |
| Font family                     | `--font-display`, `--font-mono`                       | Everything                              |
| Animation and easing            | `--animate-*`, `--ease-out-soft`, `@utility motion-*` | Everything                              |
| Card surface, border, padding   | `components/primitives/Card.tsx`                      | Every card                              |
| Button shape and variants       | `components/primitives/Button.tsx`                    | Every button                            |
| Page title size and header slot | `components/primitives/PageHeader.tsx`                | Every page                              |
| Labelled-control spacing        | `components/form/fieldStyles.ts`                      | Every form row                          |
| Page width and vertical rhythm  | `app/AppShell.tsx`                                    | Every page                              |
| A feature's icon and path       | `config/features.ts`                                  | Overview grid, anywhere a feature shows |
| Sidebar shape and grouping      | `config/navigation.ts`                                | Sidebar, rail, drawer                   |
| Native control appearance       | `@layer base` in `src/index.css`                      | Selects, checkboxes, scrollbars         |

### 19.2 The palette

Names are **roles, not colours**. `--color-destructive` is red today; the name still reads correctly if a fork
makes it orange. Renaming a token to its hue is how a palette stops being swappable.

Every value is `light-dark(light, dark)`, so one line carries both themes and neither can be edited without the
other in view. The palette is a graphite dark theme and a cool grey light one, with plum as the accent.

| Token                        | Dark                                                                         | Light                                                                        | What it is for                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `--color-background`         | ![](https://img.shields.io/badge/%20-%20-1f2125?style=flat-square) `#1f2125` | ![](https://img.shields.io/badge/%20-%20-f2f3f6?style=flat-square) `#f2f3f6` | The page. Everything else sits on it                                               |
| `--color-foreground`         | ![](https://img.shields.io/badge/%20-%20-eceef1?style=flat-square) `#eceef1` | ![](https://img.shields.io/badge/%20-%20-1b1e24?style=flat-square) `#1b1e24` | Body text, headings, an active icon                                                |
| `--color-sidebar`            | ![](https://img.shields.io/badge/%20-%20-191b1f?style=flat-square) `#191b1f` | ![](https://img.shields.io/badge/%20-%20-e7e9ee?style=flat-square) `#e7e9ee` | The sidebar, a step back from the page as Discord's own column is                  |
| `--color-muted`              | ![](https://img.shields.io/badge/%20-%20-33363c?style=flat-square) `#33363c` | ![](https://img.shields.io/badge/%20-%20-e7e9ee?style=flat-square) `#e7e9ee` | A recessed fill: secondary buttons, hover states, icon tiles                       |
| `--color-muted-foreground`   | ![](https://img.shields.io/badge/%20-%20-a2a7b0?style=flat-square) `#a2a7b0` | ![](https://img.shields.io/badge/%20-%20-565d6b?style=flat-square) `#565d6b` | Secondary text, meta lines, an inactive icon                                       |
| `--color-card`               | ![](https://img.shields.io/badge/%20-%20-282b30?style=flat-square) `#282b30` | ![](https://img.shields.io/badge/%20-%20-ffffff?style=flat-square) `#ffffff` | Every card and panel surface                                                       |
| `--color-popover`            | ![](https://img.shields.io/badge/%20-%20-2e3137?style=flat-square) `#2e3137` | ![](https://img.shields.io/badge/%20-%20-ffffff?style=flat-square) `#ffffff` | Anything floating: tooltips, native `<option>` lists                               |
| `--color-border`             | ![](https://img.shields.io/badge/%20-%20-383c43?style=flat-square) `#383c43` | ![](https://img.shields.io/badge/%20-%20-d9dde4?style=flat-square) `#d9dde4` | Card borders, dividers, table rules                                                |
| `--color-input`              | ![](https://img.shields.io/badge/%20-%20-7d838e?style=flat-square) `#7d838e` | ![](https://img.shields.io/badge/%20-%20-767d8a?style=flat-square) `#767d8a` | Field borders — further from the page than a divider, so a control looks touchable |
| `--color-primary`            | ![](https://img.shields.io/badge/%20-%20-c53f9a?style=flat-square) `#c53f9a` | ![](https://img.shields.io/badge/%20-%20-8a2a6b?style=flat-square) `#8a2a6b` | The one action colour: primary buttons, the active nav marker                      |
| `--color-primary-foreground` | ![](https://img.shields.io/badge/%20-%20-ffffff?style=flat-square) `#ffffff` | ![](https://img.shields.io/badge/%20-%20-ffffff?style=flat-square) `#ffffff` | Text on primary                                                                    |
| `--color-accent`             | ![](https://img.shields.io/badge/%20-%20-e08ac4?style=flat-square) `#e08ac4` | ![](https://img.shields.io/badge/%20-%20-7a2260?style=flat-square) `#7a2260` | **Every accent colour that is text**: links, live state                            |
| `--color-accent-wash`        | ![](https://img.shields.io/badge/%20-%20-3a2433?style=flat-square) `#3a2433` | ![](https://img.shields.io/badge/%20-%20-f6e9f2?style=flat-square) `#f6e9f2` | Behind a chosen row or chip, under accent text                                     |
| `--color-ring`               | ![](https://img.shields.io/badge/%20-%20-e08ac4?style=flat-square) `#e08ac4` | ![](https://img.shields.io/badge/%20-%20-8a2a6b?style=flat-square) `#8a2a6b` | The focus ring, and nothing else                                                   |
| `--color-success`            | ![](https://img.shields.io/badge/%20-%20-3ddc97?style=flat-square) `#3ddc97` | ![](https://img.shields.io/badge/%20-%20-047857?style=flat-square) `#047857` | Saved, connected, healthy                                                          |
| `--color-warning`            | ![](https://img.shields.io/badge/%20-%20-fbbf24?style=flat-square) `#fbbf24` | ![](https://img.shields.io/badge/%20-%20-955b06?style=flat-square) `#955b06` | A missing permission, a hierarchy problem, "nothing set up"                        |
| `--color-destructive`        | ![](https://img.shields.io/badge/%20-%20-dc2626?style=flat-square) `#dc2626` | ![](https://img.shields.io/badge/%20-%20-b91c1c?style=flat-square) `#b91c1c` | Delete, leave, block — as a **fill**, always with white on it                      |
| `--color-destructive-text`   | ![](https://img.shields.io/badge/%20-%20-f87777?style=flat-square) `#f87777` | ![](https://img.shields.io/badge/%20-%20-b91c1c?style=flat-square) `#b91c1c` | The same meaning as **text**. One token cannot be legible as both                  |

Two conventions worth keeping:

- **`--color-input` is further from the page than `--color-border` on purpose** — lighter in dark, darker in
  light. A field that borrows the divider colour reads as a label. If the two converge in a rewrite, every form
  goes flat.
- **`--color-ring` is for focus alone** — `:focus-visible` in the base layer, and the option a search has reached. Keeping it separate from
  `--color-accent` means a rebrand can make the focus ring louder than the brand without touching links.

**The accent is the reader's to change.** Appearance offers the twelve accents as swatches and a colour of the
reader's own, picked or typed as a hex code, RGB or HSL. A colour of their own is fitted to each theme by
`customAccent` (`lib/customAccent.ts`), which darkens or lightens it only as far as the thresholds above need, and is
worn through `[data-accent="custom"]`. Nothing on a screen may assume the accent is plum: draw with `primary`,
`accent`, `accent-wash` and `ring`, never with a hue.

### 19.3 Hues

Six colours, each naming a part of the bot. A feature or command category wears its hue **on its icon only**, over
the neutral `bg-muted` tile, so the Commands page and the overview's feature grid sort themselves by kind at a glance
while the accent stays the one colour for what can be pressed. The groups follow the sidebar's sections.

| Token                   | Light     | Dark      | What it names                                               |
| ----------------------- | --------- | --------- | ----------------------------------------------------------- |
| `--color-hue-green`     | `#047857` | `#3ddc97` | Community: welcome, birthdays, levelling, role menus, ideas |
| `--color-hue-blue`      | `#1d4ed8` | `#60a5fa` | Messages, stats and information: sticky, scheduled, `info`  |
| `--color-hue-red`       | `#b91c1c` | `#f87171` | Moderation and support: automod, cases, tickets, `owner`    |
| `--color-hue-amber`     | `#a16207` | `#fbbf24` | Money: the economy, the casino, the lottery, treasure       |
| `--color-hue-pink`      | `#be185d` | `#f472b6` | Entertainment: music and giveaways                          |
| `--color-hue-violet`    | `#6d28d9` | `#a78bfa` | Games: `fun` and `games`                                    |
| `text-muted-foreground` | —         | —         | The bot's own settings: `settings`, `developer`             |

`config/features.ts` holds the mapping. `features.test.ts` fails if the categories fall into fewer hues than there are,
or one reaches for a colour that is not measured. Stat tiles colour their icon with a `tint`, and the owner console's
usage panels each draw their bars in a hue at `/20`. Lettered avatars (`lib/tint.ts`), code highlighting and the docs'
important note read the same tokens.

Each is a **text colour at AA on a card** and at 3:1 on the recessed fill an icon sits on, in both themes;
`contrast.test.ts` measures every one. A wash of the hue behind the icon is what made a page of twenty tiles loud, so
the tile stays `bg-muted`.

`featureLook()` falls back to a neutral icon for a key it has never seen, so the API can ship a feature before
the dashboard knows about it and the grid renders a row rather than a hole. There is a test pinning that.

### 19.4 Type

**Two faces, both self-hosted, split by script.** Rubik is the whole interface, headings included, at a heavier
weight rather than in a second family; its rounded corners sit close to Discord's own type, which is the thing
every screen is configuring. Fira Mono marks what is typed literally: ids, placeholders such as `{user}`, code.

| Token            | Face      | Job                                                 |
| ---------------- | --------- | --------------------------------------------------- |
| `--font-sans`    | Rubik     | Everything that is prose or a control               |
| `--font-display` | Rubik     | The page title, every card heading, the brand       |
| `--font-mono`    | Fira Mono | Ids, placeholders, a command name, code in the docs |

Each face is three files, Latin, Latin Extended and Cyrillic, each with its `unicode-range`, so a reader only
downloads the scripts their language uses and Russian gets Cyrillic from the same family. Japanese has no file here:
a Japanese face is several megabytes, so it falls through `system-ui` to the reader's own (Hiragino, Yu Gothic,
Noto Sans JP), which is what every other Japanese page they read uses. Rubik is variable from
300 to 900; Fira Mono ships 400 and 700. Only Rubik's Latin file is `<link rel="preload">`-ed in `index.html`. The
licences sit beside the files in `public/fonts`. No external host, so the CSP is untouched and a self-hosted bot
still phones nowhere.

Few sizes, and `text-sm` and `text-xs` are nearly all of them:

| Size               | Where it is used                                          |
| ------------------ | --------------------------------------------------------- |
| `PAGE_TITLE`, 28px | The page title in `PageHeader`                            |
| `CARD_HEADING`     | A card heading: `text-base` in the display face, semibold |
| `text-sm`          | Body copy, every control, every button, table cells       |
| `LABEL`, 13px      | A setting's name beside its control                       |
| `text-xs`          | Meta lines, IDs, timestamps, badges                       |

**Line height is set in three places, and the split matters.** `--text-sm--line-height: 1.55` in `@theme`
loosens body copy past Tailwind's 1.43, which is tight for a multi-line description and is most of the reading
in the app. `h1, h2, h3` take `line-height: 1.2` in the base layer. And `CARD_HEADING` carries its own
`leading-tight`, because **a Tailwind size utility ships a `line-height` and beats both** — the same trap as
the select's chevron room. Set it in `@theme` or the base layer alone and a card heading stays at 1.5, which is
body spacing with a larger font.

Rules that hold today and are worth keeping:

- **One `<h1>` per page**, and it is the `PageHeader` title. The browser sweep counts them, and it caught the
  owner console mounting the whole of `CommandsPage` — `PageHeader` and all — inside a tab.
- **A guild screen names its server above that `<h1>`**, as a breadcrumb in `server`. With the drawer closed on a
  phone nothing else on the page says which server the switches belong to. The overview is exempt: its title is
  the name already.
- **Headings never skip a level.** Every card heading is an `<h2>`; two `<h3>`s in the owner console were
  jumping straight from the page's `<h1>` and left a hole in the outline.
- **A card heading is `CARD_HEADING`**, not a string you write out — it was spelled identically in 28 files
  before it had a name, and the line height has to live on it. The step between a page and a card is carried by
  the size _and_ the face; adding a third size in between makes cards compete with the page.
- **A section label is a `SectionHeading`, not a heading you style yourself.** It is the page's own type at
  `text-sm font-semibold`, with an optional count in muted text, and takes `as` to become an `<h2>`. Letterspaced
  uppercase labels are gone: they read as a template rather than as a heading.
- **An ID is always `font-mono text-xs`** with `--color-muted-foreground`. It is a reference, not a name.
- **A number is the page's own face with `tabular-nums`, never mono.** A stat tile, a count, a share or a size
  lines its digits up without changing family; mono is for what is typed literally, and a figure is not.
- **A label is sentence case** — a stat tile's, a tab's, a sidebar group's. Nothing in the interface is
  letterspaced capitals.
- **Headings carry `text-wrap: balance`** from the base layer, so a title never leaves one word on its own line.
- **A paragraph is at most 65ch wide**, from the base layer, the measure `max-w-prose` gives. A `<p>` that is a flex row
  or one cut line is left alone, and a `<p>` with a border or a background of its own takes `max-w-none`.
- **A field is as tall as a `Button`** (44px), so the two line up in a row, and its text is 16px under a finger, because
  an iPhone zooms the page in on a smaller one.

### 19.5 Surfaces and elevation

**No surface carries a shadow, a highlight or a gradient.** Depth comes from two things:

1. **Surface colour** — `--color-background` → `--color-card` → `--color-popover`, each a step away from the page.
2. **A 1px `--color-border`** around a card.

The one exception is something that floats over the page — quick search, the undo notice, the leave guard and the
help desk's typeahead — which wears `shadow-lg` so it reads as above the page rather than part of it.

### 19.6 Spacing and rhythm

| Level             | Value                                        | Set in                |
| ----------------- | -------------------------------------------- | --------------------- |
| Page column width | `max-w-[1100px]`, centred                    | `AppShell`            |
| Page padding      | `p-4`, `sm:p-6`                              | `AppShell`            |
| Between sections  | one `gap-6` on the content column            | `AppShell`            |
| Card padding      | `p-6` / `px-6 py-4` / `p-0`                  | `Card`, via `padding` |
| Inside a card     | `gap-4` between blocks, `gap-3` between rows | the screen            |
| Inside a row      | `gap-2`, `gap-3`                             | the screen            |

The gaps are `gap-1`, `gap-2`, `gap-3`, `gap-4` and `gap-6`. **A screen that reaches for a sixth value is usually solving
a problem that is really about nesting.**

**`src/test/spacing.test.ts` enforces this.** It fails on any `gap-*` half-step or value outside the five, and
on a `p-*`/`px-*` written beside a `Card`. The one padding off the scale is `pl-9`/`pr-9`, which is room for an icon rather than rhythm.

Three rules that came from real complaints:

- **All three card paddings share the same 24px inline value**, so every card's content starts on the same
  column whatever its density. A card reaching for `p-4` puts its text 8px left of the rest of the page.
- **A margin between siblings is nearly always wrong.** A flex column with a `gap` cannot leave a stray margin
  behind when a sibling is conditionally absent. The one legitimate margin is inside a CSS `columns` layout,
  where `gap` does not apply between items at all.
- **A grid of panels wants `items-start`** unless the cards should match heights. Without it the
  shorter card stretches and the dead space inside its border is the "massive gap" that keeps getting reported.

### 19.7 Radius

Four tokens: `--radius-chip` (6px) for badges and key caps, `--radius-field` (8px) for inputs, selects and tooltips,
`--radius-card` (10px) for cards, buttons and anything the eye reads as a surface, `--radius-tile` (16px) for the largest
ones. `rounded-full` is for avatars, dots and the scrollbar thumb.

**Buttons use `--radius-card`, not `--radius-field`.** They are surfaces you press, not boxes you type in — and
a button beside an input with a tighter radius looks like part of the input.

### 19.8 Motion

**Nothing moves on load or at rest.** A page arrives whole: no header rising into place, no number counting up, no
outlet fading in on every navigation. Motion is kept for a change somebody caused — a dialog opening, a tab
changing, a warning appearing — and for the one thing that has to say it is still working.

| Utility          | Animation                     | Used for                                                      |
| ---------------- | ----------------------------- | ------------------------------------------------------------- |
| `motion-fade`    | 200ms, opacity only           | A popover, the drawer, the undo notice, a warning, a tab line |
| `motion-pop`     | 200ms, fade + scale from 0.97 | The leave-without-saving dialog                               |
| `skeleton-sheen` | 1.6s linear, infinite         | The highlight sweeping a loading skeleton                     |

The landing page's composer caret blinks, because it is a text box being typed into, and holds still under reduced
motion with the rest.

`--ease-out-soft` is `cubic-bezier(0.22, 1, 0.36, 1)` — fast out, long settle. Everything decelerating uses it.

Three rules:

- **Motion is feedback, never decoration.** `prefers-reduced-motion: reduce` drops every duration to 0.01ms and
  hides the skeleton sheen, and nothing about the dashboard becomes harder to use. If a rewrite adds motion that
  would be _missed_ under that media query, the motion is carrying information it should not be.
- **A press moves.** `active:scale-[0.98]` on `Button` is the cheapest confirmation that a click landed.
- **Transitions are property-scoped** — `transition-[background-color,color,transform]`, never `transition-all`,
  which animates layout properties nobody asked it to.

### 19.9 Iconography

`lucide-react`, imported per icon so the bundle only carries what is used.

| Context                   | Size | Notes                                              |
| ------------------------- | ---- | -------------------------------------------------- |
| Inside a button           | 15   | Beside a label, `aria-hidden`                      |
| Beside a row or list item | 16   | Beside a label, `aria-hidden`                      |
| A feature tile, a notice  | 18   | Beside a label, `aria-hidden`                      |
| An empty state            | 28   | `EmptyState` takes an **element**, not a component |
| A stat tile               | 14   | `StatTile` takes a **component**: `icon={Coins}`   |

**An icon is never the only label.** An icon-only button carries an `sr-only` span or an `aria-label`; the
browser sweep counts controls whose accessible name is empty and fails on any.

### 19.10 Re-skinning: the order to do it in

Tokens cover almost everything, but not quite. Work in this order and the browser check at the end should come
back clean.

1. **Rewrite the palette in `@theme`.** Keep the role names. Every component follows.
2. **Then the three things that cannot read a token**, because nothing else will:
   - The **select chevron** is an inline SVG data URI in `@layer base` with `stroke='%23a1a1b5'` hardcoded —
     `currentColor` cannot be used inside a `url()`. Change it to the new `--color-muted-foreground` by hand.
   - The **tippy theme block** (`.tippy-box[data-theme~="testify"]`) reads tokens but restates the radius,
     padding and font size. Check it still matches the new field radius.
   - The **`prefers-contrast: more` block** remaps `--color-border` to `--color-input` and muted text to
     foreground. If the new palette changes their relationship, this remap may need inverting.
3. **Run `src/test/contrast.test.ts`.** It reads the tokens out of `index.css` and measures every pair in both themes and
   all the accents, so it names each one the new palette broke.
4. **Run a real browser sweep** at 1440 / 820 / 390. [§22](#22-checking-a-screen) lists what to check and the
   manual passes.
5. **Look at it in `prefers-contrast: more` and `prefers-reduced-motion: reduce`.** Both are one devtools toggle.

> [!WARNING]
> **A hex value in a `.tsx` is a review comment.** The three exceptions above are all in `index.css`. If a rewrite adds a
> fourth, comment it there — a hardcoded colour nobody knows about is what makes the _next_ re-skin look half-finished.

## 20. User journeys

What somebody is actually trying to do, in order, and what the screen owes them at each step. **This is the
section to rewrite when a flow feels wrong** — the components are §11, the styling is §19, and this is the shape
of the path between them.

### 20.1 The states every screen owes

Before any specific journey: a screen is not finished until all six exist. Most of the rough edges ever reported
here have been a missing one of these rather than a wrong layout.

| State   | What renders                                                  | Rule                                                      |
| ------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| Loading | `<Skeleton>` of the answer's shape and height                 | Nothing below it moves when the answer arrives            |
| Empty   | `<EmptyState>` — icon, one sentence, the action that fixes it | "No results" is not an empty state                        |
| Error   | `<ErrorState>`, with a Retry when the failure is retryable    | The request failed. Different from empty and from refused |
| Refused | `<Warning>` **beside the control**                            | The server said no. The page stays, nothing navigates     |
| Saving  | `<SavingIndicator state={savingStateOf(busy, ok)} />`         | In the `PageHeader` action slot                           |
| Busy    | `disabled` on every control that writes                       | A double-click must not send two writes                   |

**A refusal is placed, not announced.** It goes next to the control that caused it, not at the top of the page —
somebody who scrolled to a card at the bottom will never see a banner above the fold.

**Error is the one that goes missing, and it hides as one of the other two.** Every owner console tab had it
wrong in a different way, and none of it looked broken: `isPending || data === undefined` returns the skeleton
for ever once the read fails, `data?.rows ?? []` turns an unread answer into an empty list, and the usage tab
reported a 500 as "No usage yet". Two things to check on any screen with a read:

- **`isPending` is not `data === undefined`.** Branch on `isError` **first**, before you branch on the data.
  Order is the whole bug on a screen that edits a draft: `const [draft, setDraft] = useState(null)` filled from
  a `useEffect`, then `if (q.isPending || draft === null) return <Skeleton/>` above `if (q.isError)`. The draft
  never fills when the read fails, so the skeleton returns and the error branch below it is **unreachable** —
  audit logging, treasure, tickets and lottery each shipped that way and rendered a blank page for ever.
- **A `??` fallback on a read is where empty and failed become the same screen.** With the error branch above it,
  the fallback is unreachable and `no-unnecessary-condition` will say so — that lint error is the tell.

**A list a page draws names from is one of its reads.** With `channels.data ?? []` every channel a setting names reads
as "a deleted channel" until the list arrives, and for good if it fails. Wait for `useChannels` and `useRoles` beside
the page's own read, and return the `ErrorState` on `isLoadingError`, so a failed refresh keeps the page already drawn.

**A gate above the page answers its own failure.** `RequireAuth` and `RequireGuild` wait on reads the
screens below them share, and a screen mounting asks a failed read again. A gate that goes back to its skeleton for that
unmounts the screen, which mounts and asks once more: one failing `/auth/me` was asked 400 times in twenty seconds.

**Before the app starts** there is `.boot` in `index.html`, the same shape as `PageSkeleton`: after 200ms while `#root`
is empty, with a link to reload after ten seconds. It has to stay the element directly after `#root`.

`ErrorState` takes `as="h2"` for a panel inside a screen that already has its own `<h1>`, such as an owner
console tab, `CommandsPage` mounted in one, or an error rendered **beside** a `PageHeader` rather than instead
of it — which is what the members page does. An early `return <ErrorState/>` replaces the page and keeps the
default `h1`; an inline one needs the `h2`.

`GuildReadFailures.test.tsx` and `OwnerReadFailures.test.tsx` fail one endpoint per screen and assert both
halves: a retry control appears, and there is still exactly one `<h1>`.

**Refused goes missing the same way, and for the same reason: nothing renders `mutation.error`.** The read
audits have a mirror, and three screens failed it. Settings rendered a `Warning` for its own local validation
only, so a 400 from the API said nothing — `Section` now takes a `failure` prop, because seven independent
sections each growing their own block is seven places to get it wrong, and the refusal has to land in the card
whose control caused it rather than on the six that saved. The command switches roll back optimistically, which
by itself is indistinguishable from the click never registering. And **Shut down** was the worst, because there
success and failure render identically — the page just sits — so silence reads as "it worked" on the one control
where believing that wrongly means thinking the bot is off while it is still serving.

**An `onError` rollback is not a message.** Putting a control back says what the state is, never why it moved.
Two checks:

- **Every `useMutation` handle a component holds should have its `.error` read in that component.** A quick
  sweep: for each `const x = useSomething()` that the file calls `x.mutate` on, grep the same file for
  `x.error`. That is exactly how the shutdown gap was found.
- **`npm run check` cannot catch this** — a mutation with no error branch type-checks, lints and passes every
  test. A browser probe that fails one write endpoint per screen, clicks the first control, and looks for the
  message in the rendered page is what finds them.

### 20.2 First run

**Who:** whoever just turned `DASHBOARD_ENABLED` on.

1. `npm run setup` asks for the client secret and the address, makes the session secret, and prints the exact redirect URI
   to paste into the Developer Portal under **OAuth2 → Redirects**.
2. With any of the three missing, the bot does not start, and the terminal names every one of them at once.
3. With them set, `/sign-in` shows the sign-in button. With the dashboard off and only the website on, the same address
   says the dashboard is switched off here.

### 20.3 Signing in

**Who:** anybody with Manage Server somewhere the bot is.

1. One button — "Sign in with Discord". No form, no second option.
2. OAuth2 with `state` and PKCE; the callback sets the session cookie and redirects to `returnTo`, which is
   validated (`//evil.example` is an absolute URL to a browser, and backslashes are normalised, so a check that
   only looks for a leading `/` is an open redirect).
3. They arrive at `/guilds`, or at whatever page they originally asked for.

**Exits:** the session expires, or `DASHBOARD_SESSION_SECRET` is rotated, and they are back at step 1 with the
page they wanted preserved in `returnTo`.

### 20.4 Choosing a server

**Who:** a signed-in manager.

1. `/guilds` lists every server where they have Manage Server, from the OAuth guild list intersected with the
   bot's own.
2. A server **the bot is not in** still appears, with an invite card rather than being hidden — "the bot is not
   here" is not a secret, and the useful answer is an invite link.
3. A server they cannot manage is not listed at all.
4. Picking one goes to `/guilds/:id`.

**Rough edge, known:** the OAuth guild list is a login-time snapshot, so a server joined five minutes ago is
missing until the next sign-in. The **permission** check is live per request (`guild.members.fetch()`), so this
is a staleness problem in the picker only, never a security one.

**Several servers.** With two or more servers the bot is in, the picker links **Compare your servers side by side**
(`/guilds/compare`), a table of features by server read through each server's own overview, with a switch to show only
where they differ. It changes nothing; each cell opens that feature on that server.

### 20.5 Configuring a feature

**Who:** a manager who has picked a server. This is the dominant journey — most screens are this shape.

1. `/guilds/:id` shows stat tiles, a feature grid, permission warnings and recent changes. The grid is the
   navigation: each tile carries the feature's icon in its hue and links to its screen where one exists.
2. They open a feature — say `/guilds/:id/levelling`.
3. The screen loads its own data and renders skeletons meanwhile. Tabs are in the URL (`?tab=`), so a link to a
   tab is a link to a tab.
4. They change a control. **What happens next depends on the control's shape** — see [§10](#10-data-fetching-and-writes).
5. The `SavingIndicator` in the header says saved. A refusal appears beside the control instead.
6. The change is written to the audit log and shows up in "recent changes" on the overview. On the Changes page, a
   settings change carries **Put back**, which sends the old values to the same route while the setting still holds
   what that change left. A new settings route joins it with one `RESTORABLE` entry, `auditSettings` in place of
   `auditChange`, and a label per field in `restore.labels.ts`.

**The check that makes this journey trustworthy:** a channel the bot cannot post in is disabled in the picker
_before_ anybody saves a configuration that would silently do nothing, and a role above the bot's own is warned
about at configuration time rather than at the moment it fails to be assigned.

### 20.6 Handling a problem member

**Who:** a manager dealing with somebody specific. The first journey that writes to a **person** rather than to
a setting.

1. `/guilds/:id/members` — everybody in the server, searched and filtered, with the money and levels boards as a tab.
2. They open a member, or arrive directly at `…/members/:userId`.
3. The page shows standing, roles, warnings and any live softban. `moderationProblem` travels in the response,
   so if the caller may not act on this member the controls are not rendered and the reason is shown once.
4. Warnings are added with a reason; removed one at a time; **cleared only after typing the member's name**,
   because nothing recovers the record.
5. Money is `$inc`-ed, and the route refuses a subtraction that would leave a negative balance.
6. A level change hands out the role rewards that level earns, using the same function the message handler does.
7. A level and an XP change are refused together, because setting a level rewrites the XP and accepting both would
   silently discard one.
8. A softban can be lifted even though the member is not in the server — they are banned, so they have no roles
   to compare, and running the hierarchy check there would refuse every lift.

**The greying is a courtesy; `actOn()` is the gate**, asked again before every write.

### 20.6a Deleting your own data

**Who:** anybody signed in, manager or not. The one journey that needs no server.

1. Their picture, at the foot of the sidebar or in the phone's header, opens **Your account**; the **Your data** tab
   is the last of five (`/account?tab=data`).
2. The page lists what goes and what stays before it offers anything to press.
3. **Delete my data** opens a warning that it is immediate and cannot be undone, and a field for their username or
   Discord ID. Delete everything stays disabled until it matches.
4. On success the query cache is emptied and the reader lands on `/` signed out, with a notice saying it is done.

A blacklisted account signs in to `BlockedPage` whatever address it opens: the reason, since when, the owners to
contact, Sign out and these same steps, and that deleting the data does not lift the block. Every other route
refuses it on the server (`refuseBlacklisted`).

### 20.7 The owner journeys

All behind `requireOwner`, which answers **404** so a manager never learns the console is there.

| Journey               | Path                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Triage the fleet      | `/owner` → Overview → a server row → the detail card → "Open its settings" or Leave                    |
| Understand usage      | `/owner?tab=usage` → a window (7/30/90 days) → busiest and least-used commands                         |
| Turn a command off    | `/owner?tab=commands` → bot-wide switches; the per-server equivalent is `/guilds/:id/commands`         |
| Find out what broke   | `/owner?tab=logs` → level filter and a search that matches message **and** context                     |
| Run a command         | `/owner?tab=run` → pick one → the form is generated from its own options → the reply is drawn below    |
| Block somebody        | `/owner?tab=blacklist` → paste an ID, give a reason → the row appears with a name if Discord knows one |
| Tell everybody        | `/owner?tab=notifications` → post now or later, set how long it stays up, see who gave a thumbs up     |
| Leave a server        | `/owner` → the server's detail card → type its name → Leave                                            |
| Pause or stop the bot | `/owner?tab=control` → Pause is reversible here; Shut down is typed and final                          |

Four things shape these:

- **Each tab fetches its own data.** A failing `/owner/stats` used to blank the whole console, and the logs tab
  is precisely the screen you want when something is wrong.
- **The blacklist takes an ID, not a picker.** Somebody worth blocking is usually in no server the bot can still
  see, so there is no list to choose from. A row whose account Discord no longer knows still renders with its
  ID — an entry nobody can read is an entry nobody can lift.
- **The runner is an allowlist, and the list is the whole of what it can reach.** `ALLOWED_IN_DASHBOARD` in
  `src/lib/bot/commandRunner.util.ts` opts a command in; `NEVER_IN_DASHBOARD` refuses one even if it somehow reaches
  the first list. The panel commands are not on it and will not be — a Components V2 tree serialised to JSON is
  not a settings page, which is why every other feature has its own screen instead.
- **There is no "start the bot".** The HTTP server is inside the bot process, so a stopped bot cannot serve the
  button that would start it. The Control tab says so in as many words.

### 20.8 When a control writes

[§10](#10-data-fetching-and-writes) has the three shapes: apply immediately, draft then Save, and explicit publish. A
typed field is the fourth case, saved when it is left, since a write per keystroke would be one per character:
`savesOnLeave(save)` goes on the element that holds it and its own buttons, never `onBlur` on the input alone.

**Re-read before you write.** Every branch that changes data re-reads rather than trusting what the screen was rendered
with. A balance shown 30 seconds ago may already be spent.

### 20.9 Confirmations — three tiers

| Tier              | Cost of a misclick                     | Examples                                           |
| ----------------- | -------------------------------------- | -------------------------------------------------- |
| None              | Reversible from the same screen        | Every toggle, every picker, Pause                  |
| Typed **name**    | Unrecoverable, but scoped to one thing | Clear all warnings, leave a server, Delete my data |
| Typed **literal** | Ends the process or affects everything | `shut down`                                        |

**The server checks it too.** The browser asking for the name is the warning; `confirm !== guild.name` in the
route is what makes a hand-written request with an empty body impossible. A confirmation that exists only in the
form is decoration.

### 20.10 Navigation after an action

- **A destructive action that removes the thing you were looking at closes the card** and refetches the list it
  came from. Leaving a server does this.
- **A refusal never navigates.** The card stays open with the reason beside the control.
- **A value that changes as it is typed writes the URL with `replace: true`**, or Back walks the user through
  every keystroke. `OwnerPage`'s `put(key, value, replace)` is the shape to copy, and the request behind it is
  debounced (`useDebounced`) so a five-character search is one query rather than five.
- **Search params are merged, never replaced wholesale.** Paging with a fresh `URLSearchParams` drops the
  `?tab=` that got you there — there is a test pinning it.
- **A tab is `?tab=`**, so a link to a tab is a link to a tab and Back works between them.

### 20.11 Voice

- **Sentence case everywhere.** Headings, buttons, labels. Not Title Case.
- **A refusal says what to do next**, not what went wrong internally: "A user ID is 17 to 20 digits", not
  "Invalid input".
- **Say what a thing costs before it is done.** "Getting back in needs a fresh invite from someone still inside"
  belongs beside the Leave button, not in a toast afterwards.
- **Never blame.** Write refusals as advice.
- **British spelling**, matching the bot's own copy in `src/config/strings.ts`.
- **Second person.** Never "we" or "our" — this is the reader's bot, not a product team's.
- **A curly apostrophe in prose**, and a real `…` rather than three dots.

**Four of those are enforced.** `src/test/voice.test.ts` walks every `.tsx`, pulls the JSX text nodes and the
props that put a string on screen, and fails on an American spelling, a first person, `...` or a straight
apostrophe. The rest — never blame, say what a thing costs, sentence case — needs a reader, and the file says
so rather than pretending otherwise. It also asserts it found copy at all, so a matcher that stops matching
cannot pass vacuously.

### 20.12 Where to rewrite a journey

| To change…                       | Edit                                                           |
| -------------------------------- | -------------------------------------------------------------- |
| What a screen does, step by step | `features/<name>/<Name>Page.tsx` — routing and states only     |
| A rule inside a journey          | `features/<name>/<name>.utils.ts` — testable without rendering |
| When a control writes            | `features/<name>/use<Name>.ts`                                 |
| The order of screens             | `config/navigation.ts` and `routes.tsx`                        |
| What the overview grid promotes  | `config/features.ts`                                           |
| The words                        | `src/i18n/locales/*.json`, in all eight languages              |

## 21. What is left out on purpose

A settings panel is not a consumer app competing for attention, so these are decisions rather than gaps:

- **No chart library.** `DayBars` is a `<span>` per day with a height, read out through `ChartReadout`, and the numbers
  behind it are a real `<table>` for a screen reader.
- **No gamification, rewards or streaks.** Points belong in the bot's levelling, which the dashboard configures.
- **No video, illustration or stock imagery.** The only pictures are Discord's own avatars, icons and banners.
- **No shadow, gradient or glass** ([§19.5](#195-surfaces-and-elevation)), and no motion that a reader would miss under
  reduced motion ([§19.8](#198-motion)).
- **No check for a newer version.** The runtime tab reports the version and links the releases page; the bot never phones
  home.

Two things are still open, and are features rather than styling: a first-run tour of what the dashboard can do, and
smarter defaults beyond the set-up checklist.

## 22. Checking a screen

A screen is done when all of this is true:

- [ ] Reads only tokens — no hex, no arbitrary radius, no bare `duration-*`
- [ ] Exactly one primary action; everything else is secondary or ghost
- [ ] All six states exist: loading, empty, error, refused, saving, busy
- [ ] A refusal renders **beside its control**, not at the top of the page
- [ ] `PageHeader` with one `<h1>`; headings descend without skipping
- [ ] Every control has an accessible name; every input has a real `<label>`
- [ ] Targets ≥ 24px; no sideways scroll at 390px
- [ ] `jest-axe` clean; existing tests still pass unchanged
- [ ] Motion is feedback only, and the screen loses nothing under `prefers-reduced-motion`
- [ ] Copy is sentence case, British spelling, and says what to do next
- [ ] Accent text is `text-accent`, never `text-primary`, and nothing with text in it is faded with `opacity`

### The commands

```bash
npm run check           # typecheck, lint, format and every test in both projects
npm run test:coverage   # the 75/75/75/75 gates
npm run build           # includes verify:bundle — fails on a second React copy or a compiled light-dark()
```

The first load was held to **200 kB gzipped** and is now past it — `vendor` and `react` are about 209 kB after the
react-router 8 and i18next 27 upgrades, with the English dictionary another 60 — so anything added to `vendor` needs a
measurement rather than an assumption, and bringing it back down is on the upkeep list in `docs/future-feature.md`:

```bash
for f in dashboard/dist/assets/*.js dashboard/dist/assets/*.css; do
  printf "%s %s\n" "$(basename "$f")" "$(gzip -c "$f" | wc -c | awk '{printf "%.1f kB", $1/1024}')"
done
```

### The manual passes

`jest-axe` catches perhaps 40% of accessibility issues. The rest need a person:

1. A keyboard walk: every control reachable, focus always visible, no trap, Escape closes what it opened.
2. A screen reader — NVDA on Windows, VoiceOver on macOS — over the changed screen and one dialog.
3. Zoom to 200% and 400%.
4. The operating system set to reduce motion.
5. The page in greyscale, where every state must still be told apart.

### The browser sweep

jsdom computes no layout, so a real browser is the only thing that measures a page. Playwright is deliberately
**not** a dependency — a self-hosted bot should not carry a browser download for a design check — so
`.claude/skills/testify-screen-check/scripts/sweep.mjs` runs the sweep wherever Playwright is already installed. It
starts `dashboard:fixtures`, walks the routes with reduced motion, and prints only what fails;
`--all --widths 320,390,820,1440 --dark --contrast --axe` is the full sweep: every route at four widths in both
themes, once more at 1440 under `prefers-contrast: more`, and `axe-core` (which `jest-axe` ships) run in the page at
390 and 1440, where a real browser computes the styles its `color-contrast` rule needs. The last full sweep was 570
page loads with nothing found. It checks:

- exactly one `<h1>`, and no heading level skipped
- `documentElement.scrollWidth` against the viewport
- every `button`, `a[href]`, `input`, `select` and `textarea` has an accessible name
- every target is at least 24×24, or spaced as WCAG 2.2's 2.5.8 allows (a checkbox's target is its label)
- no `<table>` wider than the card that holds it
- no script error, no failed request to the page's own origin, and `<html lang>` one of the eight locales

The script is quick to rewrite; **the exemptions are the part worth keeping**, because each one cost a round of
chasing a finding that was not a defect:

| Looks like a failure          | Why it is not                                                     |
| ----------------------------- | ----------------------------------------------------------------- |
| Skip link at 24×16            | `sr-only` until focus. It has no pointer target to be too small   |
| Checkbox at 1×1 or 16×16      | The effective target is the `<label>` around it — measure that    |
| "terms of use" at 71×15       | 2.5.8 exempts a link inside a sentence; line-height sets its size |
| `DayBars`'s table overflowing | It lives in an `sr-only` `<figcaption>`, which clips to 1px       |

### Which skill to reach for

| Situation                                  | Skill                                                                |
| ------------------------------------------ | -------------------------------------------------------------------- |
| Deciding what it should feel like          | `frontend-design`, `bencium-innovative-ux-designer`                  |
| Token architecture and scales              | `uiux-design-system`                                                 |
| Type: quotes, dashes, spacing, hierarchy   | `typography`                                                         |
| Auditing a screen that exists              | `design-audit`, `web-design-guidelines`                              |
| Component structure                        | `composition-patterns`                                               |
| Rendering or re-render trouble             | `react-best-practices`                                               |
| Contrast, focus order, screen-reader names | `accessibility-scan` → `accessibility-inspect` → `accessibility-fix` |
| Did this change break accessibility        | `accessibility-diff`                                                 |
| The whole-product conformance pass         | `accessibility-audit`                                                |
