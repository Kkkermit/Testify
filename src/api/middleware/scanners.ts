import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { tooManyRequests } from "@api/errors";
import { addressBucket } from "@api/middleware/rateLimit";
import { type RefusalTally } from "@api/refusals";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { RateLimiter } from "@core/rateLimiter";
import { isPublicAddress } from "@lib/infra";

/** A fraction of one scan, which asks for dozens of files in about a minute. */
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

/**
 * The address to count a request against, or null when blocking it could turn away somebody who is not scanning: every
 * current browser sends `Sec-Fetch-Site` over HTTPS, a monitor asks for the health check, and a proxy is everybody.
 */
function suspect(context: Context, trustProxy: boolean): string | null {
	if (context.req.header("sec-fetch-site") !== undefined || context.req.path === "/api/health") return null;
	// Behind a CDN, the address the nearer proxy names may be the CDN's.
	if (!trustProxy || context.req.header("cdn-loop") !== undefined) return null;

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
		const address = suspect(context, trustProxy);
		const known = address === null ? null : probes.peek(address);
		if (known?.allowed === false) return blocked(known.retryAfterMs);

		if (!isProbe(context.req.path)) {
			await next();
			return undefined;
		}

		refusals.probe(context.req.path);
		if (address !== null) {
			const { allowed, retryAfterMs } = probes.check(address);
			if (!allowed) {
				refusals.scannerBlocked();
				return blocked(retryAfterMs);
			}
		}

		context.header("Cache-Control", "no-store");
		return context.notFound();
	});
}
