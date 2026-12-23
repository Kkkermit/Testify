import { Events, type Message } from "discord.js";
import { defineEvent } from "@core/event";
import { runMessageHandlers } from "@core/message";

let warnedAboutContent = false;

/** Stickers and forwards arrive with or without the intent, so they say nothing about it. */
function arrivedBlank({ content, attachments, embeds, poll, stickers, messageSnapshots }: Message): boolean {
	const written = content !== "" || attachments.size > 0 || embeds.length > 0 || poll !== null;
	return !written && stickers.size === 0 && messageSnapshots.size === 0;
}

/** The only `messageCreate` listener. */
export default defineEvent({
	name: Events.MessageCreate,
	async run(client, message: Message) {
		if (message.system || message.webhookId !== null) return;

		// Without the Message Content intent every message arrives blank.
		if (!warnedAboutContent && arrivedBlank(message) && !message.author.bot) {
			warnedAboutContent = true;
			client.logger.warn(
				"[INTENTS] Messages are arriving with no text. Turn on the Message Content intent: " +
					"Discord Developer Portal → your app → Bot → Privileged Gateway Intents. " +
					"Prefix commands cannot work until you do.",
			);
		}

		await runMessageHandlers(message, client);
	},
});
