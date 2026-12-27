import { setInterval as libraryTimer } from "node:timers";
import { Giveaway as LiveGiveaway, type GiveawaysManager } from "discord-giveaways";
import { Client, GatewayIntentBits } from "discord.js";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { Giveaway } from "@database/models/giveaway.schema";
import { giveaways } from "@lib/giveaways/giveaways.util";
import { GIVEAWAY_POST } from "@testify/shared";

// The package keeps its own reference to this, so its round is taken from here rather than waited for.
jest.mock("node:timers", () => ({
	...jest.requireActual<object>("node:timers"),
	setInterval: jest.fn(),
	setTimeout: jest.fn(),
}));

const GUILD = "900000000000000001";
const ROUND_MS = 15 * SECOND_MS;

const askChannel = jest.fn(() => Promise.reject(Object.assign(new Error("Missing Access"), { code: 50_001 })));
const guilds = new Set<string>();
const client = Object.assign(Object.create(Client.prototype) as object, {
	options: { intents: GatewayIntentBits.GuildMessageReactions },
	readyTimestamp: Date.now(),
	guilds: { cache: guilds },
	channels: { fetch: askChannel },
	on: jest.fn(),
}) as unknown as TestifyClient;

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
	manager.giveaways = [];
});

/** A giveaway ending this long from now. */
function runGiveaway(endsInMs: number, messageId = "500000000000000001"): LiveGiveaway {
	const giveaway = new LiveGiveaway(manager, {
		messageId,
		channelId: "400000000000000001",
		guildId: GUILD,
		startAt: Date.now() - HOUR_MS,
		endAt: Date.now() + endsInMs,
		ended: false,
		winnerCount: 1,
		prize: "Nitro",
		messages: GIVEAWAY_POST,
	} as never);
	manager.giveaways.push(giveaway);
	return giveaway;
}

it("asks nothing about a giveaway while the bot is out of its server, and asks again once it is back", async () => {
	runGiveaway(-MINUTE_MS);
	await rounds(HOUR_MS);

	expect(askChannel).not.toHaveBeenCalled();
	expect(manager.giveaways).toHaveLength(1);

	guilds.add(GUILD);
	await rounds(ROUND_MS);

	expect(askChannel).toHaveBeenCalledTimes(1);
});

it("asks every five minutes about each giveaway Discord refuses, and keeps them", async () => {
	guilds.add(GUILD);
	runGiveaway(-MINUTE_MS);
	runGiveaway(-MINUTE_MS, "500000000000000002");
	await rounds(HOUR_MS);

	expect(askChannel).toHaveBeenCalledTimes(24);
	expect(manager.giveaways).toHaveLength(2);
});

it("ends a giveaway on time in a thread that has left the cache", async () => {
	guilds.add(GUILD);
	const edit = jest.fn(() => Promise.resolve());
	runGiveaway(7 * MINUTE_MS).message = { content: "", embeds: [{ data: {} }], edit } as never;
	await rounds(7 * MINUTE_MS);

	expect(askChannel).not.toHaveBeenCalled();

	await rounds(ROUND_MS);

	expect(askChannel).toHaveBeenCalledTimes(1);
});
