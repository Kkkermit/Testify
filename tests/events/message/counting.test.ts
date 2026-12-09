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
	it("judges a number again when another one moved the count after it was read", async () => {
		const message = typed("6");
		jest
			.mocked(getCounting)
			.mockResolvedValueOnce(countingAt(4) as never)
			.mockResolvedValueOnce(countingAt(5, "someone-else") as never);
		jest.mocked(resetCount).mockResolvedValueOnce(false);
		jest.mocked(advanceCount).mockResolvedValueOnce(countingAt(6, message.author.id) as never);

		await handler.run(message, createMockClient());

		expect(resetCount).toHaveBeenCalledWith(message.guild!.id, 4);
		expect(advanceCount).toHaveBeenCalledWith(message.guild!.id, 6, message.author.id);
		expect(JSON.stringify(message.sent)).not.toContain("broke the chain");
	});

	it("still breaks the chain on a wrong number nobody raced", async () => {
		const message = typed("9");
		jest.mocked(getCounting).mockResolvedValueOnce(countingAt(4) as never);

		await handler.run(message, createMockClient());

		expect(resetCount).toHaveBeenCalledWith(message.guild!.id, 4);
		expect(JSON.stringify(message.sent)).toContain("broke the chain");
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
