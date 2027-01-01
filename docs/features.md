# What Testify does

## Features

Every command works as a slash command and with a prefix (`/ban` and `t?ban`), and a server can switch off almost
anything it doesn't want.

[`commands.md`](commands.md) lists every command, subcommand and alias, and is generated from the code, so it is always
current. In Discord, `/help` shows the same list.

### Moderation

- Ban, softban, kick, time out, lock channels, slowmode, nicknames and roles
- Warnings that escalate: a server chooses what the first, second and third warning do, from a timeout to a ban
- Numbered moderation cases for every warning, timeout, kick and ban, whether it came from a command or the dashboard
- Raid protection: brand-new accounts are held back and staff are told about a sudden wave of joins
- A honeypot: a trap channel where any spam bot or hacked account that posts is removed at once, with its recent
  messages, and sent an invite back
- Ban appeals, written on the website and decided in Discord or on the dashboard
- Mod mail: members message the bot and each conversation becomes a thread staff can answer
- Right-click actions to warn or time out a member, report a message or add it to the starboard
- Discord's own AutoMod filters for words, spam, mentions and links
- Audit logging of 19 kinds of server event: who did it and why, before and after, and buttons to act on it, with a
  channel of its own for any group or event
- Support tickets with panels, claiming, locking, and transcripts kept in Discord and readable on the dashboard

### Economy and levelling

- Wallet and bank, with work, daily rewards, begging, robbing, heists and transfers
- A shop with houses, businesses, bank interest, jobs that level up, and pets that earn while they are fed and walked;
  servers can also sell their own roles
- Each server sets its own pay rate, starting money, XP rate and whether robbing is allowed
- A lottery, and money that drops in chat at random
- Leaderboards for this server or every server
- Levelling with XP, role rewards, XP boosts for chosen roles and drawn rank cards

### Casino

- Roulette on a shared table that anyone in the channel can bet on
- Blackjack and hi-lo, dealt on drawn card tables
- Slots, coinflip and dice
- The bet is taken before the game is drawn, so a restart never loses anyone's money
- Each server can close the casino, switch single games off and set bet limits

### Music

- YouTube and SoundCloud, by link or by search, with suggestions as you type
- One panel with the queue and buttons for pause, skip, previous, loop and shuffle
- Volume from 0 to 200%
- DJ roles and an on/off switch for each server

### Community

- Giveaways that keep running through a restart
- Role menus where members pick their own roles
- An idea board that members post to and vote on
- A starboard that reposts popular messages
- Voice channels created when someone joins a lobby, and deleted when they empty
- Invite tracking: whose invite brought each member in
- Reminders, birthdays (day and month only, never the year), polls and away notes
- Auto-responders and scheduled messages
- Welcome cards for new members and a message when someone leaves
- Counting, sticky messages, roles given on join, verification, member-count channels and a self-updating bot
  statistics message

### Everything else

- Information about users, servers, roles, avatars and banners, and personal profiles
- Games: guess the number, guess the Pokémon, fast typing, rock paper scissors, would you rather and the magic 8-ball
- `/ask`, a help desk that answers from written help articles
- Any command except `/help`, `/privacy` and `/delete-my-data` can be switched off for one server, or by the bot's owner
  for every server
- The slash command menus and the bot's common replies in eight languages, following each person's Discord language
- Notices from the bot's owners, for example when music is down; anybody can give one a thumbs up, and only the
  owners see who

## In Discord

The bot draws its own images. These come from the bot's code (`npm run docs:images` redraws them with made-up members).

<table>
<tr>
<td width="50%" align="center"><img alt="A rank card: avatar, level 24, rank 3rd, a progress bar to the next level and a 1.5× XP boost" src="images/bot/rank-card.png"><br><sub><b>/rank</b>: level, rank and progress</sub></td>
<td width="50%" align="center"><img alt="A welcome card: the new member's avatar over the server's background, with their member number" src="images/bot/welcome-card.png"><br><sub><b>Welcome card</b>, sent when someone joins</sub></td>
</tr>
<tr>
<td align="center" colspan="2"><img alt="The now-playing card: artwork, title, artist, source and track length" src="images/bot/now-playing.jpg" width="80%"><br><sub><b>Now playing</b>, on the music panel</sub></td>
</tr>
<tr>
<td align="center" valign="top"><img alt="The money leaderboard: the top ten with medals for the first three and the reader's own row outlined" src="images/bot/leaderboard.png"><br><sub><b>/leaderboard</b>: the top ten, with your own row outlined</sub></td>
<td align="center" valign="top"><img alt="A roulette wheel with the ball settled in 17" src="images/bot/roulette-wheel.png" width="70%"><br><sub><b>Roulette</b>, after the spin</sub><br><br><img alt="The roulette table: chips from four players in their own colours, and the last seven spins along the top" src="images/bot/roulette-table.png"><br><sub>Each player's chips in their own colour</sub></td>
</tr>
<tr>
<td align="center"><img alt="A blackjack table: the player has a natural blackjack against the dealer's 17" src="images/bot/blackjack.png"><br><sub><b>Blackjack</b>: pays 3 to 2, dealer stands on 17</sub></td>
<td align="center"><img alt="A hi-lo table: the current card, the cards called before it and the multiplier" src="images/bot/hilo.png"><br><sub><b>Hi-lo</b>: call each card, cash out any time</sub></td>
</tr>
<tr>
<td align="center"><img alt="A slot machine showing three sevens on the pay line" src="images/bot/slots.png"><br><sub><b>Slots</b></sub></td>
<td align="center"><img alt="Two dice showing six and four" src="images/bot/dice.png"><br><sub><b>Dice</b>: under, over or exactly seven</sub></td>
</tr>
</table>

## Slash and prefix

Every command works both ways:

```text
/ban user:@someone reason:spamming
t?ban @someone spamming
```

The prefix is `t?` unless a server changes it, and capital letters don't matter, so `T?help` works too. `/prefix` shows
a server's prefix, and anyone with **Manage Server** can change it there, put it back to `t?`, or switch prefix commands
off so only slash commands work.

Many commands also have short names for the prefix, such as `t?bal` for `t?balance`. [`commands.md`](commands.md) lists
them beside each command.

Some slash commands answer only you, which Discord shows as "Only you can see this". An ordinary message can't do that,
so the prefix version replies in the channel and deletes both messages after 20 seconds, with a countdown.

## Command categories

| Category   | What is in it                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Economy    | Balance, work, daily, rob, heist, shop, pets, lottery and leaderboards                          |
| Moderation | Ban, kick, mute, warn, cases, softban, lock, clear, roles and slowmode                          |
| Info       | User, server and role info, profiles, help, `/ask` and Delete my data                           |
| Settings   | AutoMod, raid protection, the honeypot, audit logging, auto-responders, schedules and welcome   |
| Community  | Birthdays, polls, reminders, ideas, the starboard, join to create and more                      |
| Fun        | ASCII art, fake tweets, IQ and other jokes                                                      |
| Levelling  | Rank cards and the levelling settings                                                           |
| Feedback   | Suggestions and bug reports, sent to the bot's developers                                       |
| Music      | Play, queue, loop, shuffle, skip, volume and DJ roles                                           |
| Casino     | Roulette, blackjack, slots, hi-lo, coinflip, dice, stats and bet limits                         |
| Games      | Guess the number, guess the Pokémon, fast typing, rock paper scissors, would you rather, 8-ball |
| Giveaways  | Start, end, reroll and delete                                                                   |
| Tickets    | Set up, check and switch off support tickets                                                    |
| Owner      | Commands only the bot's owners can run                                                          |

Discord allows a bot at most 100 slash commands, so some, such as `/casino`, `/game` and `/fun`, hold many subcommands
under one name.

## Switching features off

Not every server wants a casino, and not every host wants music. To run the bot without some features, name them in
`DISABLED_FEATURES` in your `.env`, separated by commas, and restart:

```ini
DISABLED_FEATURES=music,casino
```

A feature that is off is removed everywhere: its commands leave Discord's menu, `/help` and the help articles, and its
dashboard screens leave the sidebar. If someone presses a button on an old message from that feature, the bot replies
that the feature is off.

| Feature      | What goes                                                         |
| ------------ | ----------------------------------------------------------------- |
| `music`      | `/play`, `/music` and the music panel                             |
| `economy`    | Wallets, work, the shop, pets, heists and the money leaderboard   |
| `casino`     | `/casino` and its six games                                       |
| `lottery`    | `/lottery` and its draws                                          |
| `treasure`   | Money that drops in chat                                          |
| `levelling`  | XP, `/rank`, level rewards and the levels leaderboard             |
| `tickets`    | `/ticket` and the ticket panel                                    |
| `giveaways`  | `/giveaway`                                                       |
| `games`      | `/game`                                                           |
| `fun`        | `/fun` and `/how`                                                 |
| `modmail`    | `/modmail`, its direct messages and the **Report message** action |
| `appeals`    | `/appeals` and the ban appeal page                                |
| `starboard`  | `/starboard` and the **Add to starboard** action                  |
| `ideas`      | `/idea`                                                           |
| `temp-voice` | Join-to-create voice channels                                     |
| `birthdays`  | `/birthday` and its posts                                         |
| `invites`    | Invite tracking                                                   |

The casino, the lottery and treasure use the economy's money, so switching off `economy` switches them off too. A
misspelt name stops the bot at start-up and lists the real ones. Nothing is deleted: a feature switched back on finds
its settings where they were.

Each feature is declared once, in [`shared/src/botFeatures.ts`](../shared/src/botFeatures.ts), with everything it owns.

## Compared with version 1

Testify v2 is a rewrite of the original JavaScript bot in TypeScript.

|                  | v1 (JavaScript)                                                       | v2 (TypeScript)                                                    |
| ---------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Slash and prefix | Two copies of every command, kept in step by hand                     | One file per command, serving both                                 |
| Types            | None                                                                  | Strict TypeScript                                                  |
| Settings         | IDs written into the code, so a new copy logged into the wrong server | One checked `.env` file, with no IDs in the code                   |
| Start-up         | Registering commands raced the login                                  | Each step waits for the one before, and a broken file names itself |
| Errors           | Stack traces could reach the chat                                     | Users get a short apology and a reference; the log gets the detail |
| Money            | Balances could be duplicated under load                               | Every change of balance is one database update                     |
| Tests            | A few                                                                 | Over 5,000, run on Windows, Linux and macOS                        |
| Setup            | By hand, including editing a file inside `node_modules`               | `npm run setup`                                                    |
| Web              | None                                                                  | A website with the docs and the source code, and a dashboard       |

Everything the old bot did is still here, apart from the parts that needed paid or personal API keys: Spotify,
Valorant, Instagram and the AI commands.
