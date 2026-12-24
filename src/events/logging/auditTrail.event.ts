import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { rememberAct } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildAuditLogEntryCreate,
	run(_client, entry, guild) {
		rememberAct(guild.id, entry);
	},
});
