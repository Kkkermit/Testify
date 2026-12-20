import { type LanguageDetectorModule } from "i18next";
import { i18next, readableTag } from "@/i18n";

afterEach(async () => {
	window.history.pushState({}, "", "/");
	localStorage.removeItem("testify:locale");
	await i18next.changeLanguage("en");
});

/** A search engine sends a French reader to `/fr`, which must open in French whatever that browser chose before. */
describe("the language a page opens in", () => {
	const detected = (): string | undefined => {
		const found = (i18next.services.languageDetector as LanguageDetectorModule).detect();
		return typeof found === "string" ? found : found?.[0];
	};

	it("is a language home's own before the stored choice, and the stored choice everywhere else", () => {
		localStorage.setItem("testify:locale", "de");
		const cases: [path: string, language: string][] = [
			["/fr", "fr"],
			["/ja/", "ja"],
			["/", "de"],
			["/docs", "de"],
			["/en", "de"],
			["/fr/docs", "de"],
		];

		const wrong = cases.filter(([path, language]) => {
			window.history.pushState({}, "", path);
			return detected() !== language;
		});
		expect(wrong).toEqual([]);
	});
});

/** Chromium on a POSIX host reports `en-US@posix`, and an `Intl` formatter built from that throws. */
describe("a language tag the browser cannot format in", () => {
	it("is read as the tag it means", () => {
		const cases: [reported: string, read: string][] = [
			["en-US@posix", "en-US"],
			["de_DE", "de-DE"],
			["fr", "fr"],
			["", "en"],
			["not a tag", "en"],
		];

		expect(cases.filter(([reported, read]) => readableTag(reported) !== read)).toEqual([]);
	});

	/** i18next 27 treats an empty translation as missing, which gave Japanese English's space between sentences. */
	it("keeps a translation that is deliberately empty", async () => {
		await i18next.changeLanguage("ja");

		expect(i18next.t("common.sentenceSeparator")).toBe("");
	});

	it("still groups a count's digits, and marks the page with the language it is written in", async () => {
		await i18next.changeLanguage("en-US@posix");

		expect(i18next.t("common.memberCount", { count: 1234 })).toBe("1,234 members");
		expect(document.documentElement.lang).toBe("en");
	});
});
