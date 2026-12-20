import i18next, { type ParseKeys } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import resourcesToBackend from "i18next-resources-to-backend";
import { initReactI18next } from "react-i18next";
import { isLocale, languageOfAddress, LOCALES } from "@/i18n/languages";
import en from "@/i18n/locales/en.json";
import { BUILT_IN_BOT_NAME } from "@/lib/brand";
import { formatNumber } from "@/lib/intl";

export { homePath, isLocale, languageOfAddress, type Locale, LOCALE_NAMES, LOCALES } from "@/i18n/languages";

export type TranslationKey = ParseKeys<"translation">;

const LOCALE_STORAGE_KEY = "testify:locale";

const BOT_NAMED = "botNamed";

/** A browser's language as a tag `Intl` accepts: Chromium on a POSIX host reports `en-US@posix`, which throws. */
export function readableTag(language: string): string {
	const tag = language.split("@")[0]?.replace(/_/g, "-") ?? "";
	try {
		return Intl.getCanonicalLocales(tag)[0] ?? "en";
	} catch {
		return "en";
	}
}

const lazyDictionaries = resourcesToBackend(
	async (language: string) => (await import(`./locales/${language}.json`)) as { default: Record<string, unknown> },
);

const detector = new LanguageDetector();
// A language home's address outranks a stored choice, so a link to `/fr` opens in French for everybody.
detector.addDetector({
	name: "address",
	lookup: () =>
		typeof window === "undefined" ? undefined : (languageOfAddress(window.location.pathname) ?? undefined),
});

void i18next
	.use(lazyDictionaries)
	.use(detector)
	.use(initReactI18next)
	.init({
		resources: { en: { translation: en } },
		// The bundled English stays authoritative while a lazy dictionary is still in flight.
		partialBundledLanguages: true,
		fallbackLng: "en",
		// Japanese joins sentences with nothing, so an empty translation is a translation, not a gap.
		returnEmptyString: true,
		supportedLngs: [...LOCALES],
		// `es-419` and `de-AT` should get Spanish and German rather than falling through to English.
		nonExplicitSupportedLngs: true,
		detection: {
			order: ["address", "localStorage", "navigator"],
			lookupLocalStorage: LOCALE_STORAGE_KEY,
			caches: ["localStorage"],
			convertDetectedLanguage: readableTag,
		},
		interpolation: {
			// React escapes before anything reaches the DOM, and escaping twice mangles an apostrophe.
			escapeValue: false,
			defaultVariables: { bot: BUILT_IN_BOT_NAME },
		},
		react: { bindI18n: `languageChanged ${BOT_NAMED}` },
	});

export function currentBotName(): string {
	const name: unknown = i18next.options.interpolation?.defaultVariables?.bot;
	return typeof name === "string" ? name : BUILT_IN_BOT_NAME;
}

export function nameTheBot(name: string): void {
	const variables = i18next.options.interpolation?.defaultVariables;
	if (variables === undefined || variables.bot === name) return;

	variables.bot = name;
	// A tick later, or a component re-subscribing in the same commit as the answer never hears it.
	queueMicrotask(() => i18next.emit(BOT_NAMED));
}

// `{{count, number}}` is written by the same formatter as every other number, in a locale the browser accepts.
i18next.services.formatter?.add("number", (value: unknown) =>
	typeof value === "number" ? formatNumber(value) : String(value),
);

/** i18next does not set `lang`, and a screen reader needs it to read each language in its own voice. */
function markDocumentLanguage(): void {
	document.documentElement.lang = isLocale(i18next.resolvedLanguage) ? i18next.resolvedLanguage : "en";
}

i18next.on("languageChanged", markDocumentLanguage);
if (typeof document !== "undefined") markDocumentLanguage();

export { i18next };
