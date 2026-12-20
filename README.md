<!--     ████████╗███████╗███████╗████████╗██╗███████╗██╗   ██╗
         ╚══██╔══╝██╔════╝██╔════╝╚══██╔══╝██║██╔════╝╚██╗ ██╔╝
            ██║   █████╗  ███████╗   ██║   ██║█████╗   ╚████╔╝
            ██║   ██╔══╝  ╚════██║   ██║   ██║██╔══╝    ╚██╔╝
            ██║   ███████╗███████║   ██║   ██║██║        ██║
            ╚═╝   ╚══════╝╚══════╝   ╚═╝   ╚═╝╚═╝        ╚═╝    -->

<a href="https://testify.lol/"><img align="center" alt="Testify: a Discord bot, shown with its web dashboard, music player and rank card" src="docs/banner.png"></a>

<h1 align="center">Testify</h1>

<p align="center">
  <a href="https://github.com/Kkkermit/Testify/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Kkkermit/Testify/ci.yml?style=for-the-badge&label=CI&logo=githubactions&logoColor=white"></a>
  <a href="https://github.com/Kkkermit/Testify/releases"><img alt="Latest release" src="https://img.shields.io/github/package-json/v/Kkkermit/Testify?style=for-the-badge&label=release&color=8b5cf6"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue?style=for-the-badge"></a>
  <a href="https://github.com/Kkkermit/Testify/pkgs/container/testify"><img alt="Docker image on ghcr.io" src="https://img.shields.io/badge/docker-ghcr.io-2496ED?style=for-the-badge&logo=docker&logoColor=white"></a>
  <a href="https://discord.gg/xcMVwAVjSD"><img alt="Support server on Discord" src="https://img.shields.io/badge/support-Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
</p>

<h3 align="center">A free, open-source Discord bot for moderation, an economy, music, levelling and more, with a web
dashboard.</h3>

<p align="center">
  <a href="https://discord.com/oauth2/authorize?client_id=1211784897627168778&permissions=1374821936374&scope=bot+applications.commands"><img alt="Invite Testify to your server" src="https://img.shields.io/badge/Invite_Testify-to_your_server-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://bliphost.com/r/ya5n8emp"><img alt="1-Click Deploy on Blip Host" src="docs/images/partners/bliphost-deploy.svg"></a>
  <a href="https://buymeacoffee.com/kkermit"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy_me_a_coffee-support_the_project-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black"></a>
  <br><sub>The Blip Host button is an affiliate link: the author earns a share of your first payment if you buy through it.</sub>
</p>

<p align="center">
  <a href="https://testify.lol/">Website</a> ·
  <a href="#add-testify-to-your-server">Add it to your server</a> ·
  <a href="#quick-start">Run your own copy</a> ·
  <a href="#one-click-hosting">Have it hosted for you</a> ·
  <a href="docs/features.md">Features</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="docs/new-here.md">New here?</a>
</p>

> [!TIP]
> If Testify is useful to you, or you have borrowed any of its code, please leave a star. It helps other people
> find it, and tells us the project is worth continuing.

## What is Testify?

Testify is a free, open-source Discord bot that does the jobs most servers add several bots for: moderation, an economy
and casino, levelling, music, tickets, giveaways, games and community tools. Server admins set it up with commands in
Discord, or on a web dashboard.

Every command works two ways: as a slash command, such as `/ban`, and as a message with a prefix, such as `t?ban`.
Both run the same code.

You can add the copy of Testify that is already running, or host your own. Every feature is free, with no premium tier,
and the code is yours to use, change and share under the [MIT licence](LICENSE). Comparing it with MEE6, Dyno or
Carl-bot? [The FAQ sets out the differences](docs/faq.md#how-is-testify-different-from-mee6-dyno-or-carl-bot).

At a glance:

- Over 90 commands, with more than 150 subcommands
- Written in TypeScript, on [discord.js](https://discord.js.org) v14 and Node.js 24
- Data kept in MongoDB, where a free MongoDB Atlas database is enough
- A web dashboard built with React, in eight languages
- Runs with npm on Windows, macOS and Linux, or from a Docker image for amd64 and arm64

## Features

- **Moderation:** bans, timeouts, warnings that escalate, numbered cases, raid protection, mod mail, ban appeals,
  tickets and audit logs
- **Economy and levelling:** wallets, jobs, a shop, pets, leaderboards, XP, role rewards and rank cards
- **Casino:** roulette, blackjack, slots, hi-lo, coinflip and dice
- **Music:** YouTube and SoundCloud, controlled from one panel
- **Community:** giveaways, role menus, an idea board, a starboard, reminders, birthdays, polls and welcome cards
- **A web dashboard** for server admins, in eight languages

[See every feature](docs/features.md), or the [full list of commands](docs/commands.md).

<table>
<tr>
<td width="50%" align="center"><img alt="A rank card: avatar, level 24, rank 3rd, a progress bar to the next level and a 1.5× XP boost" src="docs/images/bot/rank-card.png"><br><sub><b>/rank</b> in Discord</sub></td>
<td width="50%" align="center"><img alt="The roulette table: chips from four players in their own colours, and the last seven spins along the top" src="docs/images/bot/roulette-table.png"><br><sub><b>Roulette</b> in Discord</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img alt="The dashboard's server overview: member counts, a permission warning, which features are on, and recent changes" src="docs/dashboard/screenshots/overview.png"><br><sub><b>The dashboard</b>, showing one server</sub></td>
</tr>
</table>

**Who uses it:** [servers that asked to be listed](docs/showcase.md); add yours.

## Add Testify to your server

Click **Invite Testify** above, choose a server where you have the **Manage Server** permission, and confirm. Then type
`/help` in that server to see what it can do. There is nothing to install.

## Quick start

To run your own copy, you need:

- [Node.js](https://nodejs.org) 24.11 or newer, and [Git](https://git-scm.com/downloads)
- A bot application and its token from the [Discord Developer Portal](https://discord.com/developers/applications),
  with the **Server Members** and **Message Content** intents turned on
- A MongoDB database. [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) has a free tier

Then, in a terminal:

```bash
git clone https://github.com/Kkkermit/Testify.git
cd Testify
npm ci                   # installs the bot's dependencies
npm run setup -- --dev   # asks for your token, IDs and database, and writes .env.development
npm run dev              # starts the bot, and restarts it when you change a file
```

Never share your `.env` files: they hold your bot's token and your database password.

Doing this for the first time? [Setting up Testify](docs/setup.md) explains every step, from creating the bot in
Discord to running it for your servers. To run it in Docker instead, see
[Running it in Docker](docs/setup.md#running-it-in-docker).

## One-click hosting

No server of your own? Blip Host is a paid hosting service, separate from Testify, that can run a copy for you. You
bring your bot's token, and it sets up the database and the dashboard's address.

<p>
  <a href="https://bliphost.com/r/ya5n8emp"><img alt="1-Click Deploy on Blip Host" src="docs/images/partners/bliphost-deploy.svg"></a>
  <br><sub><b>Affiliate link:</b> the author earns a share of your first payment if you buy through it.</sub>
</p>

Everything your bot sends to and receives from Discord passes through Blip Host's proxy, which can read it, and music
is off there by default. [Blip Host](docs/hosting.md#blip-host) in the hosting guide covers who they are and what to
check first.

## Documentation

| Read this                                                      | To                                                          |
| -------------------------------------------------------------- | ----------------------------------------------------------- |
| [New here?](docs/new-here.md)                                  | Learn the words and tools, and make your first contribution |
| [Setting up Testify](docs/setup.md)                            | Run your own copy, step by step                             |
| [Features](docs/features.md)                                   | See what the bot does, and switch off what you don't want   |
| [Commands](docs/commands.md)                                   | Look up any command, its options and its short names        |
| [The website and the dashboard](docs/website-and-dashboard.md) | Turn on the dashboard and put it on the internet safely     |
| [Hosting](docs/hosting.md)                                     | Run it with Docker, on Railway or on a server of your own   |
| [Make it your own](docs/customising.md)                        | Use your own links, prefix and name                         |
| [Analytics](docs/analytics.md)                                 | See which commands are used, if you want to                 |
| [Questions and troubleshooting](docs/faq.md)                   | Fix a problem, or find a quick answer                       |
| [Security](docs/security.md)                                   | Report a vulnerability, and see how data is handled         |
| [Contributing](docs/contributing.md)                           | Change the code and open a pull request                     |
| [How it is built](docs/articles/README.md)                     | Read how parts of the bot work, and why                     |

Every document is listed in [`docs/README.md`](docs/README.md), and most are also on the website each copy of the
bot serves.

## Contributing

Contributions are welcome, from code to typo fixes and translations, and first-timers are welcome too. If you have not
contributed to an open-source project before, [New here?](docs/new-here.md#making-your-first-contribution) walks you
through it, and the issues labelled
[good first issue](https://github.com/Kkkermit/Testify/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
are a good place to start.

Pull requests go into the `develop` branch. Before you open one, run `npm run check`, which runs the same checks as CI.
[Contributing](docs/contributing.md) covers the rest, and everyone taking part follows the
[code of conduct](docs/code-of-conduct.md).

<p align="center">
  <a href="https://github.com/Kkkermit/Testify/graphs/contributors">
    <img alt="Everybody who has contributed to Testify" src="https://contrib.rocks/image?repo=Kkkermit/Testify" />
  </a>
</p>

## Support

For help with setup or anything else, join the [Discord server](https://discord.gg/xcMVwAVjSD). To report a bug or
suggest a feature, [open an issue](https://github.com/Kkkermit/Testify/issues/new/choose).

If Testify is useful to you, you can [buy the author a coffee](https://buymeacoffee.com/kkermit).

## Licence

Copyright (c) 2024-2026 Kkermit (Kkermit on Discord, [Kkkermit](https://github.com/Kkkermit) on GitHub).

Released under the [MIT licence](LICENSE). You may use, change, share and sell it, as long as the copyright notice and
the licence text in [`LICENSE`](LICENSE) stay in every copy and every project built from it.

The cards' fonts are not covered by it: Inter, Space Grotesk and Noto Sans CJK are under the SIL Open Font Licence,
and the emoji are [Twemoji](https://github.com/twitter/twemoji) by Twitter, under CC-BY 4.0. Their licences are next to
them in [`assets/fonts`](assets/fonts).
