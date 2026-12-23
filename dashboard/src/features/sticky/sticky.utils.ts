import { STICKY_LIMITS } from "@testify/shared";
import { type TFunction } from "i18next";

export const CAP_RANGE = { min: STICKY_LIMITS.minCap, max: STICKY_LIMITS.maxCap };

export function capAllowed(cap: number): boolean {
	return Number.isInteger(cap) && cap >= CAP_RANGE.min && cap <= CAP_RANGE.max;
}

export function stickySummary(count: number, t: TFunction): string {
	return count === 0 ? t("sticky.summaryNone") : t("sticky.summary", { count });
}
