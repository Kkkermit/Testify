import { DiscordAPIError, type Message, RESTJSONErrorCodes } from "discord.js";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/resilience";
import { databaseLost } from "@database/connection";

export interface MessageHandler {
	name: string;
	order?: number;
	allowBots?: boolean;
	/** Still run while the database is away; a handler that reads it would only wait and then fail. */
	withoutDatabase?: boolean;
	/** Return true to stop the handlers after this one from running. */
	run(message: Message, client: TestifyClient): Promise<boolean | void>;
}

export const MESSAGE_HANDLER = Symbol.for("testify.messageHandler");

export function defineMessageHandler(handler: MessageHandler): MessageHandler {
	return Object.defineProperty(handler, MESSAGE_HANDLER, { value: true, enumerable: false });
}

/** What Discord answers where a server has not given the bot a permission, which is that server's to change. */
const REFUSED = new Set<number | string>([
	RESTJSONErrorCodes.MissingAccess,
	RESTJSONErrorCodes.MissingPermissions,
	RESTJSONErrorCodes.CannotReplyWithoutPermissionToReadMessageHistory,
	RESTJSONErrorCodes.ThreadLocked,
]);

/** A handler that fails fails for every message, so its line repeats once a minute rather than once a message. */
const throttle = new ErrorThrottle();

export async function runMessageHandlers(message: Message, client: TestifyClient): Promise<void> {
	// A paused bot runs no handler: no XP, no counting, no automod, no prefix commands.
	if (client.paused) return;
	const lost = databaseLost();

	for (const handler of client.messageHandlers) {
		if (message.author.bot && !handler.allowBots) continue;
		if (lost && !handler.withoutDatabase) continue;

		try {
			if ((await handler.run(message, client)) === true) return;
		} catch (error) {
			if (reportDatabaseTrouble(client.logger, "MESSAGE_HANDLER", error)) continue;

			const err = toError(error);
			const refused = error instanceof DiscordAPIError && REFUSED.has(error.code);
			// A refusal belongs to one channel, and each is worth naming; a fault is the same one wherever it shows.
			const repeats = throttle.repeats(
				`${handler.name}:${refused ? message.channelId : ""}:${err.name}:${err.message}`,
			);
			if (repeats === null) continue;

			const context = {
				err,
				handler: handler.name,
				guildId: message.guildId,
				channelId: message.channelId,
				...repeats,
			};
			if (refused) {
				client.logger.warn(
					context,
					"[MESSAGE_HANDLER] Discord refused a message handler. The bot is missing a permission there.",
				);
				continue;
			}

			client.logger.error(context, "[MESSAGE_HANDLER_ERROR] A message handler failed.");
		}
	}
}
