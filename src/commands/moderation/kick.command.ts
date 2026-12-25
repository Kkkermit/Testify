import { PermissionFlagsBits } from "discord.js";
import { theme } from "@config/theme";
import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { actionEmbed, DEFAULT_REASON, kickMember, memberToModerate, moderatorOf } from "@lib/moderation";

export default defineCommand({
	name: "kick",
	description: "Kicks a member from the server.",
	category: "moderation",
	guildOnly: true,
	permissions: [PermissionFlagsBits.KickMembers],
	botPermissions: [PermissionFlagsBits.KickMembers],
	options: [
		{ name: "user", description: "The member to kick.", type: "user", required: true },
		{ name: "reason", description: "Why they are being kicked.", type: "string" },
	],

	async run(interaction) {
		const target = interaction.options.getUser("user", true);
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;

		const member = await memberToModerate(interaction, target.id);
		await interaction.deferReply();
		const { notified, caseNumber } = await kickMember(member.guild, member, moderatorOf(interaction.user), reason);

		await reply(interaction, {
			embeds: [
				actionEmbed({
					action: "Member kicked",
					emoji: theme.emoji.moderation,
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
