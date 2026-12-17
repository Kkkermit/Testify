---
name: testify-screen-check
description: Check Testify dashboard screens in a real browser on fixture data, with no bot, database or Discord. Finds sideways scroll, missing or extra h1, skipped headings, unnamed controls, small targets, script errors, failed API calls and axe violations at each width, and takes screenshots. Use after changing a dashboard screen or its styles, before calling one done, or when asked to look at or screenshot the dashboard.
---

# Checking a dashboard screen

jsdom computes no layout, so overflow, `sr-only` versus `hidden`, target sizes and contrast need a real browser.
`docs/dashboard/guide.md` §22 is the checklist a screen is held to; this runs its automated half.

```bash
node .claude/skills/testify-screen-check/scripts/sweep.mjs /guilds/:guildId/levelling /status
node .claude/skills/testify-screen-check/scripts/sweep.mjs --all --widths 390 --dark --axe --shots <dir>
node .claude/skills/testify-screen-check/scripts/sweep.mjs --all --widths 320 --longest
```

`--longest` answers every `GET /api` with each server, channel and role name at Discord's 100 characters and each
person's at 32, in the widest letter with no spaces, which is what finds a flex item that widens the page to fit a name.

It starts `dashboard:fixtures` itself (Vite answering `/api` from `showcase.ts` and the test handlers, signed in as an
owner), fills `:guildId`, `:userId` and the other parameters with fixture ids, emulates reduced motion, and prints only
problems, as `[width theme] route: problem`, then a count. Exit 1 when anything is found. It stops the server it
started. `--url` uses one already running; `--axe` runs axe-core (contrast included) at 390 and 1440; `--contrast` adds
a pass at 1440 under `prefers-contrast: more`. Default widths are 320, 390 and 1440; the guide's full sweep is
`--all --widths 320,390,820,1440 --dark --contrast --axe` (about 600 page loads). A target under 24×24 passes when WCAG
2.5.8's spacing allows it, and a checkbox's target is its label.

**It needs Playwright where Node can require it**, deliberately not a dependency of this repository: cloud sessions have
it, and elsewhere it is installed outside the project. To look at a screenshot, read the PNG it wrote.

A failed request to the page's own origin is reported (an `/api` route no fixture answers, a missing asset); a blocked
request to another host, such as Discord's image CDN in a sandbox, is not. A new screen needs its fixture in
`dashboard/src/test/fixtures/` and its handler in `dashboard/src/test/handlers.ts`, or it loads empty.

The guide's manual passes still need a person: a keyboard walk, a screen reader, 200% and 400% zoom, reduced motion set
in the operating system, and greyscale.
