<a href="https://testify.lol/"><img align="center" alt="Testify, a free Discord bot, shown with its web dashboard, music player and rank card" src="docs/banner.png"></a>

<h1 align="center">Testify</h1>

<h3 align="center">A free, open-source Discord bot for moderation, an economy, music, levels and more, with a web
dashboard.</h3>

<p align="center">
  <a href="https://github.com/Kkkermit/Testify/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Kkkermit/Testify/ci.yml?style=for-the-badge&label=CI&logo=githubactions&logoColor=white"></a>
  <a href="https://github.com/Kkkermit/Testify/releases"><img alt="Latest release" src="https://img.shields.io/github/package-json/v/Kkkermit/Testify?style=for-the-badge&label=release&color=8b5cf6"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue?style=for-the-badge"></a>
  <a href="https://github.com/Kkkermit/Testify/pkgs/container/testify"><img alt="Docker image on ghcr.io" src="https://img.shields.io/badge/docker-ghcr.io-2496ED?style=for-the-badge&logo=docker&logoColor=white"></a><br>
  <a href="https://discord.gg/xcMVwAVjSD"><img alt="Support server on Discord" src="https://img.shields.io/badge/support-Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://deepwiki.com/Kkkermit/Testify"><img alt="Ask DeepWiki" src="https://img.shields.io/badge/Ask-DeepWiki-0F766E?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="https://discord.com/oauth2/authorize?client_id=1211784897627168778&permissions=1374821936374&scope=bot+applications.commands"><img alt="Invite Testify to your server" src="https://img.shields.io/badge/Invite_Testify-to_your_server-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://bliphost.com/r/ya5n8emp"><img alt="1-Click Deploy on Blip Host" src="docs/images/partners/bliphost-deploy.svg"></a>
  <a href="https://buymeacoffee.com/kkermit"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy_me_a_coffee-support_the_project-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black"></a>
  <br><sub>The Blip Host button is an affiliate link: the author earns a share of your first payment if you buy through it.</sub>
</p>

<p align="center">
  <a href="https://testify.lol/"><b>Website</b></a> ·
  <a href="#add-testify-to-your-server">Add it to your server</a> ·
  <a href="#quick-start">Run your own copy</a> ·
  <a href="docs/features.md">Features</a> ·
  <a href="docs/commands.md">Commands</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="docs/new-here.md">New here?</a>
</p>

> [!TIP]
> If Testify is useful to you, or you've used any of its code, please give it a star. It helps other people find it.

## What is Testify?

Testify is a free, open-source, all-in-one Discord bot with a web dashboard. It does the jobs many servers use several
bots for: moderation, tickets, an economy and casino, levels and XP, music, giveaways and community tools. Add the copy
that's already running, or self-host your own with npm or Docker.

Use it as an open-source alternative to [MEE6, Dyno and Carl-bot](docs/comparison.md), or as source code to build your
own bot from. It's TypeScript on [discord.js](https://discord.js.org) v14, and every command works as a
slash command, such as `/ban`, and as a prefix command, such as `t?ban`.

Every feature is free, there's no premium tier, and the code is yours to use, change and share under the
[MIT licence](LICENSE).

- **Over 90 commands** and 150 subcommands
- **A web dashboard** for server admins, in eight languages
- **Over 5,000 tests**, run every night on Windows, macOS and Linux
- **Runs on** Node.js 24 with MongoDB, or from a Docker image for amd64 and arm64

## Features

| Area                    | What you get                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------- |
| 🛡️ **Moderation**       | Bans, timeouts, escalating warnings, raid protection, mod mail, appeals and audit logs |
| 🎫 **Support**          | Tickets with claiming and transcripts, and a help desk that answers from articles      |
| 💰 **Economy & levels** | Wallets, jobs, a shop, pets, leaderboards, XP, role rewards and rank cards             |
| 🎰 **Casino**           | Roulette, blackjack, slots, hi-lo, coinflip and dice                                   |
| 🎵 **Music**            | YouTube and SoundCloud, controlled from one panel                                      |
| 🎉 **Community**        | Giveaways, role menus, ideas, a starboard, reminders, birthdays and welcome cards      |

[See every feature](docs/features.md), or look up any command in the [command list](docs/commands.md).

<table>
<tr>
<td width="50%" align="center"><img alt="A rank card: avatar, level 24, rank 3rd, a progress bar to the next level and a 1.5× XP boost" src="docs/images/bot/rank-card.png"><br><sub><b>/rank</b> in Discord</sub></td>
<td width="50%" align="center"><img alt="The roulette table: chips from four players in their own colours, and the last seven spins along the top" src="docs/images/bot/roulette-table.png"><br><sub><b>Roulette</b> in Discord</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img alt="The dashboard's server overview: member counts, a permission warning, which features are on, and recent changes" src="docs/dashboard/screenshots/overview.png"><br><sub><b>The dashboard</b>, showing one server</sub></td>
</tr>
</table>

Running Testify? [Add your server to the showcase](docs/showcase.md).

## Source code by feature

Building your own bot? [Start from Testify](docs/articles/typescript-discord-bot-source-code.md), or see how one part
works:
[a small bot to copy](docs/articles/discord-bot-code-that-works.md),
[a web dashboard](docs/articles/discord-bot-with-a-web-dashboard.md),
[tickets](docs/articles/discord-ticket-bot.md),
[economy and casino](docs/articles/discord-casino-and-economy-bot.md),
[levels and rank cards](docs/articles/discord-levelling-bot.md),
[fixing a music bot](docs/articles/discord-music-bot-not-working.md) and
[slash and prefix commands from one file](docs/articles/one-command-two-surfaces.md).

## Add Testify to your server

Click **Invite Testify** above, pick a server where you have the **Manage Server** permission, and confirm. Then type
`/help` in that server to see what it can do.

## Quick start

To run your own copy, you need:

- [Node.js](https://nodejs.org) 24.11 or newer, and [Git](https://git-scm.com/downloads)
- A bot application and its token from the [Discord Developer Portal](https://discord.com/developers/applications),
  with the **Server Members** and **Message Content** intents turned on
- A MongoDB database: on your own machine, in Docker, or hosted, such as
  [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register), whose free tier is enough to start with

Then, in a terminal:

```bash
git clone https://github.com/Kkkermit/Testify.git
cd Testify
npm ci                   # installs the dependencies
npm run setup -- --dev   # asks for your token, IDs and database, and writes .env.development
npm run dev              # starts the bot, and restarts it whenever you change a file
```

Never share your `.env` files: they hold your bot's token and your database password.

First time? [Setting up Testify](docs/setup.md) walks through every step. To use Docker instead, see
[Running it in Docker](docs/setup.md#running-it-in-docker).

## One-click hosting

No server of your own? Blip Host, a paid hosting service separate from Testify, can run a copy for you. You bring your
bot's token, and it sets up the database and the dashboard's address.

<p>
  <a href="https://bliphost.com/r/ya5n8emp"><img alt="1-Click Deploy on Blip Host" src="docs/images/partners/bliphost-deploy.svg"></a>
  <br><sub><b>Affiliate link:</b> the author earns a share of your first payment.</sub>
</p>

Everything your bot sends to and receives from Discord passes through Blip Host's proxy, which can read it, and music
is off there by default. The hosting guide's [Blip Host section](docs/hosting.md#blip-host) covers who they are and
what to check first.

## Documentation

| Read                                                           | To                                                          |
| -------------------------------------------------------------- | ----------------------------------------------------------- |
| [New here?](docs/new-here.md)                                  | Learn the words and tools, and make your first contribution |
| [Setting up Testify](docs/setup.md)                            | Run your own copy, step by step                             |
| [Features](docs/features.md)                                   | See what the bot does, and switch off what you don't need   |
| [The website and the dashboard](docs/website-and-dashboard.md) | Turn on the dashboard and put it online safely              |
| [Hosting](docs/hosting.md)                                     | Run it with Docker, on Railway or on your own server        |
| [Make it your own](docs/customising.md)                        | Use your own name, prefix and links                         |
| [Questions and troubleshooting](docs/faq.md)                   | Fix a problem, or find a quick answer                       |
| [Security](docs/security.md)                                   | Report a vulnerability, and see how data is handled         |
| [Contributing](docs/contributing.md)                           | Change the code and open a pull request                     |

Every document is listed in [`docs/README.md`](docs/README.md), and most are also on the website, at
[testify.lol/docs](https://testify.lol/docs).

## Contributing

Code, typo fixes and translations are all welcome, and so are first-timers.
[New here?](docs/new-here.md#making-your-first-contribution) walks you through a first contribution, and issues labelled
[good first issue](https://github.com/Kkkermit/Testify/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
are a good place to start.

Pull requests go into the `develop` branch. Before opening one, run `npm run check`, which runs most of what CI does.
[Contributing](docs/contributing.md) covers the rest, and everyone follows the
[code of conduct](docs/code-of-conduct.md).

<p align="center">
  <a href="https://github.com/Kkkermit/Testify/graphs/contributors">
    <img alt="Everyone who has contributed to Testify" src="https://contrib.rocks/image?repo=Kkkermit/Testify" />
  </a>
</p>

## Support

For help, join the [Discord server](https://discord.gg/xcMVwAVjSD). To report a bug or
suggest a feature, [open an issue](https://github.com/Kkkermit/Testify/issues/new/choose). You can also
[buy the author a coffee](https://buymeacoffee.com/kkermit).

## Star history

<p align="center">
<a href="https://www.star-history.com/#Kkkermit/Testify&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Kkkermit/Testify&type=Date&theme=dark" />
    <img alt="Testify's GitHub stars over time" src="https://api.star-history.com/svg?repos=Kkkermit/Testify&type=Date" />
  </picture>
</a>
</p>

## Licence

Copyright (c) 2024-2026 Kkermit (Kkermit on Discord, [Kkkermit](https://github.com/Kkkermit) on GitHub).

Released under the [MIT licence](LICENSE). You may use, change, share and sell it, as long as the copyright notice and
the licence text in [`LICENSE`](LICENSE) stay in every copy and every project built from it.

The fonts and emoji on the image cards aren't covered by it. Inter, Space Grotesk and Noto Sans CJK are under the SIL
Open Font Licence, and the emoji are [Twemoji](https://github.com/twitter/twemoji) by Twitter, under CC-BY 4.0. Their
licences sit beside them in [`assets/fonts`](assets/fonts).
