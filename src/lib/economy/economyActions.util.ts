import { ECONOMY, ECONOMY_COOLDOWN_FIELDS, ECONOMY_COOLDOWNS } from "@config/constants";
import {
	adjustWallet,
	claimCooldown,
	claimDailySlot,
	findAccount,
	fitBankUpgrade,
	getOrCreateAccount,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { readyAt } from "@lib/economy/cooldowns.util";
import { BANK_UPGRADE_FITTED, findShopItem } from "@lib/economy/shop.util";
import { formatDuration, formatNumber } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** Economy actions that more than one surface performs. */

interface DailyResult {
	claimed: boolean;
	/** Ready-to-show sentence, whether it succeeded or not. */
	message: string;
	reward?: number;
	streak?: number;
}

const alreadyClaimed = (readyAt: number, now: number): DailyResult => ({
	claimed: false,
	message: `You have already claimed today. Come back in **${formatDuration(readyAt - now)}**.`,
});

export async function claimDaily(guildId: string, userId: string, now = Date.now()): Promise<DailyResult> {
	const account = await getOrCreateAccount(guildId, userId);
	const lastDaily = account.lastDaily ?? null;

	if (lastDaily !== null && now < lastDaily.getTime() + ECONOMY_COOLDOWNS.daily) {
		return alreadyClaimed(lastDaily.getTime() + ECONOMY_COOLDOWNS.daily, now);
	}

	// A gap of more than two days breaks the streak.
	const continues = lastDaily !== null && now - lastDaily.getTime() < ECONOMY_COOLDOWNS.daily * 2;
	const streak = continues ? Math.min(account.dailyStreak + 1, ECONOMY.dailyStreakCap) : 1;
	const reward = atRate(ECONOMY.dailyBase + streak * ECONOMY.dailyStreakBonus, (await getTuning(guildId)).payRate);

	// The claim is taken before the money moves, so a second press that read the same day is the one refused.
	if (!(await claimDailySlot(guildId, userId, lastDaily, new Date(now), streak))) {
		return alreadyClaimed(now + ECONOMY_COOLDOWNS.daily, now);
	}
	await adjustWallet(guildId, userId, reward);

	return {
		claimed: true,
		reward,
		streak,
		message: `You collected **${formatNumber(reward)}** — day **${streak}** of your streak.`,
	};
}

export function dailyReady(lastDaily: Date | null, now = Date.now()): boolean {
	return lastDaily === null || now >= lastDaily.getTime() + ECONOMY_COOLDOWNS.daily;
}

interface UseResult {
	used: boolean;
	message: string;
	reward?: number;
}

/** Goes on a tool's trip, or fits a bank upgrade, for the Use button on each inventory row. */
export async function useItem(
	guildId: string,
	userId: string,
	itemId: string,
	roll: (min: number, max: number) => number,
	now = Date.now(),
): Promise<UseResult> {
	const definition = findShopItem(itemId);
	if (!definition) return { used: false, message: `There is no item with the id \`${itemId}\`.` };
	if (!definition.usable) return { used: false, message: `${definition.name} is not something you can use.` };

	const { name, emoji, trip } = definition;
	const account = await findAccount(guildId, userId);
	if (!account?.inventory.some((item) => item.itemId === itemId && item.quantity > 0)) {
		return { used: false, message: `You do not own a ${name}.` };
	}

	if (trip === undefined) {
		return (await fitBankUpgrade(guildId, userId, itemId))
			? { used: true, message: `${emoji} ${BANK_UPGRADE_FITTED}` }
			: { used: false, message: `Your bank already has all ${String(ECONOMY.bankUpgradeMax)} upgrades.` };
	}

	const ready = readyAt(account, trip.cooldown);
	if (now < ready) {
		return { used: false, message: `You can use your ${name} again in **${formatDuration(ready - now)}**.` };
	}

	// The cooldown is claimed before the money moves, so two presses at once cannot both be paid.
	const last = account[ECONOMY_COOLDOWN_FIELDS[trip.cooldown]] ?? null;
	if (!(await claimCooldown(guildId, userId, trip.cooldown, last, new Date(now)))) {
		return { used: false, message: `You have only just used your ${name}.` };
	}

	const reward = roll(trip.min, trip.max);
	await adjustWallet(guildId, userId, reward);

	return { used: true, reward, message: `${emoji} ${trip.verb} — **${formatNumber(reward)}**.` };
}
