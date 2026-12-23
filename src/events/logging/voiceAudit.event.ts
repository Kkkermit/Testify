import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { voiceChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.VoiceStateUpdate,
	async run(client, before, after) {
		await writeAuditLog(client, after.guild, voiceChange(before, after));
	},
});
