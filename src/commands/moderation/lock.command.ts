import { PermissionFlagsBits } from "discord.js";
import { channelOption, defineCommand, inGuild, inTextChannel } from "@core/command";
import { readerLanguage } from "@core/language";
import { embed, reply, requireBotCan } from "@lib/discord";
import { DEFAULT_REASON, setLocked } from "@lib/moderation";

export default defineCommand({
	name: "lock",
	description: "Stops everyone from sending messages in a channel.",
	category: "moderation",
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageChannels],
	botPermissions: [PermissionFlagsBits.ManageRoles],
	options: [
		{
			name: "channel",
			description: "The channel to lock. Defaults to this one.",
			type: "channel",
		},
		{ name: "reason", description: "Why the channel is being locked.", type: "string" },
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const channel =
			channelOption(interaction, "channel", PermissionFlagsBits.ManageChannels) ?? inTextChannel(interaction);
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;
		requireBotCan(channel, readerLanguage(interaction), [PermissionFlagsBits.ManageRoles]);

		const answer = {
			embeds: [
				embed({
					category: "moderation",
					title: "🔒 Channel locked",
					description: `${channel} has been locked.`,
					fields: [{ name: "Reason", value: reason }],
				}),
			],
		};
		const lock = (): Promise<void> => setLocked(channel, guild, true, `${interaction.user.username}: ${reason}`);

		// A lock stops the bot writing there too, so a prefix run in the channel being locked is answered first.
		if (interaction.replyBriefly !== undefined && channel.id === interaction.channel?.id) {
			await reply(interaction, answer);
			await lock();
			return;
		}
		await lock();
		await reply(interaction, answer);
	},
});
