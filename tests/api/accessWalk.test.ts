import { Collection, PermissionFlagsBits } from "discord.js";
import mongoose from "mongoose";
import { createApi } from "@api/server";
import { type TestifyClient } from "@core/client";
import { findSession } from "@database/repositories/dashboardSessionRepository";
import { type Answer, API_ENV, ask, askRaw, sessionOf, unknownMember } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

/** Every route in the real app, asked by somebody it should refuse; a route added without its gate fails here. */

jest.mock("@database/connection", () => ({ databaseConnected: jest.fn(() => true), databaseLost: () => false }));
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn((id: string) =>
		Promise.resolve(id === "100000000000000006" ? { userId: id, reason: "spam", createdAt: new Date() } : null),
	),
}));
jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn((guildId: string, userId: string) =>
		Promise.resolve(
			["100000000000000007", "100000000000000008"].includes(userId)
				? { guildId, userId, areas: ["warnings", "bans"] }
				: null,
		),
	),
	markAccessSeen: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/dashboardSessionRepository", () => ({
	...jest.requireActual<object>("@database/repositories/dashboardSessionRepository"),
	findSession: jest.fn(),
	touchSession: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const MANAGER = "100000000000000002";
const MEMBER = "100000000000000003";
const OUTSIDER = "100000000000000004";
const MANAGES_ONLY = "100000000000000005";
const BLOCKED = "100000000000000006";
const GRANTEE = "100000000000000007";
const BANS_ONLY = "100000000000000008";

/** Reachable without signing in, on purpose: each one is named so a new public route is a decision, not an accident. */
const PUBLIC = new Set([
	"GET /api/health",
	"GET /api/bot",
	"GET /api/auth/setup",
	"GET /api/auth/login",
	"GET /api/auth/callback",
	"GET /api/support",
	"GET /api/support/articles/:articleId",
	"GET /api/site",
	"GET /api/status",
	"GET /api/site/repository",
	"GET /api/site/traffic",
	"GET /api/site/tree",
	"GET /api/site/file",
]);
const OWNER_ONLY = ["/api/owner/", "/api/analytics/", "/api/control/"];
const GUILD_SCOPED = "/api/guilds/:guildId/";

/** What somebody given only Warnings and Bans may reach, so widening what a screen opens is decided here. */
const GRANTED = new Set([
	"GET /overview",
	"GET /channels",
	"GET /roles",
	"POST /test-post",
	"GET /members/search",
	"GET /warnings",
	"POST /warnings",
	"GET /warnings/punishments",
	"PUT /warnings/punishments",
	"PATCH /warnings/:userId/:warnId",
	"DELETE /warnings/:userId/:warnId",
	"DELETE /warnings/:userId",
	"GET /bans",
	"POST /bans/:userId/unban",
]);

/** Each asks what its Discord command asks on top of Manage Server, so gaining or losing a gate is decided here. */
const ASKS_MORE = new Set([
	"GET /appeals",
	"POST /appeals/:appealId/decision",
	"GET /bans",
	"POST /bans/:userId/unban",
	"GET /cases",
	"GET /channel-tools",
	"PATCH /channel-tools/:channelId",
	"PUT /levelling/rewards",
	"POST /members/bulk/roles",
	"POST /members/bulk/timeout",
	"POST /members/bulk/kick",
	"POST /members/bulk/ban",
	"PATCH /members/:userId/level",
	"PATCH /members/:userId/money",
	"POST /members/:userId/kick",
	"POST /members/:userId/ban",
	"DELETE /members/:userId/softban",
	"POST /members/:userId/timeout",
	"DELETE /members/:userId/timeout",
	"PATCH /members/:userId/nickname",
	"GET /members/:userId/roles",
	"PUT /members/:userId/roles",
	"POST /modmail/conversations/:conversationId/close",
	"PATCH /raid-protection",
	"PATCH /honeypot",
	"POST /honeypot/warning",
	"POST /role-menus",
	"PUT /role-menus/:menuId",
	"POST /role-menus/:menuId/publish",
	"DELETE /role-menus/:menuId",
	"PUT /shop-roles/:roleId",
	"DELETE /shop-roles/:roleId",
	"DELETE /tickets/transcripts/:transcriptId",
	"PATCH /settings/nickname",
	"PUT /settings/auto-roles",
	"POST /temp-voice/lobby",
	"GET /warnings",
	"POST /warnings",
	"PUT /warnings/punishments",
	"PATCH /warnings/:userId/:warnId",
	"DELETE /warnings/:userId/:warnId",
	"DELETE /warnings/:userId",
	"GET /access",
	"POST /access",
	"GET /access/:userId",
	"PUT /access/:userId",
	"DELETE /access/:userId",
]);

function clientFor(): TestifyClient {
	const holding = (allowed: (flag: bigint) => boolean) => ({
		permissions: { has: (flags: bigint | bigint[]) => [flags].flat().every(allowed) },
	});
	const { Administrator, BanMembers, ManageChannels, ManageGuild } = PermissionFlagsBits;
	const members = new Map([
		[MANAGER, holding(() => true)],
		[MEMBER, holding((flag) => flag === ManageChannels)],
		[MANAGES_ONLY, holding((flag) => flag === ManageGuild)],
		[GRANTEE, holding((flag) => flag !== ManageGuild && flag !== Administrator)],
		[BANS_ONLY, holding((flag) => flag === BanMembers)],
	]);
	const guild = {
		id: GUILD,
		name: "Test Server",
		members: {
			fetch: (id: string) => {
				const member = members.get(id);
				return member === undefined ? Promise.reject(unknownMember()) : Promise.resolve(member);
			},
		},
	};

	return createMockClient({
		guilds: { cache: new Collection([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
	} as unknown as Partial<TestifyClient>);
}

interface Route {
	method: string;
	pattern: string;
	path: string;
}

function routesOf(app: ReturnType<typeof createApi>): Route[] {
	const seen = new Set<string>();
	return app.routes
		.filter((route) => route.method !== "ALL" && !route.path.includes("*") && route.path.startsWith("/api/"))
		.map((route) => ({
			method: route.method,
			pattern: route.path,
			path: route.path
				.replace(/:guildId|:userId/g, (name) => (name === ":guildId" ? GUILD : OUTSIDER))
				.replace(/:\w+/g, "ping"),
		}))
		.filter((route) => {
			const key = `${route.method} ${route.pattern}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
}

beforeAll(() => {
	// The one request that passes the gate meets no database, and should fail at once rather than wait ten seconds.
	mongoose.set("bufferCommands", false);
});

beforeEach(() => {
	jest
		.mocked(findSession)
		.mockImplementation((id: string) =>
			Promise.resolve(
				[OWNER, MANAGER, MEMBER, OUTSIDER, MANAGES_ONLY, BLOCKED, GRANTEE, BANS_ONLY].includes(id)
					? sessionOf(id)
					: null,
			),
		);
});

const all = routesOf(createApi(clientFor(), API_ENV));
const gated = all.filter((route) => !PUBLIC.has(`${route.method} ${route.pattern}`));
const guildScoped = all.filter((route) => route.pattern.startsWith(GUILD_SCOPED));
const ownerOnly = all.filter((route) => OWNER_ONLY.some((prefix) => route.pattern.startsWith(prefix)));

/** Asks every route as one caller, on one app, and names each route whose answer was not the refusal expected. */
async function letThrough(routes: Route[], who: string | null, refusal: Partial<Answer>): Promise<string[]> {
	const app = createApi(clientFor(), API_ENV);
	const answers = await Promise.all(
		routes.map(async (route) => ({ route, answer: await ask(app, who, route.method, route.path) })),
	);

	return answers
		.filter(({ answer }) => Object.entries(refusal).some(([key, value]) => answer[key as keyof Answer] !== value))
		.map(
			({ route, answer }) => `${route.method} ${route.pattern} answered ${String(answer.status)} ${answer.code ?? ""}`,
		);
}

describe("walking every route in the dashboard's API", () => {
	it("finds them all, so nothing below passes by testing nothing", () => {
		expect(all.length).toBeGreaterThan(80);
		expect(guildScoped.length).toBeGreaterThan(40);
		expect(ownerOnly.length).toBeGreaterThan(15);
		// Every public route still exists; a renamed one would otherwise leave a stale exemption behind.
		for (const exempt of PUBLIC) expect(all.map((route) => `${route.method} ${route.pattern}`)).toContain(exempt);
	});

	/** The website runs on every install by default, and with the dashboard off nothing of the dashboard may answer. */
	it("mounts nothing but public routes while the dashboard is off", () => {
		const off = routesOf(createApi(clientFor(), { ...API_ENV, DASHBOARD_ENABLED: false }));
		const names = off.map((route) => `${route.method} ${route.pattern}`);

		expect(names.filter((name) => !PUBLIC.has(name) || name.includes("/api/auth/"))).toEqual([]);
		expect(names.length).toBeGreaterThan(5);
	});

	it("refuses somebody signed out on every route that is not public", async () => {
		expect(await letThrough(gated, null, { status: 401 })).toEqual([]);
	});

	it("refuses a member without Manage Server or access from its admins on every server route", async () => {
		expect(await letThrough(guildScoped, MEMBER, { status: 403, code: "missing_manage_guild" })).toEqual([]);
	});

	it("refuses somebody who is not in the server on every server route", async () => {
		expect(await letThrough(guildScoped, OUTSIDER, { status: 403, code: "not_a_member" })).toEqual([]);
	});

	it("refuses a server manager on every one of the owner's routes", async () => {
		expect(await letThrough(ownerOnly, MANAGER, { status: 404, code: "not_found" })).toEqual([]);
	});

	/** Somebody given two screens reaches those screens' routes and what every screen reads, and no setting. */
	it("refuses somebody given access everywhere but the screens they were given", async () => {
		const app = createApi(clientFor(), API_ENV);
		const answers = await Promise.all(
			guildScoped.map(async (route) => ({ route, answer: await ask(app, GRANTEE, route.method, route.path) })),
		);
		const reached = answers
			.filter(({ answer }) => !(answer.status === 403 && answer.code === "not_granted"))
			.map(({ route }) => `${route.method} ${route.pattern.slice(GUILD_SCOPED.length - 1)}`);

		expect(reached.sort()).toEqual([...GRANTED].sort());
	});

	/** A grant stands in for Manage Server; Ban Members and the rest are still Discord's to give. */
	it("still asks each granted route's own permission", async () => {
		const app = createApi(clientFor(), API_ENV);
		const warnings = await ask(app, BANS_ONLY, "GET", `/api/guilds/${GUILD}/warnings`);
		const bans = await ask(app, BANS_ONLY, "GET", `/api/guilds/${GUILD}/bans`);

		expect([warnings.status, warnings.code]).toEqual([403, "missing_permission"]);
		expect([401, 403]).not.toContain(bans.status);
	});

	/** A Manage Server manager once kicked, banned, warned and read every warning from the web, as Discord would not. */
	it("refuses a manager with only Manage Server wherever the matching command asks for more, and nowhere else", async () => {
		const app = createApi(clientFor(), API_ENV);
		const answers = await Promise.all(
			guildScoped.map(async (route) => ({ route, answer: await ask(app, MANAGES_ONLY, route.method, route.path) })),
		);
		const refused = answers
			.filter(({ answer }) => answer.status === 403 && answer.code === "missing_permission")
			.map(({ route }) => `${route.method} ${route.pattern.slice(GUILD_SCOPED.length - 1)}`);

		expect(refused.sort()).toEqual([...ASKS_MORE].sort());
	});

	/** As `/delete-my-data` still runs in Discord: a blocked account may see why, sign out and delete its data. */
	it("refuses a blacklisted account on every route but seeing why, signing out and deleting its data", async () => {
		const kept = new Set([
			"GET /api/auth/me",
			"POST /api/auth/logout",
			"POST /api/auth/logout-all",
			"POST /api/auth/erase",
		]);
		const closed = gated.filter((route) => !kept.has(`${route.method} ${route.pattern}`));
		expect(await letThrough(closed, BLOCKED, { status: 403, code: "blacklisted" })).toEqual([]);

		const app = createApi(clientFor(), API_ENV);
		const open = all.filter(
			(route) => kept.has(`${route.method} ${route.pattern}`) || PUBLIC.has(`${route.method} ${route.pattern}`),
		);
		const answers = await Promise.all(open.map(async (route) => ask(app, BLOCKED, route.method, route.path)));
		expect(open.filter((_, index) => answers[index]?.code === "blacklisted").map((route) => route.pattern)).toEqual([]);
		expect(open.length).toBe(PUBLIC.size + kept.size);
	});

	it("lets a manager past the gate, so the refusals above are the gate's and not a broken harness", async () => {
		const app = createApi(clientFor(), API_ENV);
		const { status } = await ask(app, MANAGER, "GET", `/api/guilds/${GUILD}/overview`);

		expect([401, 403]).not.toContain(status);
	});
});

describe("a hostile body on every write to a server", () => {
	const writes = guildScoped.filter((route) => route.method !== "GET");
	// Written out as text, since building it with `JSON.stringify` would overflow this test's own stack first.
	const deep = `${'{"a":'.repeat(10_000)}1${"}".repeat(10_000)}`;
	const polluting = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}';

	it("is refused rather than crashing anything, however deep it is nested", async () => {
		const app = createApi(clientFor(), API_ENV);
		const answers = await Promise.all(
			writes.map(async (route) => ({ route, answer: await askRaw(app, MANAGER, route.method, route.path, deep) })),
		);

		expect(answers.filter(({ answer }) => answer.status !== 400).map(({ route }) => route.pattern)).toEqual([]);
	});

	it("never reaches Object.prototype", async () => {
		const app = createApi(clientFor(), API_ENV);
		await Promise.all(writes.map((route) => askRaw(app, MANAGER, route.method, route.path, polluting)));

		expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
		expect(writes.length).toBeGreaterThan(60);
	});
});
