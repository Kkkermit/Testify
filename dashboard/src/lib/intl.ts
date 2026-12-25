import i18next from "i18next";

type Unit = "byte" | "kilobyte" | "megabyte" | "millisecond" | "second" | "minute" | "hour" | "day";

/** English is written the British way, `30 Jul 2026` and `1,234`, which no reader can misread as a month first. */
export function formattingLocale(): string {
	const language = i18next.resolvedLanguage ?? "en";
	return language === "en" ? "en-GB" : language;
}

const formatters = new Map<string, Intl.NumberFormat>();

function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
	const locale = formattingLocale();
	const key = `${locale} ${JSON.stringify(options)}`;
	const known = formatters.get(key);
	if (known !== undefined) return known;

	const made = new Intl.NumberFormat(locale, options);
	formatters.set(key, made);
	return made;
}

const languageNames = new Map<string, Intl.DisplayNames>();

/** `German`, for a language tag Discord reports; the tag itself when the browser has no name for it. */
export function languageName(tag: string): string {
	const locale = formattingLocale();
	let names = languageNames.get(locale);
	if (names === undefined) {
		names = new Intl.DisplayNames([locale], { type: "language" });
		languageNames.set(locale, names);
	}
	try {
		return names.of(tag) ?? tag;
	} catch {
		return tag;
	}
}

/** Shown for a figure that could not be read, which is not the same as zero. */
export const NO_FIGURE = "—";

export function formatNumber(value: number): string {
	return numberFormat({}).format(value);
}

export function formatPercent(part: number, whole: number, { digits }: { digits?: number } = {}): string {
	const decimals =
		digits === undefined
			? { maximumFractionDigits: 1 }
			: { minimumFractionDigits: digits, maximumFractionDigits: digits };
	return numberFormat({ style: "percent", ...decimals }).format(whole === 0 ? 0 : part / whole);
}

export function formatUnit(
	value: number,
	unit: Unit,
	{ digits = 0, display = "short" }: { digits?: number; display?: "short" | "narrow" | "long" } = {},
): string {
	return numberFormat({ style: "unit", unit, unitDisplay: display, maximumFractionDigits: digits }).format(value);
}

const LENGTHS = [
	["day", 86_400_000],
	["hour", 3_600_000],
	["minute", 60_000],
] as const;

/** A length in the largest unit it divides into whole, so an hour and a half is still "90 minutes". */
export function formatLength(ms: number): string {
	const [unit, size] = LENGTHS.find(([, each]) => ms > 0 && ms % each === 0) ?? (["second", 1_000] as const);
	return formatUnit(ms / size, unit, { display: "long" });
}
