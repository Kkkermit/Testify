import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { roleDeleted, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildRoleDelete,
	async run(client, role) {
		await writeAuditLog(client, role.guild, roleDeleted(role));
	},
});
