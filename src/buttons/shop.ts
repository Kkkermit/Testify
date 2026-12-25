import { type Guild } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	addBusiness,
	buyBankUpgrade,
	buyItem,
	buyTool,
	emptySlot,
	fillSlot,
	requireAccount,
	setAccountFields,
} from "@database/repositories/economyRepository";
import {
	type Balances,
	BANK_UPGRADE_FITTED,
	BANK_UPGRADE_ID,
	balancesOf,
	buyShopRole,
	decodeShopState,
	findBusiness,
	findEntry,
	findHouse,
	findJob,
	findPet,
	findShopItem,
	sellConfirmScreen,
	SHOP_ID,
	shopScreen,
	type ShopState,
	rolesForSale,
} from "@lib/economy";
import { formatNumber } from "@lib/format";

/** The roles on sale are read with every screen, since a role can be moved or deleted while the shop is open. */
async function balancesFor(guild: Guild, userId: string, account: EconomyAccount): Promise<Balances> {
	const member = await guild.members.fetch(userId).catch(() => null);
	return balancesOf(account, await rolesForSale(guild, member));
}

/** The screen drew it as for sale, so what it read has changed since: the wallet, or what the buyer owns. */
const unsold = (name: string): UserFacingError =>
	new UserFacingError(`You cannot afford the ${name} any more, or already have all you can. Nothing was taken.`);

async function purchase(state: ShopState, guild: Guild, userId: string, account: EconomyAccount): Promise<string> {
	const id = state.selectedId ?? "";
	const guildId = guild.id;

	switch (state.section) {
		case "houses": {
			const house = findHouse(id);
			if (!house) throw new UserFacingError("That house is no longer for sale.");
			if (account.house !== null) throw new UserFacingError("You already own a house. Sell it first.");

			const deed = { houseId: house.id, name: house.name, emoji: house.emoji, value: house.price };
			const sold = await fillSlot(guildId, userId, "house", { ...deed, purchasedAt: new Date() }, house.price);
			if (!sold) throw unsold(house.name);

			return `You bought ${house.emoji} **${house.name}**.`;
		}

		case "businesses": {
			const business = findBusiness(id);
			if (!business) throw new UserFacingError("That business is no longer for sale.");
			if (account.businesses.some((owned) => owned.businessId === business.id)) {
				throw new UserFacingError("You already own that business.");
			}

			const opened = {
				businessId: business.id,
				name: business.name,
				emoji: business.emoji,
				level: 1,
				income: business.income,
				purchasedAt: new Date(),
				lastCollected: null,
			};
			if (!(await addBusiness(guildId, userId, opened, business.price))) throw unsold(business.name);

			return `You bought ${business.emoji} **${business.name}**.`;
		}

		case "jobs": {
			const job = findJob(id);
			if (!job) throw new UserFacingError("That job is no longer going.");

			const owned = account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId);
			const missing = job.requirements.filter((required) => !owned.includes(required));
			if (missing.length > 0) {
				const names = missing.map((required) => findShopItem(required)?.name ?? required);
				throw new UserFacingError(`You still need: ${names.join(", ")}.`);
			}

			await setAccountFields(guildId, userId, { job: job.name, jobShifts: 0 });
			return `You are now a ${job.emoji} **${job.name}**.`;
		}

		case "pets": {
			const pet = findPet(id);
			if (!pet) throw new UserFacingError("That pet is no longer available.");
			if (account.pet !== null) throw new UserFacingError("You already have a pet. Rehome it first.");

			const adopted = {
				petId: pet.id,
				name: pet.name,
				type: pet.name,
				emoji: pet.emoji,
				happiness: 100,
				hunger: 100,
				purchasedAt: new Date(),
				lastFed: null,
				lastWalked: null,
			};
			if (!(await fillSlot(guildId, userId, "pet", adopted, pet.price))) throw unsold(pet.name);

			return `You adopted ${pet.emoji} **${pet.name}**. Look after it with \`/pet view\`.`;
		}

		case "items": {
			const item = findShopItem(id);
			if (!item) throw new UserFacingError("That item is no longer for sale.");

			if (item.id === BANK_UPGRADE_ID) {
				if (!(await buyBankUpgrade(guildId, userId, item.price))) throw unsold(item.name);
				return BANK_UPGRADE_FITTED;
			}

			const bought = { itemId: item.id, name: item.name, emoji: item.emoji };
			const sold =
				item.category === "tools"
					? await buyTool(guildId, userId, bought, item.price)
					: await buyItem(guildId, userId, { ...bought, quantity: 1 }, item.price);
			if (!sold) throw unsold(item.name);

			return `Bought ${item.emoji} **${item.name}** for **${formatNumber(item.price)}**.`;
		}

		case "roles": {
			const member = await guild.members.fetch(userId).catch(() => null);
			if (member === null) throw new UserFacingError("You are no longer in this server.");
			return buyShopRole(guild, member, id);
		}
	}
}

export default defineButton({
	id: SHOP_ID,
	ownerOnly: true,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		const guildId = guild.id;
		const userId = interaction.user.id;
		const state = decodeShopState(context.args);

		if (context.action === "pick" && interaction.isStringSelectMenu()) {
			const [picked] = interaction.values;
			await interaction.update(
				shopScreen(
					{ ...state, ...(picked !== undefined ? { selectedId: picked } : {}) },
					await balancesFor(guild, userId, await requireAccount(guildId, userId)),
					userId,
				),
			);
			return;
		}

		if (!interaction.isButton()) return;

		if (context.action === "nav" || context.action === "page") {
			const { selectedId: _cleared, ...withoutSelection } = state;
			await interaction.update(
				shopScreen(withoutSelection, await balancesFor(guild, userId, await requireAccount(guildId, userId)), userId),
			);
			return;
		}

		if (context.action === "sell") {
			const account = await requireAccount(guildId, userId);
			if (account.house === null) throw new UserFacingError("You do not own a house.");

			const balances = await balancesFor(guild, userId, account);
			const entry = findEntry({ section: "houses" }, balances, state.selectedId ?? "");
			if (!entry) throw new UserFacingError("That is not something you own.");

			await interaction.update(sellConfirmScreen(entry, balances, userId, state));
			return;
		}

		if (context.action === "sell-no") {
			await interaction.update(
				shopScreen(
					{ section: "houses", ...(state.from ? { from: state.from } : {}) },
					await balancesFor(guild, userId, await requireAccount(guildId, userId)),
					userId,
				),
			);
			return;
		}

		if (context.action === "sell-yes") {
			const account = await requireAccount(guildId, userId);
			if (account.house === null) throw new UserFacingError("You do not own a house.");
			if (account.house.houseId !== state.selectedId) {
				throw new UserFacingError("That was a house you no longer own. Open the shop again to sell the one you have.");
			}

			const refund = Math.floor(account.house.value / 2);
			const name = account.house.name;

			if (!(await emptySlot(guildId, userId, "house", account.house.houseId, refund))) {
				throw new UserFacingError("That house has already been sold.");
			}

			const updated = await requireAccount(guildId, userId);
			await interaction.update(
				shopScreen(
					{ section: "houses", ...(state.from ? { from: state.from } : {}) },
					await balancesFor(guild, userId, updated),
					userId,
					`Sold **${name}** for **${formatNumber(refund)}**.`,
				),
			);
			return;
		}

		if (context.action !== "buy" && context.action !== "buy-yes") return;

		const account = await requireAccount(guildId, userId);

		// Re-checked, since the money may have been spent after the screen rendered.
		const balances = await balancesFor(guild, userId, account);
		const entry = findEntry(state, balances, state.selectedId ?? "");
		if (entry?.blocked !== undefined) throw new UserFacingError(entry.blocked);
		const unasked = context.action === "buy" && entry?.warning !== undefined;
		const moved = entry !== undefined && state.price !== undefined && state.price !== entry.price;
		if (unasked || moved) {
			await interaction.update(shopScreen(state, balances, userId));
			return;
		}

		const message = await purchase(state, guild, userId, account);
		const updated = await requireAccount(guildId, userId);
		const { selectedId: _bought, price: _paid, ...here } = state;

		await interaction.update(shopScreen(here, await balancesFor(guild, userId, updated), userId, message));
	},
});
