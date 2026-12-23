import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { emojiChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildEmojiUpdate,
	async run(client, before, after) {
		await writeAuditLog(client, after.guild, emojiChange(before, after));
	},
});
