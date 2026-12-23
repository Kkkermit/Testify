import beg from "@commands/economy/beg.command";
import heist from "@commands/economy/heist.command";
import lottery from "@commands/economy/lottery.command";
import pet from "@commands/economy/pet.command";
import rob from "@commands/economy/rob.command";
import work from "@commands/economy/work.command";
import { type Command } from "@core/command";
import { UserFacingError } from "@core/errors";
import { Lottery } from "@database/models/lottery.schema";
import { activeHeists } from "@lib/economy/heistState.util";
import { createMockClient, createMockInteraction, createMockUser, type MockOptions } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ robbing: true, payRate: 100 })),
}));
jest.mock("@database/repositories/lotteryRepository", () => ({
	...jest.requireActual<object>("@database/repositories/lotteryRepository"),
	getLottery: jest.fn(() => Promise.resolve({ isActive: true, isFrozen: false, entryFee: 100, entries: [] })),
	addEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	getOrCreateAccount: jest.fn(() =>
		Promise.resolve({
			wallet: 1_000,
			job: "Unemployed",
			lastBegged: null,
			lastWorked: null,
			lastRobbed: null,
			lastHeist: null,
		}),
	),
	requireAccount: jest.fn(() =>
		Promise.resolve({
			wallet: 1_000,
			pet: { petId: "hamster", name: "Hammy", emoji: "🐹", happiness: 50, hunger: 50, lastFed: null, lastWalked: null },
		}),
	),
	findAccount: jest.fn(() => Promise.resolve({ wallet: 10_000 })),
	claimCooldown: jest.fn(() => Promise.resolve(false)),
	removeInventoryItem: jest.fn(() => Promise.resolve(null)),
	debitWallet: jest.fn(() => Promise.resolve({ wallet: 700 })),
	adjustWallet: jest.fn(() => Promise.resolve({ wallet: 1_000 })),
	incrementCounters: jest.fn(() => Promise.resolve()),
	emptySlot: jest.fn(() => Promise.resolve(false)),
	updatePet: jest.fn(() => Promise.resolve(false)),
}));

const repository = jest.requireMock("@database/repositories/economyRepository");

function run(command: Command, subcommand: string | null, options: MockOptions = {}): Promise<void> | undefined {
	const interaction = createMockInteraction({ subcommand, options });
	const target = subcommand === null ? command : command.subcommands?.find((sub) => sub.name === subcommand);
	return target?.run?.(interaction, createMockClient());
}

beforeEach(() => jest.clearAllMocks());

/** Two runs at once both read an expired cooldown, so both were paid; the one that loses the claim must move nothing. */
it("pays nothing to a run that loses the race for its cooldown", async () => {
	const runs: [name: string, command: Command, options: MockOptions][] = [
		["beg", beg, {}],
		["work", work, {}],
		["rob", rob, { user: createMockUser({ id: "300000000000000003", username: "bob" }) }],
	];

	const paid: string[] = [];
	for (const [name, command, options] of runs) {
		await expect(run(command, null, options)).rejects.toBeInstanceOf(UserFacingError);
		if (repository.adjustWallet.mock.calls.length > 0 || repository.debitWallet.mock.calls.length > 0) paid.push(name);
		jest.clearAllMocks();
	}

	expect(paid).toEqual([]);
});

it("pays a shift at the job's level, counts it, and says when it brought the next level", async () => {
	repository.getOrCreateAccount.mockResolvedValueOnce({ job: "Doctor", jobShifts: 19, lastWorked: null });
	repository.claimCooldown.mockResolvedValueOnce(true);
	const interaction = createMockInteraction({});

	await work.run?.(interaction, createMockClient());

	expect(repository.adjustWallet).toHaveBeenCalledWith(expect.any(String), expect.any(String), 1_800);
	expect(repository.incrementCounters.mock.calls[0]?.[2]).toMatchObject({ jobShifts: 1 });
	expect(JSON.stringify(jest.mocked(interaction.reply).mock.calls[0])).toContain("**level 3** Doctor");
});

/** Rehoming twice at once refunded twice, and a feed landing after a rehome wrote the pet back, so both were kept. */
it("pays out and keeps money only for a pet that is still there", async () => {
	await expect(run(pet, "rehome")).rejects.toBeInstanceOf(UserFacingError);
	expect(repository.adjustWallet).not.toHaveBeenCalled();

	await expect(run(pet, "feed")).rejects.toBeInstanceOf(UserFacingError);
	expect(repository.debitWallet).toHaveBeenCalledTimes(1);
	expect(repository.adjustWallet.mock.calls[0]?.[2]).toBe(repository.debitWallet.mock.calls[0]?.[2]);

	await expect(run(pet, "walk")).rejects.toBeInstanceOf(UserFacingError);
	await expect(run(pet, "rename", { name: "Rex" })).rejects.toBeInstanceOf(UserFacingError);
	expect(repository.updatePet.mock.calls.map(([, , petId]: unknown[]) => petId)).toEqual([
		"hamster",
		"hamster",
		"hamster",
	]);
});

/** The reply said "You have been refunded" when the lottery froze mid-entry, but the fee was never given back. */
it("gives the lottery fee back when the lottery closes before the entry lands", async () => {
	await expect(run(lottery, "enter", { tickets: 3 })).rejects.toThrow(
		new UserFacingError("The lottery closed before your entry landed. You have been refunded."),
	);

	expect(repository.debitWallet).toHaveBeenCalledWith(expect.any(String), expect.any(String), 300);
	expect(repository.adjustWallet).toHaveBeenCalledWith(expect.any(String), expect.any(String), 300);
});

/** Setting a running lottery up again put its pot back to the base, so every fee its entrants had paid vanished. */
it("leaves a running lottery's pot alone when it is set up again, and starts a new one at its base", async () => {
	const update = jest
		.spyOn(Lottery, "findOneAndUpdate")
		.mockReturnValue({ exec: () => Promise.resolve(null) } as unknown as ReturnType<typeof Lottery.findOneAndUpdate>);
	const channel = {
		id: "400000000000000004",
		isTextBased: () => true,
		isSendable: () => true,
		isThread: () => false,
		guild: { members: { me: {} } },
		permissionsFor: () => ({ missing: () => [] }),
		toString: () => "<#400000000000000004>",
	};
	const interaction = createMockInteraction({
		subcommand: "setup",
		options: { channel: channel as never, "entry-fee": 10, "base-pool": 500 },
		overrides: { guild: { channels: { cache: new Map([[channel.id, channel]]) } } as never },
	});

	await lottery.subcommands?.find((sub) => sub.name === "setup")?.run?.(interaction, createMockClient());

	const changes = update.mock.calls[0]?.[1] as { $set: object; $setOnInsert: object } | undefined;
	expect(changes?.$set).not.toHaveProperty("prizePool");
	expect(changes?.$setOnInsert).toEqual(expect.objectContaining({ prizePool: 500 }));
	update.mockRestore();
});

it("keeps no heist whose message could not be posted", async () => {
	const interaction = createMockInteraction({ options: {} });
	jest.mocked(interaction.reply).mockRejectedValue(new Error("Unknown interaction"));

	await expect(heist.run?.(interaction, createMockClient())).rejects.toThrow("Unknown interaction");
	expect(activeHeists().size).toBe(0);
});
