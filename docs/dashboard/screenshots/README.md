<div align="center">

# 📸 Dashboard screenshots

**The screens the [website and dashboard page](../../website-and-dashboard.md#the-dashboard) shows. Committed rather
than hosted, so a fork carries them.**

![Screens: 12](https://img.shields.io/badge/screens-12-8b5cf6?style=for-the-badge)
![Width: 1280px](https://img.shields.io/badge/width-1280px-0ea5e9?style=for-the-badge)
![Data: stubbed](https://img.shields.io/badge/data-stubbed-16a34a?style=for-the-badge)

</div>

> [!IMPORTANT]
> They are captured from the **built** dashboard against stub API responses — never a live install, so no real
> server, account or snowflake appears in one. The signed-in account renders as `you`, and the server as
> `Testify HQ`, for the same reason.

## 🖼️ The set

| File                | Route                              | Theme | Size        |
| ------------------- | ---------------------------------- | ----- | ----------- |
| `overview.png`      | `/guilds/:guildId`                 | dark  | 800px tall  |
| `guilds.png`        | `/guilds`                          | dark  | 640px tall  |
| `levelling.png`     | `/guilds/:guildId/levelling`       | light | 720px tall  |
| `insights.png`      | `/guilds/:guildId/insights`        | dark  | whole page  |
| `warnings.png`      | `/guilds/:guildId/warnings`        | light | whole page  |
| `member.png`        | `/guilds/:guildId/members/:userId` | dark  | 1400px tall |
| `status.png`        | `/status`                          | dark  | whole page  |
| `casino.png`        | `/guilds/:guildId/casino`          | dark  | whole page  |
| `settings.png`      | `/guilds/:guildId/settings`        | dark  | 900px tall  |
| `help.png`          | `/help`                            | light | 860px tall  |
| `appearance.png`    | `/appearance`                      | light | 900px tall  |
| `owner-console.png` | `/owner?tab=usage`                 | dark  | 900px tall  |

Both themes appear on purpose: a reader deciding whether to run this should see that the light one is real rather
than an afterthought.

## 🔁 Retaking one

A screenshot that no longer matches the page is a document that lies, so retake the affected one whenever a screen
changes shape. This is a recipe rather than a script: adding Playwright to the repository would cost every
self-hoster a browser download for something only a maintainer runs.

1. **Build it.** `npm run build` — the screenshots are of the production bundle, not the dev server.
2. **Serve `dashboard/dist` statically**, with every path that has no file extension answered by `index.html`.
3. **Answer `/api/**` from the test stubs.** The handlers in `dashboard/src/test/handlers.ts` serve the same fake
   data the test suite uses, from `dashboard/src/test/fixtures/`; MSW's `getResponse(handlers, request, { baseUrl })`
   turns an intercepted request into a response outside a browser. The handlers are written as relative paths, so
   pass the server's origin as `baseUrl` or none of them matches. Put any override first in the list — the first
   handler that matches wins.
4. **Set the theme before the page loads**, by writing `light` or `dark` to `localStorage` under `testify:theme`.
   Override the stubs so the server is `Testify HQ` and the account `you`, give the overview a few features, a
   missing permission and recent changes, and give the usage tab a month of runs, so each picture shows what its
   caption says.
5. **Answer `cdn.discordapp.com` with `dashboard/public/icon-512.png`**, so the bot wears its own picture rather than
   the initial it falls back to when Discord's CDN cannot be reached.
6. **Load the route at 1280px wide** and wait for the network to settle. For a whole page, resize the viewport to
   the page's own height before the shot rather than using a full-page capture — the sidebar is as tall as the
   viewport, and a full-page capture leaves it stopping part-way down.

The bot's own card images are a different matter: they come from its renderers, and
`npm run docs:images` redraws every one of them into [`../../images/bot/`](../../images/bot).
