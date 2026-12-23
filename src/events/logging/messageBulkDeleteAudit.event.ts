import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { formatNumber } from "@lib/format";
import { writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageBulkDelete,
	async run(client, messages, channel) {
		await writeAuditLog(client, channel.guild, {
			event: "messageDelete",
			title: "Messages cleared",
			tone: "deleted",
			fields: [
				{ name: "Channel", value: `<#${channel.id}>`, inline: true },
				{ name: "Messages", value: formatNumber(messages.size), inline: true },
			],
		});
	},
});
