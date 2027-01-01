import { SitePage, type SitePageRecord } from "@database/models/sitePage.schema";

/** Records what each page says now, keeping the date of one that has not changed, and forgets a page that is gone. */
export async function recordSitePages(
	hashes: ReadonlyMap<string, string>,
	now = new Date(),
): Promise<Pick<SitePageRecord, "path" | "changedAt" | "announced">[]> {
	const kept = new Map(
		(await SitePage.find().lean<SitePageRecord[]>().exec()).map((page) => [page.path, page] as const),
	);
	const pages = [...hashes].map(([path, hash]) => {
		const before = kept.get(path);
		return before?.hash === hash ? before : { path, hash, changedAt: now, announced: false };
	});

	const changed = pages.filter((page) => page !== kept.get(page.path));
	if (changed.length > 0) {
		await SitePage.bulkWrite(
			changed.map(({ path, ...page }) => ({ updateOne: { filter: { path }, update: { $set: page }, upsert: true } })),
		);
	}
	if ([...kept.keys()].some((path) => !hashes.has(path))) {
		await SitePage.deleteMany({ path: { $nin: [...hashes.keys()] } }).exec();
	}
	return pages;
}

export async function markAnnounced(paths: readonly string[]): Promise<void> {
	await SitePage.updateMany({ path: { $in: [...paths] } }, { $set: { announced: true } }).exec();
}
