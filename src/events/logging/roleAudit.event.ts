import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { roleCreated, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildRoleCreate,
	async run(client, role) {
		await writeAuditLog(client, role.guild, roleCreated(role));
	},
});
