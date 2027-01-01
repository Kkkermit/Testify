import { CannotSendMessagesToThisUserErrorCodes, DiscordAPIError } from "discord.js";
import { botName } from "@core/brand";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, personText, reply, successEmbed } from "@lib/discord";

const REFUSED = new Set<number | string>(CannotSendMessagesToThisUserErrorCodes);

export default defineCommand({
	name: "dm",
	description: "Sends a direct message through the bot.",
	category: "owner",
	private: true,
	ownerOnly: true,
	options: [
		{ name: "user", description: "Who to message.", type: "user", required: true },
		{ name: "message", description: "What to say.", type: "string", required: true, maxLength: 1_800 },
	],

	async run(interaction) {
		const target = interaction.options.getUser("user", true);
		const content = interaction.options.getString("message", true);

		try {
			await target.send({
				embeds: [
					embed({
						category: "owner",
						title: `A message from ${botName()}`,
						description: content,
						footer: `Sent by ${interaction.user.username}`,
					}),
				],
			});
		} catch (error) {
			if (!(error instanceof DiscordAPIError) || !REFUSED.has(error.code)) throw error;
			throw new UserFacingError(
				"Discord would not deliver that. Their direct messages are closed, or they share no server with me.",
			);
		}

		await reply(interaction, {
			embeds: [successEmbed(`Message delivered to ${personText(target)}.`)],
		});
	},
});
