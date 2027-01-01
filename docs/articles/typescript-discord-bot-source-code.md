# TypeScript Discord bot source code to build on

Testify is a complete Discord bot written in TypeScript on discord.js 14, free under the MIT licence. You can take the
code and turn it into your own bot: keep the features you want, switch off the rest, and add commands of your own. This
page takes you from a fork to your first command.

## Is it the right place to start?

| You want                                                                           | Start from                                                                                                            |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| One or two commands, and to learn how a bot works                                  | The [small bot to copy](discord-bot-code-that-works.md#a-small-bot-you-can-copy), which is a single file              |
| An empty template to fill in                                                       | [DiscordBotV14-template](https://github.com/Kkkermit/DiscordBotV14-template), by the same author, in plain JavaScript |
| Tickets, levels, an economy, music or a web dashboard that already work, to change | Testify                                                                                                               |

Testify is a big project: over 800 TypeScript files in the bot, and a React dashboard beside it. You don't need to read
it all, because a command is one file, but it is more than a first bot needs.

## Get your own copy

[Fork it on GitHub](https://github.com/Kkkermit/Testify/fork), then, with your own username in the address:

```bash
git clone https://github.com/your-username/Testify.git
cd Testify
npm ci
npm run setup -- --dev
npm run dev
```

You need Node.js 24.11 or newer, a bot token and a MongoDB database. [Setting up Testify](../setup.md) covers each one.

## Switch off what you don't want

Name the features in `DISABLED_FEATURES`, in your `.env.development` file, and restart:

```ini
DISABLED_FEATURES=music,economy,games
```

Their commands, buttons and dashboard screens all go, and nothing is deleted, so you can change your mind.
[The full list](../features.md#switching-features-off) has every name.

You can also delete a command's file. The bot runs without it, and `npm run check` names the lists that still mention it.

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
its `.command.ts` ending, so there is nothing to register. It works as `/compliment` and as `t?compliment`, it is in
`/help`, and the cooldown and the missing-user message are taken care of.
[Adding a command](../conventions/adding-a-command.md) has the rest: permissions, subcommands and private replies.

Before you commit, bring the generated lists up to date and run the checks:

```bash
npm run docs:commands
npm run i18n:commands
npm run check
```

The checks then name each language the new text is missing from. Add it to the files in `assets/locales/commands/`. Until
you do, Discord shows those readers the English.

## Where things are

| To change                        | Look in                                 |
| -------------------------------- | --------------------------------------- |
| A command                        | `src/commands/`, one file each          |
| A button, menu or form           | `src/buttons/`                          |
| What happens when somebody joins | `src/events/`                           |
| The logic behind a feature       | `src/lib/`, with a folder for each      |
| What is saved                    | `src/database/`                         |
| The web dashboard                | `dashboard/`, and its API in `src/api/` |

These pages each follow one feature through its files: [tickets](discord-ticket-bot.md),
[the economy and casino](discord-casino-and-economy-bot.md), [levels and rank cards](discord-levelling-bot.md) and
[slash and prefix commands](one-command-two-surfaces.md).

## Make it yours

Your bot's name and picture come from your own application in the Discord Developer Portal. Your links, your prefix and who runs it go
in `testify.config.json`. [Make it your own](../customising.md) covers both, and how to take new releases into your fork.

You may share or sell what you build, as long as the copyright notice in [`LICENSE`](../../LICENSE) stays in every copy.
