import { Economy } from "@database/models/economy.schema";
import { adjustBank, adjustWallet } from "@database/repositories/economyRepository";

jest.mock("@database/models/economy.schema", () => ({ Economy: { findOneAndUpdate: jest.fn() } }));
jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 100 })),
}));

const writes = jest.mocked(Economy.findOneAndUpdate);

/** Each write answers in turn: the create, then the change. */
function answers(...docs: unknown[]): void {
	for (const doc of docs) writes.mockReturnValueOnce({ exec: () => Promise.resolve(doc) } as never);
}

beforeEach(() => writes.mockReset());

describe("adjusting a balance", () => {
	/** An account deleted between the create and the change answered null, which callers read `.wallet` from. */
	it("makes the account again and pays it when it was deleted between the two writes", async () => {
		answers({ wallet: 100 }, null, { wallet: 100 }, { wallet: 150 });

		await expect(adjustWallet("g", "u", 50)).resolves.toEqual({ wallet: 150 });
		expect(writes).toHaveBeenCalledTimes(4);
	});

	it("says so rather than answering nothing when the account keeps going", async () => {
		answers({ bank: 0 }, null, { bank: 0 }, null, { bank: 0 }, null);

		await expect(adjustBank("g", "u", 50)).rejects.toThrow("kept being deleted");
	});
});
