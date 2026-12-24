import { DEFAULT_BOT_NAME } from "@testify/shared";
import { PRIVACY, sectionId, TERMS } from "@/features/legal/legal.content";
import { prerenderLegal } from "@/features/legal/prerender";
import en from "@/i18n/locales/en.json";

/** The English a key resolves to, as the page would write it with the bot's name still to come. */
function english(key: string): string {
	return ((en.legal as Record<string, string>)[key.replace("legal.", "")] ?? key).replaceAll("{{bot}}", "{bot}");
}

const escaped = (text: string): string =>
	text.replaceAll("&", "&amp;").replaceAll("'", "&#39;").replaceAll('"', "&quot;");

describe("prerenderLegal", () => {
	/** A crawler reads no script, so the terms and the privacy notice reached it as the home page's title and nothing else. */
	it("writes both documents with their own title, description and every section the page shows", () => {
		const pages = prerenderLegal();
		const missing = (
			[
				["/terms", TERMS],
				["/privacy", PRIVACY],
			] as const
		).flatMap(([path, document]) => {
			const page = pages[path];
			const keys = [
				...document.glance.flatMap((row) => [row.label, row.value]),
				...document.sections.flatMap((section) => [
					section.heading,
					...section.paragraphs,
					...(section.list ?? []),
					...(section.after ?? []),
				]),
			];
			return [
				...keys.filter((key) => !page?.html.includes(escaped(english(key)))).map((key) => `${path}: ${key}`),
				...document.sections
					.filter((section) => !page?.html.includes(`id="${sectionId(section)}"`))
					.map((section) => `${path}: #${sectionId(section)}`),
			];
		});

		expect(pages["/terms"]).toMatchObject({
			title: `${english("legal.termsTitle")} · {bot}`,
			description: english("legal.termsSummary"),
			name: english("legal.termsTitle"),
		});
		expect(pages["/privacy"]?.title).toBe(`${english("legal.privacyTitle")} · {bot}`);
		expect(pages["/privacy"]?.html).toContain('Last updated <time datetime="2026-12-24">24 Dec 2026</time>');
		expect(missing).toEqual([]);
	});

	/**
	 * Every copy serves these pages, so the build writes no name and no operator: the server fills in the running bot's
	 * name, and who runs the copy is only known once it is running.
	 */
	it("names neither the original bot nor anybody who runs it, and leaves no placeholder unfilled but the bot's name", () => {
		const everything = JSON.stringify(prerenderLegal());

		expect(everything).not.toContain(DEFAULT_BOT_NAME);
		expect(everything).not.toContain(en.legal.operatorName);
		expect(everything).not.toMatch(/\{\{/);
		expect(everything).toContain("{bot}");
	});
});
