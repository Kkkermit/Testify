import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { threadChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ThreadUpdate,
	async run(client, before, after) {
		await writeAuditLog(client, after.guild, threadChange(before, after));
	},
});
