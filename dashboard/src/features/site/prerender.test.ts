import { FEATURES } from "@/features/site/landing.content";
import { prerenderHomes } from "@/features/site/prerender";
import { type Locale, LOCALE_NAMES, LOCALES } from "@/i18n/languages";
import de from "@/i18n/locales/de.json";
import en from "@/i18n/locales/en.json";
import es from "@/i18n/locales/es.json";
import fr from "@/i18n/locales/fr.json";
// `it` is Jest's own global, so the Italian dictionary is imported under a name that cannot shadow it.
import italian from "@/i18n/locales/it.json";
import ja from "@/i18n/locales/ja.json";
import nl from "@/i18n/locales/nl.json";
import ru from "@/i18n/locales/ru.json";

const REPOSITORY = "https://github.com/Kkkermit/Testify";
const HOMES: Record<Locale, string> = {
	en: "/",
	de: "/de",
	es: "/es",
	fr: "/fr",
	it: "/it",
	ja: "/ja",
	nl: "/nl",
	ru: "/ru",
};
const LANDING: Record<Locale, Pick<typeof en.landing, "pageTitle" | "description" | "title">> = {
	en: en.landing,
	de: de.landing,
	es: es.landing,
	fr: fr.landing,
	it: italian.landing,
	ja: ja.landing,
	nl: nl.landing,
	ru: ru.landing,
};

const homes = prerenderHomes({ repository: REPOSITORY, version: "2.8.0" });
const home = (locale: Locale): string => homes[HOMES[locale]]?.html ?? "";
const lookup = (dictionary: object, key: string): string =>
	String(key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], dictionary));
const decode = (html: string): string =>
	html.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

describe("the home page in every language", () => {
	/** A search engine treats the eight as one page only if each is wholly in its own language and says which it is. */
	it("takes each version's title, description, one heading and language from its own strings", () => {
		const wrong = LOCALES.filter((locale) => {
			const page = homes[HOMES[locale]];
			const strings = LANDING[locale];
			const headings = [...(page?.html ?? "").matchAll(/<h1>([^<]*)<\/h1>/g)].map((match) => decode(match[1] ?? ""));
			return (
				page?.title !== `${strings.pageTitle} · {bot}` ||
				page.description !== strings.description.replace("{{bot}}", "{bot}") ||
				page.lang !== locale ||
				headings.join("|") !== strings.title
			);
		});

		expect(Object.keys(homes)).toEqual(Object.values(HOMES));
		expect(wrong).toEqual([]);
	});

	it("names all eight versions and the English one for any other language, on every version", () => {
		const expected = { ...HOMES, "x-default": "/" };

		expect(
			LOCALES.filter((locale) => JSON.stringify(homes[HOMES[locale]]?.alternates) !== JSON.stringify(expected)),
		).toEqual([]);
	});

	/** The versions are equivalents only while they say the same thing, so each is built the same way from its strings. */
	it("draws every version with the same elements in the same order", () => {
		const shape = (html: string): string => [...html.matchAll(/<(\/?[a-z0-9]+)/g)].map((match) => match[1]).join(" ");
		const english = shape(home("en"));

		expect(LOCALES.filter((locale) => shape(home(locale)) !== english)).toEqual([]);
		expect(english.match(/\bh1\b/g)).toHaveLength(2);
	});

	it("shows the hero, every feature card with its commands, the setup steps and the questions", () => {
		const french = decode(home("fr"));

		const missing = [
			fr.landing.eyebrow,
			fr.landing.lede.replace("{{bot}}", "{bot}"),
			...FEATURES.flatMap((feature) => [
				`<h3>${lookup(fr, feature.titleKey)}</h3>`,
				...feature.commands.map((command) => `<code>/${command}</code>`),
			]),
			fr.landing.start.title,
			fr.landing.start.addTitle,
			"<code>/welcome setup</code>",
			"<code>{prefix}rank</code>",
			fr.landing.faq.costQuestion,
			'<a href="/privacy">',
			'<a href="/docs/faq">',
			'<a href="/docs/requirements">',
		].filter((text) => !french.includes(text));

		expect(missing).toEqual([]);
		expect(french).not.toContain("&lt;");
	});

	/** The invite needs the bot's application id, which only the running bot knows, so the server fills it or drops it. */
	it("leaves the invite links for the server, and links the docs and the repository on every version", () => {
		const missing = LOCALES.filter((locale) => {
			const html = home(locale);
			return (
				!html.includes('<!--invite--><a href="{invite}">') ||
				!html.includes('<a href="/docs">') ||
				!html.includes(`<a href="${REPOSITORY}" rel="noreferrer">`)
			);
		});

		expect(missing).toEqual([]);
	});

	/** A crawler finds the other versions by following links, so each names all eight in their own language. */
	it("links every language's home from every version, by the language's own name", () => {
		const links = LOCALES.map((locale) => `<a href="${HOMES[locale]}" hreflang="${locale}" lang="${locale}"`);
		const wrong = LOCALES.filter((here) => {
			const html = home(here);
			const named = LOCALES.every((locale) =>
				new RegExp(`hreflang="${locale}" lang="${locale}"[^>]*>${LOCALE_NAMES[locale]}</a>`).test(html),
			);
			const current = [...html.matchAll(/hreflang="(\w+)"[^>]* aria-current="true"/g)].map((match) => match[1]);
			return !links.every((link) => html.includes(link)) || !named || current.join() !== here;
		});

		expect(wrong).toEqual([]);
	});
});
