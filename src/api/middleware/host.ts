import { isIP } from "node:net";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { ApiProblem } from "@api/errors";
import { type Env } from "@config/env";
import { noteOtherAddress } from "@lib/bot";

/** Names public DNS never answers, so no other site can point one of them at this machine. */
const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

/**
 * A site that points its own domain at this machine reaches it under that domain, so the only public name answered is
 * `DASHBOARD_BASE_URL`'s; an address, a one-word name and a private suffix are how a proxy or this machine reach it.
 */
export function servesHost(hostname: string, env: Pick<Env, "DASHBOARD_BASE_URL" | "DASHBOARD_BIND">): boolean {
	if (env.DASHBOARD_BASE_URL === undefined) return true;

	const name = hostname.toLowerCase().replace(/\.$/, "");
	if (name === new URL(env.DASHBOARD_BASE_URL).hostname.toLowerCase()) return true;
	if (name === env.DASHBOARD_BIND.toLowerCase()) return true;
	if (isIP(name.replace(/^\[(.*)\]$/, "$1")) !== 0) return true;
	if (!name.includes(".")) return true;

	return PRIVATE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

/** The configured name with `www.` in front, which people type and old links use, so it is sent on rather than refused. */
function isWww(hostname: string, configured: string): boolean {
	return hostname.toLowerCase() === `www.${new URL(configured).hostname.toLowerCase()}`;
}

const escapeHtml = (text: string): string =>
	text.replace(/[&<>"']/g, (character) => `&#${String(character.charCodeAt(0))};`);

/**
 * What a browser is shown at an address the site does not answer to; it names the configured address, never the one
 * asked for.
 */
export function wrongAddressPage(configured: string | undefined): string {
	const open =
		configured === undefined
			? ""
			: `<p><a href="${escapeHtml(configured)}">Open the dashboard at its own address</a></p>`;
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not this address</title></head>
<body>
<h1>This dashboard is not set up for this address</h1>
<p>If this is the address people should use, whoever runs the bot needs to set <code>DASHBOARD_BASE_URL</code> to it, add it with <code>/api/auth/callback</code> on the end as a redirect in the Discord Developer Portal, and restart the bot. Until then nobody can sign in here.</p>
${open}
</body>
</html>
`;
}

export function refuseUnknownHost(env: Env): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		// A host's own health check asks by whatever name reaches the port, and its answer is public anyway.
		if (context.req.path === "/api/health") {
			await next();
			return undefined;
		}

		// A Host header such as `www.127.0.0.1` is no address at all, and reading it would throw.
		if (!URL.canParse(context.req.url)) return context.body(null, 400);
		const hostname = new URL(context.req.url).hostname;

		if (
			env.DASHBOARD_BASE_URL !== undefined &&
			["GET", "HEAD"].includes(context.req.method) &&
			isWww(hostname, env.DASHBOARD_BASE_URL)
		) {
			const { pathname, search } = new URL(context.req.url);
			return context.redirect(`${env.DASHBOARD_BASE_URL.replace(/\/+$/, "")}${pathname}${search}`, 301);
		}

		if (!servesHost(hostname, env)) {
			if (noteOtherAddress(hostname)) {
				context
					.get("client")
					.logger.warn(
						{ host: hostname, configured: env.DASHBOARD_BASE_URL },
						"[API] Refused a request addressed to a name this server does not answer to. If people reach the dashboard there, set DASHBOARD_BASE_URL to it and add its sign-in redirect in the Developer Portal, or sign-in fails.",
					);
			}
			// A person reads a browser's answer, so it gets a page saying what to change; anything else gets the problem.
			if (context.req.method === "GET" && (context.req.header("accept") ?? "").includes("text/html")) {
				return context.html(wrongAddressPage(env.DASHBOARD_BASE_URL), 421);
			}
			throw new ApiProblem(421, "unknown_host", "This server does not answer to that address.");
		}

		await next();
		return undefined;
	});
}
