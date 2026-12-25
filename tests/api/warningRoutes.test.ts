import { Collection, type Guild, type GuildMember, HTTPError, PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { warnings } from "@api/routes/warnings";
import { type TestifyClient } from "@core/client";
import {
	clearWarnings,
	editWarning,
	getWarnings,
	getWarnLadder,
	listGuildWarnings,
	recordWarning,
	removeWarning,
	saveWarnLadder,
} from "@database/repositories/moderationRepository";
import { type GuildWarningsPage, type WarningAdded } from "@testify/shared";
import { answerLikeTheApp, withSession, unknownMember } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/moderationRepository", () => ({
	clearWarnings: jest.fn(() => Promise.resolve(true)),
	editWarning: jest.fn(() => Promise.resolve(true)),
	getWarnings: jest.fn(() => Promise.resolve(null)),
	getWarnLadder: jest.fn(() => Promise.resolve(null)),
	listGuildWarnings: jest.fn(() => Promise.resolve([])),
	recordWarning: jest.fn(),
	removeWarning: jest.fn(() => Promise.resolve(true)),
	saveWarnLadder: jest.fn((_guildId: string, steps: unknown) => Promise.resolve({ steps })),
	setWarningStep: jest.fn(() => Promise.resolve()),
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

const warned = jest.mocked(recordWarning);
const countIs = (count: number) => warned.mockResolvedValue({ entry: entry("abcd1234"), count });
const edited = jest.mocked(editWarning);
const stored = jest.mocked(getWarnings);
const ladder = jest.mocked(getWarnLadder);
const listed = jest.mocked(listGuildWarnings);
const removed = jest.mocked(removeWarning);
const cleared = jest.mocked(clearWarnings);
const savedLadder = jest.mocked(saveWarnLadder);

interface Scene {
	actorPosition?: number;
	/** Permissions the moderator does not hold; they hold every other. */
	actorLacks?: bigint[];
	targetMissing?: boolean;
	targetIsBot?: boolean;
	/** Discord answers about the member with a fault of its own. */
	outage?: boolean;
}

const timeout = jest.fn((_ms: number, _reason: string) => Promise.resolve());

function app(options: Scene = {}): Hono<ApiBindings> {
	const { actorPosition = 10, targetMissing = false, targetIsBot = false, actorLacks = [], outage = false } = options;

	const member = (id: string, position: number, name: string, bot = false): GuildMember =>
		({
			id,
			displayName: name,
			user: { id, username: name, bot, send: () => Promise.resolve() },
			roles: { highest: { position }, cache: new Collection() },
			permissions: {
				has: (flags: bigint | bigint[]) => id !== ACTOR || [flags].flat().every((flag) => !actorLacks.includes(flag)),
			},
			moderatable: true,
			kickable: true,
			bannable: true,
			timeout,
		}) as unknown as GuildMember;

	const guild = { id: GUILD, name: "Test Server", ownerId: "700000000000000001" } as unknown as Guild;
	const target = member(TARGET, 5, "kate", targetIsBot);
	const actor = member(ACTOR, actorPosition, "someone");

	(guild as { members: unknown }).members = {
		me: member(BOT, 20, "Testify"),
		fetch: jest.fn((id: string) => {
			if (id === ACTOR) return Promise.resolve(actor);
			if (outage) return Promise.reject(new HTTPError(500, "Internal Server Error", "GET", "u", {}));
			if (id === TARGET && !targetMissing) return Promise.resolve(target);
			return Promise.reject(unknownMember());
		}),
	};
	(target as { guild: unknown }).guild = guild;
	(actor as { guild: unknown }).guild = guild;

	const client = {
		user: { id: BOT },
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: () => false,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: ACTOR, username: "someone" });
	instance.route("/guilds/:guildId/warnings", warnings);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, path = "", body?: unknown, scene: Scene = {}): Promise<Response> {
	return app(scene).request(`/guilds/${GUILD}/warnings${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

const entry = (warnId: string, reason = "Spamming") => ({
	warnId,
	executorId: ACTOR,
	executorTag: "someone",
	reason,
	timestamp: new Date("2026-09-01T12:00:00.000Z"),
	edits: [],
});

beforeEach(() => {
	jest.clearAllMocks();
	countIs(1);
	ladder.mockResolvedValue(null);
	stored.mockResolvedValue(null);
	removed.mockResolvedValue(true);
	cleared.mockResolvedValue(true);
	edited.mockResolvedValue(true);
});

describe("GET /warnings", () => {
	describe("searching", () => {
		beforeEach(() => {
			listed.mockResolvedValue([
				{ userId: TARGET, userTag: "kkermits.alt", warnings: [entry("aaaa1111")] },
				{ userId: "100000000000000005", userTag: "marcus", warnings: [entry("bbbb2222"), entry("cccc3333")] },
			] as never);
		});

		it("finds a member's warnings by a pasted ID or mention", async () => {
			for (const q of ["100000000000000005", "<@100000000000000005>"]) {
				const body = (await (await send("GET", `?q=${encodeURIComponent(q)}`)).json()) as GuildWarningsPage;
				expect(body.items.map((warning) => warning.id).sort()).toEqual(["bbbb2222", "cccc3333"]);
			}
		});

		/** An ID matches exactly, or searching one person's ID would list everybody whose ID shares its digits. */
		it("does not treat an ID as part of a name", async () => {
			const body = (await (await send("GET", "?q=100000000000000009")).json()) as GuildWarningsPage;

			expect(body.total).toBe(0);
		});

		it("refuses a page size past the cap", async () => {
			expect((await send("GET", "?perPage=500")).status).toBe(400);
		});
	});

	it("refuses a page that is not a number", async () => {
		expect((await send("GET", "?page=first")).status).toBe(400);
	});
});

describe("POST /warnings", () => {
	/** The web goes through the same step as `/warn`, so a second warning mutes whichever surface gave it. */
	it("carries out the step the warning lands on and says so", async () => {
		ladder.mockResolvedValue({ steps: [{ action: "warn" }, { action: "timeout", minutes: 10 }] } as never);
		countIs(2);

		const body = (await (await send("POST", "", { userId: TARGET, reason: "Again" })).json()) as WarningAdded;

		expect(timeout).toHaveBeenCalledWith(600_000, expect.any(String));
		expect(body.outcome).toEqual({ count: 2, step: { action: "timeout", minutes: 10 }, problem: null });
	});

	/** Hiding a button is not access control; the refusal has to run before the write. */
	it("refuses a moderator who sits below the target", async () => {
		const response = await send("POST", "", { userId: TARGET, reason: "Spamming" }, { actorPosition: 1 });

		expect(response.status).toBe(403);
		expect(warned).not.toHaveBeenCalled();
	});

	it("refuses somebody who is not in the server", async () => {
		const response = await send("POST", "", { userId: TARGET, reason: "Spamming" }, { targetMissing: true });

		expect(response.status).toBe(404);
		expect(warned).not.toHaveBeenCalled();
	});

	it("refuses a bot, as /warn does", async () => {
		expect((await send("POST", "", { userId: TARGET, reason: "x" }, { targetIsBot: true })).status).toBe(403);
	});

	it("refuses an empty reason and one past the cap", async () => {
		expect((await send("POST", "", { userId: TARGET, reason: "   " })).status).toBe(400);
		expect((await send("POST", "", { userId: TARGET, reason: "x".repeat(501) })).status).toBe(400);
		expect(warned).not.toHaveBeenCalled();
	});
});

describe("PATCH /warnings/:userId/:warnId", () => {
	it("rewrites the reason and answers with the warning as it now reads", async () => {
		stored.mockResolvedValue({
			userId: TARGET,
			userTag: "kate",
			warnings: [{ ...entry("abcd1234", "Rude"), edits: [{}] }],
		} as never);

		const body = await (await send("PATCH", `/${TARGET}/abcd1234`, { reason: "Rude" })).json();

		expect(edited).toHaveBeenCalledWith(GUILD, TARGET, "abcd1234", "Rude", { id: ACTOR, tag: "someone" });
		expect(body).toMatchObject({ id: "abcd1234", reason: "Rude", edited: true });
	});

	it("refuses a moderator who sits below a member still in the server", async () => {
		expect((await send("PATCH", `/${TARGET}/abcd1234`, { reason: "Rude" }, { actorPosition: 1 })).status).toBe(403);
		expect(edited).not.toHaveBeenCalled();
	});

	/** Discord failing was read as the member having left, who has no roles to compare, so anybody could edit it. */
	it("refuses rather than skipping the rank check while Discord does not answer", async () => {
		const scene = { actorPosition: 1, outage: true };

		expect((await send("PATCH", `/${TARGET}/abcd1234`, { reason: "Rude" }, scene)).status).toBe(502);
		expect((await send("DELETE", `/${TARGET}/abcd1234`, undefined, scene)).status).toBe(502);
		expect(edited).not.toHaveBeenCalled();
		expect(removed).not.toHaveBeenCalled();
	});
});

describe("DELETE /warnings/:userId/:warnId", () => {
	/** Somebody who has left has no roles to compare, and their record must still be tidied up. */
	it("removes a warning from somebody who has left", async () => {
		expect((await send("DELETE", `/${TARGET}/a1b2c3d4`, undefined, { targetMissing: true })).status).toBe(204);
	});

	/** An unvalidated id would reach a Mongo filter untouched. */
	it("refuses a warning ID that is not one", async () => {
		expect((await send("DELETE", `/${TARGET}/..%2Fetc`)).status).toBe(400);
		expect(removed).not.toHaveBeenCalled();
	});
});

describe("DELETE /warnings/:userId", () => {
	it("refuses a moderator who sits below the target", async () => {
		expect((await send("DELETE", `/${TARGET}`, undefined, { actorPosition: 1 })).status).toBe(403);
		expect(cleared).not.toHaveBeenCalled();
	});
});

describe("the punishments", () => {
	it("reads an empty list for a server that never set one, counting every warning", async () => {
		expect(await (await send("GET", "/punishments")).json()).toEqual({ steps: [], expireAfterDays: null });
	});

	/** A client that only edits the steps must not clear the window somebody chose in Discord. */
	it("keeps the stored window when a write leaves it out", async () => {
		expect((await send("PUT", "/punishments", { steps: [] })).status).toBe(200);
		expect(savedLadder).toHaveBeenCalledWith(GUILD, [], expect.any(String), undefined);
	});

	it("refuses a timeout length nobody offered", async () => {
		expect((await send("PUT", "/punishments", { steps: [{ action: "timeout", minutes: 7 }] })).status).toBe(400);
		expect(savedLadder).not.toHaveBeenCalled();
	});

	/** A step can ban, so Manage Server alone could have set up a ban for every moderator's next warning. */
	it("asks Moderate Members to change them, as /warn punishments does, and still shows them without it", async () => {
		const scene = { actorLacks: [PermissionFlagsBits.ModerateMembers] };
		const refused = await send("PUT", "/punishments", { steps: [{ action: "ban" }] }, scene);

		expect([refused.status, ((await refused.json()) as { error: { code: string } }).error.code]).toEqual([
			403,
			"missing_permission",
		]);
		expect(savedLadder).not.toHaveBeenCalled();
		expect((await send("GET", "/punishments", undefined, scene)).status).toBe(200);
	});
});
