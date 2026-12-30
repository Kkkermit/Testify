import { createHash } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { readAnyCookie, SESSION_COOKIE } from "@api/cookies";
import { tooManyRequests } from "@api/errors";
import { SECOND_MS } from "@config/constants";
import { type Env } from "@config/env";
import { type RateLimiter } from "@core/rateLimiter";

/**
 * The header a trusted proxy names the visitor in, or null when none is trusted. Railway documents `X-Real-IP` for it
 * and promises nothing about how many addresses are in `X-Forwarded-For`.
 */
export function visitorHeader(env: Pick<Env, "DASHBOARD_TRUST_PROXY" | "RAILWAY_PROJECT_ID">): string | null {
	if (!env.DASHBOARD_TRUST_PROXY) return null;
	return env.RAILWAY_PROJECT_ID === undefined ? "x-forwarded-for" : "x-real-ip";
}

/**
 * Every key a request is counted against. The address is always one, because the session cookie is attacker-controlled
 * and can only narrow the bucket; it is kept as a digest, since a cookie can be kilobytes long.
 */
export function callerKeys(context: Context, header: string | null): string[] {
	const keys = [`i:${addressBucket(clientAddress(context, header))}`];
	const session = readAnyCookie(context, SESSION_COOKIE);

	if (session !== null && session !== "") keys.push(`s:${createHash("sha256").update(session).digest("base64url")}`);

	return keys;
}

/** One IPv6 caller usually holds a whole /64, so that is the bucket rather than each of its 2^64 addresses. */
export function addressBucket(address: string): string {
	const plain = address.split("%")[0] ?? address;
	if (!isIPv6(plain)) return address;

	const mapped = /^::ffff:(.+)$/i.exec(plain)?.[1];
	if (mapped !== undefined && isIPv4(mapped)) return mapped;

	const [head = "", tail] = plain.split("::");
	const lead = head === "" ? [] : head.split(":");
	const rest = tail === undefined || tail === "" ? [] : tail.split(":");
	// A dotted IPv4 ending is the last two groups.
	const restGroups = rest.length + (isIPv4(rest.at(-1) ?? "") ? 1 : 0);
	const groups = [...lead, ...Array<string>(Math.max(0, 8 - lead.length - restGroups)).fill("0"), ...rest];

	return `${groups
		.slice(0, 4)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":")}::/64`;
}

export function clientAddress(context: Context, header: string | null): string {
	if (header !== null) {
		// The last entry is the one the proxy itself added; a proxy appends to whatever the caller sent, so an earlier
		// entry is anything somebody typed and would give them a fresh bucket on every request.
		const nearest = context.req.header(header)?.split(",").at(-1)?.trim();
		if (nearest !== undefined && nearest !== "") return nearest;
	}

	try {
		return getConnInfo(context).remote.address ?? "unknown";
	} catch {
		// `app.request()` in a test has no socket behind it.
		return "unknown";
	}
}

/**
 * `perAddress` is the ceiling nobody can forge past and `perCaller` the tighter per-session bucket; the longest wait
 * wins.
 */
export function rateLimit(
	limiters: { perCaller: RateLimiter; perAddress: RateLimiter },
	options: {
		/** Distinguishes buckets, so a spent sign-in allowance does not also block reading a page. */
		name: string;
		/** From `visitorHeader`. */
		header: string | null;
	},
): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		const [address, ...rest] = callerKeys(context, options.header);

		const results = [
			limiters.perAddress.check(`${options.name}:${address ?? "unknown"}`),
			...rest.map((key) => limiters.perCaller.check(`${options.name}:${key}`)),
		];

		const refused = results.filter((result) => !result.allowed);
		if (refused.length > 0) {
			throw tooManyRequests(Math.max(1, Math.ceil(Math.max(...refused.map((one) => one.retryAfterMs)) / SECOND_MS)));
		}

		await next();
	});
}
