import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { memberBanned, canReadAuditLog, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildBanAdd,
	async run(client, ban) {
		// Discord announces a ban without its reason, so without its audit log to say it, the ban is read back.
		const known = ban.partial && !canReadAuditLog(ban.guild) ? await ban.fetch().catch(() => ban) : ban;

		await writeAuditLog(client, ban.guild, memberBanned(known));
	},
});
