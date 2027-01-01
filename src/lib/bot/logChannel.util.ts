import { type Message, type MessageCreateOptions } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";

const throttle = new ErrorThrottle();

/** Posts to one of the operator's log channels, pinging nobody; null when the post did not land. */
export async function postToLogChannel(
	client: TestifyClient,
	channelId: string,
	payload: MessageCreateOptions,
): Promise<Message | null> {
	let problem: { err?: Error } = {};
	try {
		const channel = await client.channels.fetch(channelId);
		if (channel?.isSendable() === true) {
			return await channel.send({ allowedMentions: { parse: [] }, ...payload });
		}
	} catch (error) {
		problem = { err: toError(error) };
	}

	// The command log tries every five seconds, so a channel that refuses it is named less and less often.
	const repeated = throttle.repeats(channelId);
	if (repeated !== null) {
		client.logger.warn(
			{ ...problem, channelId, ...repeated },
			"[LOG_CHANNEL] Could not post to a log channel. Check that its ID is a text channel where the bot can send messages and embeds.",
		);
	}
	return null;
}
