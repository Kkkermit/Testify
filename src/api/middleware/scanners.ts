import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { notFound, tooManyRequests } from "@api/errors";
import { addressBucket } from "@api/middleware/rateLimit";
import { type RefusalTally } from "@api/refusals";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { type Env } from "@config/env";
import { RateLimiter } from "@core/rateLimiter";
import { isPublicAddress } from "@lib/infra";

/** A scan asks for dozens of files in about a minute. */
const PROBE_LIMIT = { limit: 10, windowMs: 15 * MINUTE_MS };

/** Dotfiles, backups and other people's software, none of which this site has. */
const PROBES = [
	/\/\.(?!well-known(?:\/|$))/i,
	/\.(?:7z|aspx?|bak|cgi|env|gz|ini|jsp|key|log|old|pem|php\d?|rar|sql|sqlite|swp|tar|tgz|ya?ml|zip)$/i,
	/\/(?:wp-|wordpress(?:\/|$)|phpmyadmin)/i,
];

/** The source browser's addresses are the repository's own paths, `.env.example` among them. */
export function isProbe(path: string): boolean {
	return !path.startsWith("/source-code/") && PROBES.some((probe) => probe.test(path));
}

/** Null when blocking it could turn away somebody else; every current browser sends `Sec-Fetch-Site` over HTTPS. */
function blockableAddress(context: Context): string | null {
	if (context.req.header("sec-fetch-site") !== undefined) return null;
	// Behind a CDN or a second proxy, the address named may be everybody's.
	if (context.req.header("cdn-loop") !== undefined) return null;

	const forwarded = context.req.header("x-forwarded-for")?.trim() ?? "";
	return isPublicAddress(forwarded) ? addressBucket(forwarded) : null;
}

/** The website itself stays open, so crawlers, link previews and monitors at a blocked address still read it. */
const closedToBlocked = (path: string): boolean => path.startsWith("/api/") && path !== "/api/health";

export function refuseScanners(
	refusals: RefusalTally,
	env: Pick<Env, "DASHBOARD_BASE_URL" | "DASHBOARD_TRUST_PROXY">,
): ReturnType<typeof createMiddleware<ApiBindings>> {
	const probes = new RateLimiter(PROBE_LIMIT);
	const blocks = env.DASHBOARD_TRUST_PROXY && env.DASHBOARD_BASE_URL?.startsWith("https://") === true;

	return createMiddleware<ApiBindings>(async (context, next) => {
		const { path } = context.req;
		const probe = isProbe(path);
		if (probe) refusals.probe(path);

		const address = blocks && (probe || closedToBlocked(path)) ? blockableAddress(context) : null;
		if (address !== null) {
			const { allowed, retryAfterMs } = probe ? probes.check(address) : probes.peek(address);
			if (!allowed) throw tooManyRequests(Math.ceil(retryAfterMs / SECOND_MS), "scanner_blocked");
		}

		if (probe) throw notFound();
		await next();
	});
}
