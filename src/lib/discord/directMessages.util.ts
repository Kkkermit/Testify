import { CannotSendMessagesToThisUserErrorCodes, DiscordAPIError } from "discord.js";

const REFUSED = new Set<number | string>(CannotSendMessagesToThisUserErrorCodes);

/** True when Discord will not deliver to this person: their direct messages are closed, or the bot shares no server with them. */
export function refusesDirectMessages(error: unknown): boolean {
	return error instanceof DiscordAPIError && REFUSED.has(error.code);
}
