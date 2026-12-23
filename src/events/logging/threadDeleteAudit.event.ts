import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { threadEntry, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ThreadDelete,
	async run(client, thread) {
		await writeAuditLog(client, thread.guild, threadEntry(thread, "deleted"));
	},
});
