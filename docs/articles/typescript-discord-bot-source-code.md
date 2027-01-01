# TypeScript Discord bot source code to build on

Testify is a complete Discord bot written in TypeScript on discord.js 14, free under the MIT licence. You can take the
code and turn it into your own bot: keep the features you want, switch off the rest, and add commands of your own. This
page takes you from a fork to your first command.

## Is it the right place to start?

- **One or two commands, and to learn how a bot works:** the
  [small bot to copy](discord-bot-code-that-works.md#a-small-bot-you-can-copy), which is a single file.
- **A starter with a few example commands:**
  [DiscordBotV14-template](https://github.com/Kkkermit/DiscordBotV14-template), by the same author, in plain JavaScript.
- **Tickets, levels, an economy, music or a web dashboard that already work, to change:** Testify.

Testify is a big project: over 800 TypeScript files in the bot, and a React dashboard beside it. You don't need to read
it all, because a command is one file, but it is more than a first bot needs.

## Get your own copy

You need Node.js 24.11 or newer, a bot with its two privileged intents switched on, and a MongoDB database. The setup
asks for the bot's token and application ID, your own Discord user ID and the database's address.
[Setting up Testify](../setup.md) shows where to find each one.

[Fork it on GitHub](https://github.com/Kkkermit/Testify/fork), then, with your own username in the address:

```bash
git clone https://github.com/your-username/Testify.git
cd Testify
npm ci
npm run setup -- --dev
npm run dev
```

## Switch off what you don't want

Name the features in `DISABLED_FEATURES` and restart. `npm run dev` reads `.env.development`, and `npm start` reads
`.env`:

```ini
DISABLED_FEATURES=music,economy,games
```

Their commands, buttons and dashboard screens all go, and nothing is deleted, so you can change your mind. Switching off
`economy` takes the casino, the lottery and treasure drops with it, because they use its money.
[The full list](../features.md#switching-features-off) has every name.

This is safer than deleting files, because other files may import the one you delete, and then the bot won't start.

## Add a command

Save this as `src/commands/fun/compliment.command.ts`:

```ts
import { randomInt } from "node:crypto";
import { defineCommand } from "@core/command";
import { reply, successEmbed } from "@lib/discord";

const COMPLIMENTS = ["makes this server better.", "explains things well.", "has great taste in bots."];

export default defineCommand({
	name: "compliment",
	description: "Says something nice about someone.",
	category: "fun",
	cooldown: 5_000,
	options: [{ name: "user", description: "Who to compliment.", type: "user", required: true }],
	async run(interaction) {
		const user = interaction.options.getUser("user", true);
		const line = COMPLIMENTS[randomInt(COMPLIMENTS.length)] ?? "is great.";
		await reply(interaction, { embeds: [successEmbed(`<@${user.id}> ${line}`)] });
	},
});
```

Stop the bot and start it again, because `npm run dev` only watches files it has already loaded. It finds the new one by
its `.command.ts` ending, so there is nothing to register. It works as `/compliment` and as `t?compliment`, and it is in
`/help`. The cooldown works too, but you won't see it, because the bot's owners skip it.
[Adding a command](../conventions/adding-a-command.md) has the rest: permissions, subcommands and private replies.

**Discord allows a bot 100 commands, and Testify is close to that.** Before you add more than one, switch a feature
off or [make yours a subcommand](../contributing.md#discords-limit-of-100-commands), which doesn't count.

Before you commit, bring the generated lists up to date and run the checks:

```bash
npm run docs:commands
npm run i18n:commands
npm run check
```

The check takes a few minutes, and fails until the new text is in all seven translation files in
`assets/locales/commands/`. It names each one that is missing, and the English will do for now. Then
commit with `npm run commit`, which writes the message in the format the project's hook asks for.

## Where things are

[Where things go](../contributing.md#where-things-go) lists the folder for each kind of change.

These pages each follow one feature through its files: [tickets](discord-ticket-bot.md),
[the economy and casino](discord-casino-and-economy-bot.md), [levels and rank cards](discord-levelling-bot.md) and
[slash and prefix commands](one-command-two-surfaces.md).

## Make it yours

Your bot's name and picture come from your own application in the Discord Developer Portal. Your links, your prefix and
who runs it go in `testify.config.json`. [Make it your own](../customising.md) covers both, and how to take new releases
into your fork.

You may share or sell what you build, as long as the copyright notice in [`LICENSE`](../../LICENSE) stays in every copy.
