import {
	buyBankUpgrade,
	buyItem,
	buyTool,
	findAccount,
	getOrCreateAccount,
	incomeEarners,
	removeInventoryItem,
	setAccountFields,
} from "@database/repositories/economyRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const ROD = { itemId: "fishing-rod", name: "Fishing Rod", emoji: "🎣", quantity: 1 };

async function rows(): Promise<[string, number][]> {
	const inventory = (await findAccount(GUILD, ALICE))?.inventory ?? [];
	return inventory.map((item) => [item.itemId, item.quantity]);
}

describeWithMongo("economyRepository's inventory", () => {
	/** Both purchases missed the stack and both pushed, so the inventory listed one item on two rows. */
	it("stacks one item bought twice at once into one row", async () => {
		await getOrCreateAccount(GUILD, ALICE);

		await Promise.all([buyItem(GUILD, ALICE, ROD, 100), buyItem(GUILD, ALICE, ROD, 100)]);

		expect(await rows()).toEqual([["fishing-rod", 2]]);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(300);
	});

	it("adds to a stack it already has, and uses one up without going below none", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await buyItem(GUILD, ALICE, ROD, 100);
		await buyItem(GUILD, ALICE, { ...ROD, quantity: 2 }, 100);

		const used = await Promise.all([1, 2, 3, 4].map(() => removeInventoryItem(GUILD, ALICE, "fishing-rod")));

		expect(used.filter((account) => account !== null)).toHaveLength(3);
		expect(await rows()).toEqual([]);
	});

	it("sells and charges for one tool when it is bought twice at once, even over a used-up row of it", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccountFields(GUILD, ALICE, {
			wallet: 1_000,
			inventory: [{ ...ROD, quantity: 0, purchasedAt: new Date() }],
		});

		const sold = await Promise.all([buyTool(GUILD, ALICE, ROD, 400), buyTool(GUILD, ALICE, ROD, 400)]);

		expect(sold.filter(Boolean)).toHaveLength(1);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(600);
		expect(await rows()).toContainEqual(["fishing-rod", 1]);
	});

	it("sells no more of an item than the wallet covers", async () => {
		await getOrCreateAccount(GUILD, ALICE);

		const sold = await Promise.all([1, 2, 3].map(() => buyItem(GUILD, ALICE, ROD, 200)));

		expect(sold.filter(Boolean)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(100);
		expect(await rows()).toEqual([["fishing-rod", 2]]);
	});

	it("fits no bank upgrade that is not paid for", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccountFields(GUILD, ALICE, { wallet: 1_000 });

		await Promise.all([1, 2, 3].map(() => buyBankUpgrade(GUILD, ALICE, 400)));

		expect(await findAccount(GUILD, ALICE)).toMatchObject({ wallet: 200, bankUpgrades: 2 });
	});
});

describeWithMongo("incomeEarners", () => {
	it("finds an account that earns only from a pet or a bank upgrade, and not one that earns nothing", async () => {
		const [pets, savings, idle] = ["1", "2", "3"];
		for (const id of [pets, savings, idle]) await getOrCreateAccount(GUILD, id);
		await setAccountFields(GUILD, pets, { pet: { petId: "cat", happiness: 100, hunger: 100 } as never });
		await buyBankUpgrade(GUILD, savings, 0);

		const found: string[] = [];
		for await (const { userId } of incomeEarners()) found.push(userId);

		expect(found.sort()).toEqual([pets, savings]);
	});
});
