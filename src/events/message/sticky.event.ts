import { PermissionFlagsBits } from "discord.js";
import { defineMessageHandler } from "@core/message";
import { bumpSticky, swapStickyMessageId } from "@database/repositories/stickyRepository";
import { canPostNow, embed } from "@lib/discord";

export default defineMessageHandler({
	name: "stickyMessage",
	order: 60,
	async run(message) {
		if (!message.guild || !message.channel.isSendable()) return;

		const due = await bumpSticky(message.guild.id, message.channelId);
		if (!due) return;
		if (!canPostNow(message.channel, [PermissionFlagsBits.EmbedLinks])) return;

		const posted = await message.channel.send({
			embeds: [embed({ category: "settings", title: "Sticky message", description: due.message })],
		});

		const before = await swapStickyMessageId(message.guild.id, message.channelId, posted.id);
		const outdated = before === null ? posted.id : before.lastMessageId;
		if (outdated !== null) await message.channel.messages.delete(outdated).catch(() => null);
	},
});
