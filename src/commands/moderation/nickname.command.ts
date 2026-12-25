import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { personText, reply, successEmbed } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";
import { assertModeratable, containsProfanity, memberIn } from "@lib/moderation";

export default defineCommand({
	name: "nickname",
	description: "Changes or clears a member's nickname.",
	category: "moderation",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageNicknames],
	botPermissions: [PermissionFlagsBits.ManageNicknames],
	options: [
		{ name: "user", description: "The member to rename.", type: "user", required: true },
		{
			name: "nickname",
			description: "The new nickname. Leave empty to clear it.",
			type: "string",
			maxLength: 32,
		},
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);
		const typed = interaction.options.getString("nickname")?.trim() ?? "";
		const nickname = typed === "" ? null : typed;

		if (nickname !== null && containsProfanity(nickname)) throw new UserFacingError(strings.generic.profanity);

		const member = await memberIn(guild, target.id);
		if (!member) throw new UserFacingError(strings.moderation.memberNotFound);
		// Renaming yourself is what Discord's own Change Nickname allows, so only somebody else is checked against you.
		if (member.id !== interaction.user.id) assertModeratable(interaction, member);
		if (!member.manageable) throw new UserFacingError(strings.moderation.notModeratable);

		await member.setNickname(nickname, `Changed by ${interaction.user.username}`);

		await reply(interaction, {
			embeds: [
				successEmbed(
					nickname === null
						? `Cleared the nickname of ${personText(target)}.`
						: `The nickname of ${personText(target)} is now **${escapeMarkdown(nickname)}**.`,
				),
			],
		});
	},
});
