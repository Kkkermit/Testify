import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { messagesCleared, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageBulkDelete,
	async run(client, messages, channel) {
		await writeAuditLog(client, channel.guild, messagesCleared(messages, channel));
	},
});
