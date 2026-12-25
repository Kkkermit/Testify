import { PermissionFlagsBits } from "discord.js";
import { theme } from "@config/theme";
import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { actionEmbed, DEFAULT_REASON, memberToModerate, moderatorOf, removeTimeout } from "@lib/moderation";

export default defineCommand({
	name: "unmute",
	description: "Removes a member's timeout.",
	category: "moderation",
	guildOnly: true,
	permissions: [PermissionFlagsBits.ModerateMembers],
	botPermissions: [PermissionFlagsBits.ModerateMembers],
	options: [
		{ name: "user", description: "The member whose timeout to lift.", type: "user", required: true },
		{ name: "reason", description: "Why the timeout is being lifted.", type: "string" },
	],

	async run(interaction) {
		const target = interaction.options.getUser("user", true);
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;

		const member = await memberToModerate(interaction, target.id);
		await interaction.deferReply();
		const { notified, caseNumber } = await removeTimeout(member.guild, member, moderatorOf(interaction.user), reason);

		await reply(interaction, {
			embeds: [
				actionEmbed({
					action: "Timeout removed",
					emoji: theme.emoji.success,
					target,
					moderator: interaction.user,
					reason,
					caseNumber,
					notified,
				}),
			],
		});
	},
});
