import { PermissionFlagsBits } from "discord.js";
import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { DEFAULT_REASON, memberToModerate, timeoutAndSay } from "@lib/moderation";

export default defineCommand({
	name: "mute",
	description: "Times a member out.",
	category: "moderation",
	aliases: ["timeout"],
	guildOnly: true,
	permissions: [PermissionFlagsBits.ModerateMembers],
	botPermissions: [PermissionFlagsBits.ModerateMembers],
	options: [
		{ name: "user", description: "The member to time out.", type: "user", required: true },
		{ name: "duration", description: "How long, for example 10m, 2h or 3d.", type: "string", required: true },
		{ name: "reason", description: "Why they are being timed out.", type: "string" },
	],

	async run(interaction) {
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;
		const duration = interaction.options.getString("duration", true);

		const member = await memberToModerate(interaction, interaction.options.getUser("user", true).id);
		await interaction.deferReply();
		const answer = await timeoutAndSay(member, interaction.user, duration, reason);
		await reply(interaction, { embeds: [answer] });
	},
});
