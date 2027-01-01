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

		expect(pages.map(({ path, changedAt, announced }) => ({ path, changedAt, announced }))).toEqual([
			{ path: "/", changedAt: first, announced: true },
			{ path: "/docs", changedAt: later, announced: false },
		]);
	});

	it("dates a page afresh when it comes back after being gone", async () => {
		await recordSitePages(new Map([["/old", "c"]]), first);
		await recordSitePages(new Map([["/", "a"]]), first);

		expect(await recordSitePages(new Map([["/old", "c"]]), later)).toMatchObject([{ path: "/old", changedAt: later }]);
	});
});
