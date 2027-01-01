import { type Guild, PermissionFlagsBits, PermissionsBitField, type User } from "discord.js";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { Giveaway } from "@database/models/giveaway.schema";
import { requireSendable } from "@lib/discord/channelPick.util";
import {
	deleteGiveaway,
	endGiveaway,
	findGiveaway,
	listGiveaways,
	rerollGiveaway,
	startGiveaway,
} from "@lib/giveaways/giveawayActions.util";
import { describeWithMongo } from "@tests/helpers/mongo";

const manager = {
	ready: true,
	giveaways: [] as { messageId: string; guildId: string }[],
	start: jest.fn(() => Promise.resolve()),
	end: jest.fn((_messageId: string) => Promise.resolve()),
	reroll: jest.fn((_messageId: string) => Promise.resolve()),
	delete: jest.fn((_messageId: string) => Promise.resolve()),
};

jest.mock("@lib/giveaways/giveaways.util", () => ({ giveaways: () => manager }));
jest.mock("@lib/discord/channelPick.util", () => ({ requireSendable: jest.fn(() => Promise.resolve(channel)) }));

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const CHANNEL = "400000000000000001";
/** Everything but Administrator, which would answer for any permission taken away. */
const ORDINARY = PermissionsBitField.All & ~PermissionFlagsBits.Administrator;
let allowed = ORDINARY;
const MESSAGE = "500000000000000001";
const channel = {
	id: CHANNEL,
	guild: { members: { me: {} } },
	isThread: () => false,
	permissionsFor: () => new PermissionsBitField(allowed),
};

const client = {
	users: { cache: new Map([["100000000000000003", { tag: "winner#0001" }]]) },
} as unknown as TestifyClient;
const host = { id: "100000000000000002" } as User;

const guild = { id: GUILD } as Guild;

beforeEach(() => {
	jest.clearAllMocks();
	allowed = ORDINARY;
	manager.ready = true;
});

afterEach(() => {
	jest.useRealTimers();
});

describe("startGiveaway", () => {
	const draft = { channelId: CHANNEL, prize: "Nitro", winnerCount: 2, durationMs: 60_000, hostedBy: host };

	it("refuses a channel nothing can be posted in, before starting anything", async () => {
		jest.mocked(requireSendable).mockRejectedValueOnce(new UserFacingError("I cannot post in that channel."));

		await expect(startGiveaway(client, guild, draft)).rejects.toThrow(UserFacingError);
		expect(manager.start).not.toHaveBeenCalled();
	});

	it("refuses a channel the bot cannot react in, before a giveaway nobody can enter is posted", async () => {
		allowed &= ~PermissionFlagsBits.AddReactions;

		await expect(startGiveaway(client, guild, draft)).rejects.toThrow(UserFacingError);
		expect(manager.start).not.toHaveBeenCalled();
	});

	it("says giveaways are loading until the library has read them back after a restart", async () => {
		manager.ready = false;

		await expect(startGiveaway(client, guild, draft)).rejects.toThrow(/still loading/);
		await expect(endGiveaway(client, GUILD, MESSAGE)).rejects.toThrow(/still loading/);
	});

	it("answers whoever asked when the library never does", async () => {
		jest.useFakeTimers();
		manager.start.mockReturnValueOnce(new Promise(() => undefined));

		const refused = expect(startGiveaway(client, guild, draft)).rejects.toThrow(UserFacingError);
		await jest.advanceTimersByTimeAsync(15_000);
		await refused;
	});

	/** The prize is typed by whoever started it, and its win message pinged `@everyone` when the prize said so. */
	it("lets the win message ping people and never a role or everyone", async () => {
		await startGiveaway(client, guild, { ...draft, prize: "@everyone Nitro" });

		expect(manager.start).toHaveBeenCalledWith(
			channel,
			expect.objectContaining({ allowedMentions: { parse: ["users"] } }),
		);
	});
});

describe("ending, rerolling and deleting", () => {
	const actions = [
		["end", endGiveaway, manager.end],
		["reroll", rerollGiveaway, manager.reroll],
		["delete", deleteGiveaway, manager.delete],
	] as const;

	beforeEach(() => {
		manager.giveaways = [{ messageId: MESSAGE, guildId: GUILD }];
	});

	it("acts on this server's giveaway by its message id", async () => {
		for (const [, action] of actions) await action(client, GUILD, MESSAGE);

		expect(actions.filter(([, , call]) => call.mock.calls[0]?.[0] !== MESSAGE).map(([name]) => name)).toEqual([]);
	});

	/** `/giveaway end` in one server ended another server's giveaway, because the library looks a message up anywhere. */
	it("refuses a giveaway that belongs to another server, before the library is asked", async () => {
		const reached: string[] = [];
		for (const [name, action] of actions) {
			await expect(action(client, OTHER, MESSAGE)).rejects.toThrow(UserFacingError);
			if (manager[name].mock.calls.length > 0) reached.push(name);
		}

		expect(reached).toEqual([]);
	});

	/** The library's own errors name its internals; the reader gets advice instead. */
	it("turns a refusal from the library into advice", async () => {
		const leaked: string[] = [];
		for (const [name, action, call] of actions) {
			// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- The library rejects with a string.
			call.mockImplementationOnce(() => Promise.reject("No giveaway found with message Id 500000000000000001."));
			const error = await action(client, GUILD, MESSAGE).catch((caught: unknown) => caught);
			if (!(error instanceof UserFacingError) || error.message.includes(MESSAGE)) leaked.push(name);
		}

		expect(leaked).toEqual([]);
	});

	/** A database that was down read as a giveaway that did not exist, and nothing was logged. */
	it("lets a real failure through, so it is logged rather than blamed on the message ID", async () => {
		for (const [, action, call] of actions) {
			call.mockImplementationOnce(() => Promise.reject(new Error("database is down")));
			await expect(action(client, GUILD, MESSAGE)).rejects.not.toBeInstanceOf(UserFacingError);
		}
	});
});

describeWithMongo("listGiveaways", () => {
	const record = (messageId: string, guildId: string, startAt: number, extra: object = {}) => ({
		messageId,
		channelId: CHANNEL,
		guildId,
		startAt,
		endAt: startAt + 60_000,
		ended: false,
		winnerCount: 1,
		prize: `Prize ${messageId}`,
		...extra,
	});

	it("lists this server's giveaways newest first, and none of another's", async () => {
		await Giveaway.create([
			record("500000000000000001", GUILD, 1_000),
			record("500000000000000002", GUILD, 3_000),
			record("500000000000000003", OTHER, 2_000),
		]);

		const rows = await listGiveaways(client, GUILD);

		expect(rows.map((row) => row.messageId)).toEqual(["500000000000000002", "500000000000000001"]);
		expect(rows[0]).toMatchObject({ startAt: new Date(3_000).toISOString(), ended: false, hostedBy: null });
	});

	/** The list stops at fifty, so a command reaching an older giveaway has to find it by its message. */
	it("finds one giveaway of this server's by its message, and none of another's", async () => {
		await Giveaway.create([
			record(MESSAGE, GUILD, 1_000),
			...Array.from({ length: 50 }, (_, index) =>
				record(`6000000000000000${String(index).padStart(2, "0")}`, GUILD, 5_000),
			),
			record("500000000000000009", OTHER, 2_000),
		]);

		expect((await findGiveaway(client, GUILD, MESSAGE))?.prize).toBe(`Prize ${MESSAGE}`);
		expect(await findGiveaway(client, GUILD, "500000000000000009")).toBeNull();
	});

	it("names the winners it can, and leaves the rest as ids", async () => {
		await Giveaway.create(record(MESSAGE, GUILD, 1_000, { ended: true, winnerIds: ["100000000000000003", "1234"] }));

		const [row] = await listGiveaways(client, GUILD);

		expect(row?.winners).toEqual([
			{ id: "100000000000000003", tag: "winner#0001" },
			{ id: "1234", tag: null },
		]);
	});
});
