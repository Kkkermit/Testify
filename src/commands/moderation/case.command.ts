import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild, textChannelOption } from "@core/command";
import { reply, successEmbed } from "@lib/discord";
import { applyCaseSettings, caseEmbed, caseListEmbed, readCase, readCases } from "@lib/moderation";
import { recordsSettings } from "@lib/settings";

export default recordsSettings(
	["cases.settings"],
	defineCommand({
		name: "case",
		description: "Looks up moderation cases, and chooses where they are logged.",
		category: "moderation",
		guildOnly: true,
		subcommands: [
			{
				name: "view",
				description: "Shows one case by its number.",
				private: true,
				permissions: [PermissionFlagsBits.ModerateMembers],
				options: [{ name: "number", description: "The case number.", type: "integer", required: true, min: 1 }],
				async run(interaction) {
					const guild = inGuild(interaction);
					const modCase = await readCase(guild.id, interaction.options.getInteger("number", true));

					await reply(interaction, { embeds: [caseEmbed(modCase)], allowedMentions: { parse: [] } });
				},
			},
			{
				name: "list",
				description: "Shows the latest cases, or one member's.",
				aliases: ["cases"],
				private: true,
				permissions: [PermissionFlagsBits.ModerateMembers],
				options: [{ name: "user", description: "Only this member's cases.", type: "user" }],
				async run(interaction) {
					const guild = inGuild(interaction);
					const user = interaction.options.getUser("user");
					const page = await readCases(guild.id, user === null ? {} : { userId: user.id });

					await reply(interaction, {
						embeds: [caseListEmbed(page, user?.username ?? null)],
						allowedMentions: { parse: [] },
					});
				},
			},
			{
				name: "log",
				description: "Chooses where new cases are posted. Leave the channel out to stop posting them.",
				private: true,
				permissions: [PermissionFlagsBits.ManageGuild],
				options: [{ name: "channel", description: "Where new cases are posted.", type: "channel" }],
				async run(interaction) {
					const guild = inGuild(interaction);
					const channel = textChannelOption(interaction, "channel");
					const settings = await applyCaseSettings(guild, channel?.id ?? null, interaction.user.id);

					await reply(interaction, {
						embeds: [
							successEmbed(
								settings.logChannelId === null
									? "New cases are no longer posted anywhere. They are still recorded."
									: `New cases are posted in <#${settings.logChannelId}>.`,
							),
						],
					});
				},
			},
		],
	}),
);
