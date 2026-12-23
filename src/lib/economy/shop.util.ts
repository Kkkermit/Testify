import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { BANK_UPGRADE_ID } from "@lib/economy/economy.constants";
import { formatDurationLong, formatNumber } from "@lib/format/format.util";

/** What using a tool brings in, each time its cooldown has run. */
interface Trip {
	cooldown: "fish" | "hunt";
	verb: string;
	min: number;
	max: number;
}

interface ShopItem {
	id: string;
	name: string;
	description: string;
	price: number;
	category: "tools" | "protection" | "upgrades";
	emoji: string;
	usable: boolean;
	trip?: Trip;
}

interface HouseItem {
	id: string;
	name: string;
	description: string;
	price: number;
	income: number;
	emoji: string;
}

interface BusinessItem {
	id: string;
	name: string;
	description: string;
	price: number;
	income: number;
	emoji: string;
}

interface JobItem {
	id: string;
	name: string;
	description: string;
	basePay: number;
	requirements: string[];
	emoji: string;
}

const FISHING: Trip = { cooldown: "fish", verb: "You cast a line and reeled in a decent haul", min: 100, max: 900 };
const HUNTING: Trip = {
	cooldown: "hunt",
	verb: "You went hunting and came back with something worth selling",
	min: 250,
	max: 1_800,
};

function worth({ cooldown, min, max }: Trip): string {
	return `worth ${formatNumber(min)} to ${formatNumber(max)}, once every ${formatDurationLong(ECONOMY_COOLDOWNS[cooldown])}`;
}

const INTEREST = `${String(ECONOMY.bankInterestPerDay * 100)}% interest a day on ${formatNumber(ECONOMY.bankUpgradeCovers)} more of your bank balance`;

export const BANK_UPGRADE_FITTED = `Your bank now earns ${INTEREST}.`;

export const SHOP_ITEMS: readonly ShopItem[] = [
	{
		id: "fishing_rod",
		name: "Fishing Rod",
		description: `Catch fish ${worth(FISHING)}`,
		price: 2500,
		category: "tools",
		emoji: "🎣",
		usable: true,
		trip: FISHING,
	},
	{
		id: "laptop",
		name: "Laptop",
		description: "Needed for the better paid jobs",
		price: 5000,
		category: "tools",
		emoji: "💻",
		usable: false,
	},
	{
		id: "hunting_rifle",
		name: "Hunting Rifle",
		description: `Hunt for game ${worth(HUNTING)}`,
		price: 7500,
		category: "tools",
		emoji: "🔫",
		usable: true,
		trip: HUNTING,
	},
	{
		id: "padlock",
		name: "Padlock",
		description: "Protects your wallet from robberies (one-time use)",
		price: 1000,
		category: "protection",
		emoji: "🔒",
		usable: false,
	},
	{
		id: BANK_UPGRADE_ID,
		name: "Bank Upgrade",
		description: `Earns ${INTEREST}`,
		price: 10_000,
		category: "upgrades",
		emoji: "🏦",
		usable: true,
	},
];

export const HOUSES: readonly HouseItem[] = [
	{
		id: "small_apartment",
		name: "Small Apartment",
		description: "A modest place to call home",
		price: 25_000,
		income: 100,
		emoji: "🏢",
	},
	{
		id: "suburban_house",
		name: "Suburban House",
		description: "A comfortable home in the suburbs",
		price: 75_000,
		income: 250,
		emoji: "🏡",
	},
	{
		id: "beach_house",
		name: "Beach House",
		description: "A beautiful house with ocean views",
		price: 150_000,
		income: 500,
		emoji: "🏖️",
	},
	{
		id: "mansion",
		name: "Mansion",
		description: "A luxury home with all amenities",
		price: 500_000,
		income: 1500,
		emoji: "🏰",
	},
];

export const BUSINESSES: readonly BusinessItem[] = [
	{
		id: "coffee_shop",
		name: "Coffee Shop",
		description: "A small café that generates passive income",
		price: 50_000,
		income: 200,
		emoji: "☕",
	},
	{
		id: "restaurant",
		name: "Restaurant",
		description: "A popular eatery that generates good passive income",
		price: 150_000,
		income: 750,
		emoji: "🍽️",
	},
	{
		id: "supermarket",
		name: "Supermarket",
		description: "A large store with steady passive income",
		price: 300_000,
		income: 1200,
		emoji: "🛒",
	},
	{
		id: "tech_company",
		name: "Tech Company",
		description: "A high-value business with significant passive income",
		price: 1_000_000,
		income: 5000,
		emoji: "📱",
	},
];

export const JOBS: readonly JobItem[] = [
	{
		id: "cashier",
		name: "Cashier",
		description: "Entry level job with minimal requirements",
		basePay: 250,
		requirements: [],
		emoji: "💰",
	},
	{
		id: "delivery_driver",
		name: "Delivery Driver",
		description: "Deliver goods around the city",
		basePay: 400,
		requirements: [],
		emoji: "🚚",
	},
	{
		id: "programmer",
		name: "Programmer",
		description: "Write code for companies",
		basePay: 800,
		requirements: ["laptop"],
		emoji: "💻",
	},
	{
		id: "doctor",
		name: "Doctor",
		description: "Save lives, earn big",
		basePay: 1500,
		requirements: ["laptop"],
		emoji: "👨‍⚕️",
	},
];

export function findShopItem(id: string): ShopItem | undefined {
	return SHOP_ITEMS.find((item) => item.id === id);
}

export function findHouse(id: string): HouseItem | undefined {
	return HOUSES.find((house) => house.id === id);
}

export function findBusiness(id: string): BusinessItem | undefined {
	return BUSINESSES.find((business) => business.id === id);
}

export function findJob(id: string): JobItem | undefined {
	return JOBS.find((job) => job.id === id);
}

/** An account keeps its job by name. */
export function findJobByName(name: string): JobItem | undefined {
	return findJob(name.toLowerCase().replace(/\s+/g, "_"));
}
