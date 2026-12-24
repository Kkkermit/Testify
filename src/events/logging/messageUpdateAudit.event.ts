import { Events, type Message, type PartialMessage } from "discord.js";
import { defineEvent } from "@core/event";
import { messageEdited, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageUpdate,
	async run(client, before: Message | PartialMessage, after: Message | PartialMessage) {
		if (!after.guild || after.author?.bot === true) return;

		await writeAuditLog(client, after.guild, messageEdited(before, after, after.guild.id));
	},
});
