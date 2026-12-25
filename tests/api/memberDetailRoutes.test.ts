import {
	Collection,
	DiscordAPIError,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
} from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { members } from "@api/routes/members";
import { type TestifyClient } from "@core/client";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { adjustWallet, debitBank, findAccount, getEconomyRank } from "@database/repositories/economyRepository";
import { addXp, getRank, getUserLevel, setLevel } from "@database/repositories/levelRepository";
import { deactivateSoftban, getActiveSoftban, getWarnings } from "@database/repositories/moderationRepository";
import { applyLevelRewards } from "@lib/levelling/levellingActions.util";
import { type BoardPage, type MemberDetail } from "@testify/shared";
import { answerLikeTheApp, withSession, unknownMember } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/economyRepository", () => ({
	getLeaderboard: jest.fn(() => Promise.resolve([])),
	countAccounts: jest.fn(() => Promise.resolve(0)),
	findAccount: jest.fn(() => Promise.resolve(null)),
	getEconomyRank: jest.fn(() => Promise.resolve(null)),
	adjustWallet: jest.fn(() => Promise.resolve({ wallet: 0, bank: 0 })),
	adjustBank: jest.fn(() => Promise.resolve({ wallet: 0, bank: 0 })),
	debitBank: jest.fn(() => Promise.resolve({ wallet: 0, bank: 500 })),
}));
jest.mock("@database/repositories/levelRepository", () => ({
	getLevelLeaderboard: jest.fn(() => Promise.resolve([])),
	countRanked: jest.fn(() => Promise.resolve(0)),
	getUserLevel: jest.fn(() => Promise.resolve(null)),
	getRank: jest.fn(() => Promise.resolve(null)),
	getLevelSettings: jest.fn(() => Promise.resolve(null)),
	setLevel: jest.fn(() => Promise.resolve({ level: 10, xp: 5_000 })),
	addXp: jest.fn(() => Promise.resolve({ level: 3, xp: 400 })),
}));
jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/inviteRepository", () => ({
	latestJoinOf: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/moderationRepository", () => ({
	getWarnings: jest.fn(() => Promise.resolve(null)),
	getWarnLadder: jest.fn(() => Promise.resolve(null)),
	getActiveSoftban: jest.fn(() => Promise.resolve(null)),
	deactivateSoftban: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@lib/levelling/levellingActions.util", () => ({
	applyLevelRewards: jest.fn(() => Promise.resolve({ added: [], removed: [], skipped: [] })),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@lib/moderation/caseActions.util", () => ({
	...jest.requireActual<object>("@lib/moderation/caseActions.util"),
	recordCase: jest.fn(() => Promise.resolve(null)),
}));

const GUILD = "900000000000000001";
const ACTOR = "100000000000000001";
const TARGET = "100000000000000002";
const BOT = "100000000000000009";

const account = jest.mocked(findAccount);
const moneyRank = jest.mocked(getEconomyRank);
const level = jest.mocked(getUserLevel);
const levelRank = jest.mocked(getRank);
const warnings = jest.mocked(getWarnings);
const softban = jest.mocked(getActiveSoftban);
const kicked = jest.fn((_reason: string) => Promise.resolve());
const banned = jest.fn((_id: string, _options: unknown) => Promise.resolve());
const searched = jest.fn((_options: unknown) => Promise.resolve(new Collection<string, unknown>()));
const audited = jest.mocked(recordAudit);
const walletChange = jest.mocked(adjustWallet);
const bankDebit = jest.mocked(debitBank);
const levelSet = jest.mocked(setLevel);
const xpAdded = jest.mocked(addXp);
const rewarded = jest.mocked(applyLevelRewards);
const softbanLifted = jest.mocked(deactivateSoftban);
const timedOut = jest.fn((_ms: number | null, _reason: string) => Promise.resolve());
const renamed = jest.fn((_nickname: string | null, _reason: string) => Promise.resolve());
const rolesAdded = jest.fn((_ids: string[], _reason: string) => Promise.resolve());
const rolesRemoved = jest.fn((_ids: string[], _reason: string) => Promise.resolve());

const BELOW = "300000000000000003";
const HELD = "300000000000000004";
const ABOVE = "300000000000000005";

interface Scene {
	actorPosition?: number;
	targetPosition?: number;
	botPosition?: number;
	guildOwnerId?: string;
	targetMissing?: boolean;
	timedOutUntil?: number | null;
	manageable?: boolean;
	/** What the person reading holds; left out, they hold everything. */
	actorHolds?: bigint[];
	/** What the bot does not hold; it holds everything else. */
	botLacks?: bigint[];
}

function app(options: Scene = {}): Hono<ApiBindings> {
	const {
		actorPosition = 10,
		targetPosition = 5,
		botPosition = 20,
		guildOwnerId = "700000000000000001",
		targetMissing = false,
		timedOutUntil = null,
		manageable = true,
		actorHolds,
		botLacks = [],
	} = options;

	const member = (id: string, position: number, name: string): GuildMember =>
		({
			id,
			displayName: name,
			user: {
				id,
				username: name,
				displayName: name,
				bot: false,
				send: () => Promise.resolve(),
				displayAvatarURL: () => `https://cdn.example.test/${id}.png`,
			},
			kickable: true,
			bannable: true,
			moderatable: true,
			manageable,
			nickname: null,
			communicationDisabledUntilTimestamp: timedOutUntil,
			kick: kicked,
			timeout: timedOut,
			setNickname: renamed,
			joinedAt: new Date("2026-01-04T00:00:00.000Z"),
			roles: { highest: { position }, cache: new Collection() },
			// `requireGuild` reads this before any handler runs, so a member without it never reaches one.
			permissions: { has: () => true },
			displayAvatarURL: () => `https://cdn.example.test/${id}.png`,
		}) as unknown as GuildMember;

	const { UnknownBan } = RESTJSONErrorCodes;
	const notBanned = new DiscordAPIError({ code: UnknownBan, message: "" }, UnknownBan, 404, "GET", "", {});
	const guild = {
		id: GUILD,
		name: "Test Server",
		ownerId: guildOwnerId,
		bans: { remove: jest.fn(() => Promise.resolve({})), fetch: jest.fn(() => Promise.reject(notBanned)) },
	} as unknown as Guild;

	const me = member(BOT, botPosition, "Testify");
	(me as unknown as { permissions: unknown }).permissions = {
		has: (flags: bigint | bigint[]) => [flags].flat().every((flag) => !botLacks.includes(flag)),
	};
	const target = member(TARGET, targetPosition, "kate");
	const actor = member(ACTOR, actorPosition, "someone");
	if (actorHolds !== undefined) {
		(actor as unknown as { permissions: unknown }).permissions = {
			has: (flags: bigint | bigint[]) => [flags].flat().every((flag) => actorHolds.includes(flag)),
		};
	}

	(target as unknown as { roles: unknown }).roles = {
		highest: { position: targetPosition },
		cache: new Collection([[HELD, { id: HELD }]]),
		add: jest.fn((ids: string[], reason: string) => rolesAdded(ids, reason).then(() => target)),
		remove: jest.fn((ids: string[], reason: string) => rolesRemoved(ids, reason).then(() => target)),
	};
	const role = (id: string, name: string, position: number, managed = false) => [
		id,
		{ id, name, position, managed, hexColor: "#000000" },
	];
	(guild as { roles: unknown }).roles = {
		cache: new Collection([
			role(GUILD, "@everyone", 0),
			role(BELOW, "Regulars", 3),
			role(HELD, "Artists", 4),
			role(ABOVE, "Admins", 15),
			role("300000000000000006", "Bot role", 2, true),
		] as never),
	};

	const lookalikeBot = { ...member("100000000000000003", 1, "kat-bot"), user: { username: "kat-bot", bot: true } };
	searched.mockResolvedValue(
		new Collection<string, unknown>([
			[TARGET, target],
			["100000000000000003", lookalikeBot],
		]),
	);

	(guild as { members: unknown }).members = {
		me,
		cache: new Collection(),
		ban: banned,
		search: searched,
		fetch: jest.fn((query: string | { user: string }) => {
			const id = typeof query === "string" ? query : query.user;
			if (id === ACTOR) return Promise.resolve(actor);
			if (id === TARGET && !targetMissing) return Promise.resolve(target);
			return Promise.reject(unknownMember());
		}),
	};
	(target as { guild: unknown }).guild = guild;
	(actor as { guild: unknown }).guild = guild;

	const client = {
		user: { id: BOT },
		users: { fetch: jest.fn(() => Promise.resolve(target.user)) },
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: () => false,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: ACTOR, username: "someone" });
	instance.route("/guilds/:guildId/members", members);
	answerLikeTheApp(instance);

	return instance;
}

async function request(method: string, path = "", body?: unknown, scene: Scene = {}): Promise<Response> {
	return app(scene).request(`/guilds/${GUILD}/members/${TARGET}${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

function withWarnings(count = 1): void {
	warnings.mockResolvedValue({
		guildId: GUILD,
		userId: TARGET,
		userTag: "kate",
		warnings: Array.from({ length: count }, (_, index) => ({
			warnId: `warn${String(index)}`,
			executorId: ACTOR,
			executorTag: "someone",
			reason: `Reason ${String(index)}`,
			timestamp: new Date("2026-08-01T12:00:00.000Z"),
			edits: [],
		})),
		createdAt: new Date(),
		updatedAt: new Date(),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	account.mockResolvedValue(null);
	moneyRank.mockResolvedValue(null);
	level.mockResolvedValue(null);
	levelRank.mockResolvedValue(null);
	warnings.mockResolvedValue(null);
	softban.mockResolvedValue(null);
	walletChange.mockResolvedValue({ wallet: 0, bank: 0 } as never);
	bankDebit.mockResolvedValue({ wallet: 0, bank: 500 } as never);
	levelSet.mockResolvedValue({ level: 10, xp: 5_000 } as never);
	xpAdded.mockResolvedValue({ level: 3, xp: 400 } as never);
	rewarded.mockResolvedValue({ added: [], removed: [], skipped: [] });
	softbanLifted.mockResolvedValue(true);
});

describe("GET /members/:userId", () => {
	/** Newest first is what a moderator reads; the repository appends, so the order has to be reversed here. */
	it("lists warnings newest first", async () => {
		withWarnings(3);

		const body = (await (await request("GET")).json()) as MemberDetail;

		expect(body.warnings?.map((warning) => warning.id)).toEqual(["warn2", "warn1", "warn0"]);
	});

	/** `/warn list` asks Moderate Members and a softban is Ban Members' to lift, so neither reaches a manager without them. */
	it("leaves out warnings and a softban the reader could not see in Discord", async () => {
		withWarnings(2);
		softban.mockResolvedValue({
			reason: "Spam",
			moderatorId: ACTOR,
			expiresAt: new Date(Date.now() + 60_000),
		} as never);

		const scene = { actorHolds: [PermissionFlagsBits.ManageGuild] };
		const body = (await (await request("GET", "", undefined, scene)).json()) as MemberDetail;
		const moderator = { actorHolds: [PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ModerateMembers] };
		const partial = (await (await request("GET", "", undefined, moderator)).json()) as MemberDetail;

		expect(body).toMatchObject({ warnings: null, softban: null });
		expect(partial.warnings).toHaveLength(2);
		expect(partial.softban).toBeNull();
	});

	/** Warnings are the Warnings screen's, so a grantee given Members alone does not read them here either. */
	it("leaves a grantee's warnings out unless the Warnings screen is part of their access", async () => {
		withWarnings(2);
		const actorHolds = [PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.BanMembers];
		const given = (areas: string[]) =>
			jest.mocked(findAccess).mockResolvedValueOnce({ guildId: GUILD, userId: ACTOR, areas } as never);

		given(["members"]);
		const members = (await (await request("GET", "", undefined, { actorHolds })).json()) as MemberDetail;
		given(["members", "warnings"]);
		const both = (await (await request("GET", "", undefined, { actorHolds })).json()) as MemberDetail;

		expect(members.warnings).toBeNull();
		expect(both.warnings).toHaveLength(2);
	});

	/** A balance and a warning record outlive the membership, so leaving must not turn the page into a 404. */
	it("still answers for somebody who has left, and says they cannot be acted on", async () => {
		withWarnings(1);

		const body = (await (await request("GET", "", undefined, { targetMissing: true })).json()) as MemberDetail;

		expect(body).toMatchObject({ inGuild: false, displayName: "kate" });
		expect(body.warnings).toHaveLength(1);
		expect(body.moderationProblem).toMatch(/no longer in this server/i);
	});

	it("names somebody who has left by their account, which is the name banning them asks for", async () => {
		const body = await (await request("GET", "", undefined, { targetMissing: true })).json();

		expect(body).toMatchObject({ displayName: "kate", username: "kate" });
	});

	it("names the hierarchy as the reason a lower moderator cannot act", async () => {
		const body = (await (await request("GET", "", undefined, { actorPosition: 1 })).json()) as MemberDetail;

		expect(body.moderationProblem).not.toBeNull();
	});

	/** `/leaderboard` and `/:userId` sit on the same segment; a router that preferred the parameter would break it. */
	it("does not swallow the leaderboard route", async () => {
		const response = await app().request(`/guilds/${GUILD}/members/leaderboard`);

		expect(response.status).toBe(200);
		expect((await response.json()) as BoardPage).toMatchObject({ board: "economy" });
	});

	it("refuses a user ID that is not a snowflake", async () => {
		expect((await app().request(`/guilds/${GUILD}/members/nope`)).status).toBe(400);
	});
});

describe("POST /members/:userId/kick", () => {
	it("takes their Discord ID as the confirmation too", async () => {
		expect((await request("POST", "/kick", { reason: "Spamming", confirm: TARGET })).status).toBe(200);
		expect(kicked).toHaveBeenCalled();
	});

	/** The typed name is the confirmation, and the server is what compares it. */
	it("refuses without the username typed back", async () => {
		const response = await request("POST", "/kick", { reason: "Spamming", confirm: "kat" });

		expect(response.status).toBe(400);
		expect(kicked).not.toHaveBeenCalled();
	});

	it("refuses a moderator who sits below the target", async () => {
		const response = await request("POST", "/kick", { reason: "Spamming", confirm: "kate" }, { actorPosition: 1 });

		expect(response.status).toBe(403);
		expect(kicked).not.toHaveBeenCalled();
	});

	it("refuses an empty reason", async () => {
		expect((await request("POST", "/kick", { reason: " ", confirm: "kate" })).status).toBe(400);
	});
});

describe("POST /members/:userId/ban", () => {
	/** Somebody who left to dodge a ban can still be banned, which a kick cannot reach. */
	it("bans somebody who has already left", async () => {
		const response = await request("POST", "/ban", { reason: "Raiding", confirm: "kate" }, { targetMissing: true });

		expect(response.status).toBe(200);
		expect(banned).toHaveBeenCalled();
	});

	it("refuses a moderator who sits below a target still in the server", async () => {
		const response = await request("POST", "/ban", { reason: "Raiding", confirm: "kate" }, { actorPosition: 1 });

		expect(response.status).toBe(403);
		expect(banned).not.toHaveBeenCalled();
	});

	it("refuses without the username typed back", async () => {
		expect((await request("POST", "/ban", { reason: "Raiding", confirm: "" })).status).toBe(400);
		expect(banned).not.toHaveBeenCalled();
	});

	it("keeps message deletion within Discord's seven days", async () => {
		expect((await request("POST", "/ban", { reason: "Raiding", confirm: "kate", deleteDays: 8 })).status).toBe(400);
	});

	/** Somebody who left has no member to say the bot cannot ban, so Discord's refusal came back as a 500. */
	it("names the permission the bot is missing before banning somebody who left", async () => {
		const response = await request(
			"POST",
			"/ban",
			{ reason: "Raiding", confirm: "kate" },
			{ targetMissing: true, botLacks: [PermissionFlagsBits.BanMembers] },
		);

		expect([response.status, ((await response.json()) as { error: { code: string } }).error.code]).toEqual([
			403,
			"bot_missing_permission",
		]);
		expect(banned).not.toHaveBeenCalled();
	});
});

describe("GET /members/search", () => {
	/** A pasted ID names one person exactly, so it is fetched rather than searched as though it were a name. */
	it("finds somebody by a pasted ID or mention", async () => {
		for (const q of [TARGET, `<@${TARGET}>`]) {
			const response = await app().request(`/guilds/${GUILD}/members/search?q=${encodeURIComponent(q)}`);
			expect(((await response.json()) as { userId: string }[]).map((match) => match.userId)).toEqual([TARGET]);
		}
		expect(searched).not.toHaveBeenCalled();
	});

	it("refuses an empty search", async () => {
		expect((await app().request(`/guilds/${GUILD}/members/search?q=`)).status).toBe(400);
	});
});

describe("PATCH /members/:userId/money", () => {
	it("takes from the bank when that purse is named", async () => {
		account.mockResolvedValue({ wallet: 0, bank: 900 } as never);

		await request("PATCH", "/money", { purse: "bank", delta: -400 });

		expect(bankDebit).toHaveBeenCalledWith(GUILD, TARGET, 400);
	});

	/** Nothing else in the economy can produce a negative balance, so the API must not either. */
	it("refuses taking more than they hold", async () => {
		account.mockResolvedValue({ wallet: 100, bank: 0 } as never);

		const response = await request("PATCH", "/money", { purse: "wallet", delta: -500 });

		expect(response.status).toBe(400);
		expect(walletChange).not.toHaveBeenCalled();
	});

	it("refuses a change of nothing", async () => {
		expect((await request("PATCH", "/money", { purse: "wallet", delta: 0 })).status).toBe(400);
	});

	it("refuses a purse it does not have", async () => {
		expect((await request("PATCH", "/money", { purse: "pocket", delta: 10 })).status).toBe(400);
	});

	it("refuses a moderator who sits below the target", async () => {
		const response = await request("PATCH", "/money", { purse: "wallet", delta: 10 }, { actorPosition: 1 });

		expect(response.status).toBe(403);
		expect(walletChange).not.toHaveBeenCalled();
	});
});

describe("PATCH /members/:userId/level", () => {
	/** A level hands out its role rewards, which in Discord is `/give`, and that asks Administrator. */
	it("refuses a manager who is not an administrator", async () => {
		const response = await request("PATCH", "/level", { level: 10 }, { actorHolds: [PermissionFlagsBits.ManageGuild] });

		expect(response.status).toBe(403);
		expect(levelSet).not.toHaveBeenCalled();
	});

	it("moves XP when that is what was sent", async () => {
		await request("PATCH", "/level", { xp: 400 });

		expect(xpAdded).toHaveBeenCalledWith(GUILD, TARGET, 400);
		expect(levelSet).not.toHaveBeenCalled();
	});

	it("hands out the role rewards the new level earns", async () => {
		await request("PATCH", "/level", { level: 10 });

		expect(rewarded).toHaveBeenCalledWith(
			expect.objectContaining({ id: TARGET }),
			expect.anything(),
			10,
			expect.anything(),
		);
	});

	it("refuses a body carrying neither", async () => {
		expect((await request("PATCH", "/level", {})).status).toBe(400);
	});

	it("refuses a body carrying both", async () => {
		expect((await request("PATCH", "/level", { level: 5, xp: 100 })).status).toBe(400);
		expect(levelSet).not.toHaveBeenCalled();
	});

	it("refuses a level past the cap", async () => {
		expect((await request("PATCH", "/level", { level: 5_000 })).status).toBe(400);
	});

	it("refuses a moderator who sits below the target", async () => {
		expect((await request("PATCH", "/level", { level: 5 }, { actorPosition: 1 })).status).toBe(403);
		expect(levelSet).not.toHaveBeenCalled();
	});
});

describe("DELETE /members/:userId/softban", () => {
	function softbanned(): void {
		softban.mockResolvedValue({
			guildId: GUILD,
			userId: TARGET,
			moderatorId: ACTOR,
			reason: "Spam",
			expiresAt: new Date("2099-01-01T00:00:00.000Z"),
			isActive: true,
		} as never);
	}

	it("lifts the Discord ban and closes the record", async () => {
		softbanned();

		const response = await request("DELETE", "/softban");

		expect(response.status).toBe(200);
		expect(softbanLifted).toHaveBeenCalledWith(GUILD, TARGET);
		expect(audited).toHaveBeenCalledWith(expect.objectContaining({ action: "member.softban.revoke" }));
	});

	/** A softbanned user is not a member, so the hierarchy check would refuse every lift. */
	it("works for somebody who is not in the server, which every softbanned user is", async () => {
		softbanned();

		expect((await request("DELETE", "/softban", undefined, { targetMissing: true })).status).toBe(200);
		expect(softbanLifted).toHaveBeenCalled();
	});
});

describe("timing a member out", () => {
	/** A timeout is a sanction like a kick, so a stray click must not be enough to send one. */
	it("asks for their username, then times them out as a case under the manager's name", async () => {
		const refused = await request("POST", "/timeout", { minutes: 60, reason: "Spam", confirm: "someone else" });
		expect(refused.status).toBe(400);
		expect(timedOut).not.toHaveBeenCalled();

		const response = await request("POST", "/timeout", { minutes: 60, reason: "Spam", confirm: "kate" });

		expect(response.status).toBe(200);
		expect(timedOut).toHaveBeenCalledWith(3_600_000, "someone: Spam");
		expect(audited).toHaveBeenCalledWith(expect.objectContaining({ action: "member.timeout" }));
	});

	it("takes only the lengths the form offers, up to Discord's 28 days", async () => {
		expect((await request("POST", "/timeout", { minutes: 7, reason: "Spam", confirm: "kate" })).status).toBe(400);
		expect((await request("POST", "/timeout", { minutes: 40_320, reason: "Spam", confirm: "kate" })).status).toBe(200);
	});

	it("refuses somebody who outranks the manager", async () => {
		const response = await request(
			"POST",
			"/timeout",
			{ minutes: 60, reason: "Spam", confirm: "kate" },
			{ targetPosition: 15 },
		);

		expect(response.status).toBe(403);
		expect(timedOut).not.toHaveBeenCalled();
	});

	it("lifts a timeout that is running, and says so when none is", async () => {
		expect((await request("DELETE", "/timeout", undefined, { timedOutUntil: Date.now() + 60_000 })).status).toBe(200);
		expect(timedOut).toHaveBeenCalledWith(null, "someone: Lifted from the dashboard");

		timedOut.mockClear();
		expect((await request("DELETE", "/timeout")).status).toBe(400);
		expect(timedOut).not.toHaveBeenCalled();
	});
});

describe("renaming a member", () => {
	it("refuses a name past Discord's 32 characters, and a member the bot cannot rename", async () => {
		expect((await request("PATCH", "/nickname", { nickname: "x".repeat(33) })).status).toBe(400);
		expect((await request("PATCH", "/nickname", { nickname: "Kate" }, { manageable: false })).status).toBe(403);
		expect(renamed).not.toHaveBeenCalled();
	});

	/** Sitting above somebody is not Manage Nicknames, and Discord's refusal of the rename came back as a 500. */
	it("names the permission the bot is missing before it tries", async () => {
		const response = await request(
			"PATCH",
			"/nickname",
			{ nickname: "Kate" },
			{ botLacks: [PermissionFlagsBits.ManageNicknames] },
		);

		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({
			error: { code: "bot_missing_permission", message: expect.stringMatching(/manage nicknames/i) },
		});
		expect(renamed).not.toHaveBeenCalled();
	});
});

describe("a member's roles", () => {
	/** The manager sits at position 10: Admins at 15 is theirs to see in Discord, not to hand out from here. */
	it("offers only the roles the manager could hand out, with the ones held ticked", async () => {
		const body = (await (await request("GET", "/roles")).json()) as {
			roles: { id: string; held: boolean }[];
		};

		expect(body.roles).toEqual([
			expect.objectContaining({ id: HELD, held: true }),
			expect.objectContaining({ id: BELOW, held: false }),
		]);
	});

	it("refuses a role above the manager's own, before anything changes", async () => {
		const response = await request("PUT", "/roles", { roleIds: [HELD, ABOVE] });

		expect(response.status).toBe(400);
		expect(JSON.stringify(await response.json())).toContain("at or above your own highest role");
		expect(rolesAdded).not.toHaveBeenCalled();
		expect(rolesRemoved).not.toHaveBeenCalled();
	});
});
