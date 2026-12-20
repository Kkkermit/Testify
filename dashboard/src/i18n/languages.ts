/** The website's languages, kept apart from the i18next setup so the build's pre-renderer can read them without it. */

export const LOCALES = ["en", "de", "es", "fr", "it", "ja", "nl", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
	en: "English",
	de: "Deutsch",
	es: "Español",
	fr: "Français",
	it: "Italiano",
	ja: "日本語",
	nl: "Nederlands",
	ru: "Русский",
};

export function isLocale(value: unknown): value is Locale {
	return LOCALES.some((locale) => locale === value);
}

/** Where each language's home page is: English at the root, and every other language under its own code. */
export function homePath(locale: Locale): string {
	return locale === "en" ? "/" : `/${locale}`;
}

/** The language a language home's address names, such as `fr` for `/fr`; null for the root and every other page. */
export function languageOfAddress(pathname: string): Exclude<Locale, "en"> | null {
	const code = /^\/([a-z]{2})\/?$/.exec(pathname)?.[1];
	return isLocale(code) && code !== "en" ? code : null;
}
