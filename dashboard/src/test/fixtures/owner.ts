import {
	type ActivityPage,
	type ActivitySettings,
	type ActivitySummary,
	type BlacklistRow,
	type BotControlState,
	type CommandCatalogue,
	type CommandRunResult,
	type DirectMessagePage,
	type GuildUsageReport,
	type LogFeed,
	type LogGroups,
	type LogLine,
	type LogRuns,
	type OwnerGuildDetail,
	type RuntimeInfo,
	type ShardlensStatus,
	type UsageReport,
} from "@testify/shared";
import { aGuild } from "@/test/fixtures/session";

export const botControl: BotControlState = { gateway: "online", since: null, guilds: 3, pingMs: 42 };

export const guildDetail: OwnerGuildDetail = {
	id: aGuild.id,
	name: aGuild.name,
	iconUrl: null,
	memberCount: 1_234,
	channelCount: 20,
	roleCount: 8,
	joinedAt: "2026-01-01T00:00:00.000Z",
	createdAt: "2025-01-01T00:00:00.000Z",
	ownerId: "700000000000000001",
	nickname: "Testy",
	highestRole: "Bots",
	missingPermissions: ["ManageRoles"],
	configured: ["levelling"],
	usage: 900,
	dashboardViews: 12,
	analytics: null,
};

export const runnable: CommandCatalogue = {
	prefix: "t?",
	categories: ["info"],
	commands: [
		{
			name: "ping",
			description: "Checks the bot is awake.",
			category: "info",
			aliases: [],
			subcommands: [],
			options: [],
			permissions: [],
			botPermissions: [],
			cooldownMs: null,
			guildOnly: false,
			ownerOnly: false,
			nsfw: false,
		},
		{
			name: "bot",
			description: "Information about the bot itself.",
			category: "info",
			aliases: [],
			subcommands: [
				{ name: "info", description: "General information.", aliases: [], options: [] },
				{ name: "uptime", description: "How long it has been running.", aliases: [], options: [] },
			],
			options: [],
			permissions: [],
			botPermissions: [],
			cooldownMs: null,
			guildOnly: false,
			ownerOnly: false,
			nsfw: false,
		},
		{
			name: "role-info",
			description: "Details about a role.",
			category: "info",
			aliases: [],
			subcommands: [],
			options: [
				{ name: "role", description: "Which role.", type: "role", required: true, choices: [], min: null, max: null },
				{
					name: "detail",
					description: "How much.",
					type: "string",
					required: false,
					choices: [
						{ name: "Full", value: "full" },
						{ name: "Short", value: "short" },
					],
					min: null,
					max: null,
				},
			],
			permissions: [],
			botPermissions: [],
			cooldownMs: null,
			guildOnly: true,
			ownerOnly: false,
			nsfw: false,
		},
	],
};

export const runResult: CommandRunResult = {
	command: "ping",
	subcommand: null,
	ranAt: "2026-08-09T12:00:00.000Z",
	outputs: [{ kind: "text", content: "Pong! 42ms" }],
	names: { people: {}, roles: {}, channels: {} },
	degraded: false,
};

export const blacklistRows: BlacklistRow[] = [
	{
		userId: "100000000000000007",
		tag: "spammer",
		avatarUrl: null,
		reason: "Spamming commands in three servers",
		createdAt: "2026-06-01T00:00:00.000Z",
	},
	{
		userId: "100000000000000008",
		tag: null,
		avatarUrl: null,
		reason: "No reason provided",
		createdAt: "2026-06-02T00:00:00.000Z",
	},
];

export const usageReport: UsageReport = {
	days: 30,
	runs: 1_240,
	failures: 12,
	activeGuilds: 3,
	commandsUsed: 2,
	commandsTotal: 76,
	surfaces: { slash: 1_100, prefix: 140 },
	daily: [
		{ day: "2026-07-31", count: 500, failures: 4 },
		{ day: "2026-08-01", count: 740, failures: 8 },
	],
	mostUsed: [
		{ command: "rank", category: "levelling", menu: false, count: 800, failures: 2 },
		{ command: "ban", category: "moderation", menu: false, count: 440, failures: 10 },
		{ command: "Time out", category: "moderation", menu: true, count: 120, failures: 0 },
	],
	leastUsed: [{ command: "flush", category: "developer", menu: false, count: 0, failures: 0 }],
	busiestGuilds: [{ guildId: aGuild.id, name: aGuild.name, iconUrl: null, memberCount: 1_234, count: 900 }],
	dashboardGuilds: [{ guildId: aGuild.id, name: aGuild.name, iconUrl: null, memberCount: 1_234, count: 12 }],
	detailDays: 30,
	countedBefore: 0,
	slowest: [
		{ command: "music", category: "music", menu: false, runs: 40, typicalMs: 850, slowMs: 4_200 },
		{ command: "rank", category: "levelling", menu: false, runs: 1_300, typicalMs: 90, slowMs: 310 },
	],
	screens: [
		{ route: "/guilds/:guildId/levelling", count: 42 },
		{ route: "/guilds/:guildId/settings", count: 18 },
	],
	collector: "https://stats.example.com",
};

export const guildUsage: GuildUsageReport = {
	guild: {
		guildId: aGuild.id,
		name: aGuild.name,
		iconUrl: null,
		memberCount: 1_234,
		count: 900,
		joinedAt: "2026-01-01T00:00:00.000Z",
	},
	days: 30,
	detailDays: 30,
	countedBefore: 0,
	runs: 900,
	failures: 9,
	surfaces: { slash: 800, prefix: 100 },
	daily: [
		{ day: "2026-07-31", count: 400, failures: 4 },
		{ day: "2026-08-01", count: 500, failures: 5 },
	],
	commands: [
		{ command: "rank", category: "levelling", menu: false, count: 600, failures: 1 },
		{ command: "music", category: "music", menu: false, count: 300, failures: 8 },
	],
	dashboardViews: 12,
	people: 2,
	profile: {
		sizeAtJoin: 900,
		firstCommandAt: "2026-01-01T00:05:00.000Z",
		lastCommandAt: "2026-08-01T11:00:00.000Z",
		missingPermissions: ["ManageRoles"],
		history: [{ at: "2026-01-01T00:00:00.000Z", kind: "join", atStartup: false }],
	},
	collector: "https://stats.example.com",
};

const CURRENT_RUN = "6f0d7c1e-2a4b-4c8d-9e1f-0a2b3c4d5e6f";
export const PAST_RUN = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";

const loggedAt = (secondsBefore: number): string =>
	new Date(Date.parse("2026-08-01T11:58:59.000Z") - secondsBefore * 1_000).toISOString();

/** One failure three times over, each with its own reference and stack; then the hourly count of refused requests. */
const repeated: Omit<LogLine, "seq">[] = [
	...["0A1B2C", "ZZTOP9", "QX41M0"].map((reference, index) => ({
		at: loggedAt(index * 40),
		level: "error",
		message: `[COMMAND_ERROR] /ban failed. Its reference is ${reference}.`,
		context: {
			reference,
			command: "ban",
			surface: "slash",
			userId: `10000000000000000${String(index + 1)}`,
			guildId: aGuild.id,
			channelId: "700000000000000001",
			durationMs: 412 + index * 90,
			err: {
				name: "DiscordAPIError[50013]",
				message: "Missing Permissions",
				stack: `DiscordAPIError[50013]: Missing Permissions\n    at handleErrors (rest.js:762:13)\n    at ban.command.js:${String(40 + index)}:5`,
				code: 50013,
			},
		},
	})),
	...[
		{
			refused: { scanner: 214, unauthorised: 3 },
			spanMs: 3_600_000,
			lookedFor: ["/.env", "/wp-login.php", "/.git/config", "/admin.php"],
		},
		{ refused: { scanner: 180 }, spanMs: 3_600_000, lookedFor: ["/.env", "/phpmyadmin/index.php"] },
		{ refused: { scanner: 9, rate_limited: 2, missing_manage_guild: 1 }, spanMs: 3_600_000, lookedFor: ["/.env"] },
	].map((context, index) => ({
		at: loggedAt(200 + index * 3_600),
		level: "info",
		message:
			"[API_REFUSED] Requests the website refused or could not finish, counted by reason. Scanners are normal on a public address. LOG_LEVEL=debug shows each refusal.",
		context,
	})),
	...Array.from({ length: 60 }, (_, index) => ({
		at: loggedAt(11_000 + index * 60),
		level: "warn",
		message: `[COMMAND] /leaderboard took ${(3 + index / 10).toFixed(1)}s to answer.`,
		context: { command: "leaderboard", guildId: aGuild.id, durationMs: 3_000 + index * 100 },
	})),
];

const loggedNow: Omit<LogLine, "seq">[] = [
	{
		at: "2026-08-01T12:00:00.000Z",
		level: "error",
		message: "[BAN] Failed to ban member",
		context: { guildId: aGuild.id },
	},
	{ at: "2026-08-01T11:59:00.000Z", level: "info", message: "[READY] Logged in", context: {} },
	...repeated,
];

export const logFeed: LogFeed = {
	run: CURRENT_RUN,
	current: true,
	lines: loggedNow.map((line, index) => ({ seq: loggedNow.length - index, ...line })),
	buffered: loggedNow.length,
	capacity: 2_000,
	loggerLevel: "info",
	matched: loggedNow.length,
};

/** The bot's own rule is `logGroupId`; these lines differ only in a reference or a time taken. */
const groupOf = ({ message }: LogLine): string => message.replace(/ is [A-Z\d]{6}\.|\d/g, "");

export function groupsIn({ lines, ...feed }: LogFeed): LogGroups {
	const ids = [...new Set(lines.map(groupOf))];
	const groups = ids.flatMap((id) => {
		const same = lines.filter((line) => groupOf(line) === id);
		const [newest] = same;
		return newest === undefined ? [] : [{ id, count: same.length, firstAt: same.at(-1)?.at ?? newest.at, newest }];
	});
	return { ...feed, groups, grouped: groups.length };
}

export function linesAsked(feed: LogFeed, query: URLSearchParams): LogFeed {
	const group = query.get("group");
	const until = Number(query.get("until") ?? Infinity);
	const lines = group === null ? feed.lines : feed.lines.filter((line) => line.seq <= until && groupOf(line) === group);
	return { ...feed, lines: lines.slice(0, Number(query.get("limit") ?? 200)), matched: lines.length };
}

/** What a crash leaves: a past run with no shutdown, holding the error that ended it with its whole stack. */
export const pastLogFeed: LogFeed = {
	run: PAST_RUN,
	current: false,
	lines: [
		{
			seq: 140,
			at: "2026-07-30T09:15:00.000Z",
			level: "error",
			message: "[COMMAND_ERROR] A command failed.",
			context: {
				err: {
					name: "DiscordAPIError[50035]",
					message: "Invalid Form Body",
					stack: "DiscordAPIError[50035]: Invalid Form Body\n    at handleErrors (rest.js:762:13)",
					code: 50035,
					cause: { name: "Error", message: "Unknown message", stack: "Error: Unknown message\n    at clear.js:61:5" },
				},
				command: "clear",
			},
		},
	],
	buffered: 140,
	capacity: 2_000,
	loggerLevel: "info",
	matched: 1,
};

export const logRuns: LogRuns = {
	runs: [
		{
			id: CURRENT_RUN,
			startedAt: "2026-08-01T07:50:00.000Z",
			endedAt: null,
			lastAt: "2026-08-01T12:00:00.000Z",
			version: "2.4.1",
			current: true,
			matched: null,
			lines: logFeed.buffered,
			errors: 4,
			warnings: 60,
		},
		{
			id: PAST_RUN,
			startedAt: "2026-07-30T08:00:00.000Z",
			endedAt: null,
			lastAt: "2026-07-30T09:15:00.000Z",
			version: "2.4.0",
			current: false,
			matched: null,
			lines: 140,
			errors: 1,
			warnings: 3,
		},
	],
	kept: 6,
	pastUnavailable: false,
};

export const runtimeInfo: RuntimeInfo = {
	version: "2.0.0",
	nodeVersion: "v24.19.0",
	discordVersion: "14.27.0",
	platform: "linux x64",
	environment: "production",
	startedAt: "2026-07-31T12:00:00.000Z",
	uptimeMs: 90_000_000,
	memoryMb: { heapUsed: 128, heapTotal: 256, rss: 320 },
	repositoryUrl: "https://github.com/Kkkermit/Testify",
	commands: 76,
	events: 16,
	guilds: 3,
	gatewayPingMs: 48,
	shards: 1,
	cachedUsers: 4200,
	cachedChannels: 120,
	cardFonts: { emoji: "system", cjk: "bundled" },
	dashboardAddress: { configured: "https://dash.example.com", problems: [], elsewhere: [] },
};

export const shardlensStatus: ShardlensStatus = {
	state: "sending",
	collector: "https://stats.example.com",
	inBot: false,
	mode: "privacy",
	queued: 3,
	waitingForResponse: 1,
	dropped: 0,
	failedSends: 2,
	lastProblem: { name: "network", at: "2026-07-31T12:05:00.000Z" },
};

export const activityPage: ActivityPage = {
	entries: [
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f1",
			at: "2026-07-31T12:04:00.000Z",
			kind: "command",
			developer: true,
			outcome: "ok",
			reason: null,
			actor: { id: "100000000000000001", tag: "jordan" },
			guild: { id: aGuild.id, name: aGuild.name },
			channelId: "300000000000000001",
			surface: "slash",
			name: "eval",
			options: [{ name: "code", value: "client.guilds.cache.size" }],
			summary: null,
			durationMs: 84,
			detail: null,
			reference: null,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f2",
			at: "2026-07-31T12:03:00.000Z",
			kind: "command",
			developer: true,
			outcome: "refused",
			reason: "owner_only",
			actor: { id: "100000000000000007", tag: "mallory" },
			guild: null,
			channelId: null,
			surface: "prefix",
			name: "eval",
			options: [],
			summary: null,
			durationMs: null,
			detail: null,
			reference: null,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f3",
			at: "2026-07-31T12:02:00.000Z",
			kind: "dashboard",
			developer: false,
			outcome: "ok",
			reason: null,
			actor: { id: "100000000000000002", tag: "sam" },
			guild: { id: aGuild.id, name: aGuild.name },
			channelId: null,
			surface: "dashboard",
			name: "welcome.update",
			options: [],
			summary: "Changed the welcome message",
			durationMs: null,
			detail: null,
			reference: null,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f4",
			at: "2026-07-31T12:01:00.000Z",
			kind: "component",
			developer: false,
			outcome: "refused",
			reason: "you_lack",
			detail: "Needs Manage Server.",
			reference: null,
			actor: { id: "100000000000000003", tag: "casey" },
			guild: { id: aGuild.id, name: aGuild.name },
			channelId: "300000000000000001",
			surface: "button",
			name: "starboard · edit",
			options: [],
			summary: null,
			durationMs: 21,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f5",
			at: "2026-07-31T12:00:00.000Z",
			kind: "command",
			developer: false,
			outcome: "refused",
			reason: null,
			detail:
				"You can have 25 reminders waiting at once, across every server. Delete one with /remind delete, or wait for the next one, which goes off on 31 July 2026 at 14:14 UTC. A reminder that repeats counts once, however often it goes off, and a server you have left still counts until its reminder is gone.",
			reference: null,
			actor: { id: "100000000000000003", tag: "casey" },
			guild: null,
			channelId: null,
			surface: "slash",
			name: "remind me",
			options: [
				{ name: "when", value: "2h" },
				{ name: "about", value: null },
			],
			summary: null,
			durationMs: 48,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f6",
			at: "2026-07-31T11:59:00.000Z",
			kind: "command",
			developer: false,
			outcome: "failed",
			reason: "unexpected",
			detail: null,
			reference: "DXQV6Z",
			actor: { id: "100000000000000002", tag: "sam" },
			guild: { id: aGuild.id, name: aGuild.name },
			channelId: "300000000000000001",
			surface: "slash",
			name: "economy work",
			options: [],
			summary: null,
			durationMs: 1_204,
		},
		{
			id: "66a1f0c0e4b0a1b2c3d4e5f7",
			at: "2026-07-31T11:58:00.000Z",
			kind: "command",
			developer: false,
			outcome: "failed",
			reason: null,
			detail: null,
			reference: null,
			actor: { id: "100000000000000002", tag: "sam" },
			guild: { id: aGuild.id, name: aGuild.name },
			channelId: "300000000000000001",
			surface: "prefix",
			name: "play",
			options: [],
			summary: null,
			durationMs: 310,
		},
	],
	next: null,
	keepDays: 30,
};

export const activitySummary: ActivitySummary = {
	since: "2026-07-30T12:05:00.000Z",
	total: 128,
	byKind: { command: 90, component: 30, dashboard: 6, console: 2 },
	failed: 3,
	refused: 4,
	developer: 5,
	directMessages: 7,
};

export const activitySettings: ActivitySettings = {
	commands: true,
	components: true,
	dashboard: true,
	directMessages: true,
};

export const directMessagePage: DirectMessagePage = {
	messages: [
		{
			id: "66a1f0c0e4b0a1b2c3d4e6a1",
			at: "2026-07-31T11:58:00.000Z",
			author: { id: "100000000000000003", tag: "riley", avatarUrl: null },
			content: "Hi, the music stopped in my server. Can you look?",
			attachmentUrls: ["https://cdn.discordapp.com/attachments/1/2/log.txt"],
		},
	],
	next: null,
	keepDays: 90,
	recording: true,
};
