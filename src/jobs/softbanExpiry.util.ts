import { DiscordAPIError, type Guild, RESTJSONErrorCodes } from "discord.js";
import { DAY_MS, MINUTE_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { RateLimiter } from "@core/rateLimiter";
import { type SoftbanEntry } from "@database/models/moderation.schema";
import { claimExpiredSoftban, finishSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { liftHoneypotBan } from "@lib/honeypot";
import { auditReason, banInOrder, tellSoftbanStuck } from "@lib/moderation";

const PER_RUN = 25;

/** How long an unban Discord refused waits before the next try, so a missing permission is not retried every minute. */
const RETRY_AFTER_MS = 10 * MINUTE_MS;

/** One Discord keeps refusing is tried for as long as it stands, so it is named once a day. */
const named = new RateLimiter({ limit: 1, windowMs: DAY_MS });

/** False when the ban there now is not this softban's to lift. */
async function lift(client: TestifyClient, guild: Guild, softban: SoftbanEntry): Promise<boolean> {
	// A `/ban` or a longer `/softban` given since it was claimed is what stands now.
	const standing = await getActiveSoftban(guild.id, softban.userId);
	if (standing?.expiresAt.getTime() !== softban.expiresAt.getTime()) return false;

	// The honeypot's own may never have been given, if the bot stopped first, and a ban there now is a moderator's.
	if (softban.moderatorId === client.user?.id) return (await liftHoneypotBan(guild, softban.userId)) === "lifted";

	await guild.bans.remove(softban.userId, auditReason(`Softban expired. Original reason: ${softban.reason}`));
	return true;
}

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
			if (await banInOrder(guild.id, softban.userId, () => lift(client, guild, softban))) {
				client.logger.info(
					{ guildId: softban.guildId, userId: softban.userId },
					"[SOFTBAN] A softban expired and was lifted.",
				);
			}
		} catch (error) {
			const alreadyLifted = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownBan;
			if (!alreadyLifted) {
				if (reportDatabaseTrouble(client.logger, "SOFTBAN", error)) continue;
				if (named.check(`${guild.id}:${softban.userId}`).allowed) {
					client.logger.warn(
						{ err: toError(error), guildId: softban.guildId, userId: softban.userId },
						"[SOFTBAN_ERROR] Could not lift an expired softban. Check that the bot has Ban Members there. It is tried again every ten minutes.",
					);
				}
				await tellSoftbanStuck(guild, softban, error);
				continue;
			}
		}
		await finishSoftban(softban);
	}
}
