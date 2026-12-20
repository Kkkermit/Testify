import { type Message } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { reportStorageFull } from "@core/storageFull";

export interface MessageHandler {
	name: string;
	order?: number;
	allowBots?: boolean;
	/** Return true to stop the handlers after this one from running. */
	run(message: Message, client: TestifyClient): Promise<boolean | void>;
}

export const MESSAGE_HANDLER = Symbol.for("testify.messageHandler");

export function defineMessageHandler(handler: MessageHandler): MessageHandler {
	return Object.defineProperty(handler, MESSAGE_HANDLER, { value: true, enumerable: false });
}

export async function runMessageHandlers(message: Message, client: TestifyClient): Promise<void> {
	// A paused bot runs no handler: no XP, no counting, no automod, no prefix commands.
	if (client.paused) return;

	for (const handler of client.messageHandlers) {
		if (message.author.bot && !handler.allowBots) continue;

		try {
			if ((await handler.run(message, client)) === true) return;
		} catch (error) {
			if (reportStorageFull(client.logger, "MESSAGE_HANDLER", error)) continue;

			client.logger.error(
				{ err: toError(error), handler: handler.name },
				"[MESSAGE_HANDLER_ERROR] A message handler failed.",
			);
		}
	}
}
