# The dashboard

A web dashboard for controlling the bot. These files hold the reasoning and the security model;
[`docs/dashboard/guide.md`](../../dashboard/guide.md) is the practical detail — the layout, the six edits a screen
takes, the components, the traps and the per-screen checklist; **these files win where the two overlap.**

**It is off by default.** `DASHBOARD_ENABLED` is the switch, and while it is false a bot-only install needs none
of the other dashboard variables. Enabling it without `DISCORD_CLIENT_SECRET`, `DASHBOARD_BASE_URL` and
`DASHBOARD_SESSION_SECRET` fails at startup naming all three at once. The website it sits inside is the opposite, on
by default, and has [its own page](website.md).

| File                                             | What it covers                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| [workspaces.md](workspaces.md)                   | The three workspaces, `dashboard/src`'s layout, every screen and route, dev:all |
| [shared-package.md](shared-package.md)           | Why `@testify/shared` is a package and never a path alias                       |
| [security-layer.md](security-layer.md)           | Headers, CSRF, host check, rate limits, validation, cookies, sessions           |
| [require-guild.md](require-guild.md)             | The boundary every server route sits behind                                     |
| [reach.md](reach.md)                             | Each action asks what its command asks; channels and roles a write names        |
| [access.md](access.md)                           | Screens given one at a time by a server's admins                                |
| [moderation-screens.md](moderation-screens.md)   | Bans, roles, timeouts, announcements and tickets from the web                   |
| [member-directory.md](member-directory.md)       | Reading members a page at a time, bulk actions                                  |
| [rules.md](rules.md)                             | No logic in the dashboard, whole-list writes, mutation guards, drafts, audit    |
| [adding-a-screen.md](adding-a-screen.md)         | The six edits a screen takes, tokens, radius, padding, layout traps, formatters |
| [jest-config.md](jest-config.md)                 | Why the dashboard's Jest config is shaped as it is                              |
| [react-pinning.md](react-pinning.md)             | Why Vite pins React, and `verify:bundle`                                        |
| [accessibility.md](accessibility.md)             | What axe checks, and what was built by hand                                     |
| [tooltips.md](tooltips.md)                       | Tooltips describe and never name                                                |
| [charts.md](charts.md)                           | `ChartReadout`, never a native title                                            |
| [navigation-and-undo.md](navigation-and-undo.md) | The server switcher, quick search, the setup checklist, Undo, leaving a draft   |
| [themes.md](themes.md)                           | Light and dark tokens, accents, a reader's own colour, `light-dark()`           |
| [i18n.md](i18n.md)                               | Every string from i18next, problems as codes, adding a language                 |
| [responsiveness.md](responsiveness.md)           | Widths, the drawer, `sr-only` labels, the sidebar's sections                    |
| [inbox-week-roles.md](inbox-week-roles.md)       | The inbox, This week and Roles read what is already stored                      |
| [channel-pages.md](channel-pages.md)             | A channel's page and its posts                                                  |
| [test-posts.md](test-posts.md)                   | Send me a test                                                                  |
| [compare.md](compare.md)                         | Servers side by side                                                            |
| [backup.md](backup.md)                           | Backups, bringing one in, the file checks, reporting a program                  |
| [account.md](account.md)                         | The reader's own account page and its routes                                    |
| [command-coverage.md](command-coverage.md)       | Getting every command onto the dashboard                                        |
| [owner-console.md](owner-console.md)             | The owner console: its gate, usage, switches, runner, blacklist, logs           |
| [insights.md](insights.md)                       | Counting messages without keeping them                                          |
| [changes.md](changes.md)                         | The changes page and Put back                                                   |
| [status.md](status.md)                           | The public status page                                                          |
| [website.md](website.md)                         | The website: docs, source browser, link previews, indexing, Appearance          |
| [bot-face.md](bot-face.md)                       | The bot's picture, banner and name on every surface                             |
| [bundle-and-console.md](bundle-and-console.md)   | No source maps, Zod without eval, the console greeting                          |
