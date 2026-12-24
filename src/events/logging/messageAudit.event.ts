import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { messageDeleted, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageDelete,
	async run(client, message) {
		if (!message.guild || message.author?.bot === true) return;

		await writeAuditLog(client, message.guild, messageDeleted(message, message.guild.id));
	},
});
