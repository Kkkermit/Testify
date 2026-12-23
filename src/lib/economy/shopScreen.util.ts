import { ButtonStyle } from "discord.js";
import { ECONOMY } from "@config/constants";
import { customId } from "@core/button";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import {
	BALANCE_PANEL_ID,
	BANK_UPGRADE_ID,
	PET_RARITIES,
	SHOP_ID,
	SHOP_SECTIONS,
} from "@lib/economy/economy.constants";
import {
	type ShopSection,
	type PetRarityKey,
	type ShopState,
	type Balances,
	type PetSpecies,
	type RoleForSale,
} from "@lib/economy/economy.types";
import { jobLevel, levelBonus } from "@lib/economy/income.util";
import { ALL_PETS, PETS_BY_RARITY } from "@lib/economy/pets.util";
import { BUSINESSES, findShopItem, HOUSES, JOBS, SHOP_ITEMS } from "@lib/economy/shop.util";
import { capitalise, escapeMarkdown, formatNumber } from "@lib/format/format.util";

/** The shop, as a drill-down rather than a list of IDs to copy. */

/** How many entries get their own row with a buy button before it pages. */
export const SHOP_PAGE_SIZE = 5;

const SECTION_LABELS: Record<ShopSection, string> = {
	items: "Items",
	houses: "Houses",
	businesses: "Businesses",
	jobs: "Jobs",
	pets: "Pets",
	roles: "Roles",
};

/** `-` stands in for an absent part, because a custom ID cannot hold an empty one. */
const NONE = "-";
const FROM_BALANCE = "bal";

/** The part of the state every screen passes on, so the way back to the balance panel survives each press. */
function origin(state: ShopState): Pick<ShopState, "from"> {
	return state.from === "balance" ? { from: "balance" } : {};
}

export function isShopSection(value: string): value is ShopSection {
	return (SHOP_SECTIONS as readonly string[]).includes(value);
}

export function isPetRarity(value: string): value is PetRarityKey {
	return (PET_RARITIES as readonly string[]).includes(value);
}

export function encodeShopState(action: string, state: ShopState, ownerId: string): string {
	return customId(
		SHOP_ID,
		action,
		state.section,
		state.rarity ?? NONE,
		state.selectedId ?? NONE,
		state.page ?? 0,
		state.from === "balance" ? FROM_BALANCE : NONE,
		...(state.price === undefined ? [] : [state.price]),
		ownerId,
	);
}

export function decodeShopState(args: string[]): ShopState {
	const [section = "items", rarity = NONE, selectedId = NONE, page = "0", from = NONE] = args;
	const parsed = Number.parseInt(page, 10);
	// The owner is always last, so a price is there only when something stands between it and `from`.
	const price = args.length > 6 ? Number(args[5]) : Number.NaN;

	return {
		section: isShopSection(section) ? section : "items",
		...(rarity !== NONE && isPetRarity(rarity) ? { rarity } : {}),
		...(selectedId !== NONE ? { selectedId } : {}),
		...(Number.isInteger(parsed) && parsed > 0 ? { page: parsed } : {}),
		...(from === FROM_BALANCE ? { from: "balance" as const } : {}),
		...(Number.isSafeInteger(price) ? { price } : {}),
	};
}

/** Tabs in rows of three, which a phone fits on one line, with the one you are already on greyed out. */
function sectionTabs(state: ShopState, ownerId: string): ContainerPart[] {
	const tabs = SHOP_SECTIONS.map((section) =>
		button({
			id: encodeShopState("nav", { section, ...origin(state) }, ownerId),
			label: SECTION_LABELS[section],
			disabled: section === state.section && state.rarity === undefined,
		}),
	);
	return [row(...tabs.slice(0, 3)), row(...tabs.slice(3))];
}

interface Entry {
	id: string;
	name: string;
	emoji: string;
	price: number;
	description: string;
	detail?: string;
	/** Why this entry cannot be bought right now. */
	blocked?: string;
	/** What taking it would cost beyond the price, asked about before it is taken. */
	warning?: string;
	/** Already yours, and sellable — the button becomes Sell rather than Buy. */
	owned?: boolean;
	refund?: number;
}

function petEntry(pet: PetSpecies, balances: Balances): Entry {
	return {
		id: pet.id,
		name: pet.name,
		emoji: pet.emoji,
		price: pet.price,
		description: pet.description,
		detail:
			`Feeding costs **${formatNumber(pet.feedCost)}** · ` +
			(pet.incomeBonus > 0 ? `Earns **${formatNumber(pet.incomeBonus)}/hour** while happy` : "Just for company"),
		...(balances.hasPet ? { blocked: "You already have a pet. Rehome it first." } : {}),
	};
}

/** Where you stand with an item only so many of are any use. */
function itemStanding(item: (typeof SHOP_ITEMS)[number], balances: Balances): Pick<Entry, "detail" | "blocked"> {
	if (item.id === BANK_UPGRADE_ID) {
		const max = ECONOMY.bankUpgradeMax;
		return balances.bankUpgrades >= max
			? { blocked: `Your bank has all ${String(max)} upgrades.` }
			: { detail: `Your bank has **${String(balances.bankUpgrades)} of ${String(max)}** upgrades` };
	}
	if (item.category === "tools" && balances.ownedItemIds.includes(item.id)) return { blocked: "You already have one." };
	return item.trip === undefined ? {} : { detail: "Yours to keep · use it from `/inventory`" };
}

/** Everything on sale in one section, already annotated with what you cannot buy. */
export function entriesFor(state: ShopState, balances: Balances): Entry[] {
	switch (state.section) {
		case "houses":
			return HOUSES.map((house) => {
				const isMine = balances.ownsHouse && balances.houseId === house.id;

				return {
					id: house.id,
					name: house.name,
					emoji: house.emoji,
					price: house.price,
					description: house.description,
					detail: `Passive income **${formatNumber(house.income)}/hour**`,
					...(isMine ? { owned: true, refund: Math.floor(house.price / 2) } : {}),
					...(balances.ownsHouse && !isMine ? { blocked: "You already own a house. Sell it first." } : {}),
				};
			});

		case "businesses":
			return BUSINESSES.map((business) => ({
				id: business.id,
				name: business.name,
				emoji: business.emoji,
				price: business.price,
				description: business.description,
				detail: `Passive income **${formatNumber(business.income)}/hour**`,
				...(balances.ownedBusinessIds.includes(business.id) ? { blocked: "You already own this." } : {}),
			}));

		case "jobs": {
			return JOBS.map((job) => {
				const missing = job.requirements.filter((id) => !balances.ownedItemIds.includes(id));

				return {
					id: job.id,
					name: job.name,
					emoji: job.emoji,
					price: 0,
					description: job.description,
					detail:
						`Pays **${formatNumber(job.basePay + levelBonus(job.basePay, 1))}** a shift, ` +
						`rising to **${formatNumber(job.basePay + levelBonus(job.basePay, ECONOMY.jobMaxLevel))}** ` +
						`at level ${String(ECONOMY.jobMaxLevel)}`,
					...(balances.job === job.name
						? { blocked: `This is your job, at level ${String(balances.jobLevel)}.` }
						: missing.length > 0
							? { blocked: `You need to own: ${missing.map((id) => findShopItem(id)?.name ?? id).join(", ")}` }
							: balances.jobLevel > 1
								? {
										warning: `You are a level ${String(balances.jobLevel)} ${balances.job}. A new job starts again at level 1.`,
									}
								: {}),
				};
			});
		}

		case "pets":
			return (state.rarity === undefined ? ALL_PETS : PETS_BY_RARITY[state.rarity]).map((pet) =>
				petEntry(pet, balances),
			);

		case "roles":
			return balances.rolesForSale.map((role) => ({
				id: role.roleId,
				name: escapeMarkdown(role.name),
				emoji: "🎭",
				price: role.price,
				description: "A role in this server, yours to keep.",
				...(role.held
					? { blocked: "You already have this role." }
					: role.problem !== null
						? { blocked: escapeMarkdown(role.problem) }
						: {}),
			}));

		case "items":
			return SHOP_ITEMS.map((item) => ({
				id: item.id,
				name: item.name,
				emoji: item.emoji,
				price: item.price,
				description: item.description,
				...itemStanding(item, balances),
			}));
	}
}

export function findEntry(state: ShopState, balances: Balances, id: string): Entry | undefined {
	return entriesFor(state, balances).find((entry) => entry.id === id);
}

function priceLabel(entry: Entry): string {
	return entry.price > 0 ? formatNumber(entry.price) : "Free";
}

function catalogue(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	const entries = entriesFor(state, balances);
	const pages = Math.max(1, Math.ceil(entries.length / SHOP_PAGE_SIZE));
	const page = Math.min(Math.max(0, state.page ?? 0), pages - 1);
	const shown = entries.slice(page * SHOP_PAGE_SIZE, page * SHOP_PAGE_SIZE + SHOP_PAGE_SIZE);

	const parts: ContainerPart[] = [
		text(
			`## 🛒 Shop — ${SECTION_LABELS[state.section]}\n` +
				`Wallet **${formatNumber(balances.wallet)}** · ${entries.length} for sale` +
				(pages > 1 ? ` · Page ${page + 1} of ${pages}` : ""),
		),
		divider(),
	];

	if (note !== undefined) parts.push(text(`✅ ${note}`), divider());

	for (const entry of shown) {
		const owned = entry.owned === true;
		const hint = owned
			? `You own this · sells for **${formatNumber(entry.refund ?? 0)}**`
			: (entry.blocked ?? entry.detail);

		parts.push(
			sectionWithButton(
				`**${entry.emoji} ${entry.name}** — ${priceLabel(entry)}\n` +
					`${entry.description}${hint !== undefined ? `\n-# ${hint}` : ""}`,
				owned
					? button({
							id: encodeShopState("sell", { ...state, selectedId: entry.id, page }, ownerId),
							label: "Sell",
							style: ButtonStyle.Danger,
						})
					: button({
							id: encodeShopState("buy", { ...state, selectedId: entry.id, page, price: entry.price }, ownerId),
							label: entry.blocked !== undefined ? "Unavailable" : entry.price > 0 ? "Buy" : "Take",
							style: ButtonStyle.Success,
							disabled: entry.blocked !== undefined || balances.wallet < entry.price,
						}),
			),
		);
	}

	if (shown.length === 0) parts.push(text("_Nothing for sale here yet._"));

	parts.push(divider());

	const footer = [
		// `page` rather than `nav`, so Previous on page 1 cannot share a custom ID with the section's own tab.
		...(pages > 1
			? [
					button({
						id: encodeShopState("page", { ...state, page: page - 1 }, ownerId),
						label: "Previous",
						disabled: page <= 0,
					}),
					button({
						id: encodeShopState("page", { ...state, page: page + 1 }, ownerId),
						label: "Next",
						disabled: page >= pages - 1,
					}),
				]
			: []),
		...(state.from === "balance"
			? [button({ id: customId(BALANCE_PANEL_ID, "refresh", ownerId), label: "Back to balance", emoji: "⬅️" })]
			: []),
	];
	if (footer.length > 0) parts.push(row(...footer));

	parts.push(...sectionTabs(state, ownerId));

	if (state.section === "pets") {
		parts.push(
			row(
				...PET_RARITIES.map((rarity) =>
					button({
						id: encodeShopState("nav", { section: "pets", rarity, ...origin(state) }, ownerId),
						label: capitalise(rarity),
						disabled: rarity === state.rarity,
					}),
				),
			),
		);
	}

	return containerMessage(container({ category: "economy", parts }));
}

function detail(state: ShopState, balances: Balances, entry: Entry, ownerId: string): ContainerMessage {
	const affordable = balances.wallet >= entry.price;
	const reason = entry.blocked ?? (affordable ? undefined : "You cannot afford this yet.");
	const caution = reason ?? entry.warning;
	const action = entry.warning === undefined ? "buy" : "buy-yes";
	const moved = state.price !== undefined && state.price !== entry.price;

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${entry.emoji} ${entry.name}\n${entry.description}\n\n` +
						`**Price** ${priceLabel(entry)}  ·  **Wallet** ${formatNumber(balances.wallet)}` +
						(entry.detail !== undefined ? `\n${entry.detail}` : "") +
						(moved ? `\n\nThe price was ${formatNumber(state.price ?? 0)} when you opened the shop.` : "") +
						(caution !== undefined ? `\n\n⚠️ ${caution}` : ""),
				),
				divider(),
				row(
					button({
						id: encodeShopState(action, { ...state, selectedId: entry.id, price: entry.price }, ownerId),
						label: entry.price > 0 ? `Buy — ${formatNumber(entry.price)}` : "Take this job",
						style: ButtonStyle.Success,
						disabled: reason !== undefined,
					}),
					button({
						id: encodeShopState(
							"nav",
							{ section: state.section, ...(state.rarity ? { rarity: state.rarity } : {}), ...origin(state) },
							ownerId,
						),
						label: "Back",
						style: ButtonStyle.Secondary,
					}),
				),
			],
		}),
	);
}

/** Selling asks first, because it pays back half and cannot be undone. */
export function sellConfirmScreen(
	entry: Entry,
	balances: Balances,
	ownerId: string,
	state: ShopState = { section: "houses" },
): ContainerMessage {
	const houses: ShopState = { section: "houses", selectedId: entry.id, ...origin(state) };
	const refund = entry.refund ?? 0;

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${entry.emoji} Sell ${entry.name}?\n` +
						`You paid **${formatNumber(entry.price)}** and get **${formatNumber(refund)}** back — half.\n` +
						`-# Wallet after selling: **${formatNumber(balances.wallet + refund)}**`,
				),
				divider(),
				row(
					button({
						id: encodeShopState("sell-yes", houses, ownerId),
						label: `Sell for ${formatNumber(refund)}`,
						style: ButtonStyle.Danger,
					}),
					button({
						id: encodeShopState("sell-no", houses, ownerId),
						label: "Keep it",
						style: ButtonStyle.Secondary,
					}),
				),
			],
		}),
	);
}

export function shopScreen(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	if (state.selectedId !== undefined && note === undefined) {
		const entry = findEntry(state, balances, state.selectedId);
		if (entry) return detail(state, balances, entry, ownerId);
	}

	return catalogue(state, balances, ownerId, note);
}

/** What the shop needs to know about a person to price and enable its buttons; roles come from the server. */
export function balancesOf(account: EconomyAccount, rolesForSale: RoleForSale[] = []): Balances {
	return {
		wallet: account.wallet,
		ownsHouse: account.house !== null,
		...(account.house !== null ? { houseId: account.house.houseId } : {}),
		ownedBusinessIds: account.businesses.map((business) => business.businessId),
		ownedItemIds: account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId),
		job: account.job,
		jobLevel: jobLevel(account),
		bankUpgrades: account.bankUpgrades ?? 0,
		hasPet: account.pet !== null,
		rolesForSale,
	};
}
