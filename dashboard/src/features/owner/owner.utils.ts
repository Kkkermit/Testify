import {
	ANALYTICS_PROBLEMS,
	ANALYTICS_WINDOWS,
	LOG_LEVELS,
	OWNER_GUILD_FILTERS,
	OWNER_GUILD_SORTS,
	snowflake,
	type AnalyticsProblem,
	type AnalyticsWindow,
	type CommandUsageRow,
	type OwnerGuildFilter,
	type OwnerGuildSort,
	type ReportedLogLevel,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { navigationFor } from "@/config/navigation";
import { categoryLabel } from "@/features/commands/categories.labels";
import { type TranslationKey } from "@/i18n";
import { ApiError } from "@/lib/api";
import { dayAndMonth } from "@/lib/datetime";
import { formatNumber, formatPercent, formatUnit, NO_FIGURE } from "@/lib/intl";
import { oneOf } from "@/lib/oneOf";

export const WINDOWS = ANALYTICS_WINDOWS.map((days) => ({ value: days, label: `${String(days)}d` }));

export function windowFrom(raw: string | null): AnalyticsWindow {
	const parsed = Number(raw);
	return ANALYTICS_WINDOWS.find((option) => option === parsed) ?? 30;
}

export function levelFrom(raw: string | null): ReportedLogLevel {
	return oneOf(LOG_LEVELS, raw, "trace");
}

export const countOrDash = (count: number | null | undefined): string =>
	count === null || count === undefined ? NO_FIGURE : formatNumber(count);

export const shareOrDash = (share: number | null): string => (share === null ? NO_FIGURE : formatPercent(share, 1));

export function percent(part: number, whole: number): string {
	return formatPercent(part, Math.max(whole, 0));
}

export function shortDay(day: string): string {
	const at = new Date(`${day}T00:00:00.000Z`);
	if (Number.isNaN(at.getTime())) return day;

	return dayAndMonth(at.toISOString());
}

export function isSnowflake(value: string): boolean {
	return snowflake.safeParse(value).success;
}

const SCREEN_LABELS: ReadonlyMap<string, TranslationKey> = new Map([
	...navigationFor({ guild: { id: ":guildId", name: "" }, isOwner: true, mayGrant: true })
		.flatMap((group) => [...group.items, ...(group.sections ?? []).flatMap((section) => section.items)])
		.map((item): [string, TranslationKey] => [item.to, item.labelKey]),
	["/account", "nav.account"],
	["/appearance", "nav.appearance"],
	["/appeals", "appeals.title"],
	["/guilds/compare", "nav.compare"],
	["/commands", "nav.commands"],
]);

/** A screen by its name in the sidebar, or its parent's for a page inside one; its route if neither has a name. */
export function screenLabel(route: string, t: TFunction): string {
	for (let path = route; path !== ""; path = path.slice(0, path.lastIndexOf("/"))) {
		const key = SCREEN_LABELS.get(path);
		if (key !== undefined) return t(key);
	}

	return route;
}

export function guildSortFrom(raw: string | null): OwnerGuildSort {
	return oneOf(OWNER_GUILD_SORTS, raw, "members");
}

export const GUILD_SORT_LABELS: Record<OwnerGuildSort, TranslationKey> = {
	members: "owner.sortMembers",
	fewest: "owner.sortFewest",
	newest: "owner.sortNewest",
	oldest: "owner.sortOldest",
	commands: "owner.sortCommands",
	quietest: "owner.sortQuietest",
	dashboard: "owner.sortDashboard",
	name: "owner.sortName",
};

export function guildFilterFrom(raw: string | null): OwnerGuildFilter {
	return oneOf(OWNER_GUILD_FILTERS, raw, "all");
}

export function snowflakeFrom(raw: string | null): string | null {
	return raw !== null && isSnowflake(raw) ? raw : null;
}

export function formatMs(ms: number): string {
	return ms < 1_000
		? formatUnit(ms, "millisecond")
		: formatUnit(ms / 1_000, "second", { digits: 1, display: "narrow" });
}

/** Merged into what is there rather than replacing it, or a change on one tab would drop `?tab=`. */
export function searchWith(current: URLSearchParams, changes: Record<string, string | null>): string {
	const merged = new URLSearchParams(current);
	for (const [key, value] of Object.entries(changes)) {
		if (value === null) merged.delete(key);
		else merged.set(key, value);
	}
	return `?${merged.toString()}`;
}

interface UsageBar {
	id: string;
	label: string;
	sub?: string;
	count: number;
}

export function commandBar(row: CommandUsageRow, t: TFunction): UsageBar {
	const category = categoryLabel(row.category, t);

	return {
		id: row.command,
		label: row.menu ? row.command : `/${row.command}`,
		sub: row.failures > 0 ? t("owner.categoryFailed", { category, failed: row.failures }) : category,
		count: row.count,
	};
}

export function surfaceBars(surfaces: { slash: number; prefix: number }, t: TFunction): UsageBar[] {
	return [
		{ id: "slash", label: t("owner.slashCommands"), count: surfaces.slash },
		{ id: "prefix", label: t("owner.prefixCommands"), count: surfaces.prefix },
	];
}

export function analyticsProblemOf(error: unknown): AnalyticsProblem | null {
	if (!(error instanceof ApiError)) return null;
	return ANALYTICS_PROBLEMS.find((problem) => error.code === `analytics_${problem}`) ?? null;
}

/** Only an http or https origin becomes a link. */
export function collectorPage(collector: string, path = ""): string | null {
	return /^https?:\/\/[^/\s]+$/.test(collector) ? `${collector}${path}` : null;
}

export const serverButtonId = (guildId: string): string => `server-${guildId}`;
