import { Status } from "discord.js";
import { ApiProblem, UpstreamProblem } from "@api/errors";
import { createApi, listenAdvice, startApi, worthRetrying } from "@api/server";
import { DAY_MS, MINUTE_MS } from "@config/constants";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { databaseConnected } from "@database/connection";
import { announcePages } from "@lib/site/indexNow.util";
import { type ApiErrorBody, type HealthResponse, RESTORABLE, type Restorable } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/connection", () => ({ databaseConnected: jest.fn(() => true) }));
jest.mock("@lib/site/indexNow.util", () => ({
	...jest.requireActual<object>("@lib/site/indexNow.util"),
	announcePages: jest.fn(() => Promise.resolve()),
}));

const connected = jest.mocked(databaseConnected);

function apiFor(client: TestifyClient): ReturnType<typeof createApi> {
	return createApi(client, { DASHBOARD_ENABLED: true, DASHBOARD_PORT: 3_000, DASHBOARD_BIND: "127.0.0.1" } as Env);
}

function readyClient(isReady = true): TestifyClient {
	return createMockClient({ isReady: jest.fn(() => isReady) } as unknown as Partial<TestifyClient>);
}

describe("the health endpoint", () => {
	/** A search engine refused robots.txt stops reading the site altogether. */
	it("still gives robots.txt and the sitemap to a crawler that has spent its allowance", async () => {
		const app = apiFor(readyClient());
		const statusOf = async (path: string): Promise<number> => (await app.request(path)).status;
		for (let asked = 0; asked < 2_000 && (await statusOf("/docs")) !== 429; asked++);

		expect(await statusOf("/docs")).toBe(429);
		expect(await statusOf("/robots.txt")).not.toBe(429);
		expect(await statusOf("/sitemap.xml")).not.toBe(429);
	});

	it("reports ready when Discord and the database are both up", async () => {
		connected.mockReturnValue(true);

		const response = await apiFor(readyClient()).request("/api/health");
		const body = (await response.json()) as HealthResponse;

		expect(response.status).toBe(200);
		expect(body).toMatchObject({ ok: true, discord: "ready", database: "connected" });
		expect(body.uptimeMs).toBeGreaterThan(0);
	});

	/** A dashboard that says "ok" while the database is down would send every later request into a timeout. */
	it("is not ok when the database is disconnected", async () => {
		connected.mockReturnValue(false);

		const body = (await (await apiFor(readyClient()).request("/api/health")).json()) as HealthResponse;

		expect(body).toMatchObject({ ok: false, database: "disconnected" });
	});

	it("is not ok while the gateway is still connecting", async () => {
		connected.mockReturnValue(true);

		const body = (await (await apiFor(readyClient(false)).request("/api/health")).json()) as HealthResponse;

		expect(body).toMatchObject({ ok: false, discord: "connecting" });
	});

	it("is not ok once a running bot has lost Discord", async () => {
		connected.mockReturnValue(true);
		const client = readyClient();
		client.ws.shards.forEach((shard) => {
			shard.status = Status.Connecting;
		});

		const body = (await (await apiFor(client).request("/api/health")).json()) as HealthResponse;

		expect(body).toMatchObject({ ok: false, discord: "connecting" });
	});
});

describe("the error boundary", () => {
	afterEach(() => jest.useRealTimers());

	/** Without the boundary a throwing route leaves the request hanging, with nothing to say what happened. */
	it("turns a throwing route into a 500 rather than letting it escape", async () => {
		const client = readyClient();
		const logged = jest.spyOn(client.logger, "error");
		const app = apiFor(client);
		app.get("/api/boom", () => {
			throw new Error("a secret internal path");
		});

		const response = await app.request("/api/boom");
		const body = (await response.json()) as ApiErrorBody;

		expect(response.status).toBe(500);
		expect(body.error.code).toBe("internal");
		expect(body.error.message).not.toContain("secret");
		expect(logged).toHaveBeenCalled();
	});

	/** Discord rate-limiting a sign-in check logged a stack trace that read like the bot had broken. */
	it("notes Discord failing as a warning with its status, not as an error", async () => {
		const client = readyClient();
		const errors = jest.spyOn(client.logger, "error");
		const warnings = jest.spyOn(client.logger, "warn");
		const app = apiFor(client);
		app.get("/api/upstream", () => {
			throw new UpstreamProblem(429, "Discord did not answer. Try again shortly.");
		});

		const response = await app.request("/api/upstream");

		expect(response.status).toBe(502);
		expect(errors).not.toHaveBeenCalled();
		expect(warnings).toHaveBeenCalledWith(
			expect.objectContaining({ service: "Discord", status: 429 }),
			expect.any(String),
		);
	});

	/** Refusals were at debug alone, and a sign-in that failed left nothing; an outage left a line for every request. */
	it("tells the operator once a day what was turned away, and does not name an outage at every request", async () => {
		jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
		const client = readyClient();
		const [info, warnings] = [jest.spyOn(client.logger, "info"), jest.spyOn(client.logger, "warn")];
		const app = apiFor(client);
		app.get("/api/upstream", () => {
			throw new UpstreamProblem(answer, "Discord did not answer. Try again shortly.");
		});
		let answer = 0;
		const told = (): unknown[] => info.mock.calls.map(([fields]) => fields);

		for (const path of ["/api/notices", "/api/notices", "/api/auth/me", "/api/auth/callback", "/api/nope"]) {
			await app.request(path);
		}
		for (let asked = 0; asked < 3; asked++) await app.request("/api/upstream");

		expect(warnings).toHaveBeenCalledTimes(1);

		jest.advanceTimersByTime(MINUTE_MS);
		await app.request("/api/upstream");
		expect(warnings).toHaveBeenCalledTimes(2);
		answer = 401;
		await app.request("/api/upstream");
		expect(warnings).toHaveBeenCalledTimes(3);
		expect(told()).toEqual([]);

		jest.advanceTimersByTime(DAY_MS);
		expect(told()).toEqual([
			{ refused: { unauthenticated: 2, sign_in_failed: 1, discord_unreachable: 5 }, spanMs: DAY_MS },
		]);
		jest.advanceTimersByTime(DAY_MS);
		expect(info).toHaveBeenCalledTimes(1);
	});

	it("sends a sign-in that fails back to the page with the button on it", async () => {
		for (const path of ["/api/auth/login", "/api/auth/callback?code=abc&state=def"]) {
			const response = await apiFor(readyClient()).request(path);

			expect(response.status).toBe(302);
			expect(response.headers.get("location")).toBe("/sign-in?error=failed");
		}
	});

	it("logs no error for a refusal the route chose, whatever its status", async () => {
		const client = readyClient();
		const errors = jest.spyOn(client.logger, "error");
		const app = apiFor(client);
		app.get("/api/busy", () => {
			throw new ApiProblem(503, "source_busy", "Try this one again later.");
		});

		expect((await app.request("/api/busy")).status).toBe(503);
		expect(errors).not.toHaveBeenCalled();
	});

	/** A packed answer's length gives away a secret in it to somebody who can add text beside it, so only these few are. */
	it("packs the help index and leaves every other answer as it is", async () => {
		const app = apiFor(readyClient());
		app.get("/api/thing", (context) => context.json({ text: "a".repeat(5_000) }));
		const packed = async (path: string): Promise<string | null> =>
			(await app.request(path, { headers: { "accept-encoding": "gzip" } })).headers.get("content-encoding");

		expect([await packed("/api/support"), await packed("/api/thing")]).toEqual(["gzip", null]);
	});

	it("answers an unknown path with the same error shape", async () => {
		const response = await apiFor(readyClient()).request("/api/nope");
		const body = (await response.json()) as ApiErrorBody;

		expect(response.status).toBe(404);
		expect(body.error.code).toBe("not_found");
	});
});

/** Every settings screen's `guilds.route(…)` line is mounted. */
describe("the IndexNow key", () => {
	/** IndexNow reads the key back from the site to believe the pages came from its owner, and nothing else is served. */
	it("is served as text at its own address only when one is set", async () => {
		const key = "3f1c9b2e-indexnow-key";
		const keyed = createApi(readyClient(), {
			DASHBOARD_PORT: 3_000,
			DASHBOARD_BIND: "127.0.0.1",
			INDEXNOW_KEY: key,
		} as Env);
		const response = await keyed.request(`/${key}.txt`);

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
		expect(await response.text()).toBe(key);
		expect((await keyed.request("/another-key-of-ours.txt")).status).toBe(404);
		expect((await apiFor(readyClient()).request(`/${key}.txt`)).status).toBe(404);
	});
});

describe("the guild settings sub-routes", () => {
	/** Put back sends the old values to the route that made the change, so a path that moved would answer 404 there. */
	it("serve every route a change is put back through, and the read it is checked against", () => {
		const mounted = new Set(apiFor(readyClient()).routes.map((route) => `${route.method} ${route.path}`));
		const missing = Object.values(RESTORABLE as Record<string, Restorable>)
			.flatMap((entry) => [`${entry.method} ${entry.path}`, `GET ${entry.read ?? entry.path}`])
			.map((route) => route.replace(" /", " /api/guilds/:guildId/"))
			.filter((route) => !mounted.has(route));

		expect(missing).toEqual([]);
	});

	/** A sub-app left unmounted falls through to the SPA, so the route table is the only place it shows. */
	it("are all mounted", () => {
		const mounted = new Set(apiFor(readyClient()).routes.map((route) => `${route.method} ${route.path}`));
		const expected: [method: string, path: string][] = [
			["GET", "/api/guilds/:guildId/levelling"],
			["GET", "/api/guilds/:guildId/welcome"],
			["GET", "/api/guilds/:guildId/goodbye"],
			["PATCH", "/api/guilds/:guildId/goodbye"],
			["GET", "/api/guilds/:guildId/cases"],
			["GET", "/api/guilds/:guildId/cases/settings"],
			["PUT", "/api/guilds/:guildId/cases/settings"],
			["GET", "/api/guilds/:guildId/bans"],
			["POST", "/api/guilds/:guildId/bans/:userId/unban"],
			["GET", "/api/guilds/:guildId/channel-tools"],
			["PATCH", "/api/guilds/:guildId/channel-tools/:channelId"],
			["POST", "/api/guilds/:guildId/announcements"],
			["GET", "/api/guilds/:guildId/tickets/open"],
			["POST", "/api/guilds/:guildId/tickets/open/:channelId/close"],
			["GET", "/api/guilds/:guildId/raid-protection"],
			["PATCH", "/api/guilds/:guildId/raid-protection"],
			["GET", "/api/guilds/:guildId/honeypot"],
			["PATCH", "/api/guilds/:guildId/honeypot"],
			["POST", "/api/guilds/:guildId/honeypot/warning"],
			["GET", "/api/guilds/:guildId/birthdays"],
			["PATCH", "/api/guilds/:guildId/birthdays"],
			["GET", "/api/guilds/:guildId/starboard"],
			["PATCH", "/api/guilds/:guildId/starboard"],
			["GET", "/api/guilds/:guildId/temp-voice"],
			["PATCH", "/api/guilds/:guildId/temp-voice"],
			["GET", "/api/guilds/:guildId/audit-log"],
			["PATCH", "/api/guilds/:guildId/audit-log"],
			["POST", "/api/guilds/:guildId/audit-log/test"],
			["GET", "/api/guilds/:guildId/settings"],
			["PATCH", "/api/guilds/:guildId/settings/prefix"],
			["PATCH", "/api/guilds/:guildId/settings/anti-link"],
			["PUT", "/api/guilds/:guildId/settings/auto-roles"],
			["PATCH", "/api/guilds/:guildId/settings/counting"],
			["PATCH", "/api/guilds/:guildId/settings/voice-stats"],

			["GET", "/api/guilds/:guildId/verification"],
			["PATCH", "/api/guilds/:guildId/verification"],
			["GET", "/api/guilds/:guildId/automod"],
			["POST", "/api/guilds/:guildId/automod"],
			["PATCH", "/api/guilds/:guildId/automod/:ruleId"],
			["DELETE", "/api/guilds/:guildId/automod/:ruleId"],
			["GET", "/api/guilds/:guildId/sticky"],
			["PUT", "/api/guilds/:guildId/sticky"],
			["DELETE", "/api/guilds/:guildId/sticky/:channelId"],
			["GET", "/api/guilds/:guildId/auto-responders"],
			["POST", "/api/guilds/:guildId/auto-responders"],
			["PUT", "/api/guilds/:guildId/auto-responders/:responderId"],
			["DELETE", "/api/guilds/:guildId/auto-responders/:responderId"],
			["GET", "/api/guilds/:guildId/scheduled-messages"],
			["POST", "/api/guilds/:guildId/scheduled-messages"],
			["PUT", "/api/guilds/:guildId/scheduled-messages/:messageId"],
			["DELETE", "/api/guilds/:guildId/scheduled-messages/:messageId"],
			["GET", "/api/guilds/:guildId/treasure"],
			["PATCH", "/api/guilds/:guildId/treasure"],
			["POST", "/api/guilds/:guildId/treasure/reset"],
			["GET", "/api/guilds/:guildId/music"],
			["PATCH", "/api/guilds/:guildId/music"],
			["GET", "/api/guilds/:guildId/bot-stats"],
			["PUT", "/api/guilds/:guildId/bot-stats"],
			["DELETE", "/api/guilds/:guildId/bot-stats"],
			["GET", "/api/guilds/:guildId/member-count"],
			["GET", "/api/guilds/:guildId/giveaways"],
			["POST", "/api/guilds/:guildId/giveaways"],
			["POST", "/api/guilds/:guildId/giveaways/:messageId/end"],
			["POST", "/api/guilds/:guildId/giveaways/:messageId/reroll"],
			["DELETE", "/api/guilds/:guildId/giveaways/:messageId"],
			["GET", "/api/guilds/:guildId/tickets"],
			["PATCH", "/api/guilds/:guildId/tickets"],
			["DELETE", "/api/guilds/:guildId/tickets"],
			["GET", "/api/guilds/:guildId/lottery"],
			["PATCH", "/api/guilds/:guildId/lottery"],
			["DELETE", "/api/guilds/:guildId/lottery"],
			["GET", "/api/guilds/:guildId/members/leaderboard"],
			["GET", "/api/guilds/:guildId/members/:userId"],
			["POST", "/api/guilds/:guildId/members/:userId/kick"],
			["POST", "/api/guilds/:guildId/members/:userId/ban"],
			["GET", "/api/guilds/:guildId/members/search"],
			["GET", "/api/guilds/:guildId/warnings"],
			["POST", "/api/guilds/:guildId/warnings"],
			["GET", "/api/guilds/:guildId/warnings/punishments"],
			["PUT", "/api/guilds/:guildId/warnings/punishments"],
			["PATCH", "/api/guilds/:guildId/warnings/:userId/:warnId"],
			["DELETE", "/api/guilds/:guildId/warnings/:userId/:warnId"],
			["DELETE", "/api/guilds/:guildId/warnings/:userId"],
			["PATCH", "/api/guilds/:guildId/members/:userId/level"],
			["PATCH", "/api/guilds/:guildId/members/:userId/money"],
			["DELETE", "/api/guilds/:guildId/members/:userId/softban"],
			["POST", "/api/guilds/:guildId/members/:userId/timeout"],
			["DELETE", "/api/guilds/:guildId/members/:userId/timeout"],
			["PATCH", "/api/guilds/:guildId/members/:userId/nickname"],
			["GET", "/api/guilds/:guildId/members/:userId/roles"],
			["PUT", "/api/guilds/:guildId/members/:userId/roles"],
			["GET", "/api/owner/runner"],
			["POST", "/api/owner/runner/:name"],
			["GET", "/api/owner/blacklist"],
			["POST", "/api/owner/blacklist"],
			["DELETE", "/api/owner/blacklist/:userId"],
			["POST", "/api/control/guilds/:guildId/leave"],
			["GET", "/api/analytics/usage"],
			["GET", "/api/analytics/logs"],
			["GET", "/api/analytics/runtime"],
			["POST", "/api/screens"],
			["GET", "/api/status"],
			["GET", "/api/status/details"],
			["GET", "/api/support"],
			["POST", "/api/support/ask"],
			["GET", "/api/support/articles/:articleId"],
		];

		expect(expected.filter(([method, path]) => !mounted.has(`${method} ${path}`))).toEqual([]);
	});
});

describe("startApi", () => {
	/** Port 0, so the operating system picks a free one. */
	function listen(client: TestifyClient): ReturnType<typeof startApi> {
		return startApi(client, { DASHBOARD_PORT: 0, DASHBOARD_BIND: "127.0.0.1" } as Env);
	}

	it("serves the routes it was built with", async () => {
		connected.mockReturnValue(true);
		const running = listen(readyClient());

		try {
			const response = await fetch(`http://127.0.0.1:${String(await running.ready)}/api/health`);
			expect(((await response.json()) as HealthResponse).ok).toBe(true);
		} finally {
			await running.close();
		}
	});

	/** `shutdown()` closes `client.api`, so a listener the client does not know about is never closed. */
	it("hands the client something shutdown can close", async () => {
		const client = readyClient();
		const running = listen(client);
		await running.ready;

		expect(client.api).toBe(running);
		await expect(running.close()).resolves.toBeUndefined();
	});

	/** The bound port is not the address to open in development, and the log said only the bound port. */
	it("logs where the website is opened alongside where the API listens", async () => {
		const client = readyClient();
		const logged = jest.spyOn(client.logger, "info");
		const running = startApi(client, {
			DASHBOARD_PORT: 0,
			DASHBOARD_BIND: "127.0.0.1",
			DASHBOARD_ENABLED: true,
			DASHBOARD_BASE_URL: "http://localhost:5174",
		} as Env);

		try {
			await running.ready;
			expect(logged).toHaveBeenCalledWith(
				expect.objectContaining({ open: "http://localhost:5174" }),
				expect.stringContaining("[WEBSITE]"),
			);
		} finally {
			await running.close();
		}
	});

	/** IndexNow fetches the key back from the site before it believes the pages, so nothing is sent before it can. */
	it("tells IndexNow about the published pages once, after the website is listening", async () => {
		const client = readyClient();
		const env = { DASHBOARD_PORT: 0, DASHBOARD_BIND: "127.0.0.1", INDEXNOW_KEY: "3f1c9b2e-key" } as Env;
		const running = startApi(client, env);

		try {
			expect(announcePages).not.toHaveBeenCalled();
			await running.ready;
			await waitFor(() => jest.mocked(announcePages).mock.calls.length > 0);
			expect(announcePages).toHaveBeenCalledTimes(1);
			expect(announcePages).toHaveBeenCalledWith(
				env,
				expect.objectContaining({ hashes: expect.any(Function) as unknown }),
				client.logger,
			);
		} finally {
			await running.close();
		}
	});

	/** The count is held for a day, so a deploy lost it. */
	it("tells what was turned away as it closes", async () => {
		const client = readyClient();
		const logged = jest.spyOn(client.logger, "info");
		const running = listen(client);
		await fetch(`http://127.0.0.1:${String(await running.ready)}/.env`);

		await running.close();

		expect(logged).toHaveBeenLastCalledWith(
			expect.objectContaining({ refused: { scanner: 1 }, lookedFor: ["/.env"] }),
			expect.stringContaining("[API_REFUSED]"),
		);
	});

	it("refuses a request once it has been closed", async () => {
		const running = listen(readyClient());
		const port = await running.ready;
		await running.close();

		await expect(fetch(`http://127.0.0.1:${String(port)}/api/health`)).rejects.toThrow();
	});
});

async function waitFor(condition: () => boolean, timeoutMs = 2_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() > deadline) throw new Error("condition never became true");
		await new Promise((done) => setTimeout(done, 10));
	}
}

describe("a port that cannot be listened on", () => {
	/** A busy port rejects `ready` with advice rather than throwing an unhandled `error` event. */
	it("rejects `ready` and logs advice rather than throwing", async () => {
		const held = startApi(readyClient(), { DASHBOARD_PORT: 0, DASHBOARD_BIND: "127.0.0.1" } as Env);
		const port = await held.ready;

		const client = readyClient();
		const logged = jest.spyOn(client.logger, "error");
		const clash = startApi(client, { DASHBOARD_PORT: port, DASHBOARD_BIND: "127.0.0.1" } as Env, { retries: 0 });

		try {
			await expect(clash.ready).rejects.toThrow();
			expect(logged).toHaveBeenCalledWith(expect.objectContaining({ port }), expect.stringContaining("already in use"));
		} finally {
			await held.close();
			await clash.close();
		}
	});

	/** The dashboard retries until a port held by the previous `tsx watch` process is released. */
	it("comes up on its own once the port is released", async () => {
		const held = startApi(readyClient(), { DASHBOARD_PORT: 0, DASHBOARD_BIND: "127.0.0.1" } as Env);
		const port = await held.ready;

		const client = readyClient();
		const waiting = jest.spyOn(client.logger, "warn");
		const second = startApi(client, { DASHBOARD_PORT: port, DASHBOARD_BIND: "127.0.0.1" } as Env, {
			retryDelayMs: 25,
		});
		// Settled here rather than awaited later: an unhandled rejection outlives the test that caused it.
		const outcome = second.ready.then(
			() => "listening",
			() => "gave up",
		);

		try {
			// The clash has to have happened before the port is given up, or there was nothing to retry.
			await waitFor(() => waiting.mock.calls.length > 0);
			expect(waiting).toHaveBeenCalledWith(expect.objectContaining({ port }), expect.stringContaining("still in use"));

			await held.close();
			await expect(outcome).resolves.toBe("listening");
		} finally {
			await held.close();
			await second.close();
		}
	});

	/** Waiting cannot conjure a privilege, so retrying one would only delay the line that says what to do. */
	it("does not retry a failure that waiting cannot fix", () => {
		expect(worthRetrying({ code: "EADDRINUSE" } as NodeJS.ErrnoException)).toBe(true);
		expect(worthRetrying({ code: "EACCES" } as NodeJS.ErrnoException)).toBe(false);
	});

	it("stops retrying when the bot shuts down first", async () => {
		const held = startApi(readyClient(), { DASHBOARD_PORT: 0, DASHBOARD_BIND: "127.0.0.1" } as Env);
		const port = await held.ready;

		const client = readyClient();
		const second = startApi(client, { DASHBOARD_PORT: port, DASHBOARD_BIND: "127.0.0.1" } as Env, {
			retryDelayMs: 10,
		});
		second.ready.catch(() => undefined);

		await new Promise((done) => setTimeout(done, 30));
		await expect(second.close()).resolves.toBeUndefined();
		await held.close();

		const listening = jest.spyOn(client.logger, "info");
		await new Promise((done) => setTimeout(done, 40));
		expect(listening).not.toHaveBeenCalled();
	});
});

describe("listenAdvice", () => {
	/** Whatever went wrong, the operator has to know the commands still work. */
	it("names what to do about each failure, and says the bot is still running", () => {
		const advice = (code: string): string => listenAdvice({ code } as NodeJS.ErrnoException, 3_000);

		expect(advice("EADDRINUSE")).toMatch(/already in use/i);
		expect(advice("EACCES")).toMatch(/elevated privileges/i);
		expect(advice("EPIPE")).toMatch(/could not start listening/i);
		for (const code of ["EADDRINUSE", "EACCES", "EPIPE"]) expect(advice(code)).toMatch(/bot is running without/i);
	});
});
