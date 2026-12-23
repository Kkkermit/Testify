import { Events, type GuildBan } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { deactivateSoftban } from "@database/repositories/moderationRepository";
import { writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildBanRemove,
	async run(client: TestifyClient, ban: GuildBan) {
		// An unban made in Discord itself ends the softban too, or its expiry would lift a later, permanent ban.
		await deactivateSoftban(ban.guild.id, ban.user.id);
		await writeAuditLog(client, ban.guild, {
			event: "banRemove",
			title: "Member unbanned",
			tone: "restored",
			fields: [{ name: "User", value: `${ban.user} (\`${ban.user.id}\`)`, inline: true }],
			thumbnail: ban.user.displayAvatarURL(),
		});
	},
});
