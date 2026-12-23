import {
	addInventoryItem,
	addOnlyItem,
	findAccount,
	fitBankUpgrade,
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

		await Promise.all([addInventoryItem(GUILD, ALICE, ROD), addInventoryItem(GUILD, ALICE, ROD)]);

		expect(await rows()).toEqual([["fishing-rod", 2]]);
	});

	it("adds to a stack it already has, and uses one up without going below none", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await addInventoryItem(GUILD, ALICE, ROD);
		await addInventoryItem(GUILD, ALICE, { ...ROD, quantity: 2 });

		const used = await Promise.all([1, 2, 3, 4].map(() => removeInventoryItem(GUILD, ALICE, "fishing-rod")));

		expect(used.filter((account) => account !== null)).toHaveLength(3);
		expect(await rows()).toEqual([]);
	});

	it("sells one tool to somebody who buys it twice at once", async () => {
		await getOrCreateAccount(GUILD, ALICE);

		const sold = await Promise.all([addOnlyItem(GUILD, ALICE, ROD), addOnlyItem(GUILD, ALICE, ROD)]);

		expect(sold.filter(Boolean)).toHaveLength(1);
		expect(await rows()).toEqual([["fishing-rod", 1]]);
	});
});

describeWithMongo("incomeEarners", () => {
	it("finds an account that earns only from a pet or a bank upgrade, and not one that earns nothing", async () => {
		const [pets, savings, idle] = ["1", "2", "3"];
		for (const id of [pets, savings, idle]) await getOrCreateAccount(GUILD, id);
		await setAccountFields(GUILD, pets, { pet: { petId: "cat", happiness: 100, hunger: 100 } as never });
		await fitBankUpgrade(GUILD, savings);

		const found: string[] = [];
		for await (const { userId } of incomeEarners()) found.push(userId);

		expect(found.sort()).toEqual([pets, savings]);
	});
});
