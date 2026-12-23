import { randomInt } from "node:crypto";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply } from "@lib/discord";
import { truncate } from "@lib/format";

const ANSWERS = [
	"It is certain.",
	"Without a doubt.",
	"You may rely on it.",
	"Most likely.",
	"Signs point to yes.",
	"Ask again later.",
	"Better not tell you now.",
	"Cannot predict now.",
	"Do not count on it.",
	"My reply is no.",
	"Very doubtful.",
	"Absolutely not.",
] as const;

export default defineCommand({
	name: "8ball",
	description: "Asks the magic eight ball.",
	category: "games",
	options: [{ name: "question", description: "What you want to know.", type: "string", required: true }],

	async run(interaction) {
		const question = interaction.options.getString("question", true).trim();
		if (question === "") throw new UserFacingError("Ask it something first.");

		await reply(interaction, {
			embeds: [
				embed({
					category: "games",
					title: "\u{1f3b1} Magic eight ball",
					fields: [
						{ name: "Question", value: truncate(question, 500) },
						{ name: "Answer", value: ANSWERS[randomInt(ANSWERS.length)] ?? ANSWERS[0] },
					],
				}),
			],
		});
	},
});
