import { PermissionFlagsBits } from "discord.js";
import { defineMessageHandler } from "@core/message";
import { bumpSticky, setStickyMessageId } from "@database/repositories/stickyRepository";
import { canPostNow, embed } from "@lib/discord";

export default defineMessageHandler({
	name: "stickyMessage",
	order: 60,
	async run(message) {
		if (!message.guild || !message.channel.isSendable()) return;

		const due = await bumpSticky(message.guild.id, message.channelId);
		if (!due) return;
		// Before the old one is deleted, or a channel the bot may not post in loses its sticky and gets nothing back.
		if (!canPostNow(message.channel, [PermissionFlagsBits.EmbedLinks])) return;

		if (due.lastMessageId !== null) {
			await message.channel.messages.delete(due.lastMessageId).catch(() => null);
		}

		const posted = await message.channel.send({
			embeds: [embed({ category: "settings", title: "Sticky message", description: due.message })],
		});

		await setStickyMessageId(message.guild.id, message.channelId, posted.id);
	},
});
