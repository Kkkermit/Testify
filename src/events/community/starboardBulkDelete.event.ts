import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { handleStarredDelete } from "@lib/starboard";

/** A purge, such as `/clear`, tells of all its messages at once rather than one at a time. */
export default defineEvent({
	name: Events.MessageBulkDelete,
	async run(_client, messages, channel) {
		await handleStarredDelete(channel.guild, [...messages.keys()]);
	},
});
