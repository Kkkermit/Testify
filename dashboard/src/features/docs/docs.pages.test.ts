import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DOC_FILES, DOC_PAGES, PAGES_BY_FILE, PAGES_BY_SECTION } from "@/features/docs/docs.pages";
import { destinationOf, sectionsOf } from "@/features/docs/markdown.utils";

const ROOT = resolve(__dirname, "..", "..", "..", "..");

describe("the docs pages", () => {
	/** A heading renamed in the README would otherwise leave a page silently empty. */
	it("finds every section a page names, in the file it names", () => {
		const missing = DOC_PAGES.flatMap((page) =>
			page.kind !== "markdown"
				? []
				: page.sources.flatMap((source) => {
						const text = readFileSync(resolve(ROOT, source.file), "utf8");
						const found = sectionsOf(text, source.sections ?? []);
						return (source.sections ?? [])
							.filter((_, index) => found[index] === null)
							.map((name) => `${page.slug}: ${source.file} › ${name}`);
					}),
		);

		expect(missing).toEqual([]);
	});

	it("reads only files that exist, and gives every page its own address", () => {
		for (const file of DOC_FILES) expect(readFileSync(resolve(ROOT, file), "utf8").length).toBeGreaterThan(0);
		expect(new Set(DOC_PAGES.map((page) => page.slug)).size).toBe(DOC_PAGES.length);
	});

	/** The README's "See every feature" went to the file's source once the features page showed only part of it. */
	it("sends a link to a file to the one page that is its home, and a link to a section to that section's page", () => {
		const context = {
			file: "README.md",
			anchors: new Set<string>(),
			pagesByFile: PAGES_BY_FILE,
			pagesBySection: PAGES_BY_SECTION,
			repository: "https://github.com/Kkkermit/Testify",
		};
		const homes = DOC_PAGES.flatMap((page) =>
			page.kind === "markdown"
				? page.sources.filter((source) => source.sections === undefined || source.home === true)
				: [],
		).map((source) => source.file);

		expect(homes.filter((file, index) => homes.indexOf(file) !== index)).toEqual([]);
		expect(destinationOf("docs/features.md", context)).toEqual({ kind: "route", to: "/docs/features" });
		expect(destinationOf("docs/features.md#switching-features-off", context)).toEqual({
			kind: "route",
			to: "/docs/feature-switches#switching-features-off",
		});
		expect(destinationOf("docs/faq.md#how-is-testify-different-from-mee6-dyno-or-carl-bot", context)).toEqual({
			kind: "route",
			to: "/docs/faq#how-is-testify-different-from-mee6-dyno-or-carl-bot",
		});
	});
});
