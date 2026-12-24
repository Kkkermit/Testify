import { type Guild, PermissionFlagsBits } from "discord.js";
import { type BotLanguage } from "@config/languages";
import { UserFacingError } from "@core/errors";
import { disableAuditLog, getAuditLogConfig, setAuditLogConfig } from "@database/repositories/auditLogRepository";
import { requireSendable } from "@lib/discord/channelPick.util";
import { missingToPost } from "@lib/discord/channels.util";
import {
	AUDIT_EVENTS,
	type AuditChannelProblem,
	auditChannelsInUse,
	type AuditLogConfigResponse,
	type AuditLogPut,
	collapseEnabled,
	resolveEnabled,
} from "@testify/shared";

/** Reading and saving where a server's log goes, shared by the panel and the dashboard so both refuse the same things. */

export const AUDIT_LOG_NEEDS = [PermissionFlagsBits.EmbedLinks] as const;

function problemWith(guild: Guild, channelId: string): AuditChannelProblem | null {
	const channel = guild.channels.cache.get(channelId);
	if (channel?.isTextBased() !== true) return { channelId, gone: true, missing: [] };

	const missing = missingToPost(channel, AUDIT_LOG_NEEDS);
	return missing.length === 0 ? null : { channelId, gone: false, missing };
}

/** No record is how the bot stores "off", so it becomes a disabled config a form can still render. */
export async function readAuditLogOverview(guild: Guild): Promise<AuditLogConfigResponse> {
	const stored = await getAuditLogConfig(guild.id);
	const namesActor = guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog) === true;

	if (stored === null) {
		return {
			enabled: false,
			channelId: null,
			events: [...AUDIT_EVENTS],
			all: true,
			routes: [],
			problems: [],
			namesActor,
		};
	}

	const events = resolveEnabled(stored.enabledLogs);
	return {
		enabled: true,
		channelId: stored.channelId,
		events,
		all: stored.enabledLogs.includes("all"),
		routes: stored.routes,
		problems: auditChannelsInUse(stored, events).flatMap((id) => problemWith(guild, id) ?? []),
		namesActor,
	};
}

/** Checks only the channels this save adds, so one that broke since does not stop a manager changing the rest. */
export async function applyAuditLog(
	guild: Guild,
	next: AuditLogPut,
	language: BotLanguage = "en",
): Promise<AuditLogConfigResponse> {
	if (!next.enabled) {
		await disableAuditLog(guild.id);
		return readAuditLogOverview(guild);
	}
	if (next.channelId === null) throw new UserFacingError("Choose a channel for the log before turning it on.");

	const before = await getAuditLogConfig(guild.id);
	const known = new Set([before?.channelId, ...(before?.routes ?? []).map((route) => route.channelId)]);
	const chosen = new Set([next.channelId, ...next.routes.map((route) => route.channelId)]);
	for (const channelId of chosen) {
		if (!known.has(channelId)) await requireSendable(guild, channelId, language, AUDIT_LOG_NEEDS);
	}

	await setAuditLogConfig(guild.id, next.channelId, collapseEnabled(next.events), next.routes);
	return readAuditLogOverview(guild);
}
