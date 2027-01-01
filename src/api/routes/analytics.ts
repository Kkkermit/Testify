import { type Guild } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { ApiProblem, notFound, notInGuild } from "@api/errors";
import { requireOwner } from "@api/middleware/session";
import { parseBody, parseParams, parseQuery } from "@api/validate";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { logRing } from "@core/logRing";
import { listLogRuns } from "@database/repositories/logRepository";
import {
	AnalyticsUnavailable,
	audienceReport,
	botActivityReport,
	botVersion,
	collectorSetup,
	commandReport,
	funnelReport,
	growthReport,
	guildUsageReport,
	liveFeedFor,
	panelsReport,
	readLogFeed,
	readLogGroups,
	readRuns,
	readTopRunners,
	reliabilityReport,
	retentionReport,
	runtimeInfo,
	usageReport,
} from "@lib/bot";
import {
	type AnalyticsProblem,
	analyticsQuery,
	analyticsZoneQuery,
	commandParam,
	funnelQuery,
	guildIdParam,
	LOG_LEVEL_RANK,
	LOG_LIMITS,
	logGroupsQuery,
	logQuery,
	logRunsQuery,
	type LogRun,
	type LogRuns,
	retentionQuery,
	runsBody,
	topRunnersQuery,
} from "@testify/shared";

/** The owner console's analytics and logs, read-only. */

export const analytics = new Hono<ApiBindings>();

analytics.use("*", requireOwner);

const UNAVAILABLE: Record<AnalyticsProblem, string> = {
	off: "Analytics are read from Shardlens, which the bot cannot reach: the collector inside the bot did not start (the log says why), or a collector run elsewhere needs its address and a read key.",
	refused:
		"Shardlens refused the bot's read key. Make a new read key on the collector and put it in SHARDLENS_READ_KEY.",
	unreachable: "Shardlens is not answering, so usage cannot be shown right now.",
	audit_off:
		"The collector is not in audit mode, so it keeps no record of who ran what. Switch audit mode on in the collector's settings.",
};

/** A 503 with its own code, since the bot is fine and only the collector is missing. */
async function fromShardlens<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof AnalyticsUnavailable) {
			throw new ApiProblem(503, `analytics_${error.problem}`, UNAVAILABLE[error.problem]);
		}
		throw error;
	}
}

analytics.get("/usage", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	return context.json(await fromShardlens(() => usageReport(context.get("client"), days)));
});

analytics.get("/audience", async (context) => {
	const { days, tz } = parseQuery(context, analyticsZoneQuery);
	return context.json(await fromShardlens(() => audienceReport(context.get("client"), days, tz)));
});

analytics.get("/growth", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	return context.json(await fromShardlens(() => growthReport(context.get("client"), days)));
});

analytics.get("/panels", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	return context.json(await fromShardlens(() => panelsReport(context.get("client"), days)));
});

analytics.get("/activity", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	return context.json(await fromShardlens(() => botActivityReport(context.get("client"), days)));
});

analytics.get("/reliability", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	return context.json(await fromShardlens(() => reliabilityReport(context.get("client"), days)));
});

function requireKnownCommands(client: TestifyClient, names: (string | undefined)[]): void {
	const unknown = names.find((name) => name !== undefined && !client.commands.has(name));
	if (unknown !== undefined) throw new ApiProblem(400, "unknown_command", "That is not one of the bot's commands.");
}

analytics.get("/commands/:name", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	const { name } = parseParams(context, commandParam);
	const client = context.get("client");
	requireKnownCommands(client, [name]);
	return context.json(await fromShardlens(() => commandReport(client, name, days)));
});

/** How the collector is set up, read from its own overview, so a missing step for who ran what can be named. */
analytics.get("/setup", async (context) =>
	context.json(await fromShardlens(() => collectorSetup(context.get("client")))),
);

analytics.get("/funnel", async (context) => {
	const query = parseQuery(context, funnelQuery);
	const client = context.get("client");
	requireKnownCommands(client, query.steps);
	return context.json(await fromShardlens(() => funnelReport(client, query)));
});

analytics.get("/retention", async (context) => {
	const query = parseQuery(context, retentionQuery);
	const client = context.get("client");
	requireKnownCommands(client, [query.start, query.back]);
	return context.json(await fromShardlens(() => retentionReport(client, query)));
});

/** A POST so the person looked up never lands in an address, where a proxy, a log or a history keeps it. */
analytics.post("/runs", async (context) => {
	const body = await parseBody(context, runsBody);
	const client = context.get("client");
	requireKnownCommands(client, [body.command]);
	return context.json(await fromShardlens(() => readRuns(client, body)));
});

/** Read from the one stream the bot keeps open while somebody is looking, never a stream per request. */
analytics.get("/live", (context) => context.json(liveFeedFor(context.get("client")).read()));

analytics.get("/runs/top", async (context) => {
	const { window } = parseQuery(context, topRunnersQuery);
	return context.json(await fromShardlens(() => readTopRunners(context.get("client"), window)));
});

analytics.get("/guilds/:guildId", async (context) => {
	const { days } = parseQuery(context, analyticsQuery);
	const client = context.get("client");
	const guild = botGuild(client, parseParams(context, guildIdParam).guildId);
	return context.json(await fromShardlens(() => guildUsageReport(client, guild, days)));
});

analytics.get("/logs", async (context) => {
	const feed = await readLogFeed(parseQuery(context, logQuery), context.get("env").LOG_LEVEL);
	if (feed === null) throw runNotFound();
	return context.json(feed);
});

/** The same lines with the repeats counted, which the Logs tab shows until it is asked for every line. */
analytics.get("/logs/groups", async (context) => {
	const groups = await readLogGroups(parseQuery(context, logGroupsQuery), context.get("env").LOG_LEVEL);
	if (groups === null) throw runNotFound();
	return context.json(groups);
});

/** The runs kept, newest first; this one is always listed, whatever the database says. */
analytics.get("/logs/runs", async (context) => {
	const { level, q } = parseQuery(context, logRunsQuery);
	const search = q === undefined || q === "" ? undefined : { minRank: LOG_LEVEL_RANK[level], text: q };
	const tally = logRing.tally();
	const current: LogRun = {
		id: logRing.run.id,
		startedAt: new Date(logRing.run.startedAt).toISOString(),
		endedAt: null,
		lastAt: tally.lastAt === null ? null : new Date(tally.lastAt).toISOString(),
		version: botVersion(),
		current: true,
		matched: search === undefined ? null : logRing.recent({ limit: 1, minLevel: level, search: search.text }).matched,
		lines: logRing.size,
		errors: tally.errors,
		warnings: tally.warnings,
	};

	let past: LogRun[] = [];
	let pastUnavailable = false;
	try {
		past = (await listLogRuns(search))
			.filter((entry) => entry.run !== current.id)
			.map((entry) => ({
				id: entry.run,
				startedAt: entry.startedAt.toISOString(),
				endedAt: entry.endedAt?.toISOString() ?? null,
				lastAt: entry.lastAt?.toISOString() ?? null,
				version: entry.version,
				current: false,
				matched: entry.matched,
				lines: entry.lines,
				errors: entry.errors,
				warnings: entry.warnings,
			}));
	} catch (error) {
		context.get("client").logger.debug({ err: toError(error) }, "[LOGS] Past runs could not be read.");
		pastUnavailable = true;
	}

	const body: LogRuns = {
		runs: [current, ...past].slice(0, LOG_LIMITS.runsKept),
		kept: LOG_LIMITS.runsKept,
		pastUnavailable,
	};
	return context.json(body);
});

analytics.get("/runtime", (context) => context.json(runtimeInfo(context.get("client"))));

const runNotFound = (): ApiProblem => notFound("log_run_not_found", "There are no logs for that run.");

function botGuild(client: TestifyClient, guildId: string): Guild {
	const guild = client.guilds.cache.get(guildId);
	if (guild === undefined) throw notInGuild();
	return guild;
}
