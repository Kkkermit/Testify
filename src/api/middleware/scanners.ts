import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { notFound, tooManyRequests } from "@api/errors";
import { addressBucket, visitorHeader } from "@api/middleware/rateLimit";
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

/** Every current browser sends this over HTTPS, and none is ever counted or refused. */
const fromBrowser = (context: Context): boolean => context.req.header("sec-fetch-site") !== undefined;

/** Null behind a CDN or a second proxy, where the address named may be everybody's. */
function blockableAddress(context: Context, header: string): string | null {
	if (context.req.header("cdn-loop") !== undefined) return null;

	const named = context.req.header(header)?.trim() ?? "";
	return isPublicAddress(named) ? addressBucket(named) : null;
}

/** The website itself stays open, so crawlers, link previews and monitors at a blocked address still read it. */
const closedToBlocked = (path: string): boolean => path.startsWith("/api/") && path !== "/api/health";

export function refuseScanners(
	refusals: RefusalTally,
	env: Pick<Env, "DASHBOARD_BASE_URL" | "DASHBOARD_TRUST_PROXY" | "RAILWAY_PROJECT_ID">,
): ReturnType<typeof createMiddleware<ApiBindings>> {
	const probes = new RateLimiter(PROBE_LIMIT);
	const header = env.DASHBOARD_BASE_URL?.startsWith("https://") === true ? visitorHeader(env) : null;

	return createMiddleware<ApiBindings>(async (context, next) => {
		const { path } = context.req;
		const probe = isProbe(path);
		if (probe) refusals.probe(path);

		if (header !== null && !fromBrowser(context) && (probe || closedToBlocked(path))) {
			const address = blockableAddress(context, header);
			if (address !== null) {
				const { allowed, retryAfterMs } = probe ? probes.check(address) : probes.peek(address);
				if (!allowed) throw tooManyRequests(Math.ceil(retryAfterMs / SECOND_MS), "scanner_blocked");
			} else if (probe) refusals.add("scanner_unplaced");
		}

		if (probe) throw notFound();
		await next();
	});
}
