import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { getVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { channelChange, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ChannelUpdate,
	async run(client, before, after) {
		if (before.isDMBased() || after.isDMBased()) return;

		// Compared before anything is waited for, as `after` goes on changing with the channel.
		const entry = channelChange(before, after);
		if (entry === null) return;

		// The bot renames these at every join and leave.
		const counters = await getVoiceCounter(after.guild.id);
		if (counters?.memberChannelId === after.id || counters?.botChannelId === after.id) return;

		await writeAuditLog(client, after.guild, entry);
	},
});
