import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { guildChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildUpdate,
	async run(client, before, after) {
		await writeAuditLog(client, after, guildChange(before, after));
	},
});
