import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { threadEntry, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ThreadCreate,
	async run(client, thread, newlyCreated) {
		if (!newlyCreated) return;

		await writeAuditLog(client, thread.guild, threadEntry(thread, "created"));
	},
});
