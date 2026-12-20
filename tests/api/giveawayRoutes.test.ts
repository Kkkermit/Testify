import { Collection, type Guild } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { giveaways } from "@api/routes/giveaways";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { deleteGiveaway, endGiveaway, findGiveaway, rerollGiveaway, startGiveaway } from "@lib/giveaways";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";

const GUILD = "900000000000000001";
const ACTOR = "100000000000000002";
const THEIRS = "500000000000000099";
const OURS = "500000000000000001";
const CHANNEL = "400000000000000001";

jest.mock("@lib/giveaways", () => ({
	listGiveaways: jest.fn(() => Promise.resolve([])),
	findGiveaway: jest.fn((_client: unknown, _guildId: string, messageId: string) =>
		Promise.resolve(messageId === OURS ? { messageId } : null),
	),
	startGiveaway: jest.fn(() => Promise.resolve()),
	endGiveaway: jest.fn(() => Promise.resolve()),
	rerollGiveaway: jest.fn(() => Promise.resolve()),
	deleteGiveaway: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const host = { id: ACTOR, username: "someone" };

function app(fetchHost: () => Promise<unknown> = () => Promise.resolve(host)): Hono<ApiBindings> {
	const actor = { id: ACTOR, permissions: { has: () => true } };
	const guild = {
		id: GUILD,
		name: "Test Server",
		members: { fetch: jest.fn(() => Promise.resolve(actor)) },
		channels: { cache: new Collection<string, unknown>([[CHANNEL, { id: CHANNEL }]]) },
	} as unknown as Guild;
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		users: { fetch: jest.fn(fetchHost) },
		isOwner: () => false,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: ACTOR, username: "someone" });
	instance.route("/guilds/:guildId/giveaways", giveaways);
	answerLikeTheApp(instance);
	return instance;
}

const send = (method: string, path: string, body?: unknown): Promise<Response> =>
	Promise.resolve(
		app().request(`/guilds/${GUILD}/giveaways${path}`, {
			method,
			headers: { "content-type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
	);

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the giveaway routes", () => {
	/** The giveaway library finds a message in any server, so a manager here must not reach one elsewhere by its id. */
	it.each([
		["POST", `/${THEIRS}/end`, endGiveaway],
		["POST", `/${THEIRS}/reroll`, rerollGiveaway],
		["DELETE", `/${THEIRS}`, deleteGiveaway],
	])("refuses %s %s for a giveaway in another server", async (method, path, action) => {
		const response = await send(method, path);

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({ error: { code: "giveaway_not_found" } });
		expect(action).not.toHaveBeenCalled();
		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("refuses an id that is not a message id before looking anything up", async () => {
		expect((await send("POST", "/not-an-id/end")).status).toBe(400);
		expect(findGiveaway).not.toHaveBeenCalled();
	});

	/** The check read only the server's fifty newest giveaways, so an older one could not be ended from here. */
	it("ends a giveaway of this server's that is not among its newest", async () => {
		expect((await send("POST", `/${OURS}/end`)).status).toBe(200);
		expect(endGiveaway).toHaveBeenCalledWith(expect.anything(), GUILD, OURS);
	});

	it("starts a giveaway hosted by whoever is signed in", async () => {
		const draft = { channelId: CHANNEL, prize: "A copy of the game", winnerCount: 1, durationMs: 3_600_000 };

		expect((await send("POST", "", draft)).status).toBe(200);
		expect(startGiveaway).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: GUILD }),
			expect.objectContaining({ ...draft, hostedBy: host }),
		);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "giveaway.start" }));
	});

	/** A lookup of the host that Discord fails must be a refusal, not an unexpected 500. */
	it("refuses rather than failing when Discord cannot say who the host is", async () => {
		const draft = { channelId: CHANNEL, prize: "A copy of the game", winnerCount: 1, durationMs: 3_600_000 };
		const response = await app(() => Promise.reject(new Error("503"))).request(`/guilds/${GUILD}/giveaways`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(draft),
		});

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({ error: { code: "user_not_found" } });
		expect(startGiveaway).not.toHaveBeenCalled();
	});

	it("refuses to start one in a channel that is not in this server", async () => {
		const draft = { channelId: "400000000000000077", prize: "Nitro", winnerCount: 1, durationMs: 3_600_000 };

		expect((await send("POST", "", draft)).status).toBe(400);
		expect(startGiveaway).not.toHaveBeenCalled();
	});
});
