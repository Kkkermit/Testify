# An open-source alternative to MEE6, Dyno and Carl-bot

Testify is a free, open-source Discord bot that covers much of what servers add MEE6, Dyno or Carl-bot for. You can add
the copy that is already running, or host your own. This page lists the command for each job, and what Testify can't do,
so you can decide before you add anything.

> [!NOTE]
> Other bots change what they offer and what they charge for, so this page doesn't list either. Check each bot's own
> website for what it does today.

## The difference in one paragraph

MEE6, Dyno and Carl-bot are hosted bots: a company runs each one, you add it to your server, and each has paid plans.
They suit you if you want a bot with nothing to look after. Testify can be added the same way. The differences are that
every feature is free, the code is open, and you can run your own copy, with your own name and picture, keeping your
server's data in a database you control.

## What to use for each job

| Job                                      | In Testify                                                       |
| ---------------------------------------- | ---------------------------------------------------------------- |
| Levels, a leaderboard and role rewards   | `/levelling`, `/rank`, `/leaderboard`                            |
| Roles members pick for themselves        | `/role-menu`, and `/auto-role` for a role given on joining       |
| Welcome and goodbye messages             | `/welcome`, with an image card                                   |
| Warnings, timeouts, kicks and bans       | `/warn`, `/mute`, `/kick`, `/ban`, and `/case` to look one up    |
| Word, spam, mention and link filters     | `/automod`, `/anti-link`                                         |
| Raids and spam bots                      | `/raid-protection`, `/honeypot`, `/verify`                       |
| A log of edits, deletions and moderation | `/audit-logging`, with a channel for each kind of event          |
| Support tickets, with transcripts        | `/ticket`                                                        |
| Members messaging the staff              | `/modmail`, and `/appeals` for banned members                    |
| Replies to chosen words                  | `/auto-responder`                                                |
| Messages posted later, or every day      | `/schedule`, `/remind`                                           |
| Giveaways, polls and ideas               | `/giveaway`, `/poll`, `/idea`                                    |
| A board of popular messages              | `/starboard`                                                     |
| Voice channels made when somebody joins  | `/temp-voice`                                                    |
| Music from YouTube and SoundCloud        | `/play`, `/music`                                                |
| An economy, a shop and a casino          | `/work`, `/shop`, `/casino` and [the rest](commands.md#-economy) |

Each one also works as a typed command, such as `t?warn`, and nearly all can be set up on the web dashboard.

## What Testify can't do

- It doesn't post when somebody goes live on Twitch, uploads to YouTube or posts on Reddit or X.
- It can't play Spotify links, because Spotify's audio is protected.
- It has no AI chat. `/ask` answers questions about the bot from written help articles.
- Most replies are in English. The slash command menus, common replies and dashboard are in eight languages.
- Nobody is paid to keep the running copy online or to answer you. Help comes from the
  [Discord server](https://discord.gg/xcMVwAVjSD).

## Questions to ask of any bot

| Question                             | Testify's answer                                                                                                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What does it cost?                   | Nothing. Every feature is free, with no premium tier. Running your own copy costs only what your server or database does                                                   |
| Can I read the code?                 | Yes. It is open source under the [MIT licence](../LICENSE), so you can read it, change it and share it                                                                     |
| Can I run my own copy?               | Yes, with npm on Windows, macOS and Linux, or from a Docker image for amd64 and arm64. [Setting up Testify](setup.md) has every step                                       |
| Can it have my own name and picture? | Your own copy is your own bot application, so it has the name and picture you give it                                                                                      |
| Where is my server's data kept?      | In the MongoDB database of whoever runs the copy: yours, if you run it. The privacy notice on the bot's website lists everything it keeps                                  |
| Is there a dashboard?                | Yes. A web dashboard for server admins, in eight languages, served by the bot itself                                                                                       |
| Slash commands or a prefix?          | Both. Every command works as a slash command and with a prefix, such as `/ban` and `t?ban`                                                                                 |
| Can I switch off what I don't use?   | Yes. Any command but `/help`, `/privacy` and `/delete-my-data` can be switched off in one server, and whoever runs a copy can switch whole features off                    |
| Which languages does it speak?       | The dashboard is in eight languages, and so are the slash command menus and common replies, which follow each person's Discord language. Most other replies are in English |

Ask the same questions of any other bot, on its own website, before you choose.

## Trying it beside the bot you have

You can add Testify to a server that already has another bot, and try it before you decide. Testify doesn't read
another bot's settings, so set up each feature you want with its command in Discord, or on the dashboard. If both bots
answer the same prefix, change Testify's with `/prefix`.

[What Testify does](features.md) lists every feature, and [the command list](commands.md) every command.

To run a copy of your own instead, start with [Setting up Testify](setup.md), or the [FAQ](faq.md#where-can-i-host-it)
for where to host it.
