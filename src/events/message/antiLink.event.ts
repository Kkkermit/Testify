import { defineMessageHandler } from "@core/message";
import { filterLinks } from "@lib/moderation";

export default defineMessageHandler({
	name: "antiLink",
	// Ahead of the prefix commands, which stop the chain, so a command cannot carry a link past the filter.
	order: 9,
	run: filterLinks,
});
