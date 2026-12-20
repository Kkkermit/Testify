import { type Env } from "@config/env";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";
import { fetchRaw } from "@lib/infra/http.util";
import { publicAddress } from "@lib/site/linkPreview.util";

/** IndexNow's shared address, which hands what it is sent to every search engine taking part. */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** The most addresses IndexNow takes in one request. */
const MOST_URLS = 10_000;

export interface IndexNowRequest {
	host: string;
	key: string;
	keyLocation: string;
	urlList: string[];
}

/** What to send, or null without an https address, a key to prove the site is the owner's, or a page to name. */
export function indexNowRequest(
	env: Pick<Env, "DASHBOARD_BASE_URL" | "INDEXNOW_KEY">,
	paths: readonly string[],
): IndexNowRequest | null {
	const base = env.DASHBOARD_BASE_URL;
	const key = env.INDEXNOW_KEY;
	if (base === undefined || key === undefined || !base.startsWith("https://") || paths.length === 0) return null;

	return {
		host: new URL(base).host,
		key,
		keyLocation: publicAddress(base, `/${key}.txt`),
		urlList: paths.slice(0, MOST_URLS).map((path) => publicAddress(base, path)),
	};
}

/** Tells the search engines behind IndexNow which pages the site has, once a start; a failure only costs a warning. */
export async function announcePages(
	env: Pick<Env, "DASHBOARD_BASE_URL" | "INDEXNOW_KEY">,
	paths: () => readonly string[],
	logger: Pick<Logger, "debug" | "warn">,
): Promise<void> {
	try {
		const request = indexNowRequest(env, paths());
		if (request === null) return;

		await fetchRaw("IndexNow", INDEXNOW_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json; charset=utf-8" },
			body: JSON.stringify(request),
			// Search engines being told late is nothing the status page should judge the bot by.
			recorded: false,
		});
		logger.debug({ pages: request.urlList.length }, "[WEBSITE] Sent the site's pages to IndexNow.");
	} catch (error) {
		logger.warn(
			{ err: toError(error) },
			"[WEBSITE] IndexNow did not take the site's pages. Search engines still find them through the sitemap.",
		);
	}
}
