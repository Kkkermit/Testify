import { SitePage, type SitePageRecord } from "@database/models/sitePage.schema";

/** Records what each page says now, keeping the date of one that has not changed, and forgets a page that is gone. */
export async function recordSitePages(
	hashes: ReadonlyMap<string, string>,
	now = new Date(),
): Promise<Pick<SitePageRecord, "url" | "changedAt" | "announced">[]> {
	// A start without the built website has no pages, which is no reason to forget when each one changed.
	if (hashes.size === 0) return [];
	const kept = new Map(
		(await SitePage.find().lean<SitePageRecord[]>().exec()).map((page) => [page.url, page] as const),
	);
	const pages = [...hashes].map(([url, hash]) => {
		const before = kept.get(url);
		return before?.hash === hash ? before : { url, hash, changedAt: now, announced: false };
	});

	const changed = pages.filter((page) => page !== kept.get(page.url));
	if (changed.length > 0) {
		await SitePage.bulkWrite(
			changed.map(({ url, ...page }) => ({ updateOne: { filter: { url }, update: { $set: page }, upsert: true } })),
		);
	}
	if ([...kept.keys()].some((url) => !hashes.has(url))) {
		await SitePage.deleteMany({ url: { $nin: [...hashes.keys()] } }).exec();
	}
	return pages;
}

export async function markAnnounced(urls: readonly string[]): Promise<void> {
	await SitePage.updateMany({ url: { $in: [...urls] } }, { $set: { announced: true } }).exec();
}
