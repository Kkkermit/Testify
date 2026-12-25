import { randomInt } from "node:crypto";
import { type User } from "discord.js";
import { defineCommand, inTextChannel } from "@core/command";
import { embed, reply } from "@lib/discord";
import { formatNumber } from "@lib/format";

export default defineCommand({
	name: "guess-the-number",
	description: "Guess the number the bot is thinking of.",
	category: "games",
	guildOnly: true,
	cooldown: 10_000,
	options: [{ name: "maximum", description: "The highest possible number.", type: "integer", min: 10, max: 1_000 }],

	async run(interaction) {
		const channel = inTextChannel(interaction);
		const maximum = interaction.options.getInteger("maximum") ?? 100;
		const target = randomInt(1, maximum + 1);

		await reply(interaction, {
			embeds: [
				embed({
					category: "games",
					title: "Guess the number",
					description: `I am thinking of a number between **1** and **${formatNumber(maximum)}**. You have 60 seconds and six guesses.`,
				}),
			],
		});

		const collector = channel.createMessageCollector({
			filter: (message) => !message.author.bot && /^\d{1,4}$/.test(message.content.trim()),
			time: 60_000,
			max: 6,
		});

		const winner = await new Promise<User | null>((resolve) => {
			collector.on("collect", (message) => {
				const guess = Number.parseInt(message.content.trim(), 10);
				if (guess === target) {
					resolve(message.author);
					collector.stop();
					return;
				}

				void message.react(guess < target ? "\u2b06\ufe0f" : "\u2b07\ufe0f").catch(() => null);
			});
			collector.on("end", () => {
				resolve(null);
			});
		});

		await interaction.followUp({
			embeds: [
				embed({
					category: "games",
					title: winner ? "Correct" : "Game over",
					description: winner
						? `${winner} got it \u2014 the number was **${formatNumber(target)}**.`
						: `Nobody guessed it. The number was **${formatNumber(target)}**.`,
				}),
			],
		});
	},
});
