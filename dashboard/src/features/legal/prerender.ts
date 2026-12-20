import { type LegalDocument, PRIVACY, sectionId, TERMS } from "@/features/legal/legal.content";
import { type TranslationKey } from "@/i18n";
import en from "@/i18n/locales/en.json";
import { calendarDate } from "@/lib/datetime";
import { escapeHtml } from "@/lib/html";
import { titleOf } from "@/lib/title";

/** Where the server writes the running bot's name, since these pages describe whichever copy serves them. */
const BOT = "{bot}";

/** The English the page shows, with the bot's name left for the server to fill. */
function english(key: TranslationKey, values: Record<string, string> = {}): string {
	const value = key
		.split(".")
		.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
	if (typeof value !== "string") throw new Error(`No English for ${key}.`);
	return Object.entries({ bot: BOT, ...values }).reduce(
		(text, [name, filled]) => text.replaceAll(`{{${name}}}`, filled),
		value,
	);
}

/** Where the date goes in the line saying when the text last changed, filled once the rest is escaped. */
const DATE = "{date}";

/** The day the text last changed, as the English page prints it. */
function updatedOn(day: string): string {
	return `<time datetime="${escapeHtml(day)}">${escapeHtml(calendarDate(day))}</time>`;
}

const paragraphs = (keys: readonly TranslationKey[] = []): string =>
	keys.map((key) => `<p>${escapeHtml(english(key))}</p>`).join("");

/** A document as the legal page draws it, less who runs the copy, which only the running bot knows. */
function documentHtml(document: LegalDocument): string {
	const glance = document.glance
		.map((row) => `<dt>${escapeHtml(english(row.label))}</dt><dd>${escapeHtml(english(row.value))}</dd>`)
		.join("");
	const contents = document.sections
		.map(
			(section) => `<li><a href="#${escapeHtml(sectionId(section))}">${escapeHtml(english(section.heading))}</a></li>`,
		)
		.join("");
	const sections = document.sections
		.map((section, index) => {
			const list =
				section.list === undefined
					? ""
					: `<ul>${section.list.map((item) => `<li>${escapeHtml(english(item))}</li>`).join("")}</ul>`;
			return `<li id="${escapeHtml(sectionId(section))}"><h2>${String(index + 1)}. ${escapeHtml(english(section.heading))}</h2>${paragraphs(section.paragraphs)}${list}${paragraphs(section.after)}</li>`;
		})
		.join("");

	return [
		"<main><article>",
		`<h1>${escapeHtml(english(document.title))}</h1>`,
		`<p>${escapeHtml(english(document.summary))}</p>`,
		`<p>${escapeHtml(english("legal.lastUpdated", { date: DATE })).replace(DATE, () => updatedOn(document.updated))}</p>`,
		`<section><h2>${escapeHtml(english("legal.glance"))}</h2><dl>${glance}</dl></section>`,
		`<nav aria-labelledby="legal-contents"><h2 id="legal-contents">${escapeHtml(english("legal.contents"))}</h2><ol>${contents}</ol></nav>`,
		`<ol>${sections}</ol>`,
		"</article></main>",
	].join("");
}

/** The terms and the privacy notice as a crawler reads them, titled as the pages title themselves. */
export function prerenderLegal(): Record<string, { title: string; description: string; html: string; name: string }> {
	return Object.fromEntries(
		(
			[
				["/terms", TERMS],
				["/privacy", PRIVACY],
			] as const
		).map(([path, document]) => [
			path,
			{
				title: titleOf(english(document.title), BOT),
				description: english(document.summary),
				html: documentHtml(document),
				name: english(document.title),
			},
		]),
	);
}
