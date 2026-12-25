import { RAID_LIMITS, raidHasWork, type RaidSettings } from "@testify/shared";
import { type TFunction } from "i18next";
import { formatLength } from "@/lib/intl";
import { numberIn } from "@/lib/numberIn";

export const AGE_UNITS = { minutes: 1, hours: 60, days: 1_440 } as const;

export type AgeUnit = keyof typeof AGE_UNITS;

/** The largest unit the minutes divide into whole, so a stored 1,440 reads as 1 day and 90 as 90 minutes. */
export function ageParts(minutes: number): { value: number; unit: AgeUnit } {
	if (minutes > 0 && minutes % AGE_UNITS.days === 0) return { value: minutes / AGE_UNITS.days, unit: "days" };
	if (minutes > 0 && minutes % AGE_UNITS.hours === 0) return { value: minutes / AGE_UNITS.hours, unit: "hours" };
	return { value: minutes, unit: "minutes" };
}

/** What was typed, in minutes, or null for anything but a whole number within Discord's longest timeout. */
export function ageMinutes(raw: string, unit: AgeUnit): number | null {
	const value = numberIn(raw, 0, Number.MAX_SAFE_INTEGER);
	if (value === null) return null;
	const minutes = value * AGE_UNITS[unit];
	return minutes <= RAID_LIMITS.maxAccountAgeMinutes ? minutes : null;
}

export function raidSummary(
	settings: Pick<RaidSettings, "enabled" | "minAccountAgeMinutes" | "alertChannelId">,
	channel: string,
	t: TFunction,
): string {
	if (!settings.enabled || !raidHasWork(settings)) return t("raid.summaryOff");

	const minutes = settings.minAccountAgeMinutes;
	const age = formatLength(minutes * 60_000);
	if (settings.alertChannelId === null) return t("raid.summaryHold", { age });
	return minutes === 0 ? t("raid.summaryAlert", { channel }) : t("raid.summaryHoldAlert", { age, channel });
}
