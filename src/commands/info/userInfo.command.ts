import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { userInfoCard } from "@lib/info";

export default defineCommand({
	name: "user-info",
	description: "Shows information about a user.",
	category: "info",
	private: true,
	aliases: ["whois", "ui"],
	options: [{ name: "user", description: "The user to look up. Defaults to you.", type: "user" }],

	async run(interaction) {
		const target = interaction.options.getUser("user") ?? interaction.user;
		const member = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;

		await reply(interaction, userInfoCard(target, member, interaction.user.id));
	},
});
