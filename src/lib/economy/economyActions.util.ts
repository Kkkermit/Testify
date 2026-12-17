import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	adjustWallet,
	claimDailySlot,
	getOrCreateAccount,
	removeInventoryItem,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { findShopItem } from "@lib/economy/shop.util";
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

type Closable = Pick<
	EconomyAccount,
	"createdAt" | "lastDaily" | "lastWorked" | "lastBegged" | "lastHeist" | "lastRobbed"
>;

/** A missing or unreadable date counts as long past, as an account from before the field was kept is. */
function after(date: Date | null | undefined, waitMs: number): number {
	const time = date === null || date === undefined ? Number.NaN : new Date(date).getTime();
	return Number.isFinite(time) ? time + waitMs : 0;
}

/**
 * When an account may be closed: a day after it opened, and once every cooldown has run, since a new account gets
 * the starting wallet and forgets every cooldown, so opening and closing could otherwise print money without end.
 */
export function closableAt(account: Closable): number {
	return Math.max(
		after(account.createdAt, ECONOMY_COOLDOWNS.daily),
		after(account.lastDaily, ECONOMY_COOLDOWNS.daily),
		after(account.lastWorked, ECONOMY_COOLDOWNS.work),
		after(account.lastBegged, ECONOMY_COOLDOWNS.beg),
		after(account.lastHeist, ECONOMY_COOLDOWNS.heist),
		after(account.lastRobbed, ECONOMY_COOLDOWNS.rob),
	);
}

export const USE_OUTCOMES: Record<string, { verb: string; min: number; max: number }> = {
	fishing_rod: { verb: "You cast a line and reeled in a decent haul", min: 100, max: 900 },
	hunting_rifle: { verb: "You went hunting and came back with something worth selling", min: 250, max: 1_800 },
	bank_upgrade: { verb: "You upgraded your bank and found some forgotten change inside", min: 0, max: 0 },
};

interface UseResult {
	used: boolean;
	message: string;
	reward?: number;
}

/** Consumes one of an item and pays out, for the Use button on each inventory row. */
export async function useItem(
	guildId: string,
	userId: string,
	itemId: string,
	roll: (min: number, max: number) => number,
): Promise<UseResult> {
	const definition = findShopItem(itemId);
	if (!definition) return { used: false, message: `There is no item with the id \`${itemId}\`.` };
	if (!definition.usable) return { used: false, message: `${definition.name} is not something you can use.` };

	// Removing first means a failed decrement cannot still pay out.
	const consumed = await removeInventoryItem(guildId, userId, itemId, 1);
	if (!consumed) return { used: false, message: `You do not own a ${definition.name}.` };

	const outcome = USE_OUTCOMES[itemId];
	const reward = outcome && outcome.max > 0 ? roll(outcome.min, outcome.max) : 0;
	if (reward > 0) await adjustWallet(guildId, userId, reward);

	return {
		used: true,
		reward,
		message:
			outcome && reward > 0
				? `${definition.emoji} ${outcome.verb} — **${formatNumber(reward)}**.`
				: `${definition.emoji} ${definition.useDescription ?? "Nothing much happened."}`,
	};
}
