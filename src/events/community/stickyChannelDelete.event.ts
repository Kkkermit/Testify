import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { removeSticky } from "@database/repositories/stickyRepository";

/** `/sticky-message disable` asks for the channel, and Discord never offers one that is gone. */
export default defineEvent({
	name: Events.ChannelDelete,
	async run(_client, channel) {
		if (!channel.isDMBased()) await removeSticky(channel.guild.id, channel.id);
	},
});
