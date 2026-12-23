import { Events } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { defineEvent } from "@core/event";
import { filterLinks } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageUpdate,
	async run(client, before, after) {
		if (client.paused || after.author.bot) return;

		// Discord also sends this for a preview or a pin, which are not edits.
		const { editedTimestamp } = after;
		if (editedTimestamp === null || editedTimestamp === before.editedTimestamp) return;
		if (Date.now() - editedTimestamp > MINUTE_MS) return;

		await filterLinks(after, client);
	},
});
