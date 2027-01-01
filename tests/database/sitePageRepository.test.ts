import { markAnnounced, recordSitePages } from "@database/repositories/sitePageRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

describeWithMongo("sitePageRepository", () => {
	const first = new Date("2027-01-01T00:00:00Z");
	const later = new Date("2027-02-01T00:00:00Z");

	/** A restart must not date every page today, or a search engine learns to ignore the dates. */
	it("keeps the date of a page that says the same, and dates and re-announces one that changed", async () => {
		await recordSitePages(
			new Map([
				["/", "a"],
				["/docs", "b"],
				["/old", "c"],
			]),
			first,
		);
		await markAnnounced(["/", "/docs", "/old"]);

		const pages = await recordSitePages(
			new Map([
				["/", "a"],
				["/docs", "changed"],
			]),
			later,
		);

		expect(pages.map(({ url, changedAt, announced }) => ({ url, changedAt, announced }))).toEqual([
			{ url: "/", changedAt: first, announced: true },
			{ url: "/docs", changedAt: later, announced: false },
		]);
	});

	/** As when the bot is started before the website is built. */
	it("forgets nothing when a start has no pages at all", async () => {
		await recordSitePages(new Map([["/", "a"]]), first);
		await recordSitePages(new Map(), later);

		expect(await recordSitePages(new Map([["/", "a"]]), later)).toMatchObject([{ url: "/", changedAt: first }]);
	});

	it("dates a page afresh when it comes back after being gone", async () => {
		await recordSitePages(new Map([["/old", "c"]]), first);
		await recordSitePages(new Map([["/", "a"]]), first);

		expect(await recordSitePages(new Map([["/old", "c"]]), later)).toMatchObject([{ url: "/old", changedAt: later }]);
	});
});
