import { Collection, PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { guildTuning } from "@api/routes/guildTuning";
import { createApi } from "@api/server";
import { type TestifyClient } from "@core/client";
import { findSession } from "@database/repositories/dashboardSessionRepository";
import { saveTuning } from "@database/repositories/tuningRepository";
import { DEFAULT_TUNING } from "@testify/shared";
import { answerLikeTheApp, API_ENV, ask, sessionOf, withSession } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => {
	const { DEFAULT_TUNING: defaults } = jest.requireActual<{ DEFAULT_TUNING: object }>("@testify/shared");
	return {
		getTuning: jest.fn(() => Promise.resolve(defaults)),
		saveTuning: jest.fn((_guildId: string, changes: object) => Promise.resolve({ ...defaults, ...changes })),
	};
});
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/connection", () => ({ databaseConnected: jest.fn(() => true), databaseLost: () => false }));
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardSessionRepository", () => ({
	...jest.requireActual<object>("@database/repositories/dashboardSessionRepository"),
	findSession: jest.fn(),
	touchSession: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const LEVELLER = "100000000000000002";
const BANKER = "100000000000000003";
const MANAGER = "100000000000000004";

/** What each person was given on Dashboard access; the manager holds Manage Server and needs nothing. */
const mockGiven: Record<string, string[]> = { [LEVELLER]: ["levelling"], [BANKER]: ["economy"] };

jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn((guildId: string, userId: string) =>
		Promise.resolve(userId in mockGiven ? { guildId, userId, areas: mockGiven[userId] } : null),
	),
	markAccessSeen: jest.fn(() => Promise.resolve()),
}));

function patch(body: unknown): Promise<Response> {
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, { id: GUILD, name: "Test Server" }]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;
	const app = new Hono<ApiBindings>();
	withSession(app, client, { userId: OWNER, username: "kate" });
	app.route("/guilds/:guildId/tuning", guildTuning);
	answerLikeTheApp(app);

	return Promise.resolve(
		app.request(`/guilds/${GUILD}/tuning`, {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

function appClient(): TestifyClient {
	const member = (id: string, flags: bigint[]) => ({
		id,
		permissions: { has: (wanted: bigint | bigint[]) => [wanted].flat().every((flag) => flags.includes(flag)) },
	});
	const people: Record<string, unknown> = {
		[LEVELLER]: member(LEVELLER, []),
		[BANKER]: member(BANKER, []),
		[MANAGER]: member(MANAGER, [PermissionFlagsBits.ManageGuild]),
	};
	const guild = {
		id: GUILD,
		name: "Test Server",
		channels: { cache: new Collection() },
		roles: { cache: new Collection() },
		members: {
			fetch: (id: string) => (id in people ? Promise.resolve(people[id]) : Promise.reject(new Error("Unknown Member"))),
		},
	};
	return createMockClient({
		guilds: { cache: new Collection([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
	} as unknown as Partial<TestifyClient>);
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findSession).mockImplementation((id: string) => Promise.resolve(sessionOf(id)));
});

describe("the tuning routes", () => {
	/** Only the rates the panel offers can be stored, so a hand-written request cannot hand out 1,000% pay. */
	it("refuses a rate no list offers, and a starting wallet past the cap", async () => {
		expect((await patch({ payRate: 1_000 })).status).toBe(400);
		expect((await patch({ startingWallet: 1_000_000 })).status).toBe(400);
		expect((await patch({})).status).toBe(400);
		expect(saveTuning).not.toHaveBeenCalled();
	});

	it("saves a rate the list offers and answers with the whole record", async () => {
		const response = await patch({ xpRate: 200 });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ...DEFAULT_TUNING, xpRate: 200 });
	});
});

/** The Levelling and Economy screens both write this record, and a grant of one opened the other's half too. */
describe("the tuning record, written by somebody given one of its two screens", () => {
	const tuning = (who: string, body: unknown) =>
		ask(createApi(appClient(), API_ENV), who, "PATCH", `/api/guilds/${GUILD}/tuning`, body);

	it("refuses the other screen's fields, alone or beside its own, and changes nothing", async () => {
		const answers = await Promise.all([
			tuning(LEVELLER, { payRate: 300 }),
			tuning(LEVELLER, { xpRate: 200, startingWallet: 100_000 }),
			tuning(LEVELLER, { robbing: false }),
			tuning(BANKER, { xpRate: 300 }),
			tuning(BANKER, { payRate: 200, xpCooldownSeconds: 15 }),
		]);

		expect(answers.map((answer) => [answer.status, answer.code])).toEqual(Array(5).fill([403, "not_granted"]));
		expect(saveTuning).not.toHaveBeenCalled();
	});

	it("saves each screen's own fields", async () => {
		const answers = await Promise.all([
			tuning(LEVELLER, { xpRate: 200, xpCooldownSeconds: 15 }),
			tuning(BANKER, { payRate: 200, startingWallet: 100, robbing: false }),
		]);

		expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
	});

	it("leaves a manager, who sees every screen, free to change both at once", async () => {
		expect(await tuning(MANAGER, { payRate: 200, xpRate: 200 })).toMatchObject({ status: 200 });
	});
});
