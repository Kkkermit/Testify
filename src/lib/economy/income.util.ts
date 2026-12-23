import { DAY_MS, ECONOMY, HOUR_MS } from "@config/constants";
import { type EconomyAccount, type Pet } from "@database/models/economy.schema";
import { findPet, petCondition } from "@lib/economy/pets.util";
import { findBusiness, findHouse, findJobByName } from "@lib/economy/shop.util";

/** 0 without a job. */
export function jobLevel({ job, jobShifts = 0 }: Pick<EconomyAccount, "job" | "jobShifts">): number {
	if (findJobByName(job) === undefined) return 0;
	return Math.min(ECONOMY.jobMaxLevel, 1 + Math.floor(jobShifts / ECONOMY.shiftsPerLevel));
}

export function levelBonus(basePay: number, level: number): number {
	return Math.round(basePay * ECONOMY.jobLevelBonus * level);
}

/** What a pet brings in an hour, which is nothing while it is hungry or bored. */
export function petIncome(pet: Pet | null | undefined, now = Date.now()): number {
	if (!pet?.petId) return 0;
	const { needsFood, needsWalk } = petCondition(pet, now);
	return needsFood || needsWalk ? 0 : (findPet(pet.petId)?.incomeBonus ?? 0);
}

/** An hour's interest, with its fraction. */
export function bankInterest(bank: number, upgrades = 0): number {
	const earning = Math.min(bank, upgrades * ECONOMY.bankUpgradeCovers);
	return (earning * ECONOMY.bankInterestPerDay * HOUR_MS) / DAY_MS;
}

/** A stored record can lack any of these, since Mongoose adds defaults only when it writes one. */
type Earner = Partial<Pick<EconomyAccount, "house" | "businesses" | "pet" | "bank" | "bankUpgrades">>;

/** Everything an account earns an hour without its owner doing anything, with the interest's fraction. */
export function hourlyIncome(account: Earner, now = Date.now()): number {
	const house = account.house ? (findHouse(account.house.houseId)?.income ?? 0) : 0;
	const businesses = (account.businesses ?? []).map(({ businessId }) => findBusiness(businessId)?.income ?? 0);

	return (
		house +
		businesses.reduce((sum, income) => sum + income, 0) +
		petIncome(account.pet, now) +
		bankInterest(account.bank ?? 0, account.bankUpgrades)
	);
}
