import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { channelDeleted, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ChannelDelete,
	async run(client, channel) {
		if (channel.isDMBased()) return;

		await writeAuditLog(client, channel.guild, channelDeleted(channel));
	},
});
