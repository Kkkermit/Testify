import {
	DEFAULT_HONEYPOT,
	type AppealRow,
	type AppealSettings,
	AUDIT_EVENTS,
	type AuditLogConfigResponse,
	type AuditLogTestResult,
	type AutomodRules,
	type BanPage,
	type CasePage,
	type CaseSettings,
	type ChannelToolList,
	type DirectoryPage,
	type GuildWarningsPage,
	type HoneypotOverview,
	type InviteOverview,
	type MemberDetail,
	type MemberMatch,
	type MemberRoles,
	type ModmailConversations,
	type ModmailSettings,
	type OwnAppeals,
	type Paged,
	type RaidOverview,
	type ServerChangesPage,
	type WarnLadder,
	type WarningAdded,
} from "@testify/shared";

export const auditLogConfig: AuditLogConfigResponse = {
	enabled: true,
	channelId: "400000000000000001",
	events: ["messageDelete", "banAdd"],
	all: false,
	routes: [],
	problems: [],
	namesActor: true,
};

/** Members in a channel the bot cannot post in, joins in one that has been deleted, and the rest on the main channel. */
export const splitAuditLog: AuditLogConfigResponse = {
	enabled: true,
	channelId: "400000000000000001",
	events: [...AUDIT_EVENTS],
	all: true,
	routes: [
		{ scope: "Members", channelId: "400000000000000002" },
		{ scope: "memberJoin", channelId: "400000000000000099" },
	],
	problems: [
		{ channelId: "400000000000000002", gone: false, missing: ["SendMessages", "EmbedLinks"] },
		{ channelId: "400000000000000099", gone: true, missing: [] },
	],
	namesActor: false,
};

export const auditLogTest: AuditLogTestResult = {
	results: [
		{ channelId: "400000000000000001", delivered: true, reason: null },
		{ channelId: "400000000000000002", delivered: false, reason: "I need these permissions there: Send Messages" },
	],
};

export const automodRules: AutomodRules = {
	canManage: true,
	rules: [
		{
			id: "500000000000000001",
			name: "Block spam",
			enabled: true,
			preset: "spam",
			trigger: "Spam",
			actions: ["block"],
			fromBot: true,
		},
		{
			id: "500000000000000002",
			name: "Server rules",
			enabled: false,
			preset: null,
			trigger: "Something else",
			actions: ["alert"],
			fromBot: false,
		},
	],
};

export const memberDetail: MemberDetail = {
	userId: "100000000000000002",
	displayName: "kate",
	username: "kate",
	avatarUrl: null,
	inGuild: true,
	isBot: false,
	joinedAt: "2026-01-04T00:00:00.000Z",
	nickname: null,
	timedOutUntil: null,
	roles: [{ id: "300000000000000001", name: "Regulars", colour: "#7c5cff" }],
	economy: { wallet: 5_000, bank: 120, total: 5_120, rank: 2 },
	levels: { level: 12, xp: 4_800, rank: 3 },
	warnings: [
		{
			id: "a1b2c3d4",
			reason: "Spamming in general",
			byId: "100000000000000001",
			byTag: "someone",
			at: "2026-08-01T12:00:00.000Z",
			edited: false,
			step: { action: "timeout", minutes: 10 },
			stepProblem: null,
			expired: false,
		},
	],
	softban: null,
	invite: {
		memberId: "100000000000000002",
		memberName: "kate",
		inviterId: "100000000000000001",
		inviterName: "kermit",
		code: "abc123",
		vanity: false,
		joinedAt: "2026-01-04T00:00:00.000Z",
		leftAt: null,
	},
	moderationProblem: null,
};

export const warnLadder: WarnLadder = {
	steps: [{ action: "warn" }, { action: "timeout", minutes: 10 }, { action: "kick" }, { action: "ban" }],
	expireAfterDays: null,
};

export const guildWarnings: GuildWarningsPage = {
	items: [
		{
			id: "a1b2c3d4",
			userId: "100000000000000002",
			username: "kate",
			reason: "Spamming in general",
			byId: "100000000000000001",
			byTag: "someone",
			at: "2026-08-01T12:00:00.000Z",
			edited: false,
			step: { action: "timeout", minutes: 10 },
			stepProblem: null,
			expired: false,
		},
	],
	total: 1,
	page: 1,
	perPage: 20,
};

export const warningAdded: WarningAdded = {
	warning: guildWarnings.items[0]!,
	outcome: { count: 2, step: { action: "timeout", minutes: 10 }, problem: null },
};

export const memberMatches: MemberMatch[] = [
	{ userId: "100000000000000002", displayName: "kate", username: "kate", avatarUrl: null },
];

export const serverChanges: ServerChangesPage = {
	items: [
		{
			id: "a1",
			source: "discord",
			at: "2026-09-27T11:00:00.000Z",
			actorId: "100000000000000002",
			actorTag: "mod",
			kind: "member",
			verb: "banned",
			summary: null,
			target: "marcus",
			reason: "Spamming invites",
			restore: null,
		},
		{
			id: "d1",
			source: "dashboard",
			at: "2026-09-27T10:00:00.000Z",
			actorId: "100000000000000001",
			actorTag: "kate",
			kind: "settings",
			verb: "updated",
			summary: "Turned levelling on",
			target: null,
			reason: null,
			restore: { action: "levelling.update", put: { enabled: false }, expect: { enabled: true } },
		},
	],
	total: 2,
	page: 1,
	perPage: 25,
	discordReadable: true,
	discordWithheld: false,
	moderationWithheld: false,
	truncated: false,
};

export const caseSettings: CaseSettings = { logChannelId: "400000000000000001", canSend: true };

export const memberRoles: MemberRoles = {
	roles: [
		{ id: "300000000000000001", name: "Regulars", colour: "#7c5cff", held: true },
		{ id: "300000000000000002", name: "Artists", colour: null, held: false },
	],
};

export const channelTools: ChannelToolList = {
	channels: [
		{
			id: "400000000000000001",
			name: "general",
			category: "Chat",
			locked: false,
			slowmodeSeconds: 0,
			canLock: true,
			canSlow: true,
		},
		{
			id: "400000000000000006",
			name: "memes",
			category: "Chat",
			locked: true,
			slowmodeSeconds: 30,
			canLock: true,
			canSlow: true,
		},
	],
};

export const banPage: BanPage = {
	readable: true,
	items: [
		{
			userId: "100000000000000007",
			username: "spammer",
			avatarUrl: null,
			reason: "Posting invite links",
			softbanEndsAt: null,
		},
		{
			userId: "100000000000000008",
			username: "cooling-off",
			avatarUrl: null,
			reason: "Softban",
			softbanEndsAt: "2026-11-01T12:00:00.000Z",
		},
	],
	total: 2,
	page: 1,
	perPage: 25,
	truncated: false,
};

export const raidOverview: RaidOverview = {
	enabled: true,
	alertChannelId: "400000000000000001",
	pingRoleId: null,
	minAccountAgeMinutes: 10080,
	spikeJoins: 10,
	spikeMinutes: 1,
	canSend: true,
	canHold: true,
	canPing: true,
};

export const honeypotOverview: HoneypotOverview = {
	...DEFAULT_HONEYPOT,
	enabled: true,
	channelId: "400000000000000001",
	caught: 14,
	lastCaughtAt: "2026-11-12T10:40:00.000Z",
	canBan: true,
	canInvite: true,
	canPost: true,
	isOpen: true,
	warningPosted: true,
	usedBy: null,
	catchHasNoPost: false,
};

export const casePage: CasePage = {
	items: [
		{
			number: 2,
			action: "softban",
			userId: "100000000000000002",
			username: "kit",
			moderatorId: "100000000000000001",
			moderatorName: "sam",
			reason: "Raiding",
			durationMs: 7 * 24 * 60 * 60 * 1_000,
			at: "2026-10-24T18:00:00.000Z",
		},
		{
			number: null,
			action: "warn",
			userId: "100000000000000003",
			username: "ada",
			moderatorId: "100000000000000001",
			moderatorName: "sam",
			reason: "Spam",
			durationMs: null,
			at: "2026-01-02T09:00:00.000Z",
		},
	],
	total: 2,
	page: 1,
	perPage: 10,
};

const directoryRow = (userId: string, name: string, extra: Partial<DirectoryPage["rows"][number]> = {}) => ({
	userId,
	displayName: name,
	username: name.toLowerCase(),
	avatarUrl: null,
	isBot: false,
	joinedAt: "2026-10-01T00:00:00.000Z",
	timedOutUntil: null,
	roleIds: [] as string[],
	warnings: 0,
	block: null,
	...extra,
});

export const memberDirectory: DirectoryPage = {
	rows: [
		directoryRow("100000000000000001", "Kermit", { block: "you" }),
		directoryRow("100000000000000002", "Kate", { roleIds: ["300000000000000001"], warnings: 2 }),
		directoryRow("100000000000000003", "Sam", { timedOutUntil: "2026-12-01T00:00:00.000Z" }),
		directoryRow("100000000000000004", "Ada", { block: "outranked" }),
	],
	next: null,
	scanStopped: false,
	searchCut: false,
	memberCount: 4,
	roles: [
		{ id: "300000000000000002", name: "Admins", colour: null },
		{ id: "300000000000000001", name: "Regulars", colour: "#336699" },
	],
	grantable: ["300000000000000001"],
	can: { roles: true, timeout: true, warn: true, kick: true, ban: true },
};

export const appealSettings: AppealSettings = {
	enabled: true,
	channelId: "400000000000000001",
	canSend: true,
	cooldownDays: 30,
	dashboard: true,
	open: 1,
};

export const appealPage: Paged<AppealRow> = {
	page: 1,
	perPage: 10,
	total: 1,
	items: [
		{
			id: "a".repeat(24),
			userId: "100000000000000002",
			username: "kate",
			text: "I was spamming, and I will not do it again.",
			status: "open",
			reason: "",
			decidedByName: null,
			decidedAt: null,
			createdAt: "2026-11-01T00:00:00.000Z",
			messageUrl: "https://discord.com/channels/900000000000000001/400000000000000001/500000000000000001",
		},
	],
};

export const ownAppeals: OwnAppeals = {
	servers: [
		{ guildId: "900000000000000001", name: "Testify HQ", iconUrl: null, open: null, againAt: null },
		{
			guildId: "900000000000000002",
			name: "Side Project",
			iconUrl: null,
			open: null,
			againAt: "2026-12-01T00:00:00.000Z",
		},
	],
	appeals: [
		{
			id: "b".repeat(24),
			guildId: "900000000000000002",
			guildName: "Side Project",
			status: "refused",
			text: "Please let me back, it was a mistake.",
			reason: "Not this time.",
			createdAt: "2026-10-20T00:00:00.000Z",
			decidedAt: "2026-11-01T00:00:00.000Z",
		},
	],
};

export const modmailSettings: ModmailSettings = {
	enabled: true,
	channelId: "400000000000000001",
	canUse: true,
	pingRoleId: null,
	anonymous: false,
	open: 1,
};

export const modmailConversations: ModmailConversations = {
	visible: true,
	items: [
		{
			id: "c".repeat(24),
			userId: "100000000000000002",
			username: "kate",
			threadUrl: "https://discord.com/channels/900000000000000001/600000000000000001",
			openedAt: "2026-11-05T00:00:00.000Z",
			lastMessageAt: "2026-11-05T01:00:00.000Z",
			waiting: true,
		},
	],
};

export const inviteOverview: InviteOverview = {
	settings: { enabled: true, logChannelId: null, canRead: true, canSend: false },
	top: [{ userId: "100000000000000001", name: "kermit", joins: 5, left: 2 }],
	recent: [
		{
			memberId: "100000000000000002",
			memberName: "kate",
			inviterId: "100000000000000001",
			inviterName: "kermit",
			code: "abc123",
			vanity: false,
			joinedAt: "2026-11-05T00:00:00.000Z",
			leftAt: null,
		},
	],
};
