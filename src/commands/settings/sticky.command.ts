import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild, textChannelOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { listSticky, setSticky } from "@database/repositories/stickyRepository";
import { embed, reply, requirePostable, successEmbed } from "@lib/discord";
import { oneLine } from "@lib/format";
import { takeDownSticky } from "@lib/settings";
import { STICKY_LIMITS } from "@testify/shared";

export default defineCommand({
	name: "sticky-message",
	description: "Keeps a message pinned to the bottom of a channel.",
	category: "settings",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild],
	botPermissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages],
	subcommands: [
		{
			name: "setup",
			description: "Set the sticky message for a channel.",
			options: [
				{
					name: "channel",
					description: "The channel to stick the message in.",
					type: "channel",
					required: true,
				},
				{
					name: "message",
					description: "The message to keep visible.",
					type: "string",
					required: true,
					maxLength: STICKY_LIMITS.maxMessage,
				},
				{
					name: "cap",
					description: "How many messages before it reposts (1-50).",
					type: "integer",
					required: true,
					min: STICKY_LIMITS.minCap,
					max: STICKY_LIMITS.maxCap,
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const channel = textChannelOption(interaction, "channel");
				if (!channel?.isTextBased() || !channel.isSendable()) {
					throw new UserFacingError("Pick a text channel I can send messages in.");
				}
				requirePostable(channel, readerLanguage(interaction), [PermissionFlagsBits.EmbedLinks]);

				const existing = await listSticky(guild.id);
				const isNew = !existing.some((entry) => entry.channelId === channel.id);
				if (isNew && existing.length >= STICKY_LIMITS.maxPerGuild) {
					throw new UserFacingError(
						`A server can hold ${String(STICKY_LIMITS.maxPerGuild)} sticky messages. Remove one first.`,
					);
				}

				const message = interaction.options.getString("message", true);
				await setSticky(guild.id, channel.id, message, interaction.options.getInteger("cap", true));

				await reply(interaction, { embeds: [successEmbed(`Sticky message set for ${channel}.`)] });
			},
		},
		{
			name: "disable",
			description: "Remove the sticky message from a channel.",
			options: [
				{
					name: "channel",
					description: "The channel to clear.",
					type: "channel",
					required: true,
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const channel = textChannelOption(interaction, "channel", "see");
				if (!channel) throw new UserFacingError("I could not find that channel.");

				const removed = await takeDownSticky(guild, channel.id);
				if (!removed) throw new UserFacingError("There is no sticky message in that channel.");

				await reply(interaction, { embeds: [successEmbed(`Sticky message removed from ${channel}.`)] });
			},
		},
		{
			name: "check",
			description: "List the active sticky messages.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const all = await listSticky(guild.id);

				await reply(interaction, {
					embeds: [
						embed({
							category: "settings",
							title: `Sticky messages (${all.length})`,
							description:
								all
									.map(
										(entry) =>
											`<#${entry.channelId}> — every ${entry.cap === 1 ? "message" : `${String(entry.cap)} messages`}\n> ${oneLine(entry.message, 80)}`,
									)
									.join("\n\n") || "None yet. Add one with `/sticky-message setup`.",
						}),
					],
				});
			},
		},
	],
});
