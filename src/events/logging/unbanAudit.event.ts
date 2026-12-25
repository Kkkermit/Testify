import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { closeLiftedSoftban, memberUnbanned, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildBanRemove,
	async run(client, ban) {
		await Promise.all([
			writeAuditLog(client, ban.guild, memberUnbanned(ban)),
			// Or the softban's expiry would lift whatever ban came next.
			closeLiftedSoftban(ban.guild, ban.user.id),
		]);
	},
});
