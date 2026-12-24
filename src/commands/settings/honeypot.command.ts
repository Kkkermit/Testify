import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { reply } from "@lib/discord";
import { HONEYPOT_COMMAND, honeypotPanel, readHoneypotOverview, trapChannelGone } from "@lib/honeypot";

export default defineCommand({
	name: HONEYPOT_COMMAND,
	description: "Sets a trap channel that removes spam bots and hacked accounts.",
	category: "settings",
	private: true,
	aliases: ["honey-pot", "trap", "trap-channel"],
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild, PermissionFlagsBits.BanMembers],

	async run(interaction) {
		const guild = inGuild(interaction);
		const trap = await readHoneypotOverview(guild);
		await reply(
			interaction,
			honeypotPanel(trap, interaction.user.id, { channelGone: trapChannelGone(guild, trap.channelId) }),
		);
	},
});
