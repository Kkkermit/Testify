import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply } from "@lib/discord";
import { actionEmbed, assertModeratable, banUser, DEFAULT_REASON, memberIn, moderatorOf } from "@lib/moderation";

export default defineCommand({
	name: "ban",
	description: "Bans a user from the server.",
	category: "moderation",
	guildOnly: true,
	permissions: [PermissionFlagsBits.BanMembers],
	botPermissions: [PermissionFlagsBits.BanMembers],
	options: [
		{ name: "user", description: "The user to ban.", type: "user", required: true },
		{ name: "reason", description: "Why they are being banned.", type: "string" },
		{
			name: "delete-days",
			description: "Days of their messages to delete (0-7).",
			type: "integer",
			min: 0,
			max: 7,
		},
	],

	async run(interaction, client) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;
		const deleteDays = interaction.options.getInteger("delete-days") ?? 0;

		if (target.id === client.user?.id) throw new UserFacingError(strings.moderation.botTarget);
		if (target.id === interaction.user.id) throw new UserFacingError(strings.moderation.selfTarget);

		const member = await memberIn(guild, target.id);
		if (member) assertModeratable(interaction, member);
		await interaction.deferReply();

		const { notified, caseNumber } = await banUser(
			guild,
			target,
			member,
			moderatorOf(interaction.user),
			reason,
			deleteDays,
		);

		await reply(interaction, {
			embeds: [
				actionEmbed({
					action: "User banned",
					emoji: theme.emoji.moderation,
					target,
					moderator: interaction.user,
					reason,
					caseNumber,
					notified,
					extra:
						deleteDays === 0
							? []
							: [
									{
										name: "Messages deleted",
										value: `The last ${deleteDays === 1 ? "day" : `${String(deleteDays)} days`}`,
										inline: true,
									},
								],
				}),
			],
		});
	},
});
