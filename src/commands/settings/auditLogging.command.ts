import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { readerLanguage } from "@core/language";
import { dashboardHint } from "@lib/bot";
import { reply } from "@lib/discord";
import { auditPanel, readAuditLogOverview } from "@lib/moderation";

export default defineCommand({
	name: "audit-logging",
	description: "Chooses which server events get logged, and where.",
	category: "settings",
	private: true,
	aliases: ["auditlog", "logging"],
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild],
	botPermissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks],

	async run(interaction, client) {
		const guild = inGuild(interaction);

		await reply(
			interaction,
			auditPanel(await readAuditLogOverview(guild), {
				ownerId: interaction.user.id,
				language: readerLanguage(interaction),
				hint: dashboardHint(client.env, `/guilds/${guild.id}/audit-log`),
			}),
		);
	},
});
