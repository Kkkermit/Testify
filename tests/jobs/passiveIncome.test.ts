import { creditBank, incomeEarners } from "@database/repositories/economyRepository";
import { payPassiveIncome } from "@jobs/passiveIncome.util";
import { createMockClient, GUILD_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/economyRepository", () => ({
	creditBank: jest.fn(() => Promise.resolve()),
	incomeEarners: jest.fn(),
}));

const house = { houseId: "small_apartment" };

async function paidAt(roll: number, accounts: object[]): Promise<unknown[][]> {
	jest.mocked(creditBank).mockClear();
	// `for await` reads a plain array as well as a cursor.
	jest.mocked(incomeEarners).mockReturnValue(accounts as never);
	await payPassiveIncome(createMockClient(), () => roll);
	return jest.mocked(creditBank).mock.calls;
}

describe("passive income", () => {
	/** A stored record can lack any field, and reading through one that was missing threw out of the whole job. */
	it("pays each account what it earned, whichever fields the record holds", async () => {
		const paid = await paidAt(0, [
			{ guildId: GUILD_ID, userId: "a", house, businesses: [{ businessId: "coffee_shop" }] },
			{ guildId: GUILD_ID, userId: "b", house },
			{ guildId: GUILD_ID, userId: "c", house: null, businesses: [] },
		]);

		expect(paid).toEqual([
			[GUILD_ID, "a", 300],
			[GUILD_ID, "b", 100],
		]);
	});

	it("pays everybody after an account that cannot be paid", async () => {
		const earners = ["a", "b", "c"].map((userId) => ({ guildId: GUILD_ID, userId, house }));
		jest
			.mocked(creditBank)
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(new Error("refused"));

		expect((await paidAt(0, earners)).map(([, userId]) => userId)).toEqual(["a", "b", "c"]);
	});

	/** 1,200 earns half a coin an hour, which rounding down would never have paid. */
	it("pays part of a coin as a whole one that often", async () => {
		const saver = [{ guildId: GUILD_ID, userId: "a", bank: 1_200, bankUpgrades: 1 }];

		expect(await paidAt(0.4, saver)).toEqual([]);
		expect(await paidAt(0.6, saver)).toEqual([[GUILD_ID, "a", 1]]);
	});
});
