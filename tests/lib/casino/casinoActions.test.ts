import { type TestifyClient } from "@core/client";
import { getCasinoSettings } from "@database/repositories/casinoRepository";
import { adjustWallet, debitWallet, requireAccount } from "@database/repositories/economyRepository";
import { playInstant, type Responder, takeStake } from "@lib/casino/casinoActions.util";
import { type InstantOutcome } from "@lib/casino/instantGames.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/casinoRepository", () => ({ getCasinoSettings: jest.fn() }));
jest.mock("@database/repositories/casinoStatsRepository", () => ({ recordCasinoPlays: jest.fn() }));
jest.mock("@database/repositories/economyRepository", () => ({
	requireAccount: jest.fn(),
	debitWallet: jest.fn(),
	adjustWallet: jest.fn(),
}));

const PLAYER = { guildId: "900000000000000001", userId: "100000000000000001" };
let wallet: number;

function outcome(returned: number): InstantOutcome {
	return {
		game: "coinflip",
		betLine: "Heads",
		returned,
		result: "The coin landed on **heads**.",
		again: "heads",
		file: "coinflip",
		animate: () => Promise.resolve({ gif: Buffer.from("GIF89a"), durationMs: 1_000 }),
		still: () => Buffer.from("PNG"),
	};
}

function responder(): Responder & { edits: unknown[] } {
	const edits: unknown[] = [];
	return {
		deferred: false,
		replied: false,
		edits,
		deferReply: jest.fn(() => Promise.resolve()),
		editReply: jest.fn((options: unknown) => {
			edits.push(options);
			return Promise.resolve();
		}),
	};
}

/** Runs a scheduled reveal at once, so the test sees the settled message without waiting. */
function clientRunningTimers(): TestifyClient {
	const client = createMockClient();
	(client.timers as unknown as { after: jest.Mock }).after = jest.fn(
		(_name: string, _ms: number, task: () => Promise<void>) => {
			void task();
		},
	);
	return client;
}

beforeEach(() => {
	jest.clearAllMocks();
	wallet = 1_000;
	jest.mocked(getCasinoSettings).mockResolvedValue(null);
	jest.mocked(requireAccount).mockImplementation(() => Promise.resolve({ wallet } as never));
	jest.mocked(debitWallet).mockImplementation((_guild, _user, amount, gains) => {
		if (wallet < amount) return Promise.resolve(null);
		wallet += (gains?.wallet ?? 0) - amount;
		return Promise.resolve({ wallet } as never);
	});
	jest.mocked(adjustWallet).mockImplementation((_guild, _user, amount) => {
		wallet += amount;
		return Promise.resolve({ wallet } as never);
	});
});

describe("taking a stake", () => {
	/** A limit checked after the debit would take money for a game that is then refused. */
	it("refuses a bet outside the table's limits before any money moves", async () => {
		jest.mocked(getCasinoSettings).mockResolvedValue({ enabled: true, disabledGames: [], minBet: 100, maxBet: 500 });

		await expect(takeStake(PLAYER, "50")).rejects.toThrow(/smallest bet/);
		await expect(takeStake(PLAYER, "600")).rejects.toThrow(/largest bet/);
		expect(debitWallet).not.toHaveBeenCalled();
	});

	it("holds each chip to the limits rather than the pile put down together", async () => {
		jest.mocked(getCasinoSettings).mockResolvedValue({ enabled: true, disabledGames: [], minBet: 100, maxBet: 200 });

		await expect(takeStake(PLAYER, "50", 4)).rejects.toThrow(/smallest bet/);
		await expect(takeStake(PLAYER, "200", 4)).resolves.toEqual({ bet: 800, wallet: 200 });
	});

	it("refuses more than the wallet holds", async () => {
		await expect(takeStake(PLAYER, "5000")).rejects.toThrow(/more in your wallet/);
		expect(wallet).toBe(1_000);
	});
});

describe("an instant game", () => {
	/** A render takes a moment; a second press in that moment would start a second debit. */
	it("deals one game at a time to a player", async () => {
		let release: () => void = () => undefined;
		let reached: () => void = () => undefined;
		const dealing = new Promise<void>((resolve) => (reached = resolve));
		const slow = responder();
		slow.deferReply = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
					reached();
				}),
		);

		const first = playInstant(slow, clientRunningTimers(), PLAYER, "100", () => outcome(0));
		await dealing;

		await expect(playInstant(responder(), clientRunningTimers(), PLAYER, "100", () => outcome(0))).rejects.toThrow(
			/still being dealt/,
		);

		release();
		await first;
		await expect(
			playInstant(responder(), clientRunningTimers(), PLAYER, "100", () => outcome(0)),
		).resolves.toBeUndefined();
	});

	/** The stake left the wallet, then a reply that could no longer be deferred lost the winnings with it. */
	it("pays a win even when the reply can no longer be deferred", async () => {
		const expired = responder();
		expired.deferReply = jest.fn(() => Promise.reject(new Error("Unknown interaction")));

		await expect(playInstant(expired, clientRunningTimers(), PLAYER, "100", () => outcome(195))).rejects.toThrow(
			"Unknown interaction",
		);
		expect(wallet).toBe(1_095);
		expect(debitWallet).toHaveBeenCalledTimes(1);
	});
});
