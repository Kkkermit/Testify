import { botName } from "@core/brand";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, personText, reply, successEmbed } from "@lib/discord";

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
		} catch {
			throw new UserFacingError("I could not send them a direct message. Their DMs are probably closed.");
		}

		await reply(interaction, {
			embeds: [successEmbed(`Message delivered to ${personText(target)}.`)],
		});
	},
});
