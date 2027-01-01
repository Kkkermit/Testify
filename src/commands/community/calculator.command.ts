import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply } from "@lib/discord";
import { truncate } from "@lib/format";
import { calculate, formatResult } from "@lib/math";

export default defineCommand({
	name: "calculate",
	description: "Evaluates a mathematical expression.",
	category: "community",
	private: true,
	options: [{ name: "expression", description: "The expression to evaluate.", type: "string", required: true }],

	async run(interaction) {
		const expression = interaction.options.getString("expression", true).trim();

		if (expression.length > 200) throw new UserFacingError("Keep the expression to 200 characters.");

		const result = formatResult(calculate(expression));

		await reply(interaction, {
			embeds: [
				embed({
					category: "community",
					title: "Calculator",
					fields: [
						{ name: "Expression", value: `\`\`\`\n${truncate(expression, 500)}\n\`\`\`` },
						{ name: "Result", value: `\`\`\`\n${result}\n\`\`\`` },
					],
				}),
			],
		});
	},
});
