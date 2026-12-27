import { setInterval as libraryTimer } from "node:timers";
import { Giveaway as LiveGiveaway, type GiveawaysManager } from "discord-giveaways";
import { Client, GatewayIntentBits, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { Giveaway } from "@database/models/giveaway.schema";
import { giveaways } from "@lib/giveaways/giveaways.util";

// The package keeps its own reference to this, so its round is taken from here rather than waited for.
jest.mock("node:timers", () => ({ ...jest.requireActual<object>("node:timers"), setInterval: jest.fn() }));

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";
const ROUND_MS = 15 * SECOND_MS;

const askChannel = jest.fn(() => Promise.reject(Object.assign(new Error("Missing Access"), { code: 50_001 })));
const guilds = new Map<string, unknown>();
const client = Object.assign(Object.create(Client.prototype) as object, {
	options: { intents: GatewayIntentBits.GuildMessageReactions },
	readyTimestamp: Date.now(),
	guilds: { cache: guilds },
	channels: { fetch: askChannel },
	on: jest.fn(),
}) as unknown as TestifyClient;

const server = (channel?: unknown): unknown => ({
	members: { me: {} },
	channels: { cache: new Map(channel === undefined ? [] : [[CHANNEL, channel]]) },
});
const holding = (permissions: bigint): unknown => ({ permissionsFor: () => new PermissionsBitField(permissions) });
const readable = holding(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.ReadMessageHistory);
const hidden = holding(PermissionFlagsBits.SendMessages);

const settled = (): Promise<void> => new Promise((done) => setImmediate(done));

let manager: GiveawaysManager;
let round: () => void;

/** Runs the package's own rounds, a quarter of a minute apart. */
async function rounds(forMs: number): Promise<void> {
	for (let passed = 0; passed < forMs; passed += ROUND_MS) {
		round();
		await settled();
		jest.setSystemTime(Date.now() + ROUND_MS);
	}
}

beforeAll(async () => {
	jest.spyOn(Giveaway, "find").mockReturnValue({ lean: () => ({ exec: () => Promise.resolve([]) }) } as never);
	manager = giveaways(client);
	await settled();
	round = jest.mocked(libraryTimer).mock.calls[0]?.[0] as () => void;
	jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
});

afterAll(() => {
	jest.useRealTimers();
});

beforeEach(() => {
	askChannel.mockClear();
	guilds.clear();
	manager.giveaways = [
		new LiveGiveaway(manager, {
			messageId: "500000000000000001",
			channelId: CHANNEL,
			guildId: GUILD,
			startAt: Date.now() - HOUR_MS,
			endAt: Date.now() - MINUTE_MS,
			ended: false,
			winnerCount: 1,
			prize: "Nitro",
			messages: {},
		} as never),
	];
});

describe("a giveaway Discord refuses", () => {
	it("is not asked about while the bot is out of its server, and is kept for when it is back", async () => {
		await rounds(HOUR_MS);

		expect(askChannel).not.toHaveBeenCalled();
		expect(manager.giveaways).toHaveLength(1);

		guilds.set(GUILD, server(readable));
		await rounds(ROUND_MS);

		expect(askChannel).toHaveBeenCalledTimes(1);
	});

	it.each([
		["not cached", server()],
		["hidden from the bot", server(hidden)],
	])("is asked about once an hour when its channel is %s", async (_why, guild) => {
		guilds.set(GUILD, guild);
		await rounds(2 * HOUR_MS);

		expect(askChannel).toHaveBeenCalledTimes(2);
		expect(manager.giveaways).toHaveLength(1);
	});
});

it("still checks a giveaway it can read on every round", async () => {
	guilds.set(GUILD, server(readable));
	await rounds(MINUTE_MS);

	expect(askChannel).toHaveBeenCalledTimes(4);
});
