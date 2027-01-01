import { type Env } from "@config/env";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";
import { markAnnounced, recordSitePages } from "@database/repositories/sitePageRepository";
import { fetchRaw } from "@lib/infra/http.util";
import { publicAddress } from "@lib/site/linkPreview.util";

/** IndexNow's shared address, which hands what it is sent to every search engine taking part. */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** The most addresses IndexNow takes in one request. */
const MOST_URLS = 10_000;

interface IndexNowRequest {
	host: string;
	key: string;
	keyLocation: string;
	urlList: string[];
}

/** What to send, or null without an https address, a key to prove the site is the owner's, or a page to name. */
function indexNowRequest(
	env: Pick<Env, "DASHBOARD_BASE_URL" | "INDEXNOW_KEY">,
	urls: readonly string[],
): IndexNowRequest | null {
	const base = env.DASHBOARD_BASE_URL;
	const key = env.INDEXNOW_KEY;
	if (base === undefined || key === undefined || !base.startsWith("https://") || urls.length === 0) return null;

	return {
		host: new URL(base).host,
		key,
		keyLocation: publicAddress(base, `/${key}.txt`),
		urlList: [...urls],
	};
}

/** The website's public pages, as `serveDashboard` publishes them. */
export interface PublishedPages {
	/** What each page in the sitemap says now, as a hash, by its path. */
	hashes(): ReadonlyMap<string, string>;
	/** Gives the sitemap the date each page last changed, by its full address. */
	date(changedAt: ReadonlyMap<string, Date>): void;
}

/**
 * Dates the sitemap and sends IndexNow the pages that changed since it last took them, once a start; a failure only
 * costs a warning.
 */
export async function announcePages(
	env: Pick<Env, "DASHBOARD_BASE_URL" | "INDEXNOW_KEY">,
	published: PublishedPages,
	logger: Pick<Logger, "debug" | "warn">,
): Promise<void> {
	const base = env.DASHBOARD_BASE_URL;
	if (base === undefined) return;
	try {
		const hashes = new Map([...published.hashes()].map(([path, hash]) => [publicAddress(base, path), hash]));
		const pages = await recordSitePages(hashes);
		published.date(new Map(pages.map((page) => [page.url, page.changedAt])));

		const waiting = pages.filter((page) => !page.announced).map((page) => page.url);
		const changed = waiting.slice(0, MOST_URLS);
		const request = indexNowRequest(env, changed);
		if (request === null) return;

		await fetchRaw("IndexNow", INDEXNOW_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json; charset=utf-8" },
			body: JSON.stringify(request),
			// Search engines being told late is nothing the status page should judge the bot by.
			recorded: false,
		});
		await markAnnounced(changed);
		logger.debug({ pages: request.urlList.length }, "[WEBSITE] Sent the site's changed pages to IndexNow.");
	} catch (error) {
		logger.warn(
			{ err: toError(error) },
			"[WEBSITE] Could not tell search engines which pages changed. They still find them through the sitemap.",
		);
	}
}
