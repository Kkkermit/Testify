import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { emojiEntry, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.GuildEmojiCreate,
	async run(client, emoji) {
		await writeAuditLog(client, emoji.guild, emojiEntry(emoji, "created"));
	},
});
