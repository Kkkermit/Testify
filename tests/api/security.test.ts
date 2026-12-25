import { DiscordAPIError, HTTPError, RESTJSONErrorCodes } from "discord.js";
import { indexable } from "@api/middleware/security";
import { createApi } from "@api/server";
import { DAY_MS } from "@config/constants";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { databaseConnected, databaseLost } from "@database/connection";
import { findSession, touchSession } from "@database/repositories/dashboardSessionRepository";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/connection", () => ({
	databaseConnected: jest.fn(() => true),
	databaseLost: jest.fn(() => false),
}));
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardSessionRepository", () => ({
	findSession: jest.fn(() => Promise.resolve(null)),
	touchSession: jest.fn(() => Promise.resolve()),
	deleteSession: jest.fn(() => Promise.resolve()),
	deleteSessionsFor: jest.fn(() => Promise.resolve()),
}));
jest.mocked(databaseConnected).mockReturnValue(true);

const CSRF = "a-csrf-secret-of-some-length";

function envFor(overrides: Partial<Env> = {}): Env {
	return {
		NODE_ENV: "production",
		DASHBOARD_PORT: 3_000,
		DASHBOARD_BIND: "127.0.0.1",
		DASHBOARD_TRUST_PROXY: false,
		...overrides,
	} as Env;
}

function apiFor(env: Env = envFor(), client: TestifyClient = createMockClient({ isReady: () => true } as never)) {
	return createApi(client, env);
}

/** Both halves of the double-submit, as a browser running the SPA would send them. */
function signed(method: string, extra: Record<string, string> = {}): RequestInit {
	return { method, headers: { cookie: `__Host-dash_csrf=${CSRF}`, "x-csrf-token": CSRF, ...extra } };
}

describe("security headers", () => {
	it("sends a policy that stops an injected script running", async () => {
		const csp = (await apiFor().request("/api/health")).headers.get("content-security-policy") ?? "";

		expect(csp).toContain("script-src 'self'");
		expect(csp).not.toContain("unsafe-eval");
		// An inline <script> or an onerror= attribute is what an injection actually plants.
		expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
	});

	/** One framed click on this dashboard can wipe a guild's economy. */
	it("refuses to be framed, by both mechanisms", async () => {
		const headers = (await apiFor().request("/api/health")).headers;

		expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
		expect(headers.get("x-frame-options")).toBe("DENY");
	});

	/** robots.txt only asks; this tells a crawler that ignored it not to keep what it found. */
	it("refuses to be indexed", async () => {
		expect((await apiFor().request("/api/health")).headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
	});

	/**
	 * The home page in each language, the docs, the help articles and the icons a result shows are there to be found; a
	 * server's screens and the source browser, which a crawler sees as an empty shell titled like the home page, are not.
	 */
	it("lets the website's own pages and icons be indexed and nothing else", () => {
		const pages = [
			"/",
			"/de",
			"/ja/",
			"/ru",
			"/docs",
			"/docs/hosting",
			"/docs/guides/add-the-bot",
			"/terms",
			"/privacy",
			"/favicon.png",
			"/icon-512.png",
		];
		const hidden = [
			"/guilds",
			"/sign-in",
			"/owner",
			"/source-code",
			"/source-code/src/index.ts",
			"/en",
			"/fr/docs",
			"/xx",
			"/docs/a/b",
			"/docs/guides/a/b",
			"/docs/setup.md",
			"/api/site",
			"/status",
			"/favicon.png.map",
			"/assets/icon-512.png",
		];

		expect(pages.filter((path) => !indexable(path))).toEqual([]);
		expect(hidden.filter((path) => indexable(path))).toEqual([]);
	});

	it("stops a JSON response being sniffed as HTML", async () => {
		expect((await apiFor().request("/api/health")).headers.get("x-content-type-options")).toBe("nosniff");
	});

	it("leaks nothing through the referer, and keeps responses out of shared caches", async () => {
		const headers = (await apiFor().request("/api/health")).headers;

		expect(headers.get("referrer-policy")).toBe("no-referrer");
		expect(headers.get("cache-control")).toBe("no-store");
	});

	it("allows Discord's CDN for avatars and nothing else for images", async () => {
		const csp = (await apiFor().request("/api/health")).headers.get("content-security-policy") ?? "";

		expect(csp).toContain("img-src 'self' https://cdn.discordapp.com data:");
		expect(csp).toContain("base-uri 'none'");
		expect(csp).toContain("object-src 'none'");
	});

	/** HSTS over plain HTTP would pin a self-hoster's localhost to a scheme it cannot serve. */
	it("only pins HTTPS when it is actually served over HTTPS", async () => {
		const plain = apiFor(envFor({ DASHBOARD_BASE_URL: "http://localhost:5174" }));
		const secure = apiFor(envFor({ DASHBOARD_BASE_URL: "https://dash.example.com" }));

		expect((await plain.request("/api/health")).headers.get("strict-transport-security")).toBeNull();
		expect((await secure.request("/api/health")).headers.get("strict-transport-security")).toContain("max-age=");
	});
});

describe("CSRF protection", () => {
	function withPost(env: Env = envFor()) {
		const app = apiFor(env);
		app.post("/api/thing", (context) => context.json({ ok: true }));
		return app;
	}

	it("lets a request through when the header matches the cookie", async () => {
		expect((await withPost().request("/api/thing", signed("POST"))).status).toBe(200);
	});

	/** This is the whole attack: another site can make the browser send the cookie, but cannot set the header. */
	it("refuses a write carrying the cookie but no header", async () => {
		const response = await withPost().request("/api/thing", {
			method: "POST",
			headers: { cookie: `__Host-dash_csrf=${CSRF}` },
		});

		expect(response.status).toBe(403);
		expect(((await response.json()) as { error: { code: string } }).error.code).toBe("csrf");
	});

	it("refuses a header that does not match the cookie", async () => {
		const response = await withPost().request("/api/thing", {
			method: "POST",
			headers: { cookie: `__Host-dash_csrf=${CSRF}`, "x-csrf-token": "not-the-secret-at-all-no" },
		});

		expect(response.status).toBe(403);
	});

	it("refuses a write with neither", async () => {
		expect((await withPost().request("/api/thing", { method: "POST" })).status).toBe(403);
	});

	it("guards every mutating verb, not just POST", async () => {
		const app = apiFor();
		for (const verb of ["POST", "PUT", "PATCH", "DELETE"] as const) {
			app.on(verb, "/api/thing", (context) => context.json({ ok: true }));
		}

		for (const verb of ["POST", "PUT", "PATCH", "DELETE"]) {
			expect((await app.request("/api/thing", { method: verb })).status).toBe(403);
		}
	});

	/** Reads are exempt, which is exactly why no GET may ever change anything. */
	it("does not ask a read for a token", async () => {
		expect((await apiFor().request("/api/health")).status).toBe(200);
	});
});

describe("the error boundary", () => {
	it("says nothing about an internal failure", async () => {
		const client = createMockClient({ isReady: () => true } as never);
		const logged = jest.spyOn(client.logger, "error");
		const app = apiFor(envFor(), client);
		app.get("/api/boom", () => {
			throw new Error("/srv/testify/dist/api/secret.js exploded");
		});

		const response = await app.request("/api/boom");
		const body = (await response.json()) as { error: { code: string; message: string } };

		expect(response.status).toBe(500);
		expect(body.error.message).not.toMatch(/srv|dist|exploded/);
		expect(logged).toHaveBeenCalled();
	});

	/** The bot already separates "you did something wrong" from "this is a bug"; that is what 400 is for. */
	it("turns a UserFacingError into a 400 with its own wording", async () => {
		const app = apiFor();
		app.get("/api/nope", () => {
			throw new UserFacingError("That role sits above mine.");
		});

		const response = await app.request("/api/nope");
		const body = (await response.json()) as { error: { code: string; message: string } };

		expect(response.status).toBe(400);
		expect(body.error.message).toBe("That role sits above mine.");
	});

	/** A channel the bot was never let into made every route that posted there answer as though the bot were broken. */
	it("answers Discord turning the bot away as the server's permission to fix, not as a bug", async () => {
		const client = createMockClient({ isReady: () => true } as never);
		const logged = jest.spyOn(client.logger, "error");
		const app = apiFor(envFor(), client);
		const code = RESTJSONErrorCodes.MissingPermissions;
		app.get("/api/refused", () => {
			throw new DiscordAPIError(
				{ message: "Missing Permissions", code },
				code,
				403,
				"POST",
				"/channels/1/messages",
				{},
			);
		});

		const response = await app.request("/api/refused");
		const body = (await response.json()) as { error: { code: string; message: string } };

		expect([response.status, body.error.code]).toEqual([403, "bot_missing_permission"]);
		expect(body.error.message).not.toContain("/channels/");
		expect(logged).not.toHaveBeenCalled();
	});

	it("says Discord is down, or has lost the thing asked for, rather than that the bot is broken", async () => {
		const client = createMockClient({ isReady: () => true } as never);
		const logged = jest.spyOn(client.logger, "error");
		const app = apiFor(envFor(), client);
		const code = RESTJSONErrorCodes.UnknownChannel;
		app.get("/api/down", () => {
			throw new HTTPError(503, "Service Unavailable", "POST", "/channels/1/messages", {});
		});
		app.get("/api/gone", () => {
			throw new DiscordAPIError({ message: "Unknown Channel", code }, code, 404, "POST", "/channels/1/messages", {});
		});

		expect((await app.request("/api/down")).status).toBe(502);
		expect((await app.request("/api/gone")).status).toBe(404);
		expect(logged).not.toHaveBeenCalled();
	});

	it("does not log a refusal as an error", async () => {
		const client = createMockClient({ isReady: () => true } as never);
		const logged = jest.spyOn(client.logger, "error");
		const app = apiFor(envFor(), client);
		app.get("/api/nope", () => {
			throw new UserFacingError("Not allowed.");
		});

		await app.request("/api/nope");
		expect(logged).not.toHaveBeenCalled();
	});
});

describe("the body limit", () => {
	/** An unbounded body is a memory exhaustion vector on a process that is also a Discord bot. */
	it("refuses a body far larger than any settings patch", async () => {
		const app = apiFor();
		app.post("/api/thing", (context) => context.json({ ok: true }));

		const response = await app.request("/api/thing", {
			...signed("POST", { "content-type": "application/json" }),
			body: JSON.stringify({ note: "x".repeat(200_000) }),
		});

		expect(response.status).toBe(400);
	});

	it("accepts an ordinary one", async () => {
		const app = apiFor();
		app.post("/api/thing", (context) => context.json({ ok: true }));

		const response = await app.request("/api/thing", {
			...signed("POST", { "content-type": "application/json" }),
			body: JSON.stringify({ enabled: true }),
		});

		expect(response.status).toBe(200);
	});
});

describe("rate limiting", () => {
	/** One signed-in caller spends their own bucket long before the looser ceiling their address gets. */
	it("eventually refuses a caller hammering the API, and says when to come back", async () => {
		const app = apiFor();
		const headers = { cookie: "__Host-dash_session=one-caller" };

		let last = await app.request("/api/health", { headers });
		for (let attempt = 0; attempt < 400 && last.status !== 429; attempt += 1) {
			last = await app.request("/api/health", { headers });
		}

		expect(last.status).toBe(429);
		expect(Number(last.headers.get("retry-after"))).toBeGreaterThan(0);
		expect(((await last.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
		// A page refused here is raw JSON in the browser, where the app would have said it in words.
		expect((await app.request("/guilds", { headers })).status).not.toBe(429);
	});

	it("limits the app's own files as well", async () => {
		const app = apiFor();
		const headers = { cookie: "__Host-dash_session=one-caller" };
		const statuses: number[] = [];
		for (let attempt = 0; attempt < 301; attempt += 1) {
			statuses.push((await app.request("/assets/index.js", { headers })).status);
		}

		expect(statuses.indexOf(429)).toBe(300);
		expect((await app.request("/api/health", { headers })).status).toBe(200);
	});

	/** A question can cost the owner a model call, so ten a minute is the allowance, and reading pages is unaffected. */
	it("counts questions to the support assistant apart, and far more tightly", async () => {
		const app = apiFor();
		const headers = { cookie: "__Host-dash_session=asker" };

		const statuses: number[] = [];
		for (let attempt = 0; attempt < 11; attempt += 1) {
			statuses.push((await app.request("/api/support/ask", { method: "POST", headers })).status);
		}

		expect(statuses.slice(0, 10)).not.toContain(429);
		expect(statuses[10]).toBe(429);
		expect((await app.request("/api/health", { headers })).status).toBe(200);
	});
});

/** `verifyCsrf` reads the session's stored secret, so it has to run after `loadSession`. */
describe("the CSRF check and the session it reads", () => {
	const SESSION_SECRET = "the-secret-stored-on-the-session";

	function oauthEnv(): Env {
		return envFor({
			DISCORD_CLIENT_ID: "100000000000000009",
			DISCORD_CLIENT_SECRET: "a-client-secret",
			DASHBOARD_BASE_URL: "https://dash.example.test",
			DASHBOARD_SESSION_SECRET: "a-session-secret-long-enough-to-derive-from",
			DASHBOARD_SESSION_TTL_DAYS: 7,
			DASHBOARD_ENABLED: true,
		});
	}

	function withSession(daysLeft = 1): TestifyClient {
		jest.mocked(touchSession).mockClear();
		jest.mocked(findSession).mockResolvedValue({
			_id: "session-id",
			userId: "100000000000000001",
			username: "someone",
			csrfSecret: SESSION_SECRET,
			expiresAt: new Date(Date.now() + daysLeft * DAY_MS),
		} as never);

		return createMockClient({ isReady: () => true } as never);
	}

	it("refuses a matched cookie and header that are not the session's secret", async () => {
		const response = await apiFor(oauthEnv(), withSession()).request("/api/auth/logout", {
			method: "POST",
			headers: { cookie: `__Host-dash_session=session-id; __Host-dash_csrf=${CSRF}`, "x-csrf-token": CSRF },
		});

		expect(response.status).toBe(403);
	});

	it("answers somebody signed in while the database is too full to extend their session", async () => {
		jest.mocked(touchSession).mockRejectedValueOnce(new Error("you are over your space quota, using 513 MB of 512 MB"));

		const app = apiFor(oauthEnv(), withSession());
		app.get("/api/thing", (context) => context.text(context.get("session")?.userId ?? "nobody"));

		const response = await app.request("/api/thing", { headers: { cookie: "__Host-dash_session=session-id" } });

		expect(await response.text()).toBe("100000000000000001");
	});

	/** The cookies ran out a week after the sign-in however much they were used, though the setting is for an idle one. */
	it("moves a session's end on with its use, cookies and all, and leaves one just moved alone", async () => {
		const read = async (daysLeft: number): Promise<string[]> => {
			const app = apiFor(oauthEnv(), withSession(daysLeft));
			app.get("/api/thing", (context) => context.text("ok"));
			const response = await app.request("/api/thing", { headers: { cookie: "__Host-dash_session=session-id" } });
			return response.headers.getSetCookie();
		};

		expect(await read(6)).toEqual([
			expect.stringMatching(/^__Host-dash_session=session-id; Max-Age=604800;.*HttpOnly/),
			expect.stringMatching(new RegExp(`^__Host-dash_csrf=${SESSION_SECRET}; Max-Age=604800;`)),
		]);
		expect(touchSession).toHaveBeenCalledWith("session-id", 7);

		expect(await read(7)).toEqual([]);
		expect(touchSession).not.toHaveBeenCalled();
	});

	/** Both are on the one answer, and a browser keeps the last. */
	it("clears the cookies last when a session about to be moved on signs out", async () => {
		const response = await apiFor(oauthEnv(), withSession()).request("/api/auth/logout", {
			method: "POST",
			headers: {
				cookie: `__Host-dash_session=session-id; __Host-dash_csrf=${SESSION_SECRET}`,
				"x-csrf-token": SESSION_SECRET,
			},
		});
		const last = new Map(response.headers.getSetCookie().map((cookie) => [cookie.split("=")[0], cookie]));

		expect(last.get("__Host-dash_session")).toContain("Max-Age=0");
		expect(last.get("__Host-dash_csrf")).toContain("Max-Age=0");
	});

	it("still opens the public pages for somebody signed in while the database is away", async () => {
		jest.mocked(databaseLost).mockReturnValue(true);
		const app = apiFor(oauthEnv(), withSession());
		const signedIn = { headers: { cookie: "__Host-dash_session=session-id" } };

		expect((await app.request("/api/site", signedIn)).status).toBe(200);
		expect((await app.request("/api/guilds", signedIn)).status).toBe(503);
		jest.mocked(databaseLost).mockReturnValue(false);
	});

	it("accepts the session's own secret", async () => {
		const response = await apiFor(oauthEnv(), withSession()).request("/api/auth/logout", {
			method: "POST",
			headers: {
				cookie: `__Host-dash_session=session-id; __Host-dash_csrf=${SESSION_SECRET}`,
				"x-csrf-token": SESSION_SECRET,
			},
		});

		expect(response.status).toBe(204);
	});
});
