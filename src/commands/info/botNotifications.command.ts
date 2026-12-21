import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { markNoticesRead, noticeBoardFor } from "@lib/notices";

export default defineCommand({
	name: "bot-notifications",
	description: "Shows what the bot's owners want everybody to know, such as a feature being down.",
	category: "info",
	aliases: ["notifications", "notices"],
	private: true,

	async run(interaction, client) {
		const userId = interaction.user.id;
		await markNoticesRead(userId);

		// Only a prefix run has `replyBriefly`, and its answer is seen by the whole channel.
		const seenByChannel = interaction.replyBriefly !== undefined;
		await reply(
			interaction,
			await noticeBoardFor({
				ownerId: client.isOwner(userId) ? userId : null,
				readerId: seenByChannel ? null : userId,
			}),
		);
	},
});
