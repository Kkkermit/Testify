import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { type Env } from "@config/env";
import { BOT_LANGUAGES } from "@config/languages";

/**
 * The Content-Security-Policy; `script-src 'self'` with no `'unsafe-inline'` or `'unsafe-eval'` is what stops injected
 * script running.
 */
const CSP = [
	"default-src 'self'",
	"img-src 'self' https://cdn.discordapp.com data:",
	"script-src 'self'",
	// Tailwind and Radix set inline styles. A style injection cannot execute script under this policy.
	"style-src 'self' 'unsafe-inline'",
	"font-src 'self' data:",
	"connect-src 'self'",
	"object-src 'none'",
	"frame-src 'none'",
	// Clickjacking matters here: one framed click can wipe a guild's economy.
	"frame-ancestors 'none'",
	"base-uri 'none'",
	"form-action 'self'",
].join("; ");

/** Each language's home page besides English, which is the root. */
const LANGUAGE_HOMES = BOT_LANGUAGES.filter((language) => language !== "en").join("|");

/**
 * The website's own pages, which are there to be found; the source browser is not, since a crawler sees an empty shell
 * there and would walk GitHub through the bot.
 */
const INDEXABLE = new RegExp(`^/(?:docs(?:/guides/[\\w-]+|/[\\w-]+)?|terms|privacy|${LANGUAGE_HOMES})?/?$`);

/** A search engine shows the site's icon beside a result only when it may fetch and keep it. */
const ICONS = new Set(["/favicon.png", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png"]);

/** Asks a crawler that fetched a page not to keep it, list it or follow its links. */
export const NOINDEX = "noindex, nofollow, noarchive";

export function indexable(path: string): boolean {
	return INDEXABLE.test(path) || ICONS.has(path);
}

export function securityHeaders(env: Env): ReturnType<typeof createMiddleware<ApiBindings>> {
	const overTls = env.DASHBOARD_BASE_URL?.startsWith("https://") === true;

	return createMiddleware<ApiBindings>(async (context, next) => {
		await next();

		context.header("Content-Security-Policy", CSP);
		// For browsers that predate frame-ancestors.
		context.header("X-Frame-Options", "DENY");
		// Stops a JSON response being sniffed as HTML and executed.
		context.header("X-Content-Type-Options", "nosniff");
		context.header("Referrer-Policy", "no-referrer");
		context.header("Cross-Origin-Opener-Policy", "same-origin");
		context.header("Cross-Origin-Resource-Policy", "same-origin");
		context.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()");
		// robots.txt asks a crawler not to look; this asks one that looked not to keep what it found.
		if (!indexable(context.req.path)) context.header("X-Robots-Tag", NOINDEX);

		// Sending HSTS over plain HTTP would pin a self-hoster's localhost to a scheme it cannot serve.
		if (overTls) context.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");

		// An authenticated response must never sit in a shared cache.
		if (context.req.path.startsWith("/api/")) context.header("Cache-Control", "no-store");
	});
}
