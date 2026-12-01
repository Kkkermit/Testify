import { i18next } from "@/i18n";
import { ahead, numericDateTime, shortDate, since } from "@/lib/datetime";

const AT = "2026-07-30T18:04:09.000Z";

describe("shortDate", () => {
	/** `7/30/2026` and `30/07/2026` are unreadable as each other, so the month is never a number. */
	it("names the month rather than numbering it", () => {
		expect(shortDate(AT)).toBe("30 Jul 2026");
	});

	/** A German reader gets German months, and English stays British rather than following the browser's region. */
	it("writes the date in the language the reader chose", async () => {
		await i18next.changeLanguage("de");
		try {
			expect(shortDate(AT)).toBe("30. Juli 2026");
		} finally {
			await i18next.changeLanguage("en");
		}
	});

	it("hands back anything it cannot parse", () => {
		expect(shortDate("nonsense")).toBe("nonsense");
	});
});

describe("since", () => {
	const now = new Date(AT).getTime();

	it("reads as elapsed time while that is the useful fact", () => {
		expect(since(new Date(now - 30_000).toISOString(), now)).toBe("now");
		expect(since(new Date(now - 60_000).toISOString(), now)).toBe("1 minute ago");
		expect(since(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 minutes ago");
		expect(since(new Date(now - 3_600_000).toISOString(), now)).toBe("1 hour ago");
		expect(since(new Date(now - 3 * 86_400_000).toISOString(), now)).toBe("3 days ago");
	});

	/** A year-old record reading "53 weeks ago" is arithmetic, not information. */
	it("falls back to the date once elapsed time stops meaning anything", () => {
		expect(since("2025-01-05T00:00:00.000Z", now)).toBe("5 Jan 2025");
	});

	/** A clock skewed a few seconds ahead must not produce "-1 minutes ago". */
	it("shows a stamp in the future as a date rather than negative time", () => {
		expect(since(new Date(now + 90_000).toISOString(), now)).toMatch(/^30 Jul 2026,/);
	});

	it("hands back anything it cannot parse", () => {
		expect(since("nonsense", now)).toBe("nonsense");
	});
});

describe("ahead", () => {
	/** Under a minute still reads as a minute, since Discord never writes "in 0 minutes". */
	it("picks the unit as Discord's relative timestamp does", () => {
		expect([ahead(30_000), ahead(3 * 3_600_000), ahead(2 * 86_400_000)]).toEqual([
			"in 1 minute",
			"in 3 hours",
			"in 2 days",
		]);
	});
});

describe("numericDateTime", () => {
	// Built from the local clock, so the expectation holds in whatever time zone the suite runs.
	const AT_LOCAL = new Date(2026, 10, 3, 9, 5, 7).toISOString();

	/** The owner console's log lines are stamped dd/mm/yyyy, padded so every line's stamp lines up. */
	it("writes the day first, then the month and the year, in every language", async () => {
		expect(numericDateTime(AT_LOCAL)).toBe("03/11/2026 09:05:07");
		await i18next.changeLanguage("ja");
		try {
			expect(numericDateTime(AT_LOCAL)).toMatch(/^03\/11\/2026 /);
		} finally {
			await i18next.changeLanguage("en");
		}
	});

	it("hands back anything it cannot parse", () => {
		expect(numericDateTime("nonsense")).toBe("nonsense");
	});
});
