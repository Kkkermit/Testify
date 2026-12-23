import { type APIEmbedField, type ColorResolvable, type Guild, PermissionFlagsBits } from "discord.js";
import { theme } from "@config/theme";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { canPostNow } from "@lib/discord/channels.util";
import { embed } from "@lib/discord/embeds.util";
import { AUDIT_EVENTS, type AuditEvent } from "@testify/shared";

/** The event list lives in `@testify/shared`, so the dashboard's checklist and this dispatch cannot drift. */
export { AUDIT_EVENTS };

/** The log's colour language: green appeared, red went, amber changed, dark red a moderator acted. */
const TONES = {
	created: theme.colours.success,
	restored: theme.colours.success,
	updated: theme.colours.warning,
	deleted: theme.colours.error,
	left: theme.colours.notice,
	moderated: theme.colours.severe,
} satisfies Record<string, ColorResolvable>;

type AuditTone = keyof typeof TONES;

export interface AuditEntry {
	event: AuditEvent;
	title: string;
	description?: string;
	fields?: APIEmbedField[];
	tone?: AuditTone;
	thumbnail?: string;
}

function isEnabled(enabled: string[], event: AuditEvent): boolean {
	return enabled.includes("all") || enabled.includes(event);
}

/** Posts one audit entry, silently doing nothing when the guild has not opted in or there is nothing to report. */
export async function writeAuditLog(client: TestifyClient, guild: Guild, entry: AuditEntry | null): Promise<void> {
	if (entry === null) return;

	try {
		const config = await getAuditLogConfig(guild.id);
		if (!config || !isEnabled(config.enabledLogs, entry.event)) return;

		const channel = await client.channels.fetch(config.channelId).catch(() => null);
		if (!channel?.isTextBased() || !channel.isSendable()) return;
		if (!canPostNow(channel, [PermissionFlagsBits.EmbedLinks])) return;

		await channel.send({
			embeds: [
				embed({
					colour: entry.tone === undefined ? theme.colours.audit : TONES[entry.tone],
					title: `${theme.emoji.auditLog} ${entry.title}`,
					...(entry.description !== undefined ? { description: entry.description } : {}),
					...(entry.fields !== undefined ? { fields: entry.fields } : {}),
					...(entry.thumbnail !== undefined ? { thumbnail: entry.thumbnail } : {}),
					footer: entry.event,
				}),
			],
		});
	} catch (error) {
		if (reportDatabaseTrouble(client.logger, "AUDIT_LOG", error)) return;

		client.logger.warn(
			{ err: toError(error), guildId: guild.id },
			"[AUDIT_LOG] Could not write the audit log entry. Check the bot can post in the log channel.",
		);
	}
}
