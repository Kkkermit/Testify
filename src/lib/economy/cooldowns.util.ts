import { ECONOMY_COOLDOWN_FIELDS, ECONOMY_COOLDOWNS, type EconomyCooldownKey } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";

type Cooldowns = Pick<EconomyAccount, (typeof ECONOMY_COOLDOWN_FIELDS)[EconomyCooldownKey]>;

/** A missing or unreadable date counts as long past, as an account from before the field was kept is. */
function after(date: Date | null | undefined, waitMs: number): number {
	const time = date === null || date === undefined ? Number.NaN : new Date(date).getTime();
	return Number.isFinite(time) ? time + waitMs : 0;
}

export function readyAt(account: Cooldowns, key: EconomyCooldownKey): number {
	return after(account[ECONOMY_COOLDOWN_FIELDS[key]], ECONOMY_COOLDOWNS[key]);
}

/**
 * When an account may be closed: a day after it opened, and once every cooldown has run, since a new account gets
 * the starting wallet and forgets every cooldown, so opening and closing could otherwise print money without end.
 */
export function closableAt(account: Cooldowns & Pick<EconomyAccount, "createdAt">): number {
	const keys = Object.keys(ECONOMY_COOLDOWNS) as EconomyCooldownKey[];
	return Math.max(after(account.createdAt, ECONOMY_COOLDOWNS.daily), ...keys.map((key) => readyAt(account, key)));
}
