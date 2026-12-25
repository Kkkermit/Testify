import { PermissionFlagsBits } from "discord.js";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply } from "@lib/discord";
import { parseDuration } from "@lib/format";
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

		const durationMs = parseDuration(interaction.options.getString("duration", true));
		if (durationMs === null) {
			throw new UserFacingError("That duration is not valid. Try something like `10m`, `2h` or `3d`.");
		}

		const member = await memberToModerate(interaction, interaction.options.getUser("user", true).id);
		const answer = await timeoutAndSay(member, interaction.user, durationMs, reason);
		await reply(interaction, { embeds: [answer] });
	},
});
