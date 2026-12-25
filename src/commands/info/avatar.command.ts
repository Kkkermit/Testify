import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { avatarEmbed, userScreensRow } from "@lib/info";

export default defineCommand({
	name: "avatar",
	description: "Shows a user's avatar and banner.",
	category: "info",
	aliases: ["av", "pfp"],
	options: [{ name: "user", description: "The user to look up. Defaults to you.", type: "user" }],

	async run(interaction) {
		const target = interaction.options.getUser("user") ?? interaction.user;

		await reply(interaction, {
			embeds: [avatarEmbed(target)],
			components: [userScreensRow(target.id, "avatar", interaction.user.id)],
		});
	},
});
