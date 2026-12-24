import { defineMessageHandler } from "@core/message";
import { watchHoneypot } from "@lib/honeypot";

export default defineMessageHandler({
	name: "honeypot",
	// Ahead of every other handler, so nothing else reacts to a message that gets its author removed.
	order: -1,
	run: watchHoneypot,
});
