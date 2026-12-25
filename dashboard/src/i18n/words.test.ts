import { readdirSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import en from "@/i18n/locales/en.json";
import { PAGE_WORDS, SHOWN_ELSEWHERE, wordsIn } from "@/i18n/words";

const SOURCE = resolve(import.meta.dirname, "..");

/** A key a page's own words hold, used where that page is not open, would be read out by its name. */
it.each(PAGE_WORDS)("sends every page the %s words that other pages show", (page) => {
	const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter(
		(file) => /(?<!\.test)\.tsx?$/.test(file) && !file.startsWith(join("features", page) + sep),
	);
	const used = files.flatMap((file) =>
		[...readFileSync(join(SOURCE, file), "utf8").matchAll(new RegExp(`["'\`]${page}\\.(\\w+)`, "g"))].map(
			(match) => match[1],
		),
	);

	expect([...new Set(used)].sort()).toEqual([...SHOWN_ELSEWHERE[page]].sort());
});

it("splits a language without losing or repeating a word", () => {
	const everywhere = wordsIn(en, "translation");
	const owner = wordsIn(en, "owner");

	expect(Object.keys(everywhere)).toEqual(Object.keys(en));
	expect(everywhere.owner).toEqual({ title: en.owner.title, server: en.owner.server, releases: en.owner.releases });
	expect(everywhere.common).toBe(en.common);
	expect(owner).toEqual({ owner: en.owner });
});
