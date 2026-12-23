import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { claimExpiredSoftban, finishSoftban } from "@database/repositories/moderationRepository";
import { auditReason } from "@lib/moderation";

const PER_RUN = 25;

/** How long an unban Discord refused waits before the next try, so a missing permission is not retried every minute. */
const RETRY_AFTER_MS = 10 * MINUTE_MS;

export async function processExpiredSoftbans(client: TestifyClient): Promise<void> {
	for (let processed = 0; processed < PER_RUN; processed += 1) {
		const softban = await claimExpiredSoftban(new Date(Date.now() + RETRY_AFTER_MS));
		if (!softban) return;

		const guild = client.guilds.cache.get(softban.guildId);
		if (!guild) {
			await finishSoftban(softban);
			continue;
		}

		try {
			await guild.bans.remove(softban.userId, auditReason(`Softban expired. Original reason: ${softban.reason}`));
			client.logger.info(
				{ guildId: softban.guildId, userId: softban.userId },
				"[SOFTBAN] A softban expired and was lifted.",
			);
		} catch (error) {
			const alreadyLifted = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownBan;
			if (!alreadyLifted) {
				client.logger.warn(
					{ err: toError(error), guildId: softban.guildId, userId: softban.userId },
					"[SOFTBAN_ERROR] Could not lift an expired softban. Check the bot has Ban Members there; it is tried again in ten minutes.",
				);
				continue;
			}
		}
		await finishSoftban(softban);
	}
}
