import { ECONOMY, HOUR_MS } from "@config/constants";
import { type Pet } from "@database/models/economy.schema";
import { bankInterest, hourlyIncome, jobLevel, petIncome } from "@lib/economy/income.util";

const NOW = Date.UTC(2026, 11, 23, 12);
const ago = (hours: number): Date => new Date(NOW - hours * HOUR_MS);

function dragon(overrides: Partial<Pet> = {}): Pet {
	return {
		petId: "dragon",
		name: "Smaug",
		type: "Dragon",
		emoji: "🐉",
		happiness: 100,
		hunger: 100,
		purchasedAt: ago(500),
		lastFed: ago(1),
		lastWalked: ago(1),
		...overrides,
	};
}

describe("jobLevel", () => {
	it("goes up every ten shifts and stops at ten", () => {
		const levels = [undefined, 0, 9, 10, 89, 90, 5_000].map((jobShifts) =>
			jobLevel({ job: "Delivery Driver", ...(jobShifts === undefined ? {} : { jobShifts }) }),
		);

		expect(levels).toEqual([1, 1, 1, 2, 9, 10, 10]);
	});

	it("is nothing without a job, however many shifts were worked", () => {
		expect(jobLevel({ job: "Unemployed", jobShifts: 50 })).toBe(0);
	});
});

describe("petIncome", () => {
	it("pays the pet's bonus only while it is both fed and walked", () => {
		expect(petIncome(dragon(), NOW)).toBe(500);
		expect(petIncome(dragon({ lastFed: ago(50) }), NOW)).toBe(0);
		expect(petIncome(dragon({ lastWalked: ago(50) }), NOW)).toBe(0);
		expect(petIncome(null, NOW)).toBe(0);
	});

	/** A pet nobody had ever fed never got hungry, so it would have paid for good without any care. */
	it("counts a pet never fed or walked from its adoption", () => {
		for (const never of [{ lastFed: null }, { lastWalked: null }]) {
			expect(petIncome(dragon({ ...never, purchasedAt: ago(49) }), NOW)).toBe(500);
			expect(petIncome(dragon({ ...never, purchasedAt: ago(50) }), NOW)).toBe(0);
		}
	});
});

describe("bankInterest", () => {
	it("pays one per cent a day on what the upgrades cover and nothing on the rest", () => {
		const aDay = (bank: number, upgrades?: number): number => Math.round(bankInterest(bank, upgrades) * 24);

		expect(aDay(50_000, 1)).toBe(500);
		expect(aDay(20_000, 1)).toBe(200);
		expect(aDay(9_000_000, 1)).toBe(500);
		expect(aDay(9_000_000, ECONOMY.bankUpgradeMax)).toBe(5_000);
		expect(aDay(9_000_000)).toBe(0);
	});
});

describe("hourlyIncome", () => {
	it("adds up everything an account earns by itself, whichever parts its record holds", () => {
		const house = { houseId: "mansion" } as never;
		const businesses = [{ businessId: "coffee_shop" }, { businessId: "restaurant" }] as never;

		expect(hourlyIncome({ house, businesses, pet: dragon(), bank: 240_000, bankUpgrades: 5 }, NOW)).toBeCloseTo(3_050);
		expect(hourlyIncome({ house }, NOW)).toBe(1_500);
		expect(hourlyIncome({}, NOW)).toBe(0);
	});
});
