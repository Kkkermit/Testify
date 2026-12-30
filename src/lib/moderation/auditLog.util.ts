import { type Guild, type GuildTextBasedChannel } from "discord.js";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { dashboardLink } from "@lib/bot/dashboard.util";
import { canPostNow } from "@lib/discord/channels.util";
import { type AuditAct, actFor } from "@lib/moderation/auditActs.util";
import { catchBehind, isWayBack, toldByCatch } from "@lib/moderation/auditCatches.util";
import { type AuditEntry, auditPost } from "@lib/moderation/auditPost.util";
import { AUDIT_LOG_NEEDS } from "@lib/moderation/moderation.constants";
import { auditChannelFor, type AuditEvent, resolveEnabled, screenIsOff } from "@testify/shared";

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

/** Discord's entry gives only the id, so a moderator the bot has not met since it started is asked about. */
async function withName(client: TestifyClient, act: AuditAct | null): Promise<AuditAct | null> {
	if (act?.by?.name !== null) return act;
	const user = await client.users.fetch(act.by.id).catch(() => null);
	return { ...act, by: { id: act.by.id, name: user?.username ?? null } };
}

/** Never rejects, so nothing fails because it could not be logged. */
export async function writeAuditLog(client: TestifyClient, guild: Guild, entry: AuditEntry | null): Promise<void> {
	if (entry === null) return;
	const at = Date.now();
	const caught = catchBehind(guild.id, entry);

	try {
		const config = await getAuditLogConfig(guild.id);
		if (config === null) return;
		const enabled = resolveEnabled(config.enabledLogs);
		const channelFor = (event: AuditEvent): GuildTextBasedChannel | null =>
			enabled.includes(event) ? logChannel(guild, auditChannelFor(config, event)) : null;

		const channel = channelFor(entry.event);
		if (channel === null) return;

		const act = entry.source === undefined ? null : await actFor(guild, entry.event, entry.source, at);
		if (act === null && entry.needsAct === true) return;
		const botId = client.user?.id;
		if (await isWayBack(guild.id, entry, act, botId)) return;
		if (caught !== null && channelFor("honeypotCatch") !== null) {
			if (await toldByCatch(caught, entry.event, act, botId)) return;
		}
		const by = await withName(client, act);
		await channel.send(auditPost(entry, { at, act: by, screenUrl: screenUrl(client, guild, entry.screen) }));
	} catch (error) {
		if (reportDatabaseTrouble(client.logger, "AUDIT_LOG", error)) return;
		// Removing the bot deletes its role, so the last events of a server it has left can no longer be posted there.
		if (!client.guilds.cache.has(guild.id)) return;

		client.logger.warn(
			{ err: toError(error), guildId: guild.id, event: entry.event },
			"[AUDIT_LOG] Could not write the audit log entry. Check the bot can post in the log channel.",
		);
	}
}
