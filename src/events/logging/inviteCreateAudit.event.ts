import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { inviteEntry, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.InviteCreate,
	async run(client, invite) {
		const guild = client.guilds.cache.get(invite.guild?.id ?? "");
		if (guild === undefined) return;

		await writeAuditLog(client, guild, inviteEntry(invite, "created"));
	},
});
