# Discord bot code that works in 2027

A lot of the Discord bot code you find by searching no longer runs. Discord and discord.js have both changed, and old
tutorials and repositories stay online. This page has a small bot you can copy, the reasons older code stops working
with the error each one gives, and a complete bot to start from. It was checked in January 2027 with discord.js 14.29
and Node.js 24.

## A small bot you can copy

You need [Node.js](https://nodejs.org) 24 or newer, and a bot token from the
[Discord Developer Portal](https://discord.com/developers/applications). In an empty folder, run:

```bash
npm init -y
npm install discord.js@14
```

Save this as `index.mjs`:

```js
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const ping = { name: "ping", description: "Checks the bot is awake" };

client.once(Events.ClientReady, async (ready) => {
	await ready.application.commands.set([ping]);
	console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
	if (!interaction.isChatInputCommand()) return;
	if (interaction.commandName !== ping.name) return;
	await interaction.reply({ content: "Pong!", flags: MessageFlags.Ephemeral });
});

await client.login(process.env.DISCORD_TOKEN);
```

Put your token in a file called `.env`, as `DISCORD_TOKEN=your-token`, and start the bot:

```bash
node --env-file=.env index.mjs
```

Invite it to a server with the `bot` and `applications.commands` scopes, and type `/ping`.

> [!WARNING]
> Anybody with your token controls your bot. Never paste it into the code, a screenshot or a public repository.
> `commands.set` also replaces every slash command the bot has, so use a new application to try this.

## Why older Discord bot code stops working

| What you see                                                   | Why                                                                                                               | What to do                                                                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `MessageEmbed is not a constructor`                            | The code is for discord.js 13. Version 14 renamed the builders                                                    | Use `EmbedBuilder`, `ActionRowBuilder`, `ButtonBuilder` and `AttachmentBuilder`                      |
| `Cannot read properties of undefined (reading 'FLAGS')`        | `Intents.FLAGS` went in version 14                                                                                | Use `GatewayIntentBits`                                                                              |
| `Valid intents must be provided for the Client`                | The code is for discord.js 12 or older, which needed no intents                                                   | Pass `intents` to `new Client`                                                                       |
| `Used disallowed intents`                                      | The code asks for an intent that is off for your bot                                                              | Turn it on in the Developer Portal, under **Bot**, or stop asking for it                             |
| The bot is online but ignores `!ping`                          | It listens for the old `message` event, or cannot read messages                                                   | Listen for `messageCreate`, and turn on the **Message Content** intent in the code and portal        |
| A music bot cannot join a voice channel, or closes with `4017` | Since 1 March 2026, Discord refuses voice connections without its end-to-end encryption, except in Stage channels | Update `@discordjs/voice` to 0.19.1 or newer. [More on music bots](discord-music-bot-not-working.md) |
| Music joins, then plays nothing                                | YouTube changes often, and `ytdl-core` has had no release since July 2023                                         | Use a downloader that is still updated, such as `yt-dlp`                                             |
| A warning that `ready` was renamed to `clientReady`            | It still works in version 14, and stops in version 15                                                             | Listen for `Events.ClientReady`                                                                      |
| A warning that `ephemeral` is deprecated                       | Private replies are now a flag                                                                                    | Use `flags: MessageFlags.Ephemeral`                                                                  |

## How to tell if a bot's code still works

Before you spend an evening on somebody else's code, look at these:

1. **The discord.js version** in `package.json`. Version 14 is the current one; anything lower needs rewriting first.
2. **The date of the last release or commit.** A music bot last updated before March 2026 probably cannot join a call.
3. **Whether tests run on every change.** A green tick beside the latest commit on GitHub means more than a promise in
   the README.
4. **A lockfile**, such as `package-lock.json`, so you install the versions the author tested.
5. **What it does with your token.** It should be read from an environment file. Leave code alone if it is scrambled,
   or if it sends anything to a web address you do not recognise.
6. **The licence.** Without one, you have no permission to use the code.

## A complete bot to start from

[Testify](https://github.com/Kkkermit/Testify) is the whole of a working Discord bot, free under the MIT licence:
moderation, tickets, an economy, a casino, levels, music, giveaways and a web dashboard. It is written in TypeScript on
discord.js 14, and every command works as a slash command and as a typed one.

You do not have to take its word that it works:

- The tests run on every change, and every night on Windows, macOS and Linux.
  [The results are public](https://github.com/Kkkermit/Testify/actions).
- The [copy anybody can invite](https://testify.lol/) runs the same code as the latest
  [release](https://github.com/Kkkermit/Testify/releases).
- Every change is also checked for packages with a serious known security problem.

```bash
git clone https://github.com/Kkkermit/Testify.git
cd Testify
npm ci
npm run setup -- --dev
npm run dev
```

It needs a MongoDB database as well as a token, and [Setting up Testify](../setup.md) covers both from the start. It is
a big project, so if you want to learn by reading, begin with
[slash and prefix commands from the same code](one-command-two-surfaces.md), which follows a single command through it. To add your
own, see [adding a command](../conventions/adding-a-command.md), and to put your own name on it,
[make it your own](../customising.md).

## Questions

### Which language should I write a Discord bot in?

JavaScript or TypeScript with discord.js, and Python with discord.py, are both widely used and still updated. Choose the
one you know. TypeScript catches a renamed method before the bot starts.

### Can I copy the code and use it for my own bot?

Testify's, yes. The MIT licence lets you use, change and share it, as long as the copyright notice stays in your copy.

### Do I need to pay for hosting?

Not to try it: the bot runs on your own computer while the program is open. To keep it online all day it needs a
computer that stays on. [Hosting](../hosting.md) compares the ways to do that.
