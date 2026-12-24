import { type Guild } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { type BotLanguage } from "@config/languages";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { permissionList, say } from "@core/language";
import { RateLimiter } from "@core/rateLimiter";
import {
	changeAuditLog,
	disableAuditLog,
	getAuditLogConfig,
	setAuditLogConfig,
} from "@database/repositories/auditLogRepository";
import { requireSendable } from "@lib/discord/channelPick.util";
import { canPostNow, missingToPost } from "@lib/discord/channels.util";
import { canReadAuditLog } from "@lib/moderation/auditActs.util";
import { AUDIT_EVENT_LABELS } from "@lib/moderation/auditLabels.util";
import { type AuditEntry, auditPost } from "@lib/moderation/auditPost.util";
import { AUDIT_LOG_NEEDS } from "@lib/moderation/moderation.constants";
import {
	AUDIT_EVENTS,
	auditChannelFor,
	type AuditChannelProblem,
	auditChannelsInUse,
	type AuditEvent,
	type AuditLogConfigResponse,
	type AuditLogPatch,
	type AuditLogTestResult,
	type AuditRoute,
	collapseEnabled,
	resolveEnabled,
	TEST_POST_LIMITS,
} from "@testify/shared";

/** Reading and saving where a server's log goes, shared by the panel and the dashboard so both refuse the same things. */

function problemWith(guild: Guild, channelId: string): AuditChannelProblem | null {
	const channel = guild.channels.cache.get(channelId);
	if (channel?.isTextBased() !== true) return { channelId, gone: true, missing: [] };

	const missing = missingToPost(channel, AUDIT_LOG_NEEDS);
	return missing.length === 0 ? null : { channelId, gone: false, missing };
}

/** No record is how the bot stores "off", so it becomes a disabled config a form can still render. */
export async function readAuditLogOverview(guild: Guild): Promise<AuditLogConfigResponse> {
	const stored = await getAuditLogConfig(guild.id);
	const namesActor = canReadAuditLog(guild);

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

export const AUDIT_LOG_OFF = "Audit logging has been turned off since. Turn it on again before changing it.";

/**
 * Changes only what the patch names, into whatever is stored by then, so two people changing different things both keep
 * theirs, and a channel nobody touched is never checked again.
 */
export async function applyAuditLog(
	guild: Guild,
	patch: AuditLogPatch,
	language: BotLanguage = "en",
): Promise<AuditLogConfigResponse> {
	if (patch.enabled === false) {
		await disableAuditLog(guild.id);
		return readAuditLogOverview(guild);
	}

	const { channelId, events = {}, routes = [] } = patch;
	const on = (await getAuditLogConfig(guild.id)) !== null;
	if (!on && patch.enabled !== true) throw new UserFacingError(AUDIT_LOG_OFF);
	if (!on && channelId === undefined) {
		throw new UserFacingError("Choose a channel for the log before turning it on.");
	}

	const chosen = routes.filter((route): route is AuditRoute => route.channelId !== null);
	for (const id of new Set([
		...(channelId === undefined ? [] : [channelId]),
		...chosen.map((route) => route.channelId),
	])) {
		await requireSendable(guild, id, language, AUDIT_LOG_NEEDS);
	}

	const wanted = collapseEnabled(AUDIT_EVENTS.filter((event) => events[event] !== false));
	const turnedOn = !on && channelId !== undefined && (await setAuditLogConfig(guild.id, channelId, wanted, chosen));
	if (!turnedOn && !(await changeAuditLog(guild.id, { channelId, events, routes }))) {
		throw new UserFacingError(AUDIT_LOG_OFF);
	}
	return readAuditLogOverview(guild);
}

let tests = new RateLimiter({ limit: TEST_POST_LIMITS.perMinute, windowMs: MINUTE_MS });

export function clearAuditTests(): void {
	tests = new RateLimiter({ limit: TEST_POST_LIMITS.perMinute, windowMs: MINUTE_MS });
}

/** One allowance for the panel and the dashboard together, by server and person, since a test posts in every channel. */
export function checkAuditTest(guildId: string, personId: string): ReturnType<RateLimiter["check"]> {
	return tests.check(`${guildId}:${personId}`);
}

/** Posts a sample in every channel the log uses now, and says of each whether it arrived. */
export async function sendAuditLogTest(
	client: TestifyClient,
	guild: Guild,
	askedBy: string,
	language: BotLanguage = "en",
): Promise<AuditLogTestResult> {
	const stored = await getAuditLogConfig(guild.id);
	if (stored === null) {
		throw new UserFacingError("Audit logging is off, so there is nowhere to send a test. Turn it on first.");
	}
	const events = resolveEnabled(stored.enabledLogs);
	if (events.length === 0) {
		throw new UserFacingError("Every event is off, so nothing is posted anywhere. Turn some on first.");
	}

	const at = Date.now();
	const results = await Promise.all(
		auditChannelsInUse(stored, events).map(async (channelId) => {
			const here = events.filter((event) => auditChannelFor(stored, event) === channelId);
			const sample = auditPost(testEntry(here, askedBy), { at, act: null, screenUrl: null });
			return { channelId, ...(await tried(client, guild, channelId, language, sample)) };
		}),
	);
	return { results };
}

function testEntry(here: AuditEvent[], askedBy: string): AuditEntry {
	const [event = "messageDelete"] = here;
	const every = here.length === AUDIT_EVENTS.length;

	return {
		event,
		emoji: "📋",
		title: "Audit log test",
		tone: "plain",
		lines: [
			{
				label: "Posted here",
				value: every ? "Everything" : here.map((one) => AUDIT_EVENT_LABELS[one].label).join(", "),
			},
			{ label: "Asked for by", value: `<@${askedBy}>` },
		],
	};
}

async function tried(
	client: TestifyClient,
	guild: Guild,
	channelId: string,
	language: BotLanguage,
	sample: ReturnType<typeof auditPost>,
): Promise<Pick<AuditLogTestResult["results"][number], "delivered" | "reason">> {
	const lost = (reason: string | null): { delivered: false; reason: string | null } => ({ delivered: false, reason });
	const channel = guild.channels.cache.get(channelId);
	if (channel?.isTextBased() !== true) return lost(null);

	const missing = missingToPost(channel, AUDIT_LOG_NEEDS);
	if (missing.length > 0) return lost(`${say(language, "iNeed", { permissions: permissionList(language, missing) })}.`);
	if (!canPostNow(channel)) return lost("I am in a timeout in this server, so I cannot post anywhere.");

	try {
		await channel.send(sample);
		return { delivered: true, reason: null };
	} catch (error) {
		client.logger.warn(
			{ err: toError(error), guildId: guild.id, channelId },
			"[AUDIT_LOG] A test post did not arrive.",
		);
		return lost("Discord did not take the message. Try again in a moment.");
	}
}
