---
name: testify-map
description: Find the file behind a Testify command, alias, custom ID, right-click action, event, job, dashboard URL or API path, and print the convention on a subject from docs/conventions. Use before changing or adding code in this repository, or when asked where something lives or how it works.
---

# Finding your way around Testify

Two scripts answer most "where is it" questions in one call. They read the source as text, so they need no build and no
`.env`.

```bash
node .claude/skills/testify-map/scripts/find.mjs <query>
node .claude/skills/testify-map/scripts/section.mjs [--list] [words] [--file docs/dashboard/guide.md]
```

| `find.mjs` query                                         | Prints                                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------- |
| `/warn create`, `t?bal`, `dad-joke`, `animalfact`        | the command, subcommand or folded subcommand file, or whose alias it is     |
| `shop:buy:3:123`                                         | the button handler for that custom-ID prefix, resolving its `*_ID` constant |
| `"Report message"`, `guildMemberAdd`, `afk`, `reminders` | the right-click action, gateway event, message handler or job               |
| `/guilds/123/levelling`, `/status`                       | the dashboard page file and its line in `routes.tsx`                        |
| `/api/guilds/1/members/2`                                | every API handler that answers it, following each `.route()` mount          |
| `music-volume`, `casino`                                 | the help article and the feature in `shared/src/botFeatures.ts`             |

`section.mjs` searches `AGENTS.md` and every file in `docs/conventions/`: `section.mjs casino` prints
`decisions/casino.md` whole, `section.mjs custom ids` prints that one section of `panels.md`, and other matches are
listed under it. `--list` alone is the index, one line per file; `--list music` lists every heading that matches;
`--file` searches another Markdown file instead.

**Before changing a feature, read its file in `docs/conventions/decisions/`.** Most points there name a bug that already
happened once, and the rule that stops it coming back.

## Where a new file goes

- **The suffix registers it**: `.command.ts`, `.event.ts`, `.menu.ts`; a missing suffix is silently never loaded.
  `src/lib` modules are `.util.ts`, shared vocabulary `.types.ts` and `.constants.ts`.
- **Logic a command and a button share** goes in `src/lib/<domain>/*Actions.util.ts`; a panel is a pure renderer in
  `src/lib` and a handler in `src/buttons`.
- **A limit the bot and the dashboard both check** lives in `shared/src`, not `src/lib`.
- **Imports**: commands, buttons, events, routes and jobs use a domain's barrel (`@lib/music`); `src/lib`, `src/core`
  and `src/database` import the module itself; tests import the module under test by path.

`docs/conventions/structure.md`'s "Where to look for a given job" is the full table. `docs/commands.md` lists every
command, option and alias (owner commands left out); `docs/README.md` indexes the rest of `docs/`.
