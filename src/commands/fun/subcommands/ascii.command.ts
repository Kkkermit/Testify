import { strings } from "@config/strings";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply } from "@lib/discord";
import { figletText } from "@lib/format";
import { containsProfanity } from "@lib/moderation";

export default defineCommand({
	name: "ascii",
	description: "Converts text into ASCII art.",
	category: "fun",
	cooldown: 5_000,
	options: [
		{
			name: "text",
			description: "The text to convert.",
			type: "string",
			required: true,
			maxLength: 15,
		},
	],

	async run(interaction) {
		const text = interaction.options.getString("text", true);
		if (containsProfanity(text)) throw new UserFacingError(strings.generic.profanity);

		const art = figletText(text);
		// The font draws Latin letters, digits and punctuation; an emoji or another script alone leaves an empty box.
		if (art.trim() === "") throw new UserFacingError("I can draw letters, numbers and punctuation, but none of that.");

		await reply(interaction, { embeds: [embed({ category: "fun", description: `\`\`\`\n${art}\n\`\`\`` })] });
	},
});
