import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { roleChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildRoleUpdate,
	async run(client, before, after) {
		await writeAuditLog(client, after.guild, roleChange(before, after));
	},
});
