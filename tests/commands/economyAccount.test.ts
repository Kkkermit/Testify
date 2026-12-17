import economy from "@commands/economy/create.command";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { deleteAccount, findAccount } from "@database/repositories/economyRepository";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

jest.mock("@database/repositories/economyRepository", () => ({
	createAccount: jest.fn(),
	deleteAccount: jest.fn(() => Promise.resolve(true)),
	findAccount: jest.fn(),
}));

const NOW = Date.UTC(2026, 11, 17, 12);

function account(overrides: Record<string, Date | null> = {}) {
	return {
		wallet: 0,
		bank: 0,
		createdAt: new Date(NOW - 30 * DAY_MS),
		lastDaily: null,
		lastWorked: null,
		lastBegged: null,
		lastHeist: null,
		lastRobbed: null,
		...overrides,
	};
}

function close(): Promise<void> | undefined {
	const remove = economy.subcommands?.find((sub) => sub.name === "delete");
	return remove?.run(createMockInteraction({ subcommand: "delete" }), createMockClient());
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

/**
 * Opening an account hands out the starting wallet and deleting one forgets every cooldown, so open, claim, pay an
 * alt and close, over and over, printed money and dailies without end.
 */
describe("closing an economy account", () => {
	it("refuses an account opened moments ago, so the starting wallet cannot be farmed", async () => {
		jest.mocked(findAccount).mockResolvedValue(account({ createdAt: new Date(NOW - MINUTE_MS) }) as never);

		await expect(close()).rejects.toBeInstanceOf(UserFacingError);
		expect(deleteAccount).not.toHaveBeenCalled();
	});

	it("refuses while a reward's cooldown is still running, so closing cannot reset it", async () => {
		for (const field of ["lastDaily", "lastWorked", "lastBegged", "lastHeist", "lastRobbed"]) {
			jest.mocked(findAccount).mockResolvedValue(account({ [field]: new Date(NOW - MINUTE_MS) }) as never);
			await expect(close()).rejects.toBeInstanceOf(UserFacingError);
		}

		expect(deleteAccount).not.toHaveBeenCalled();
	});

	it("closes an account that is a day old with nothing cooling down", async () => {
		jest.mocked(findAccount).mockResolvedValue(account({ lastDaily: new Date(NOW - DAY_MS - HOUR_MS) }) as never);

		await close();

		expect(deleteAccount).toHaveBeenCalledTimes(1);
	});
});
