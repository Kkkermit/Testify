import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply } from "@lib/discord";
import { DEFAULT_REASON, unbanAndSay } from "@lib/moderation";

const SNOWFLAKE = /^\d{17,20}$/;

export default defineCommand({
	name: "unban",
	description: "Unbans a user by ID.",
	category: "moderation",
	guildOnly: true,
	permissions: [PermissionFlagsBits.BanMembers],
	botPermissions: [PermissionFlagsBits.BanMembers],
	options: [
		{ name: "user-id", description: "The ID of the banned user.", type: "string", required: true },
		{ name: "reason", description: "Why they are being unbanned.", type: "string" },
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const userId = interaction.options.getString("user-id", true).replace(/\D/g, "");
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;

		if (!SNOWFLAKE.test(userId))
			throw new UserFacingError("That is not a user ID. One is 17 to 20 digits long, like `123456789012345678`.");

		await interaction.deferReply();
		const answer = await unbanAndSay(guild, userId, interaction.user, reason);
		await reply(interaction, { embeds: [answer] });
	},
});
