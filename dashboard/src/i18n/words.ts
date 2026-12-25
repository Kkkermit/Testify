/** Words one page alone shows, which it fetches as it opens; the two are over a third of every language. */
export const PAGE_WORDS = ["owner", "legal"] as const;

export type PageWords = (typeof PAGE_WORDS)[number];

/** The few of those that another page shows too, which stay with the words every page gets. */
export const SHOWN_ELSEWHERE: Record<PageWords, readonly string[]> = {
	owner: ["releases", "server", "title"],
	legal: ["backToDashboard"],
};

type Dictionary = Record<string, object>;

/** One part of a language's file: a page's own words, or for any other name the words every page gets. */
export function wordsIn(dictionary: Dictionary, part: string): Dictionary {
	const page = PAGE_WORDS.find((name) => name === part);
	if (page !== undefined) return { [page]: dictionary[page] ?? {} };

	const shared = PAGE_WORDS.map((name) => {
		const words = Object.entries(dictionary[name] ?? {});
		return [name, Object.fromEntries(words.filter(([key]) => SHOWN_ELSEWHERE[name].includes(key)))] as const;
	});
	return { ...dictionary, ...Object.fromEntries(shared) };
}
