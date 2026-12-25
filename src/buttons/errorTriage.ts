import { EmbedBuilder } from "discord.js";
import { theme } from "@config/theme";
import { defineButton } from "@core/button";
import { ERROR_TRIAGE_ID, isTriageState, triageRow } from "@lib/bot";

const COLOURS = {
	pending: theme.colours.warning,
	solved: theme.colours.success,
	unsolved: theme.colours.error,
} as const;

export default defineButton({
	id: ERROR_TRIAGE_ID,

	async run(interaction, context) {
		if (!interaction.isButton() || !isTriageState(context.action)) return;

		const original = interaction.message.embeds[0];
		if (!original) return;

		// The reference stays, since it is what a bug report quotes.
		const [reference = ""] = (original.footer?.text ?? "").split(" · ");
		const updated = EmbedBuilder.from(original)
			.setColor(COLOURS[context.action])
			.setFooter({ text: `${reference} · Marked as ${context.action} by ${interaction.user.username}` });

		await interaction.update({ embeds: [updated], components: [triageRow(context.action)] });
	},
});
