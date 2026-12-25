# Three workspaces, one repository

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
  primitives/   Button, Card, Badge, Skeleton, StatTile, EmptyState, PageHeader, TabBar, SegmentedControl,
                DataList/Figure, Tooltip
  form/         ChannelPicker, RoleChecklist, CheckList, Toggle, SavingIndicator, Warning, Refusal, ConfirmField,
                FIELD/LABEL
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

**Every screen below is built.** A new one follows the six edits in [Adding to the dashboard](adding-a-screen.md).

| Route                             | Screen                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `/`                               | The landing page, with `/de`, `/ja` and the rest in their own language. Public              |
| `/docs`, `/docs/:slug`            | The docs, read out of the repository's Markdown at build time. Public                       |
| `/docs/guides/:articleId`         | One help desk article as a page of its own. Public                                          |
| `/source-code/*`                  | The repository at the running release, its numbers and traffic. Public                      |
| `/sign-in`                        | One button, and what the bot asks Discord for                                               |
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
| `/guilds/:id/audit-log`           | Events by group, a channel for any group or event, a test; a draft until Save               |
| `/guilds/:id/warnings`            | The five latest warnings and a search, the steps, warning a member by name                  |
| `/guilds/:id/cases`               | Every numbered case, searched and filtered, and where new ones are posted                   |
| `/guilds/:id/bans`                | Everybody banned, searched, with Unban beside each                                          |
| `/guilds/:id/appeals`             | Where appeals are posted, the wait after a refusal, and every appeal with Accept and Refuse |
| `/guilds/:id/modmail`             | Where conversations become threads, who is pinged, and every one open now with Close        |
| `/guilds/:id/channel-tools`       | Lock a channel or set its slowmode, and every channel restricted now                        |
| `/guilds/:id/raid-protection`     | The minimum account age, the spike alert and who it pings                                   |
| `/guilds/:id/honeypot`            | The trap channel, who may post in it, what a catch deletes and the warning                  |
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
| `…/transcripts/:transcriptId`     | One closed ticket's conversation, for whoever may read it                                   |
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
| `/status`                         | Online or not, uptime and 30 days back. Public; its checks and services need a session      |
| `/notifications`                  | What the bot's owners want everybody to know; opening it reads them                         |
| `/account`                        | The reader's own: profile, changes, reminders, sign-ins and Delete my data                  |
| `/appeals`                        | Appeal a ban: every server that banned the reader and takes appeals, and past appeals       |
| `/help`                           | Getting started, and the support assistant that answers from help articles                  |
| `/terms`, `/privacy`              | Public — outside the sign-in gate, deliberately                                             |
| `/appearance`                     | Theme, an accent or a colour of your own, motion and language. Public                       |
| `/owner`                          | Ten tabs: fleet, usage, commands, audit, logs, run, blacklist, notices, runtime, control    |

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
