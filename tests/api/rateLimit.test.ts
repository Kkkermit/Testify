import { type Context, Hono } from "hono";
import { ApiProblem } from "@api/errors";
import { addressBucket, callerKeys, clientAddress, rateLimit, visitorHeader } from "@api/middleware/rateLimit";
import { RateLimiter } from "@core/rateLimiter";

describe("RateLimiter", () => {
	it("allows up to the limit and refuses the next one", () => {
		const limiter = new RateLimiter({ limit: 3, windowMs: 1_000 });

		expect([1, 2, 3].map(() => limiter.check("a", 0).allowed)).toEqual([true, true, true]);
		expect(limiter.check("a", 0).allowed).toBe(false);
	});

	it("says how long to wait", () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 60_000 });
		limiter.check("a", 0);

		expect(limiter.check("a", 10_000).retryAfterMs).toBe(50_000);
	});

	it("starts a fresh window once the old one has passed", () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 1_000 });
		limiter.check("a", 0);

		expect(limiter.check("a", 999).allowed).toBe(false);
		expect(limiter.check("a", 1_000).allowed).toBe(true);
	});

	/** One noisy caller must not spend everybody else's allowance. */
	it("counts each caller separately", () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 1_000 });
		limiter.check("a", 0);

		expect(limiter.check("b", 0).allowed).toBe(true);
	});

	/** Without a bound, a flood of one-off keys is a memory leak with a rate limiter's name on it. */
	it("does not grow without limit when every key is used once", () => {
		const limiter = new RateLimiter({ limit: 10, windowMs: 1_000, maxKeys: 50 });

		for (let index = 0; index < 500; index += 1) limiter.check(`key-${String(index)}`, index * 10);

		expect(limiter.size).toBeLessThanOrEqual(50);
	});

	it("drops the oldest when everything in the window is still live", () => {
		const limiter = new RateLimiter({ limit: 10, windowMs: 600_000, maxKeys: 20 });

		for (let index = 0; index < 100; index += 1) limiter.check(`key-${String(index)}`, index);

		expect(limiter.size).toBeLessThanOrEqual(20);
	});

	it("forgets a caller once their window is over, rather than when there are too many", () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 100 });
		limiter.check("8.8.8.8", 0);
		limiter.check("1.1.1.1", 100);

		expect(limiter.size).toBe(1);
	});

	it("keeps a caller inside the window while it sweeps", () => {
		const limiter = new RateLimiter({ limit: 2, windowMs: 60_000 });
		limiter.check("busy", 0);
		limiter.check("busy", 1);
		limiter.sweep(2);

		expect(limiter.check("busy", 3).allowed).toBe(false);
	});
});

/** The helpers read a live request, so they are tested through a real one. */
async function contextFor(headers: Record<string, string> = {}): Promise<Context> {
	const app = new Hono();
	let captured: Context | undefined;
	app.get("/", (context) => {
		captured = context;
		return context.text("ok");
	});

	await app.request("/", { headers });
	return captured!;
}

describe("callerKeys", () => {
	/** The address is always counted, because the session cookie is attacker-controlled. */
	it("always counts against the address, even when a session cookie is present", async () => {
		const context = await contextFor({ cookie: "dash_session=abc123" });

		expect(callerKeys(context, null)[0]).toMatch(/^i:/);
	});

	/** A session identifies a person where an address identifies a household, so it narrows the bucket. */
	it("adds the session as a second, tighter key, under either name", async () => {
		const plain = await contextFor({ cookie: "dash_session=abc123" });
		const prefixed = await contextFor({ cookie: "__Host-dash_session=abc123" });
		const other = await contextFor({ cookie: "dash_session=def456" });

		expect(callerKeys(plain, null)).toHaveLength(2);
		expect(callerKeys(prefixed, null)).toEqual(callerKeys(plain, null));
		expect(callerKeys(other, null)[1]).not.toBe(callerKeys(plain, null)[1]);
	});

	/** Every limiter keeps ten thousand keys, so a cookie kept whole let a few addresses hold gigabytes in them. */
	it("keeps the session's key short however long the cookie is", async () => {
		const context = await contextFor({ cookie: `dash_session=${"x".repeat(12_000)}` });

		expect(callerKeys(context, null).map((key) => key.length <= 64)).toEqual([true, true]);
	});

	it("counts only the address for anyone not signed in, which is who a sign-in flood is", async () => {
		const context = await contextFor();

		expect(await Promise.resolve(callerKeys(context, null))).toHaveLength(1);
	});
});

describe("clientAddress", () => {
	/** `x-forwarded-for` is ignored unless a proxy is trusted, or anyone could forge their bucket. */
	it("ignores a forwarded header when no proxy is trusted", async () => {
		const context = await contextFor({ "x-forwarded-for": "1.2.3.4" });

		expect(clientAddress(context, null)).not.toBe("1.2.3.4");
	});

	/** A proxy appends the caller's address to whatever they sent, so reading the first entry let anybody pick their own. */
	it("reads the address the trusted proxy added, never one the caller wrote before it", async () => {
		const context = await contextFor({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" });

		expect(clientAddress(context, "x-forwarded-for")).toBe("203.0.113.7");
	});

	/** The last forwarded address there can be Railway's own, which would count every visitor as one. */
	it("reads the header Railway documents when it runs there, and only behind a trusted proxy", async () => {
		const context = await contextFor({ "x-forwarded-for": "203.0.113.7, 198.51.100.1", "x-real-ip": "203.0.113.7" });
		const onRailway = { DASHBOARD_TRUST_PROXY: true, RAILWAY_PROJECT_ID: "project" };

		expect(clientAddress(context, visitorHeader(onRailway))).toBe("203.0.113.7");
		expect(visitorHeader({ ...onRailway, DASHBOARD_TRUST_PROXY: false })).toBeNull();
		expect(visitorHeader({ ...onRailway, RAILWAY_PROJECT_ID: undefined })).toBe("x-forwarded-for");
	});

	it("copes with a trusted proxy that sent nothing", async () => {
		const context = await contextFor();

		expect(clientAddress(context, "x-forwarded-for")).toBe("unknown");
	});
});

describe("addressBucket", () => {
	/** One IPv6 caller usually holds a whole /64, which was 2^64 fresh buckets to rotate through. */
	it("counts an IPv6 address by its /64, and leaves IPv4 as it is", () => {
		const rows: [string, string][] = [
			["2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"],
			["2001:0DB8:0001:0002:ffff:ffff:ffff:ffff", "2001:db8:1:2::/64"],
			["2001:db8::1", "2001:db8:0:0::/64"],
			["::1", "0:0:0:0::/64"],
			["fe80::1%eth0", "fe80:0:0:0::/64"],
			["::ffff:203.0.113.7", "203.0.113.7"],
			["203.0.113.7", "203.0.113.7"],
			["unknown", "unknown"],
		];

		expect(rows.filter(([address, bucket]) => addressBucket(address) !== bucket)).toEqual([]);
	});

	it("puts two addresses in one /64 in the same bucket through the forwarded header", async () => {
		const [first, second] = await Promise.all([
			contextFor({ "x-forwarded-for": "2001:db8:1:2::a" }),
			contextFor({ "x-forwarded-for": "2001:db8:1:2::b" }),
		]);

		expect(callerKeys(first, "x-forwarded-for")[0]).toBe(callerKeys(second, "x-forwarded-for")[0]);
	});
});

describe("the middleware, against a caller who forges cookies", () => {
	function app(): Hono {
		const instance = new Hono();
		const limiters = {
			perCaller: new RateLimiter({ limit: 3, windowMs: 60_000 }),
			perAddress: new RateLimiter({ limit: 5, windowMs: 60_000 }),
		};
		instance.use("*", rateLimit(limiters, { name: "t", header: null }));
		instance.get("/", (context) => context.text("ok"));
		instance.onError((error) => Response.json({ e: 1 }, { status: error instanceof ApiProblem ? error.status : 500 }));
		return instance;
	}

	it("still refuses once the address ceiling is spent, however many cookies are used", async () => {
		const instance = app();
		const statuses: number[] = [];

		for (let index = 0; index < 8; index += 1) {
			const response = await instance.request("/", { headers: { cookie: `dash_session=forged${String(index)}` } });
			statuses.push(response.status);
		}

		expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
	});

	/** One person's own bucket is the tighter of the two, so a single session cannot spend the whole address. */
	it("refuses one session at its own limit before the address ceiling", async () => {
		const instance = app();
		const statuses: number[] = [];

		for (let index = 0; index < 5; index += 1) {
			const response = await instance.request("/", { headers: { cookie: "dash_session=same" } });
			statuses.push(response.status);
		}

		expect(statuses).toEqual([200, 200, 200, 429, 429]);
	});
});
