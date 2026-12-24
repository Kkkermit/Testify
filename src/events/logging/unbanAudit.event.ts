import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { deactivateSoftban } from "@database/repositories/moderationRepository";
import { memberUnbanned, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildBanRemove,
	async run(client, ban) {
		// Or the softban's expiry would lift whatever ban came next.
		await deactivateSoftban(ban.guild.id, ban.user.id);
		await writeAuditLog(client, ban.guild, memberUnbanned(ban));
	},
});
