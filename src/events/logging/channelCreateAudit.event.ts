import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { channelCreated, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.ChannelCreate,
	async run(client, channel) {
		await writeAuditLog(client, channel.guild, channelCreated(channel));
	},
});
