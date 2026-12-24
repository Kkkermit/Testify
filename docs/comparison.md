# Testify compared with MEE6, Dyno and Carl-bot

MEE6, Dyno and Carl-bot are some of the best-known Discord bots. If you are looking for a free, open-source alternative
to one of them, this page sets out what Testify is, what it covers and where it differs, so you can decide whether it
suits your server.

> [!NOTE]
> Other bots change what they offer and what they charge for, so this page doesn't list either. Check each bot's own
> website for what it does today.

## The difference in one paragraph

MEE6, Dyno and Carl-bot are hosted bots: a company runs each one, you add it to your server, and each has paid plans.
They suit you if you want a bot with nothing to look after. Testify can be added the same way, and covers much of the
same ground. The differences are that every feature is free, the code is open, and you can run your own copy, with your
own name and picture, keeping your server's data in a database you control.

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
| Can I switch off what I don't use?   | Yes. Any command can be switched off in one server, and whoever runs a copy can switch whole features off                                                                  |
| Which languages does it speak?       | The dashboard is in eight languages, and so are the slash command menus and common replies, which follow each person's Discord language. Most other replies are in English |

Ask the same questions of any other bot, on its own website, before you choose.

## What Testify covers

Testify is one bot for what many servers add several bots for:

- **Moderation:** bans, timeouts, warnings that escalate, numbered cases, raid protection, a honeypot channel that
  catches spam bots, Discord's own AutoMod filters, audit logging, mod mail, ban appeals and support tickets
- **Levelling:** XP, role rewards, XP boosts for chosen roles and drawn rank cards
- **Community:** welcome cards, role menus, giveaways, a starboard, an idea board, reminders, birthdays, polls,
  auto-responders, scheduled messages and voice channels created on join
- **Economy and casino:** wallets, jobs, a shop, pets, leaderboards, roulette, blackjack, slots and more
- **Music:** YouTube and SoundCloud, controlled from one panel. Spotify links can't be played, because Spotify's audio
  is protected

[What Testify does](features.md) lists every feature, and [the command list](commands.md) every command.

## Trying it beside the bot you have

You can add Testify to a server that already has another bot, and try it before you decide. Testify doesn't read
another bot's settings, so set up each feature you want with its command in Discord, or on the dashboard. If both bots
answer the same prefix, change Testify's with `/prefix`.

To run a copy of your own instead, start with [Setting up Testify](setup.md), or the [FAQ](faq.md#where-can-i-host-it)
for where to host it.
