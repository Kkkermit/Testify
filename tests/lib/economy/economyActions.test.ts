import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import {
	addInventoryItem,
	findAccount,
	buyBankUpgrade,
	getOrCreateAccount,
} from "@database/repositories/economyRepository";
import { claimDaily, useItem } from "@lib/economy/economyActions.util";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const ALICE = "100000000000000001";
const DAY = ECONOMY_COOLDOWNS.daily;
const START = Date.UTC(2026, 9, 1);

const wallet = async (): Promise<number> => (await findAccount(GUILD, ALICE))?.wallet ?? 0;
const reward = (streak: number): number => ECONOMY.dailyBase + streak * ECONOMY.dailyStreakBonus;

async function holding(itemId: string, quantity: number): Promise<void> {
	await getOrCreateAccount(GUILD, ALICE);
	await addInventoryItem(GUILD, ALICE, { itemId, name: itemId, emoji: "🎣", quantity });
}

describeWithMongo("claimDaily", () => {
	it("pays the first claim and starts a streak", async () => {
		const before = (await getOrCreateAccount(GUILD, ALICE)).wallet;

		const result = await claimDaily(GUILD, ALICE, START);

		expect(result).toMatchObject({ claimed: true, streak: 1, reward: reward(1) });
		expect(await wallet()).toBe(before + reward(1));
	});

	it("refuses a second claim the same day and pays nothing for it", async () => {
		await claimDaily(GUILD, ALICE, START);
		const after = await wallet();

		const again = await claimDaily(GUILD, ALICE, START + DAY - 1);

		expect(again.claimed).toBe(false);
		expect(again.message).toMatch(/already claimed/i);
		expect(await wallet()).toBe(after);
	});

	it("grows the streak a day later and starts again after a missed day", async () => {
		await claimDaily(GUILD, ALICE, START);

		expect(await claimDaily(GUILD, ALICE, START + DAY)).toMatchObject({ claimed: true, streak: 2 });
		expect(await claimDaily(GUILD, ALICE, START + DAY * 4)).toMatchObject({ claimed: true, streak: 1 });
	});

	it("stops the streak growing at its cap", async () => {
		let now = START;
		for (let day = 0; day < ECONOMY.dailyStreakCap + 2; day += 1) {
			await claimDaily(GUILD, ALICE, now);
			now += DAY;
		}

		expect(await claimDaily(GUILD, ALICE, now)).toMatchObject({ streak: ECONOMY.dailyStreakCap });
	});

	/** A double press on the balance panel's Daily button reads the same day twice; only one of them may be paid. */
	it("pays exactly one of several claims racing each other", async () => {
		const before = (await getOrCreateAccount(GUILD, ALICE)).wallet;

		const results = await Promise.all(Array.from({ length: 5 }, () => claimDaily(GUILD, ALICE, START)));

		expect(results.filter((result) => result.claimed)).toHaveLength(1);
		expect(await wallet()).toBe(before + reward(1));
	});
});

describeWithMongo("useItem", () => {
	const roll = (min: number): number => min + 1;
	const quantity = async (): Promise<number | undefined> => (await findAccount(GUILD, ALICE))?.inventory[0]?.quantity;

	it("keeps the tool, and pays again once its wait is over", async () => {
		await holding("fishing_rod", 1);
		const before = await wallet();

		expect(await useItem(GUILD, ALICE, "fishing_rod", roll, START)).toMatchObject({ used: true, reward: 101 });
		expect((await useItem(GUILD, ALICE, "fishing_rod", roll, START + ECONOMY_COOLDOWNS.fish - 1)).used).toBe(false);
		expect((await useItem(GUILD, ALICE, "fishing_rod", roll, START + ECONOMY_COOLDOWNS.fish)).used).toBe(true);

		expect(await wallet()).toBe(before + 202);
		expect(await quantity()).toBe(1);
	});

	it("refuses an item that does not exist, cannot be used or is not owned, and pays nothing", async () => {
		await holding("laptop", 1);
		const before = await wallet();

		for (const itemId of ["no_such_item", "laptop", "fishing_rod", "bank_upgrade"]) {
			expect((await useItem(GUILD, ALICE, itemId, roll)).used).toBe(false);
		}
		expect(await wallet()).toBe(before);
	});

	it("pays once when a tool is used several times at once", async () => {
		await holding("fishing_rod", 2);
		const before = await wallet();

		const results = await Promise.all(
			Array.from({ length: 5 }, () => useItem(GUILD, ALICE, "fishing_rod", roll, START)),
		);

		expect(results.filter((result) => result.used)).toHaveLength(1);
		expect(await wallet()).toBe(before + 101);
	});

	/** An upgrade refused or raced for must stay in the inventory, since it cost 10,000. */
	it("fits held bank upgrades up to the limit and keeps the rest", async () => {
		await holding("bank_upgrade", 4);
		for (let fitted = 0; fitted < ECONOMY.bankUpgradeMax - 2; fitted += 1) await buyBankUpgrade(GUILD, ALICE, 0);

		const results = await Promise.all(Array.from({ length: 4 }, () => useItem(GUILD, ALICE, "bank_upgrade", roll)));

		expect(results.filter((result) => result.used)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.bankUpgrades).toBe(ECONOMY.bankUpgradeMax);
		expect(await quantity()).toBe(2);
	});
});
