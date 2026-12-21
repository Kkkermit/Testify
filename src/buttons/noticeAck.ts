import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { embed, pressedPrivately, redrawPanel } from "@lib/discord";
import { acknowledgeNotice, NOTICE_ACK_ID, NOTICE_COMMAND, noticeBoardFor } from "@lib/notices";

export default defineButton({
	id: NOTICE_ACK_ID,

	async run(interaction, context) {
		if (!interaction.isButton() || context.action !== "give") return;

		const userId = interaction.user.id;
		const refused = await checkOpenControl(
			context.client,
			{ userId, guildId: interaction.guildId, locale: interaction.locale },
			NOTICE_COMMAND,
		);
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const [noticeId = "", boardOwner] = context.args;
		const claim = await acknowledgeNotice(noticeId, userId);
		if (claim === "gone") throw new UserFacingError("That notification is not up any more.");
		if (claim === "already") {
			await interaction.reply({
				embeds: [embed({ category: "info", description: "👍 You already gave this notification a thumbs up." })],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		// Somebody taken off the owners' list since the board was drawn gets it back without the controls.
		const ownerId = boardOwner !== undefined && context.client.isOwner(boardOwner) ? boardOwner : null;
		await redrawPanel(
			interaction,
			await noticeBoardFor({ ownerId, readerId: pressedPrivately(interaction) ? userId : null }),
		);
	},
});
