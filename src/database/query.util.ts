/** Makes the record on its first write and answers with it as stored, defaults included. */
export const UPSERT = { upsert: true, returnDocument: "after", lean: true, setDefaultsOnInsert: true } as const;

/** Matches `text` as written, ignoring case, so a search is never read as a pattern. */
export function literalPattern(text: string): RegExp {
	return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}
