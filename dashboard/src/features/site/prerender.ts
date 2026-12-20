import commandList from "@repo/docs/commands.md?raw";
import { createInstance, type TFunction } from "i18next";
import { commandTotal } from "@/features/docs/commandList.utils";
import { DOC_PAGES } from "@/features/docs/docs.pages";
import { type PrerenderedPage } from "@/features/docs/prerender";
import { FEATURES, QUESTIONS, SELF_HOST_STEPS, START_EXAMPLES } from "@/features/site/landing.content";
import { homePath, type Locale, LOCALE_NAMES, LOCALES } from "@/i18n/languages";
import de from "@/i18n/locales/de.json";
import en from "@/i18n/locales/en.json";
import es from "@/i18n/locales/es.json";
import fr from "@/i18n/locales/fr.json";
import italian from "@/i18n/locales/it.json";
import ja from "@/i18n/locales/ja.json";
import nl from "@/i18n/locales/nl.json";
import ru from "@/i18n/locales/ru.json";
import { escapeHtml } from "@/lib/html";
import { titleOf } from "@/lib/title";

/** What only the running bot knows, which the server writes in: its name, its prefix and its invite. */
const BOT = "{bot}";
const PREFIX = "{prefix}";
const INVITE = "{invite}";

const DICTIONARIES: Record<Locale, object> = { en, de, es, fr, it: italian, ja, nl, ru };

/** The docs pages the README's opening led to, which the landing page itself does not link. */
const FURTHER_READING = ["features", "compared-with-mee6-dyno-and-carl-bot"];

/** The tags a translation marks for `Trans`, as the HTML each one stands for. */
const TAGS: Record<string, readonly [string, string]> = {
	code: ["<code>", "</code>"],
	privacy: ['<a href="/privacy">', "</a>"],
};

/** A translation as HTML: escaped, with the tags `Trans` would draw turned back into elements. */
function rich(text: string): string {
	return escapeHtml(text).replace(
		/&lt;(\/?)(code|privacy)&gt;/g,
		(_tag, close: string, name: string) => TAGS[name]?.[close === "" ? 0 : 1] ?? "",
	);
}

/** Left out by the server when Discord has not yet said which application the bot is. */
function inviteLink(label: string): string {
	return `<!--invite--><a href="${INVITE}">${escapeHtml(label)}</a><!--/invite-->`;
}

/** The same i18next the app runs, so plurals and placeholders come out as the page draws them. */
function translators(): (locale: Locale) => TFunction {
	const i18n = createInstance();
	void i18n.init({
		resources: Object.fromEntries(LOCALES.map((locale) => [locale, { translation: DICTIONARIES[locale] }])),
		lng: "en",
		fallbackLng: "en",
		supportedLngs: [...LOCALES],
		initAsync: false,
		returnEmptyString: true,
		interpolation: { escapeValue: false, defaultVariables: { bot: BOT } },
	});
	return (locale) => i18n.getFixedT(locale);
}

interface Release {
	repository: string;
	version: string;
}

function homeHtml(t: TFunction, here: Locale, release: Release): string {
	const total = commandTotal(commandList);
	const cards = FEATURES.map((feature) => {
		const commands = feature.commands.map((command) => `<li><code>/${escapeHtml(command)}</code></li>`).join("");
		return [
			`<li><h3>${escapeHtml(t(feature.titleKey))}</h3>`,
			`<p>${escapeHtml(t(feature.bodyKey))}</p>`,
			`<ul aria-label="${escapeHtml(t("landing.features.commandsLabel"))}">${commands}</ul></li>`,
		].join("");
	});
	const steps = [
		{
			title: t("landing.start.addTitle"),
			body: escapeHtml(t("landing.start.addBody")),
			after: `<p>${inviteLink(t("landing.invite"))}</p>`,
		},
		{
			title: t("landing.start.setupTitle"),
			body: rich(t("landing.start.setupBody", { example: START_EXAMPLES.setup })),
			after: "",
		},
		{
			title: t("landing.start.useTitle"),
			body: rich(t("landing.start.useBody", { command: START_EXAMPLES.member, prefix: PREFIX })),
			after: "",
		},
	].map((step) => `<li><h3>${escapeHtml(step.title)}</h3><p>${step.body}</p>${step.after}</li>`);
	const questions = QUESTIONS.map(
		(question) => `<h3>${escapeHtml(t(question.questionKey))}</h3><p>${rich(t(question.answerKey))}</p>`,
	);
	const selfHost = SELF_HOST_STEPS.map(
		(step) => `<li><a href="/docs/${step.slug}">${escapeHtml(t(step.labelKey))}</a></li>`,
	);
	const repository = escapeHtml(release.repository);
	const further = FURTHER_READING.map((slug) => {
		const page = DOC_PAGES.find((candidate) => candidate.slug === slug);
		if (page === undefined) throw new Error(`No docs page is called ${slug}.`);
		return { href: `/docs/${slug}`, text: t(page.titleKey) };
	});
	const more = [
		{ href: "/docs", text: t("site.docs") },
		...further,
		{ href: "/terms", text: t("site.terms") },
		{ href: "/privacy", text: t("site.privacy") },
	].map((link) => `<li><a href="${link.href}">${escapeHtml(link.text)}</a></li>`);
	const languages = LOCALES.map((locale) => {
		const current = locale === here ? ' aria-current="true"' : "";
		return `<li><a href="${homePath(locale)}" hreflang="${locale}" lang="${locale}"${current}>${escapeHtml(LOCALE_NAMES[locale])}</a></li>`;
	});

	return [
		"<main>",
		`<section><p>${escapeHtml(t("landing.eyebrow"))}</p>`,
		`<h1>${escapeHtml(t("landing.title"))}</h1>`,
		`<p>${escapeHtml(t("landing.lede"))}</p>`,
		`<p>${inviteLink(t("landing.invite"))} <a href="/docs">${escapeHtml(t("landing.runYourOwn"))}</a></p></section>`,
		`<section><h2>${escapeHtml(t("landing.featuresTitle"))}</h2><ul>${cards.join("")}</ul>`,
		total === null
			? ""
			: `<p><a href="/docs/commands">${escapeHtml(t("landing.allCommands", { count: total }))}</a></p>`,
		"</section>",
		`<section><h2>${escapeHtml(t("landing.start.title"))}</h2><ol>${steps.join("")}</ol></section>`,
		`<section><h2>${escapeHtml(t("landing.faq.title"))}</h2>${questions.join("")}`,
		`<p><a href="/docs/faq">${escapeHtml(t("landing.faq.more"))}</a></p></section>`,
		`<section><h2>${escapeHtml(t("landing.selfHost.title"))}</h2><p>${escapeHtml(t("landing.selfHost.body"))}</p>`,
		`<ol>${selfHost.join("")}</ol></section>`,
		`<section><h2>${escapeHtml(t("landing.source.title"))}</h2>`,
		`<p>${escapeHtml(t("landing.source.body", { version: release.version }))}</p>`,
		`<p><a href="${repository}" rel="noreferrer">${escapeHtml(t("landing.source.browse"))}</a></p></section>`,
		`<nav aria-label="${escapeHtml(t("site.nav"))}"><ul>${more.join("")}`,
		`<li><a href="${repository}" rel="noreferrer">${escapeHtml(t("site.github"))}</a></li></ul></nav>`,
		`<nav aria-label="${escapeHtml(t("appearance.language"))}"><ul>${languages.join("")}</ul></nav>`,
		"</main>",
	].join("");
}

/**
 * The home page in every language, each from the strings the landing page draws in that language, at `/` for English
 * and `/<code>` for the rest, each naming all of them as its versions.
 */
export function prerenderHomes(release: Release): Record<string, PrerenderedPage> {
	const translate = translators();
	const alternates = {
		...Object.fromEntries(LOCALES.map((locale) => [locale, homePath(locale)])),
		"x-default": homePath("en"),
	};

	return Object.fromEntries(
		LOCALES.map((locale) => {
			const t = translate(locale);
			const page: PrerenderedPage = {
				title: titleOf(t("landing.pageTitle"), BOT),
				description: t("landing.description"),
				html: homeHtml(t, locale, release),
				lang: locale,
				alternates,
			};
			return [homePath(locale), page];
		}),
	);
}
