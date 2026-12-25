import { MessageFlags } from "discord.js";
import { type EconomyAccount } from "@database/models/economy.schema";
import { balancePanel } from "@lib/economy/balancePanel.util";
import { heldItems, inventoryScreen } from "@lib/economy/inventoryScreen.util";
import { buttonsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";

const ALICE = { id: OWNER, username: "alice", displayAvatarURL: () => "https://cdn.test/avatar.png" };

function account(overrides: Partial<EconomyAccount> = {}): EconomyAccount {
	return {
		wallet: 1_500,
		bank: 8_500,
		inventory: [],
		lastDaily: null,
		...overrides,
	} as unknown as EconomyAccount;
}

describe("the balance panel", () => {
	const own = balancePanel(account(), ALICE, OWNER);

	it("is a Components V2 message", () => {
		expect(own.flags).toBe(MessageFlags.IsComponentsV2);
	});

	it("greys Daily out until it can be claimed again", () => {
		const daily = (lastDaily: Date | null) =>
			buttonsOf(balancePanel(account({ lastDaily }), ALICE, OWNER)).find((control) => control.label === "Daily");

		expect(daily(null)?.disabled).not.toBe(true);
		expect(daily(new Date())?.disabled).toBe(true);
	});

	/** You cannot spend someone else's money, so their card carries no controls. */
	it("drops every control when looking at someone else", () => {
		expect(buttonsOf(balancePanel(account(), { ...ALICE, id: "2" }, OWNER))).toHaveLength(0);
	});
});

describe("heldItems", () => {
	/** A zero quantity is a leftover row, not something you own. */
	it("ignores items whose quantity has dropped to zero", () => {
		const items = heldItems(
			account({
				inventory: [
					{ itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 0 },
					{ itemId: "laptop", name: "Laptop", emoji: "💻", quantity: 2 },
				],
			} as Partial<EconomyAccount>),
		);

		expect(items.map((item) => item.itemId)).toEqual(["laptop"]);
	});
});

describe("the inventory screen", () => {
	const stocked = account({
		inventory: [
			{ itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1 },
			{ itemId: "laptop", name: "Laptop", emoji: "💻", quantity: 3 },
		],
	} as Partial<EconomyAccount>);

	/** A laptop is not usable, so its button is there but dead. */
	it("disables Use on an item that cannot be used", () => {
		const controls = buttonsOf(inventoryScreen(stocked, "alice", OWNER));
		const laptop = controls.find((control) => String(control.custom_id).includes("laptop"));

		expect(laptop?.disabled).toBe(true);
	});

	it("says when a tool is ready to use again", () => {
		expect(textOf(inventoryScreen(stocked, "alice", OWNER))).toContain("Ready now");

		const used = { ...stocked, lastFished: new Date() };
		expect(textOf(inventoryScreen(used, "alice", OWNER))).toMatch(/Ready <t:\d+:R>/);
	});

	/** Viewing someone else must never offer to spend their items. */
	it("disables every Use button when it is not yours", () => {
		const other = inventoryScreen(stocked, "bob", OWNER, 0, undefined, false);
		const uses = buttonsOf(other).filter((control) => String(control.custom_id).includes(":use:"));

		expect(uses.length).toBeGreaterThan(0);
		for (const control of uses) expect(control.disabled).toBe(true);
	});

	it("carries the page through the custom ID so paging survives a restart", () => {
		const many = account({
			inventory: Array.from({ length: 12 }, (_unused, index) => ({
				itemId: `item_${index}`,
				name: `Item ${index}`,
				emoji: "📦",
				quantity: 1,
			})),
		} as Partial<EconomyAccount>);

		expect(textOf(inventoryScreen(many, "alice", OWNER, 1))).toContain("Page 2 of");
	});
});
