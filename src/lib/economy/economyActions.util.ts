import { ECONOMY, ECONOMY_COOLDOWN_FIELDS, ECONOMY_COOLDOWNS } from "@config/constants";
import {
	claimCooldown,
	claimDailySlot,
	findAccount,
	fitBankUpgrade,
	getOrCreateAccount,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { readyAt } from "@lib/economy/cooldowns.util";
import { BANK_UPGRADE_FITTED, findShopItem } from "@lib/economy/shop.util";
import { discordTime, formatNumber } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** Economy actions that more than one surface performs. */

interface DailyResult {
	claimed: boolean;
	/** Ready-to-show sentence, whether it succeeded or not. */
	message: string;
	reward?: number;
	streak?: number;
}

const alreadyClaimed = (ready: number): DailyResult => ({
	claimed: false,
	message: `You have already claimed today. Come back ${discordTime(ready, "R")}.`,
});

export async function claimDaily(guildId: string, userId: string, now = Date.now()): Promise<DailyResult> {
	const account = await getOrCreateAccount(guildId, userId);
	const ready = readyAt(account, "daily");
	if (now < ready) return alreadyClaimed(ready);

	const lastDaily = account.lastDaily ?? null;
	// A gap of more than two days breaks the streak.
	const continues = lastDaily !== null && now - lastDaily.getTime() < ECONOMY_COOLDOWNS.daily * 2;
	const streak = continues ? Math.min(account.dailyStreak + 1, ECONOMY.dailyStreakCap) : 1;
	const reward = atRate(ECONOMY.dailyBase + streak * ECONOMY.dailyStreakBonus, (await getTuning(guildId)).payRate);

	if (!(await claimDailySlot(guildId, userId, lastDaily, new Date(now), streak, reward))) {
		return alreadyClaimed(now + ECONOMY_COOLDOWNS.daily);
	}

	return {
		claimed: true,
		reward,
		streak,
		message: `You collected **${formatNumber(reward)}** — day **${streak}** of your streak.`,
	};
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
	if (!definition) return { used: false, message: "That item is no longer in the shop, so it cannot be used." };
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
		return { used: false, message: `You can use your ${name} again ${discordTime(ready, "R")}.` };
	}

	const last = account[ECONOMY_COOLDOWN_FIELDS[trip.cooldown]] ?? null;
	const reward = roll(trip.min, trip.max);
	if (!(await claimCooldown(guildId, userId, trip.cooldown, last, new Date(now), { wallet: reward }))) {
		return { used: false, message: `You have only just used your ${name}.` };
	}

	return { used: true, reward, message: `${emoji} ${trip.verb} — **${formatNumber(reward)}**.` };
}
