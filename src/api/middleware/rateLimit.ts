import { createHash } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { readAnyCookie, SESSION_COOKIE } from "@api/cookies";
import { tooManyRequests } from "@api/errors";

interface RateLimitOptions {
	limit: number;
	windowMs: number;
	/** Distinguishes buckets, so a spent sign-in allowance does not also block reading a page. */
	name: string;
}

interface Window {
	count: number;
	resetAt: number;
}

/** Fixed-window counting in memory; the bot is one process, so nothing is shared. */
export class RateLimiter {
	private readonly windows = new Map<string, Window>();
	private readonly limit: number;
	private readonly windowMs: number;

	/** Without a bound, a flood of one-off keys is a memory leak with a rate limiter's name on it. */
	private readonly maxKeys: number;

	constructor(options: { limit: number; windowMs: number; maxKeys?: number }) {
		this.limit = options.limit;
		this.windowMs = options.windowMs;
		this.maxKeys = options.maxKeys ?? 10_000;
	}

	check(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
		const existing = this.windows.get(key);

		if (existing === undefined || existing.resetAt <= now) {
			if (this.windows.size >= this.maxKeys) this.sweep(now);
			this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
			return { allowed: true, retryAfterMs: 0 };
		}

		existing.count += 1;
		if (existing.count <= this.limit) return { allowed: true, retryAfterMs: 0 };

		return { allowed: false, retryAfterMs: existing.resetAt - now };
	}

	sweep(now = Date.now()): void {
		for (const [key, window] of this.windows) {
			if (window.resetAt <= now) this.windows.delete(key);
		}

		// Everything is still live, so the bound is real traffic rather than stale keys. Drop the oldest.
		if (this.windows.size >= this.maxKeys) {
			const oldest = [...this.windows.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
			for (const [key] of oldest.slice(0, Math.ceil(this.maxKeys / 4))) this.windows.delete(key);
		}
	}

	get size(): number {
		return this.windows.size;
	}
}

/**
 * Every key a request is counted against. The address is always one, because the session cookie is attacker-controlled
 * and can only narrow the bucket; it is kept as a digest, since a cookie can be kilobytes long.
 */
export function callerKeys(context: Context, trustProxy: boolean): string[] {
	const keys = [`i:${addressBucket(clientAddress(context, trustProxy))}`];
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

export function clientAddress(context: Context, trustProxy: boolean): string {
	if (trustProxy) {
		// The last entry is the one the proxy itself added; a proxy appends to whatever the caller sent, so an earlier
		// entry is anything somebody typed and would give them a fresh bucket on every request.
		const nearest = context.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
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
	options: Pick<RateLimitOptions, "name"> & { trustProxy: boolean },
): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		const [address, ...rest] = callerKeys(context, options.trustProxy);

		const results = [
			limiters.perAddress.check(`${options.name}:${address ?? "unknown"}`),
			...rest.map((key) => limiters.perCaller.check(`${options.name}:${key}`)),
		];

		const refused = results.filter((result) => !result.allowed);
		if (refused.length > 0) {
			throw tooManyRequests(Math.max(1, Math.ceil(Math.max(...refused.map((one) => one.retryAfterMs)) / 1_000)));
		}

		await next();
	});
}
