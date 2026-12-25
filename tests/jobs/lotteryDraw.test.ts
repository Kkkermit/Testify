import type * as crypto from "node:crypto";
import { randomInt } from "node:crypto";
import { PermissionsBitField } from "discord.js";
import { type LotteryRecord } from "@database/models/lottery.schema";
import { creditEach } from "@database/repositories/economyRepository";
import { claimDueDraw, recordDraw } from "@database/repositories/lotteryRepository";
import { runLotteryDraws } from "@jobs/lotteryDraw.util";
import { createMockChannel, createMockClient, GUILD_ID } from "@tests/helpers/mocks";

jest.mock("node:crypto", () => {
	const actual = jest.requireActual<typeof crypto>("node:crypto");
	return { ...actual, randomInt: jest.fn((max: number) => actual.randomInt(max)) };
});
jest.mock("@database/repositories/lotteryRepository", () => ({
	claimDueDraw: jest.fn(),
	recordDraw: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	creditEach: jest.fn(() => Promise.resolve()),
}));

const claimed = jest.mocked(claimDueDraw);
const paid = jest.mocked(creditEach);
const recorded = jest.mocked(recordDraw);

const payouts = () =>
	paid.mock.calls.flatMap(([guildId, credits]) =>
		credits.map(({ userId, gains }) => ({ guildId, userId, amount: gains.wallet })),
	);

function lottery(entries: { userId: string; tickets: number }[], maxWinners: number): LotteryRecord {
	return {
		guildId: GUILD_ID,
		isActive: true,
		isFrozen: false,
		entryFee: 10,
		prizePool: 900,
		basePrizePool: 100,
		maxWinners,
		frequency: "daily",
		nextDrawTime: new Date("2026-11-25T12:00:00.000Z"),
		announcementChannelId: "500000000000000005",
		createdBy: "100000000000000001",
		lastModifiedBy: "100000000000000001",
		entries: entries.map((entry) => ({ ...entry, userTag: entry.userId, enteredAt: new Date() })),
		history: [],
		createdAt: new Date(),
		updatedAt: new Date(),
	};
}

async function draw(record: LotteryRecord): Promise<ReturnType<typeof createMockChannel>> {
	claimed.mockReset();
	claimed.mockResolvedValueOnce(record).mockResolvedValue(null);
	const channel = createMockChannel();
	await runLotteryDraws(createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never));
	return channel;
}

beforeEach(() => jest.clearAllMocks());

describe("the lottery draw", () => {
	/** One entrant on a three-prize draw was paid a third of the pot, and the other two thirds vanished. */
	it("pays the whole pot when there are fewer entrants than prizes", async () => {
		await draw(lottery([{ userId: "a", tickets: 5 }], 3));

		expect(payouts()).toEqual([{ guildId: GUILD_ID, userId: "a", amount: 900 }]);
	});

	it("splits the pot between different people and never pays one twice", async () => {
		await draw(
			lottery(
				[
					{ userId: "a", tickets: 50 },
					{ userId: "b", tickets: 1 },
					{ userId: "c", tickets: 1 },
				],
				2,
			),
		);

		const winners = payouts().map(({ userId }) => userId);
		expect(new Set(winners).size).toBe(2);
		expect(payouts().every(({ amount }) => amount === 450)).toBe(true);
		expect(recorded).toHaveBeenCalledWith(
			expect.objectContaining({ guildId: GUILD_ID, basePrizePool: 100 }),
			expect.objectContaining({ totalTickets: 52, winners: expect.any(Array) as unknown }),
		);
	});

	/** Every ticket was a slot in an array, so a big enough pile of tickets ran the bot out of memory at the draw. */
	it("draws by ticket counts without a slot per ticket", async () => {
		await draw(
			lottery(
				[
					{ userId: "a", tickets: 2 ** 32 },
					{ userId: "b", tickets: 1 },
				],
				2,
			),
		);

		expect(
			payouts()
				.map(({ userId }) => userId)
				.sort(),
		).toEqual(["a", "b"]);
		expect(recorded).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ totalTickets: 2 ** 32 + 1 }));
	});

	it("picks the person whose tickets the roll lands in, and leaves out anybody with none", async () => {
		jest.mocked(randomInt).mockImplementationOnce(() => 3);

		await draw(
			lottery(
				[
					{ userId: "none", tickets: 0 },
					{ userId: "a", tickets: 3 },
					{ userId: "b", tickets: 5 },
				],
				1,
			),
		);

		expect(randomInt).toHaveBeenCalledWith(8);
		expect(payouts()).toEqual([{ guildId: GUILD_ID, userId: "b", amount: 900 }]);
	});

	/** Winners were paid before the pot was taken, so a draw whose record failed left the same pot to be paid again. */
	it("takes the pot and the drawn tickets before paying anybody", async () => {
		recorded.mockRejectedValueOnce(new Error("write refused"));

		await expect(draw(lottery([{ userId: "a", tickets: 5 }], 1))).rejects.toThrow("write refused");
		expect(paid).not.toHaveBeenCalled();
	});

	/** A refused post threw out of the run, so every other server's draw waited behind one locked channel. */
	it.each([
		["it may not post in", new PermissionsBitField()],
		["refuses the post", new PermissionsBitField(PermissionsBitField.All)],
	])("draws the next server's lottery after one whose channel %s", async (_why, held) => {
		const send = jest.fn(() => Promise.reject(new Error("Missing Permissions")));
		const locked = createMockChannel({ permissionsFor: jest.fn(() => held), send });
		const due = lottery([{ userId: "a", tickets: 5 }], 1);
		claimed.mockReset();
		claimed
			.mockResolvedValueOnce(due)
			.mockResolvedValueOnce({ ...due, guildId: "2" })
			.mockResolvedValue(null);

		await runLotteryDraws(createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(locked)) } } as never));
		expect(payouts().map(({ guildId }) => guildId)).toEqual([GUILD_ID, "2"]);
	});

	it("rolls the pot over when nobody entered, and says when the next draw is", async () => {
		const channel = await draw(lottery([], 1));

		expect(payouts()).toEqual([]);
		const sent = jest.mocked(channel.send).mock.calls[0]?.[0] as { embeds: { toJSON(): unknown }[] };
		expect(JSON.stringify(sent.embeds[0]?.toJSON())).toContain(
			`<t:${String(Date.parse("2026-11-25T12:00:00.000Z") / 1_000)}:R>`,
		);
	});
});
