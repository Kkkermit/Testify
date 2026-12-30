import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { tooManyRequests } from "@api/errors";
import { addressBucket } from "@api/middleware/rateLimit";
import { type RefusalTally } from "@api/refusals";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { RateLimiter } from "@core/rateLimiter";
import { isPublicAddress } from "@lib/infra";

/** Past what a person or a browser extension asks for, and a fraction of one scan, which lasts about a minute. */
const PROBE_LIMIT = { limit: 10, windowMs: 15 * MINUTE_MS };

/** What only a scanner looking for leaked secrets, backups or other people's software asks this site for. */
const PROBES = [
	/\/\.(?!well-known(?:\/|$))/i,
	/\.(?:7z|aspx?|bak|cgi|env|gz|ini|jsp|key|log|old|pem|php\d?|rar|sql|sqlite|swp|tar|tgz|ya?ml|zip)$/i,
	/\/(?:wp-|wordpress(?:\/|$)|phpmyadmin)/i,
];

/** The source browser's addresses are the repository's own paths, `.env.example` among them. */
export function isProbe(path: string): boolean {
	return !path.startsWith("/source-code/") && PROBES.some((probe) => probe.test(path));
}

/** A CDN in front may be the address the nearer proxy reports, and every visitor shares it. */
const CDN_HEADERS = ["cdn-loop", "cf-connecting-ip"];

/** Requests another site's page made a visitor's browser send, which must not lock that visitor out. */
const FROM_ANOTHER_SITE = ["cross-site", "same-site"];

/**
 * The visitor a trusted proxy names, or null when the address could be a proxy's own, since blocking that would lock
 * everybody out.
 */
function soleCaller(context: Context, trustProxy: boolean): string | null {
	if (!trustProxy || CDN_HEADERS.some((name) => context.req.header(name) !== undefined)) return null;

	const forwarded = context.req.header("x-forwarded-for")?.trim() ?? "";
	return isPublicAddress(forwarded) ? addressBucket(forwarded) : null;
}

/** Answers a scanner's guesses as missing before anything is looked up, then turns its address away for a while. */
export function refuseScanners(
	refusals: RefusalTally,
	trustProxy: boolean,
): ReturnType<typeof createMiddleware<ApiBindings>> {
	const probes = new RateLimiter(PROBE_LIMIT);
	const blocked = (retryAfterMs: number): never => {
		throw tooManyRequests(Math.max(1, Math.ceil(retryAfterMs / SECOND_MS)));
	};

	return createMiddleware<ApiBindings>(async (context, next) => {
		// A monitor somebody else pointed at `/.env` would otherwise report the bot as down.
		const caller = context.req.path === "/api/health" ? null : soleCaller(context, trustProxy);
		const known = caller === null ? null : probes.peek(caller);
		if (known?.allowed === false) return blocked(known.retryAfterMs);

		if (!isProbe(context.req.path)) {
			await next();
			return undefined;
		}

		refusals.probe(context.req.path);
		if (caller !== null && !FROM_ANOTHER_SITE.includes(context.req.header("sec-fetch-site") ?? "")) {
			const { allowed, retryAfterMs } = probes.check(caller);
			if (!allowed) {
				refusals.scannerBlocked();
				return blocked(retryAfterMs);
			}
		}

		context.header("Cache-Control", "no-store");
		return context.notFound();
	});
}
