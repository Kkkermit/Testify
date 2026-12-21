import { type LensTarget, type TestifyClient } from "@core/client";
import { toError } from "@core/errors";

/** The Shardlens collector run inside the bot, on the bot's own MongoDB, answering the owner console on this machine. */

export const COLLECTOR_PORT = 8_080;

/** Only this machine, so the owner console reads it and nobody else reaches its pages. */
const LOOPBACK = "127.0.0.1";

const COLLECTOR_KEY_BYTES = 32;

/** Below this a port needs privileges the bot's own user lacks in the image, and the collector would not start at all. */
const MIN_PORT = 1_024;
const MAX_PORT = 65_535;

/** MongoDB's code for a database user refused what it asked. */
const UNAUTHORIZED = 13;

/** Shardlens's own bounds on how long single events are kept; the collector refuses to start outside them. */
const MIN_RAW_DAYS = 7;
const MAX_RAW_DAYS = 90;

/** The port asked for, or null for one the collector cannot listen on, which then falls back to the default. */
export function collectorPort(value: string | undefined): number | null {
	if (value === undefined) return COLLECTOR_PORT;
	const port = /^\d{1,5}$/.test(value) ? Number(value) : 0;
	return port >= MIN_PORT && port <= MAX_PORT ? port : null;
}

/** The days asked for, undefined to leave it to Shardlens's Settings, or null for a number Shardlens would refuse. */
export function rawRetentionDays(value: string | undefined): number | undefined | null {
	if (value === undefined) return undefined;
	const days = /^\d{1,2}$/.test(value) ? Number(value) : 0;
	return days >= MIN_RAW_DAYS && days <= MAX_RAW_DAYS ? days : null;
}

/** The collector's own rule for its audit and settings keys: 32 bytes once read as base64. */
export function isCollectorKey(value: string): boolean {
	return Buffer.from(value, "base64").length === COLLECTOR_KEY_BYTES;
}

/** What to change, for the failures somebody running the bot can fix; null for anything else. */
export function startAdvice(error: unknown): string | null {
	const code = (error as { code?: unknown } | null)?.code;
	if (code === UNAUTHORIZED) {
		return "The database user in MONGODB_URI may not create collections: give it readWrite on the bot's database.";
	}
	if (code === "EACCES") return "This machine would not let it listen on its port: set SHARDLENS_PORT to another one.";
	return null;
}

/** Starts the collector and points the bot at it; null, with a warning, when it cannot start, and the bot carries on. */
export async function startInBotCollector(client: TestifyClient): Promise<LensTarget | null> {
	const { env, logger } = client;

	let port = collectorPort(env.SHARDLENS_PORT);
	if (port === null) {
		logger.warn(
			`[SHARDLENS] SHARDLENS_PORT is not a port from ${String(MIN_PORT)} to ${String(MAX_PORT)}, so the collector uses ${String(COLLECTOR_PORT)}.`,
		);
		port = COLLECTOR_PORT;
	}
	// The collector listens before the website does, so sharing its port would cost the website rather than analytics.
	if ((env.DASHBOARD_ENABLED || env.SITE_ENABLED) && port === env.DASHBOARD_PORT) {
		const moved = port === MAX_PORT ? port - 1 : port + 1;
		logger.warn(
			`[SHARDLENS] Port ${String(port)} is the website's, so the collector uses ${String(moved)}. Set SHARDLENS_PORT to choose another.`,
		);
		port = moved;
	}

	let auditKey = env.SHARDLENS_AUDIT_KEY;
	if (auditKey !== undefined && !isCollectorKey(auditKey)) {
		logger.warn(
			"[SHARDLENS] SHARDLENS_AUDIT_KEY is not 32 random bytes in base64 (openssl rand -base64 32), so who ran what stays off.",
		);
		auditKey = undefined;
	}

	let settingsKey = env.SHARDLENS_SETTINGS_KEY;
	if (settingsKey !== undefined && !isCollectorKey(settingsKey)) {
		logger.warn(
			"[SHARDLENS] SHARDLENS_SETTINGS_KEY is not 32 random bytes in base64 (openssl rand -base64 32), so the collector keeps the key it stored in the database.",
		);
		settingsKey = undefined;
	}

	let rawDays = rawRetentionDays(env.SHARDLENS_RAW_RETENTION_DAYS);
	if (rawDays === null) {
		logger.warn(
			`[SHARDLENS] SHARDLENS_RAW_RETENTION_DAYS is not a whole number from ${String(MIN_RAW_DAYS)} to ${String(MAX_RAW_DAYS)}, so Shardlens's own Settings decide how long single events are kept.`,
		);
		rawDays = undefined;
	}

	try {
		// Loaded only when asked for, so its web server stays out of every other install's memory.
		const { startMongoCollector } = await import("@shardlens/collector/mongodb");
		const collector = await startMongoCollector({
			uri: env.MONGODB_URI,
			appId: env.DISCORD_CLIENT_ID,
			dashboard: { port, host: LOOPBACK },
			...(auditKey === undefined ? {} : { mode: "audit" as const, auditKey }),
			...(settingsKey === undefined ? {} : { settingsKey }),
			...(rawDays === undefined ? {} : { rawRetentionDays: rawDays }),
		});

		// A port another process holds leaves the collector storing events but answering no reads.
		const listening = collector.dashboardUrl !== undefined;
		if (!listening) {
			logger.warn(
				`[SHARDLENS] Port ${String(port)} is in use, so analytics are kept but the owner console cannot read them until the next start. Set SHARDLENS_PORT to a free one.`,
			);
		}

		return {
			url: listening ? `http://${LOOPBACK}:${String(port)}` : undefined,
			ingestKey: undefined,
			readKey: collector.readKey,
			activityKey: collector.activityKey,
			inBot: { send: collector.fetch, close: () => collector.close() },
		};
	} catch (error) {
		const advice = startAdvice(error);
		logger.warn(
			{ err: toError(error) },
			`[SHARDLENS] The collector inside the bot could not start, so analytics are off until the next start.${advice === null ? "" : ` ${advice}`}`,
		);
		return null;
	}
}
