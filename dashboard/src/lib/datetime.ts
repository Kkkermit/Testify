import { formattingLocale, formatUnit } from "@/lib/intl";

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const DATE_TIME: Intl.DateTimeFormatOptions = { ...DATE, hour: "2-digit", minute: "2-digit" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", second: "2-digit" };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };
const HOUR_MINUTE: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
const DAY_MONTH: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", timeZone: "UTC" };
const CALENDAR_DATE: Intl.DateTimeFormatOptions = { ...DATE, timeZone: "UTC" };
const MONTH: Intl.DateTimeFormatOptions = { month: "long", timeZone: "UTC" };
const WEEKDAY_SHORT: Intl.DateTimeFormatOptions = { weekday: "short", timeZone: "UTC" };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const formatters = new Map<string, Intl.DateTimeFormat | Intl.RelativeTimeFormat>();

function formatter<T extends Intl.DateTimeFormat | Intl.RelativeTimeFormat>(
	key: string,
	make: (locale: string) => T,
): T {
	const locale = formattingLocale();
	const known = formatters.get(`${locale} ${key}`);
	if (known !== undefined) return known as T;

	const fresh = make(locale);
	formatters.set(`${locale} ${key}`, fresh);
	return fresh;
}

function parseIso(iso: string): Date | null {
	const at = new Date(iso);
	return Number.isNaN(at.getTime()) ? null : at;
}

function formatIso(iso: string, name: string, options: Intl.DateTimeFormatOptions): string {
	const at = parseIso(iso);
	return at === null ? iso : formatter(name, (locale) => new Intl.DateTimeFormat(locale, options)).format(at);
}

export function shortDate(iso: string): string {
	return formatIso(iso, "date", DATE);
}

export function dateAndTime(iso: string): string {
	return formatIso(iso, "dateTime", DATE_TIME);
}

export function weekdayDate(iso: string): string {
	return formatIso(iso, "weekday", WEEKDAY);
}

export function timeOfDay(iso: string): string {
	return formatIso(iso, "hourMinute", HOUR_MINUTE);
}

/** `1 Aug`, a calendar day by itself, read in UTC because it names a stored day rather than a moment. */
export function dayAndMonth(iso: string): string {
	return formatIso(iso, "dayMonth", DAY_MONTH);
}

/** `1 Aug 2026` for a stored `YYYY-MM-DD` day, read in UTC so a reader west of it never sees the day before. */
export function calendarDate(day: string): string {
	return formatIso(day, "calendarDate", CALENDAR_DATE);
}

/** `Mon`, for an ISO weekday from 1, Monday, to 7. */
export function weekdayName(isoWeekday: number): string {
	// 1 January 2024 was a Monday.
	return formatter("weekdayShort", (locale) => new Intl.DateTimeFormat(locale, WEEKDAY_SHORT)).format(
		Date.UTC(2024, 0, isoWeekday),
	);
}

export function readerTimeZone(): string {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function monthName(month: number): string {
	return formatter("month", (locale) => new Intl.DateTimeFormat(locale, MONTH)).format(Date.UTC(2000, month - 1, 1));
}

export function clockTime(iso: string): string {
	return formatIso(iso, "time", TIME);
}

/** `30/11/2026 14:03:07`, day first in every language, which is how the owner console stamps a log line. */
export function numericDateTime(iso: string): string {
	const at = parseIso(iso);
	if (at === null) return iso;

	const two = (value: number): string => String(value).padStart(2, "0");
	return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${String(at.getFullYear())} ${clockTime(iso)}`;
}

export function since(iso: string, now = Date.now()): string {
	const at = parseIso(iso);
	if (at === null) return iso;

	const elapsed = now - at.getTime();
	if (elapsed < 0) return dateAndTime(iso);
	if (elapsed >= 7 * DAY) return shortDate(iso);

	if (elapsed < MINUTE)
		return formatter("now", (locale) => new Intl.RelativeTimeFormat(locale, { numeric: "auto" })).format(0, "second");

	const ago = formatter("ago", (locale) => new Intl.RelativeTimeFormat(locale, { numeric: "always" }));
	if (elapsed < HOUR) return ago.format(-Math.floor(elapsed / MINUTE), "minute");
	if (elapsed < DAY) return ago.format(-Math.floor(elapsed / HOUR), "hour");
	return ago.format(-Math.floor(elapsed / DAY), "day");
}

export function ahead(ms: number): string {
	const later = formatter("ahead", (locale) => new Intl.RelativeTimeFormat(locale, { numeric: "always" }));
	if (ms < HOUR) return later.format(Math.max(1, Math.round(ms / MINUTE)), "minute");
	if (ms < DAY) return later.format(Math.round(ms / HOUR), "hour");
	return later.format(Math.round(ms / DAY), "day");
}

export function formatUptime(ms: number): string {
	const minutes = Math.floor(ms / MINUTE);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);
	const part = (value: number, unit: "day" | "hour" | "minute"): string =>
		formatUnit(value, unit, { display: "narrow" });

	if (days > 0) return `${part(days, "day")} ${part(hours % 24, "hour")}`;
	if (hours > 0) return `${part(hours, "hour")} ${part(minutes % 60, "minute")}`;

	return part(minutes, "minute");
}
