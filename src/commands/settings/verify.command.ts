import { PermissionFlagsBits } from "discord.js";
import { type CommandInput, defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { deleteVerifyConfig, getVerifyConfig } from "@database/repositories/verificationRepository";
import { reply, successEmbed } from "@lib/discord";
import { normaliseVerify, recordsSettings, roleTooHigh, verifyPanel } from "@lib/settings";

async function openPanel(interaction: CommandInput): Promise<void> {
	const guild = inGuild(interaction);
	const config = normaliseVerify(await getVerifyConfig(guild.id));

	const state = { config, roleTooHigh: roleTooHigh(guild, config.roleId) };
	await reply(interaction, verifyPanel(state, interaction.user.id));
}

export default recordsSettings(
	["verification.update"],
	defineCommand({
		name: "verify",
		description: "Configures the verification system.",
		category: "settings",
		private: true,
		aliases: ["verification"],
		guildOnly: true,
		permissions: [PermissionFlagsBits.ManageGuild],
		botPermissions: [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.SendMessages],
		subcommands: [
			{
				name: "setup",
				description: "Open the verification panel.",
				run: openPanel,
			},
			{
				name: "edit",
				description: "Change the verification configuration.",
				run: openPanel,
			},
			{
				name: "disable",
				description: "Turn verification off.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const removed = await deleteVerifyConfig(guild.id);
					if (!removed) throw new UserFacingError("Verification is not set up here.");

					await reply(interaction, { embeds: [successEmbed("Verification has been turned off.")] });
				},
			},
		],

		run: openPanel,
	}),
);
