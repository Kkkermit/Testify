import { advanceCount, getCounting, resetCount } from "@database/repositories/countingRepository";
import handler from "@events/message/counting.event";
import { createMockClient, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@database/repositories/countingRepository", () => ({
	advanceCount: jest.fn(),
	getCounting: jest.fn(),
	resetCount: jest.fn(() => Promise.resolve(true)),
}));

const CHANNEL = "555000000000000001";

function countingAt(count: number, lastUserId: string | null = null) {
	return { guildId: "1", channelId: CHANNEL, count, maxCount: 100, lastUserId };
}

function typed(content: string) {
	return createMockMessage({ content, overrides: { channelId: CHANNEL } });
}

describe("the counting message handler", () => {
	beforeEach(() => {
		jest.mocked(getCounting).mockReset();
		jest.mocked(advanceCount).mockReset();
		jest.mocked(resetCount).mockReset().mockResolvedValue(true);
	});

	/** "6" read the count before "5" was saved, judged itself wrong and reset a chain that was right all along. */
	it("counts numbers sent together that arrive out of order", async () => {
		let count = 0;
		const later = <T>(value: T, ms = 0) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
		jest.mocked(getCounting).mockImplementation(() => later(countingAt(count) as never));
		jest.mocked(advanceCount).mockImplementation(async (_guildId, expected) => {
			await later(null, 5);
			count = expected;
			return countingAt(count) as never;
		});

		const numbers = ["3", "1", "5", "2", "4"];
		await Promise.all(numbers.map((number) => handler.run(typed(number), createMockClient())));

		expect(count).toBe(5);
		expect(resetCount).not.toHaveBeenCalled();
	});

	it("still breaks the chain on a wrong number nobody raced", async () => {
		const message = typed("9");
		jest.mocked(getCounting).mockResolvedValue(countingAt(4) as never);

		await handler.run(message, createMockClient());

		expect(resetCount).toHaveBeenCalledWith(message.guild!.id, 4);
		expect(JSON.stringify(message.sent)).toContain("broke the chain");
	});

	it("starts over from the number reached, not from a goal lowered below it", async () => {
		const message = typed("51");
		jest.mocked(getCounting).mockResolvedValue(countingAt(50) as never);
		jest.mocked(advanceCount).mockResolvedValueOnce({ ...countingAt(51), maxCount: 10 } as never);

		await handler.run(message, createMockClient());

		expect(resetCount).toHaveBeenCalledWith(message.guild!.id, 51);
	});

	it("refuses the same person counting twice in a row", async () => {
		const message = typed("5");
		jest.mocked(getCounting).mockResolvedValue(countingAt(4, message.author.id) as never);
		jest.mocked(advanceCount).mockResolvedValueOnce(null);

		await handler.run(message, createMockClient());

		expect(JSON.stringify(message.sent)).toContain("cannot count twice in a row");
		expect(resetCount).not.toHaveBeenCalled();
	});
});
