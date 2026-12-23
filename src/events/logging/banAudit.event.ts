import { Events, type GuildBan } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildBanAdd,
	async run(client: TestifyClient, ban: GuildBan) {
		// Discord announces a ban without its reason, so it is read back.
		const { reason } = ban.partial ? await ban.fetch().catch(() => ban) : ban;

		await writeAuditLog(client, ban.guild, {
			event: "banAdd",
			title: "Member banned",
			tone: "moderated",
			fields: [
				{ name: "User", value: `${ban.user} (\`${ban.user.id}\`)`, inline: true },
				{ name: "Reason", value: reason ?? "No reason recorded" },
			],
			thumbnail: ban.user.displayAvatarURL(),
		});
	},
});
