<div align="center">

# Testify documentation

Everything written down about this project, in one place. Start with whichever row describes you.

[![Commands: generated](https://img.shields.io/badge/commands.md-generated-8b5cf6?style=for-the-badge&logo=markdown)](commands.md)
[![Images: generated](https://img.shields.io/badge/card_images-generated-8b5cf6?style=for-the-badge&logo=files)](images/bot)
[![Conventions: AGENTS.md](https://img.shields.io/badge/conventions-AGENTS.md-0ea5e9?style=for-the-badge&logo=bookstack&logoColor=white)](../AGENTS.md)

</div>

## Where to start

| You are…                                  | Read                                                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New to Discord bots, coding or GitHub     | [`new-here.md`](new-here.md) — the words and tools, and your first contribution                                                                                             |
| Looking for bot code that still works     | [`articles/discord-bot-code-that-works.md`](articles/discord-bot-code-that-works.md) — a small bot to copy, and why older code stops working                                |
| Building your own bot from this one       | [`articles/typescript-discord-bot-source-code.md`](articles/typescript-discord-bot-source-code.md) — from a fork to your first command                                      |
| Running the bot for the first time        | [`setup.md`](setup.md) — create the bot, the database and the settings, step by step                                                                                        |
| Finding out what it does                  | [`features.md`](features.md) — every feature, slash and prefix, and switching features off                                                                                  |
| Replacing MEE6, Dyno or Carl-bot          | [`comparison.md`](comparison.md) — the command for each job, what it can't do, and how it differs                                                                           |
| Hosting it in Docker, Railway or a VPS    | [`hosting.md`](hosting.md) — the image, compose, and the traps                                                                                                              |
| Switching on analytics                    | [`analytics.md`](analytics.md) — one setting inside the bot, or a collector you run                                                                                         |
| Looking for what a command does           | [`commands.md`](commands.md) — every one, generated from the code                                                                                                           |
| About to contribute a change              | [`contributing.md`](contributing.md), then [`../AGENTS.md`](../AGENTS.md)                                                                                                   |
| Stuck on an error                         | [`faq.md`](faq.md) — common questions, and fixes for the errors people hit                                                                                                  |
| Reporting a security problem              | [`security.md`](security.md) — the private route, and how data is handled                                                                                                   |
| Working on the web dashboard              | [`dashboard/guide.md`](dashboard/guide.md)                                                                                                                                  |
| Wondering why the code is shaped this way | [`conventions/decisions/`](conventions/decisions/README.md) and [`conventions/anti-patterns.md`](conventions/anti-patterns.md) — the decisions, and the defects they answer |
| After the story behind a part of it       | [`articles/`](articles/README.md) — how it is built and why, with the code                                                                                                  |

> [!NOTE]
> [`../AGENTS.md`](../AGENTS.md) stays in the repository root deliberately: it is the short set of rules every change
> follows, and the file both people and coding agents are expected to find first. It is kept short because every
> coding agent loads it whole; [`conventions/`](conventions/README.md) holds the detail, one file per topic, and
> [`../CLAUDE.md`](../CLAUDE.md) only imports `AGENTS.md`.

## The files

### For everyone

| File                                                   | What it is                                                                       |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [`new-here.md`](new-here.md)                           | The words the docs use, and a first contribution step by step                    |
| [`setup.md`](setup.md)                                 | Running your own copy: requirements, every step, Docker, updating, npm scripts   |
| [`features.md`](features.md)                           | What the bot does, slash and prefix, the categories and switching features off   |
| [`comparison.md`](comparison.md)                       | An open-source alternative to MEE6, Dyno and Carl-bot: the command for each job  |
| [`commands.md`](commands.md)                           | Every command, subcommand and alias. **Generated** — run `npm run docs:commands` |
| [`website-and-dashboard.md`](website-and-dashboard.md) | The website and the dashboard: turning them on, who sees what, going online      |
| [`faq.md`](faq.md)                                     | Questions people ask, and the troubleshooting table                              |
| [`showcase.md`](showcase.md)                           | Servers that asked to be listed as using Testify, and how to add yours           |
| [`contributing.md`](contributing.md)                   | Branches, commit format, house style and what CI will check                      |
| [`customising.md`](customising.md)                     | Your links, who runs it and the prefix in `testify.config.json`, and forks       |
| [`analytics.md`](analytics.md)                         | Shardlens analytics: inside the bot, or a collector you run, and on Railway      |
| [`hosting.md`](hosting.md)                             | Running the bot and dashboard in Docker, and what is deliberately not there      |
| [`security.md`](security.md)                           | Reporting a vulnerability, the data model, and every dependency exception        |
| [`code-of-conduct.md`](code-of-conduct.md)             | The standard everybody here is held to, and how to report a problem              |
| [`future-feature.md`](future-feature.md)               | What could come next, what has never been tried live, and the upkeep waiting     |
| [`wiki/`](wiki/Home.md)                                | The GitHub wiki's pages, published from here: edit them here, never on GitHub    |

### The dashboard

The web dashboard is a workspace of its own (`dashboard/`), with an API inside the bot process (`src/api/`).

| File                                                        | What it is                                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [`dashboard/guide.md`](dashboard/guide.md)                  | The practical guide: layout, components, the six edits a screen takes, the traps |
| [`dashboard/screenshots/`](dashboard/screenshots/README.md) | The screens the docs show, and how to retake one when a screen changes           |

[`conventions/dashboard/`](conventions/dashboard/README.md) wins wherever it and `dashboard/guide.md` disagree.

### Images

| Folder                                             | What is in it                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`images/bot/`](images/bot)                        | The bot's own cards — rank, leaderboard, welcome, now playing and the casino. **Generated** by `npm run docs:images` |
| [`dashboard/screenshots/`](dashboard/screenshots/) | The dashboard, captured from the built bundle against stub data                                                      |
| [`images/diagrams/`](images/diagrams)              | The diagrams, each a `.mmd` source beside its dark and light render                                                  |
| [`banner.png`](banner.png)                         | The banner at the top of the root README                                                                             |

<p align="center">
  <img alt="A rank card" src="images/bot/rank-card.png" width="49%">
  <img alt="A welcome card" src="images/bot/welcome-card.png" width="49%">
</p>

## Adding to these docs

Keep each document in the tree that owns its subject, and link it from the tables above so it can be found.
Six rules keep this from rotting:

1. **Generated files are never hand-edited.** `commands.md` and the card images are regenerated, not edited.
2. **A fact lives in one place.** If two documents would both state the Node floor, neither should — point at
   `.nvmrc`.
3. **A picture never shows a real person.** Card images use invented members, and screenshots are taken against
   stub data, so no real account, server or snowflake appears in one.
4. **A diagram is an image, not a Mermaid block.** GitHub's mobile app shows a Mermaid block as its source code,
   so each diagram's source sits in `images/diagrams/` as a `.mmd` file beside a dark and a light render, and a
   page shows them with `<picture>`. Redraw both after changing the source, for example with
   `npx -y @mermaid-js/mermaid-cli -i name.mmd -o name-dark.png -t dark -b "#0d1117" -s 2` and the same with
   `-t default -b white` for the light one.
5. **An alert never sits inside HTML.** `> [!NOTE]` inside a `<details>`, a `<div>` or a table cell renders as a
   plain quote with the marker showing; use an ordinary quote there instead.
6. **Finished plans are deleted, not kept.** A plan whose work is done is history, and `git log` already keeps
   it; the rules it produced belong in `conventions/` or the dashboard guide.
