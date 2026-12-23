import { problemText } from "@lib/format/problemText.util";
import { AUTOMOD_LIMITS, automodBlocked, automodCreate } from "@testify/shared";

describe("automodCreate", () => {
	it("refuses a preset Testify does not build", () => {
		expect(automodCreate.safeParse({ preset: "member-profile" }).success).toBe(false);
	});

	/** The number arrives from a form as a string, so it has to coerce rather than refuse. */
	it("takes a mention limit that arrived as text", () => {
		const parsed = automodCreate.parse({ preset: "mention-spam", limit: "9" });

		expect(parsed).toEqual({ preset: "mention-spam", limit: 9 });
	});

	it("holds the mention limit to what Discord accepts", () => {
		const at = (limit: number): boolean => automodCreate.safeParse({ preset: "mention-spam", limit }).success;

		expect(at(AUTOMOD_LIMITS.minMentions - 1)).toBe(false);
		expect(at(AUTOMOD_LIMITS.maxMentions + 1)).toBe(false);
		expect(at(AUTOMOD_LIMITS.maxMentions)).toBe(true);
	});

	it("refuses a fractional mention limit", () => {
		expect(automodCreate.safeParse({ preset: "mention-spam", limit: 2.5 }).success).toBe(false);
	});

	it("refuses an empty keyword and one past the limit", () => {
		expect(automodCreate.safeParse({ preset: "keyword", word: "   " }).success).toBe(false);
		expect(
			automodCreate.safeParse({ preset: "keyword", word: "x".repeat(AUTOMOD_LIMITS.maxKeyword + 1) }).success,
		).toBe(false);
	});

	it("refuses HTML but keeps Discord syntax", () => {
		expect(automodCreate.safeParse({ preset: "keyword", word: "<b>rude</b>" }).success).toBe(false);
		expect(automodCreate.safeParse({ preset: "keyword", word: "<@100000000000000001>" }).success).toBe(true);
	});

	/** A limit sent with the keyword preset is not a keyword rule, and must not be silently accepted as one. */
	it("does not take a mention limit as a keyword rule", () => {
		expect(automodCreate.safeParse({ preset: "keyword", limit: 5 }).success).toBe(false);
	});
});

describe("automodBlocked", () => {
	it("asks for a number Discord accepts before a mention rule can be added", () => {
		const at = (limit: number): string | null =>
			problemText(automodBlocked({ preset: "mention-spam", word: "", limit }));

		expect(at(Number.NaN)).toMatch(/how many mentions/i);
		expect(at(AUTOMOD_LIMITS.maxMentions + 1)).toMatch(/from 1 to 50/);
		expect(at(AUTOMOD_LIMITS.maxMentions)).toBeNull();
	});
});
