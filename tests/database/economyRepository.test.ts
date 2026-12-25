import { ECONOMY } from "@config/constants";
import { Economy } from "@database/models/economy.schema";
import {
	addBusiness,
	adjustBank,
	adjustWallet,
	claimCooldown,
	creditEach,
	debitWallet,
	deposit,
	emptySlot,
	fillSlot,
	findAccount,
	countGlobalAccounts,
	getEconomyRank,
	getEconomyStanding,
	getGlobalLeaderboard,
	getGlobalRank,
	getGlobalStanding,
	getLeaderboard,
	getOrCreateAccount,
	resetGuildEconomy,
	transfer,
	updatePet,
	withdraw,
} from "@database/repositories/economyRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";

/** `t?lottery enter -1000` once reached a debit of minus a thousand fees, which the `$inc` paid out as a credit. */
describe("a negative debit", () => {
	it("is refused before the database is asked, on every way money leaves a balance", async () => {
		await expect(debitWallet(GUILD, ALICE, -5)).rejects.toThrow(/never negative/);
		await expect(deposit(GUILD, ALICE, -5)).rejects.toThrow(/never negative/);
		await expect(withdraw(GUILD, ALICE, -5)).rejects.toThrow(/never negative/);
		await expect(debitWallet(GUILD, ALICE, Number.NaN)).rejects.toThrow(/never negative/);
	});
});

describeWithMongo("economyRepository", () => {
	it("creates an account on first use and reuses it after", async () => {
		const first = await getOrCreateAccount(GUILD, ALICE);
		const second = await getOrCreateAccount(GUILD, ALICE);

		expect(second.wallet).toBe(first.wallet);
		expect(await findAccount(GUILD, ALICE)).not.toBeNull();
	});

	it("keeps accounts separate per server", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		expect(await findAccount("444444444444444444", ALICE)).toBeNull();
	});

	it("does not lose concurrent balance changes", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await Promise.all(Array.from({ length: 20 }, () => adjustWallet(GUILD, ALICE, 10)));

		const account = await findAccount(GUILD, ALICE);
		expect(account?.wallet).toBe(500 + 200);
	});

	it("refuses to overdraw a wallet", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		expect(await debitWallet(GUILD, ALICE, 10_000)).toBeNull();
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(500);
	});

	it("moves money between wallet and bank without creating any", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await deposit(GUILD, ALICE, 200);
		await withdraw(GUILD, ALICE, 50);

		const account = await findAccount(GUILD, ALICE);
		expect(account?.wallet).toBe(350);
		expect(account?.bank).toBe(150);
	});

	it("transfers all-or-nothing", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);

		expect(await transfer(GUILD, ALICE, BOB, 100)).toBe(true);
		expect(await transfer(GUILD, ALICE, BOB, 10_000)).toBe(false);
		expect(await transfer(GUILD, ALICE, "555555555555555555", 10_000)).toBe(false);
		expect(await findAccount(GUILD, "555555555555555555")).toBeNull();

		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(400);
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(600);
	});

	/** The two halves were two messages, and losing the database between them took the money and gave it to nobody. */
	it("loses no money whenever the database goes away during a transfer", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);
		const totals: number[] = [];

		for (const answered of [0, 1, 2, 3]) {
			let left = answered;
			const spies = (["exists", "findOneAndUpdate", "bulkWrite"] as const).map((method) => {
				const real = Economy[method].bind(Economy) as (...args: unknown[]) => unknown;
				return jest.spyOn(Economy, method).mockImplementation(((...args: unknown[]) => {
					left -= 1;
					if (left < 0) throw new Error("the database went away");
					return real(...args);
				}) as never);
			});
			await transfer(GUILD, ALICE, BOB, 100).catch(() => undefined);
			for (const spy of spies) spy.mockRestore();

			const wallets = await Promise.all([ALICE, BOB].map((userId) => findAccount(GUILD, userId)));
			totals.push(wallets.reduce((sum, account) => sum + (account?.wallet ?? 0), 0));
		}

		expect(totals).toEqual([1_000, 1_000, 1_000, 1_000]);
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(600);
	});

	it("neither makes an account to overdraw nor pays out when the sender has none", async () => {
		await getOrCreateAccount(GUILD, BOB);

		expect(await transfer(GUILD, ALICE, BOB, 100)).toBe(false);
		expect(await findAccount(GUILD, ALICE)).toBeNull();
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(500);
	});

	it("never overdraws when several transfers race", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);

		const moved = await Promise.all(Array.from({ length: 8 }, () => transfer(GUILD, ALICE, BOB, 200)));

		expect(moved.filter(Boolean)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(100);
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(900);
	});

	it("pays a whole crew at once, an account closed meanwhile included", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const at = new Date();

		await creditEach(
			GUILD,
			[ALICE, BOB].map((userId) => ({ userId, gains: { wallet: 50, heistSuccess: 1 } })),
			{ lastHeist: at },
		);

		expect(await findAccount(GUILD, ALICE)).toMatchObject({ wallet: 550, heistSuccess: 1, lastHeist: at });
		expect(await findAccount(GUILD, BOB)).toMatchObject({ wallet: 50, job: "Unemployed" });
	});

	it("ranks the leaderboard by the requested field", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);
		await adjustWallet(GUILD, BOB, 1_000);

		const [top] = await getLeaderboard(GUILD, 10, "wallet");
		expect(top?.userId).toBe(BOB);
	});

	it("wipes a server without touching another", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount("444444444444444444", ALICE);

		expect(await resetGuildEconomy(GUILD)).toBe(1);
		expect(await findAccount("444444444444444444", ALICE)).not.toBeNull();
	});

	/** Two `/beg` runs at once both read an expired cooldown, and both were paid. */
	it("lets only one of two runs racing claim a cooldown", async () => {
		const account = await getOrCreateAccount(GUILD, ALICE);
		const at = new Date();

		const claims = await Promise.all([
			claimCooldown(GUILD, ALICE, "beg", account.lastBegged, at, { wallet: 30, begged: 1 }),
			claimCooldown(GUILD, ALICE, "beg", account.lastBegged, at, { wallet: 30, begged: 1 }),
		]);

		expect(claims.filter(Boolean)).toHaveLength(1);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({ lastBegged: at, wallet: 530, begged: 1 });
		expect(await claimCooldown(GUILD, ALICE, "rob", null, at)).toBe(true);
	});

	/** Pressing Sell twice refunded the house twice, and buying two houses at once kept one and charged for both. */
	it("fills a slot only while it is empty and empties it only while it holds what was read", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const house = { houseId: "cabin", name: "Cabin", emoji: "🏠", value: 100, purchasedAt: new Date() };

		const fills = await Promise.all([
			fillSlot(GUILD, ALICE, "house", house, 200),
			fillSlot(GUILD, ALICE, "house", { ...house, houseId: "manor" }, 200),
		]);
		expect(fills.filter(Boolean)).toHaveLength(1);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(300);

		const owned = (await findAccount(GUILD, ALICE))?.house?.houseId ?? "";
		const empties = await Promise.all([
			emptySlot(GUILD, ALICE, "house", owned, 50),
			emptySlot(GUILD, ALICE, "house", owned, 50),
		]);
		expect(empties.filter(Boolean)).toHaveLength(1);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({ house: null, wallet: 350 });
	});

	/** Feeding a pet while rehoming it wrote the whole pet back after the refund, so both were kept. */
	it("changes a pet only while it is still the same pet", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const pet = {
			petId: "cat",
			name: "Cat",
			type: "Cat",
			emoji: "🐱",
			happiness: 50,
			hunger: 50,
			purchasedAt: new Date(),
			lastFed: null,
			lastWalked: null,
		};
		await fillSlot(GUILD, ALICE, "pet", pet, 0);

		expect(await updatePet(GUILD, ALICE, "cat", { hunger: 100 }, 501)).toBe(false);
		expect(await updatePet(GUILD, ALICE, "cat", { hunger: 100 }, 100)).toBe(true);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({ wallet: 400, pet: { hunger: 100, happiness: 50 } });

		await emptySlot(GUILD, ALICE, "pet", "cat", 0);
		expect(await updatePet(GUILD, ALICE, "cat", { hunger: 100 }, 100)).toBe(false);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({ wallet: 400, pet: null });
	});

	/** Two businesses bought at once each wrote the list as it was read, so one of them vanished after being paid for. */
	it("adds each business once and keeps every one bought at the same time", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const business = (businessId: string) => ({
			businessId,
			name: businessId,
			emoji: "🏢",
			level: 1,
			income: 10,
			purchasedAt: new Date(),
			lastCollected: null,
		});

		const added = await Promise.all([
			addBusiness(GUILD, ALICE, business("bakery"), 100),
			addBusiness(GUILD, ALICE, business("garage"), 100),
			addBusiness(GUILD, ALICE, business("bakery"), 100),
		]);

		expect(added.filter(Boolean)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(300);
		expect((await findAccount(GUILD, ALICE))?.businesses.map((owned) => owned.businessId).sort()).toEqual([
			"bakery",
			"garage",
		]);
	});

	describe("the bot-wide board", () => {
		const OTHER = "555555555555555555";
		const LEFT = "666666666666666666";
		const CAROL = "777777777777777777";

		beforeEach(async () => {
			// Alice is middling in each server but first once they are added up; Bob is richest in one.
			await adjustWallet(GUILD, ALICE, 400);
			await adjustWallet(OTHER, ALICE, 400);
			await adjustWallet(GUILD, BOB, 1_000);
			await adjustBank(GUILD, BOB, 0);
			await adjustWallet(LEFT, CAROL, 100_000);
		});

		it("adds each person's servers together and ranks the people", async () => {
			const board = await getGlobalLeaderboard([GUILD, OTHER], 10, "total");

			expect(board.map((row) => row.userId)).toEqual([ALICE, BOB]);
			expect(board[0]).toMatchObject({ wallet: 800 + ECONOMY.startingWallet * 2, bank: 0 });
		});

		/** A server the bot has left is no longer part of the bot, so its money must not be either. */
		it("leaves out servers it is not asked about", async () => {
			const board = await getGlobalLeaderboard([GUILD, OTHER], 10, "total");

			expect(board.map((row) => row.userId)).not.toContain(CAROL);
			expect(await countGlobalAccounts([GUILD, OTHER])).toBe(2);
		});

		it("ranks by the purse asked for", async () => {
			await adjustBank(OTHER, ALICE, 5_000);

			expect((await getGlobalLeaderboard([GUILD, OTHER], 10, "bank"))[0]?.userId).toBe(ALICE);
			expect(await getGlobalRank([GUILD, OTHER], ALICE, "bank")).toBe(1);
			expect(await getGlobalRank([GUILD, OTHER], BOB, "bank")).toBe(2);
		});

		it("has no rank for somebody with no account in those servers", async () => {
			expect(await getGlobalRank([GUILD, OTHER], CAROL, "total")).toBeNull();
			expect(await getGlobalStanding([GUILD, OTHER], CAROL, "total")).toBeNull();
		});

		/** The reader's own row under the top ten shows these figures, so they must be the added-up ones. */
		it("gives somebody's added-up balances beside their rank", async () => {
			expect(await getGlobalStanding([GUILD, OTHER], ALICE, "total")).toEqual({
				userId: ALICE,
				wallet: 800 + ECONOMY.startingWallet * 2,
				bank: 0,
				total: 800 + ECONOMY.startingWallet * 2,
				rank: 1,
			});
		});

		it("gives somebody's balances in one server beside their rank there", async () => {
			const standing = await getEconomyStanding(GUILD, ALICE, "wallet");

			expect(standing).toMatchObject({ wallet: 400 + ECONOMY.startingWallet, rank: 2 });
			expect(await getEconomyStanding(GUILD, CAROL, "wallet")).toBeNull();
		});

		it("ranks within one server by wallet too", async () => {
			expect(await getEconomyRank(GUILD, BOB, "wallet")).toBe(1);
			expect(await getEconomyRank(GUILD, ALICE, "wallet")).toBe(2);
		});
	});
});
