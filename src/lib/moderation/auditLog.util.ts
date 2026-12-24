import { type Guild, type GuildTextBasedChannel } from "discord.js";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { dashboardLink } from "@lib/bot/dashboard.util";
import { canPostNow } from "@lib/discord/channels.util";
import { actFor } from "@lib/moderation/auditActs.util";
import { catchBehind, toldByCatch } from "@lib/moderation/auditCatches.util";
import { type AuditEntry, auditPost } from "@lib/moderation/auditPost.util";
import { AUDIT_LOG_NEEDS } from "@lib/moderation/moderation.constants";
import { AUDIT_EVENTS, auditChannelFor, type AuditEvent, screenIsOff } from "@testify/shared";

/** The event list lives in `@testify/shared`, so the dashboard's checklist and this dispatch cannot drift. */
export { AUDIT_EVENTS };

function isEnabled(enabled: string[], event: AuditEvent): boolean {
	return enabled.includes("all") || enabled.includes(event);
}

/** Never falls back to the main channel, which may be open to more people than the one chosen for this. */
function logChannel(guild: Guild, channelId: string): GuildTextBasedChannel | null {
	const channel = guild.channels.cache.get(channelId);
	return channel?.isTextBased() === true && canPostNow(channel, AUDIT_LOG_NEEDS) ? channel : null;
}

function screenUrl(client: TestifyClient, guild: Guild, screen: string | undefined): string | null {
	const path = `/guilds/${guild.id}${screen ?? ""}`;
	return screen === undefined || screenIsOff(client.featuresOff, path) !== null
		? null
		: dashboardLink(client.env, path);
}

/** Posts one entry where the server sends its kind; nothing when it is off, or there is nothing to report. Never rejects. */
export async function writeAuditLog(client: TestifyClient, guild: Guild, entry: AuditEntry | null): Promise<void> {
	if (entry === null) return;
	const at = Date.now();
	const caught = catchBehind(guild.id, entry);

	try {
		const config = await getAuditLogConfig(guild.id);
		if (!config || !isEnabled(config.enabledLogs, entry.event)) return;

		const channel = logChannel(guild, auditChannelFor(config, entry.event));
		if (channel === null) return;

		const act = entry.source === undefined ? null : await actFor(guild, entry.event, entry.source, at);
		if (caught !== null && isEnabled(config.enabledLogs, "honeypotCatch")) {
			if (await toldByCatch(caught, entry.event, act, client.user?.id)) return;
		}
		await channel.send(auditPost(entry, { at, act, screenUrl: screenUrl(client, guild, entry.screen) }));
	} catch (error) {
		if (reportDatabaseTrouble(client.logger, "AUDIT_LOG", error)) return;

		client.logger.warn(
			{ err: toError(error), guildId: guild.id, event: entry.event },
			"[AUDIT_LOG] Could not write the audit log entry. Check the bot can post in the log channel.",
		);
	}
}
