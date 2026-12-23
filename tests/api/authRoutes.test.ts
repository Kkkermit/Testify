import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import type * as discord from "@api/discord";
import { exchangeCode, fetchGuilds, refreshTokens } from "@api/discord";
import { UpstreamProblem } from "@api/errors";
import { guildLists } from "@api/guildCache";
import { oauthConfigFrom } from "@api/oauth";
import { auth } from "@api/routes/auth";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { findBlacklistEntry } from "@database/repositories/blacklistRepository";
import { accessFor } from "@database/repositories/dashboardAccessRepository";
import {
	createSession,
	deleteSession,
	deleteSessionsFor,
	readTokens,
} from "@database/repositories/dashboardSessionRepository";
import { eraseAccount } from "@lib/account";
import { type SetupStatus } from "@testify/shared";
import { answerLikeTheApp } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn(() => Promise.resolve(null)),
	markAccessSeen: jest.fn(() => Promise.resolve()),
	accessFor: jest.fn(() => Promise.resolve([])),
}));

jest.mock("@api/discord", () => {
	const actual = jest.requireActual<typeof discord>("@api/discord");
	return {
		...actual,
		exchangeCode: jest.fn(() =>
			Promise.resolve({ accessToken: "at", refreshToken: "rt", expiresAt: new Date(Date.now() + 604_800_000) }),
		),
		fetchUser: jest.fn(() => Promise.resolve({ id: "100000000000000001", username: "someone", avatar: null })),
		fetchGuilds: jest.fn(() => Promise.resolve([])),
		refreshTokens: jest.fn(),
	};
});
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardSessionRepository", () => ({
	createSession: jest.fn(() =>
		Promise.resolve({ id: "new-session-id", csrfSecret: "new-csrf", expiresAt: new Date() }),
	),
	findSession: jest.fn(() => Promise.resolve(null)),
	touchSession: jest.fn(() => Promise.resolve()),
	deleteSession: jest.fn(() => Promise.resolve()),
	deleteSessionsFor: jest.fn(() => Promise.resolve()),
	readTokens: jest.fn(() => ({ accessToken: "at", refreshToken: "rt" })),
	updateTokens: jest.fn(() => Promise.resolve()),
}));

jest.mock("@lib/account", () => ({ eraseAccount: jest.fn(() => Promise.resolve("erased")) }));

const OWNER = "100000000000000001";

const exchanged = jest.mocked(exchangeCode);
const guildsFetched = jest.mocked(fetchGuilds);
const sessionCreated = jest.mocked(createSession);
const sessionDeleted = jest.mocked(deleteSession);
const allSessionsDeleted = jest.mocked(deleteSessionsFor);

function envFor(overrides: Partial<Env> = {}): Env {
	return {
		NODE_ENV: "production",
		DISCORD_CLIENT_ID: "100000000000000009",
		DISCORD_CLIENT_SECRET: "a-client-secret",
		DASHBOARD_BASE_URL: "https://dash.example.test",
		DASHBOARD_SESSION_SECRET: "a-session-secret-long-enough-to-derive-a-key-from",
		DASHBOARD_SESSION_TTL_DAYS: 7,
		...overrides,
	} as Env;
}

function app(
	env: Env = envFor(),
	session: object | undefined = undefined,
	botIn = new Map<string, { memberCount: number }>(),
): Hono<ApiBindings> {
	const client = {
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
		guilds: { cache: botIn },
		env: { DISCORD_OWNER_IDS: [OWNER] },
		users: { fetch: jest.fn(() => Promise.resolve({ username: "the-owner" })) },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	instance.use("*", async (context, next) => {
		context.set("client", client);
		context.set("env", env);
		context.set("oauth", oauthConfigFrom(env));
		if (session !== undefined) context.set("session", session as never);
		await next();
	});
	instance.route("/auth", auth);
	answerLikeTheApp(instance);

	return instance;
}

/** The `state` and PKCE verifier the login step put in a cookie, read back out of the redirect it issued. */
async function beginLogin(instance: Hono<ApiBindings>): Promise<{ state: string; cookie: string }> {
	const response = await instance.request("/auth/login");
	const cookie = response.headers.get("set-cookie") ?? "";
	const pending = JSON.parse(decodeURIComponent(/__Host-dash_oauth=([^;]+)/.exec(cookie)?.[1] ?? "{}")) as {
		state: string;
	};

	return { state: pending.state, cookie: `__Host-dash_oauth=${encodeURIComponent(JSON.stringify(pending))}` };
}

beforeEach(() => {
	jest.clearAllMocks();
	exchanged.mockResolvedValue({
		accessToken: "at",
		refreshToken: "rt",
		expiresAt: new Date(Date.now() + 604_800_000),
	});
	guildsFetched.mockResolvedValue([]);
	sessionCreated.mockResolvedValue({ id: "new-session-id", csrfSecret: "new-csrf", expiresAt: new Date() });
});

describe("GET /auth/setup", () => {
	it("says a full install is configured, and never what anything is set to", async () => {
		const body = (await (await app().request("/auth/setup")).json()) as SetupStatus;

		expect(body).toMatchObject({ configured: true, missing: [] });
		expect(JSON.stringify(body)).not.toContain("a-client-secret");
	});

	/** A half-install has to show what to add rather than a stack trace, and this is unauthenticated on purpose. */
	it("names every missing setting at once", async () => {
		const half = envFor({ DISCORD_CLIENT_SECRET: undefined, DASHBOARD_SESSION_SECRET: undefined });

		const body = (await (await app(half).request("/auth/setup")).json()) as SetupStatus;

		expect(body.configured).toBe(false);
		expect(body.missing).toEqual(expect.arrayContaining(["DISCORD_CLIENT_SECRET", "DASHBOARD_SESSION_SECRET"]));
	});
});

describe("GET /auth/login", () => {
	it("sends the caller to Discord with a state and a PKCE challenge", async () => {
		const response = await app().request("/auth/login");
		const target = new URL(response.headers.get("location") ?? "");

		expect(response.status).toBe(302);
		expect(target.origin + target.pathname).toBe("https://discord.com/oauth2/authorize");
		expect(target.searchParams.get("state")).toBeTruthy();
		expect(target.searchParams.get("code_challenge")).toBeTruthy();
		expect(target.searchParams.get("code_challenge_method")).toBe("S256");
	});

	/** A state kept in server memory would not survive a restart, and one in the database is a free write. */
	it("keeps the pending flow in a short-lived httpOnly cookie", async () => {
		const cookie = (await app().request("/auth/login")).headers.get("set-cookie") ?? "";

		expect(cookie).toContain("__Host-dash_oauth=");
		expect(cookie).toContain("HttpOnly");
	});

	it("refuses to start when the install is not finished", async () => {
		const half = envFor({ DISCORD_CLIENT_SECRET: undefined });

		expect((await app(half).request("/auth/login")).status).toBe(503);
	});

	/** `returnTo` is validated here, before it is ever put in a cookie and redirected to. */
	it("refuses an absolute return address", async () => {
		expect((await app().request("/auth/login?returnTo=https://evil.example")).status).toBe(400);
	});

	it("refuses a protocol-relative return address, which a browser reads as absolute", async () => {
		expect((await app().request("/auth/login?returnTo=//evil.example")).status).toBe(400);
	});

	/** `RequireAuth` carries the query string through sign-in, so it has to be accepted. */
	it("accepts the query string a tabbed page signs in from", async () => {
		const path = encodeURIComponent("/owner?tab=logs");
		const response = await app().request(`/auth/login?returnTo=${path}`);

		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toContain("discord.com");
	});
});

describe("GET /auth/callback", () => {
	async function callback(query: string, cookie?: string): Promise<Response> {
		return app().request(`/auth/callback${query}`, cookie === undefined ? {} : { headers: { cookie } });
	}

	it("exchanges the code and issues a session", async () => {
		const instance = app();
		const { state, cookie } = await beginLogin(instance);

		const response = await instance.request(`/auth/callback?code=abc&state=${state}`, { headers: { cookie } });

		expect(exchanged).toHaveBeenCalled();
		expect(sessionCreated).toHaveBeenCalled();
		expect(response.status).toBe(302);
		expect(response.headers.get("set-cookie")).toContain("__Host-dash_session=new-session-id");
	});

	/** A state with no pending flow behind it is a forged callback. */
	it("refuses a state with no pending flow behind it", async () => {
		const response = await callback("?code=abc&state=whatever");

		expect(response.headers.get("location")).toBe("/sign-in?error=state");
		expect(exchanged).not.toHaveBeenCalled();
	});

	it("refuses a state that does not match the one it issued", async () => {
		const instance = app();
		const { cookie } = await beginLogin(instance);

		const response = await instance.request("/auth/callback?code=abc&state=not-the-one", { headers: { cookie } });

		expect(response.headers.get("location")).toBe("/sign-in?error=state&returnTo=%2Fguilds");
		expect(exchanged).not.toHaveBeenCalled();
	});

	/** One state, one use — the cookie is cleared whether the exchange succeeds or not. */
	it("clears the pending cookie even when it refuses", async () => {
		const instance = app();
		const { cookie } = await beginLogin(instance);

		const response = await instance.request("/auth/callback?code=abc&state=wrong", { headers: { cookie } });

		expect(response.headers.get("set-cookie")).toContain("__Host-dash_oauth=;");
	});

	it("sends somebody who pressed Cancel to a friendly page rather than an error", async () => {
		const response = await callback("?error=access_denied");

		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toBe("/sign-in?denied=1");
	});

	it("sends somebody already signed in to their servers when an old sign-in comes back", async () => {
		const instance = app(envFor(), { _id: "still-good", userId: OWNER });
		const response = await instance.request("/auth/callback?code=abc&state=whatever");

		expect(response.headers.get("location")).toBe("/guilds");
	});

	it("refuses a callback missing its code", async () => {
		expect((await callback("?state=abc")).status).toBe(400);
	});

	/** Any site can send a browser to a failing callback, and doing so signed the person out of the dashboard. */
	it("leaves the session this browser holds alone when a callback fails", async () => {
		const cookie = "__Host-dash_session=kept; __Host-dash_csrf=kept";
		const denied = await callback("?error=access_denied", cookie);
		const forged = await callback("?code=abc&state=whatever", cookie);

		for (const response of [denied, forged]) {
			expect(response.headers.get("set-cookie")).toContain("__Host-dash_oauth=;");
			expect(response.headers.get("set-cookie")).not.toContain("dash_session");
			expect(response.headers.get("set-cookie")).not.toContain("dash_csrf");
		}
	});

	it("ends the session this browser held when it signs in again", async () => {
		const instance = app(envFor(), { _id: "the-old-one", userId: OWNER });
		const { state, cookie } = await beginLogin(instance);

		const response = await instance.request(`/auth/callback?code=abc&state=${state}`, { headers: { cookie } });

		expect(response.headers.get("set-cookie")).toContain("__Host-dash_session=new-session-id");
		expect(sessionDeleted).toHaveBeenCalledWith("the-old-one");
	});
});

describe("POST /auth/logout", () => {
	it("deletes this session and clears the cookies", async () => {
		const response = await app(envFor(), {
			_id: "sid",
			userId: OWNER,
			username: "someone",
			tokenExpiresAt: new Date(Date.now() + 604_800_000),
		}).request("/auth/logout", {
			method: "POST",
		});

		expect(sessionDeleted).toHaveBeenCalledWith("sid");
		expect(response.status).toBe(204);
		expect(response.headers.get("set-cookie")).toContain("__Host-dash_session=;");
	});

	it("refuses an anonymous caller", async () => {
		expect((await app().request("/auth/logout", { method: "POST" })).status).toBe(401);
	});
});

describe("POST /auth/logout-all", () => {
	/** The panic button after a leak: every browser this person is signed in on loses access at once. */
	it("deletes every session this person has", async () => {
		await app(envFor(), {
			_id: "sid",
			userId: OWNER,
			username: "someone",
			tokenExpiresAt: new Date(Date.now() + 604_800_000),
		}).request("/auth/logout-all", {
			method: "POST",
		});

		expect(allSessionsDeleted).toHaveBeenCalledWith(OWNER);
	});
});

describe("POST /auth/erase", () => {
	const signedIn = {
		_id: "sid",
		userId: "100000000000000002",
		username: "someone",
		tokenExpiresAt: new Date(Date.now() + 604_800_000),
	};
	const erase = async (confirm: string, session: object | null = signedIn): Promise<Response> =>
		app(envFor(), session ?? undefined).request("/auth/erase", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ confirm }),
		});

	it("is for somebody signed in, about themselves alone", async () => {
		expect((await erase("someone", null)).status).toBe(401);
		expect(jest.mocked(eraseAccount)).not.toHaveBeenCalled();
	});

	/** It cannot be undone, so nothing is touched unless their own username is typed back. */
	it("erases nothing without the typed confirmation", async () => {
		expect((await erase("somebody-else")).status).toBe(400);
		expect(jest.mocked(eraseAccount)).not.toHaveBeenCalled();
	});

	it("erases their data, signs them out everywhere and clears the cookies", async () => {
		const response = await erase("  SOMEONE ");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ analyticsLeft: false });
		expect(jest.mocked(eraseAccount)).toHaveBeenCalledWith(expect.anything(), "100000000000000002");
		expect(allSessionsDeleted).toHaveBeenCalledWith("100000000000000002");
		expect(response.headers.get("set-cookie")).toMatch(/Max-Age=0/);
	});

	/** They are signed out at once, so this answer is the only place left to tell them the analytics were out of reach. */
	it("says when the usage analytics could not be reached, and still signs them out", async () => {
		jest.mocked(eraseAccount).mockResolvedValueOnce("failed");
		const response = await erase("someone");

		expect(await response.json()).toEqual({ analyticsLeft: true });
		expect(response.headers.get("set-cookie")).toMatch(/Max-Age=0/);
	});
});

describe("GET /auth/me", () => {
	it("refuses an anonymous caller, which is the signal to render the sign-in screen", async () => {
		expect((await app().request("/auth/me")).status).toBe(401);
	});

	/** Ownership is read from the env on every request, so removing an id revokes it on the next click. */
	it("reads ownership from the client rather than the session", async () => {
		const stale = {
			_id: "sid",
			userId: "100000000000000002",
			username: "someone",
			isOwner: true,
			tokenExpiresAt: new Date(Date.now() + 604_800_000),
		};

		const body = (await (await app(envFor(), stale).request("/auth/me")).json()) as { isOwner: boolean };

		expect(body.isOwner).toBe(false);
	});

	const signedIn = (userId: string) => ({
		_id: "sid",
		userId,
		username: "someone",
		tokenExpiresAt: new Date(Date.now() + 604_800_000),
	});
	const guild = { id: "900000000000000001", name: "A server", icon: null, permissions: "32" };

	/** A blocked account is told why and whom to ask, and Discord is not asked for servers it could not open. */
	it("tells a blocked account why and whom to ask, and lists no servers", async () => {
		jest.mocked(findBlacklistEntry).mockResolvedValueOnce({
			userId: "100000000000000013",
			reason: "Spamming",
			createdAt: new Date("2026-11-01T00:00:00.000Z"),
		} as never);
		guildsFetched.mockClear();

		const body = (await (await app(envFor(), signedIn("100000000000000013")).request("/auth/me")).json()) as {
			blacklist: unknown;
			guilds: unknown[];
		};

		expect(body.blacklist).toEqual({
			reason: "Spamming",
			since: "2026-11-01T00:00:00.000Z",
			owners: [{ id: OWNER, name: "the-owner" }],
		});
		expect(body.guilds).toEqual([]);
		expect(guildsFetched).not.toHaveBeenCalled();
	});

	/** Ban Members alone lists nothing; access its admins gave does, only where the bot is, and only screens it knows. */
	it("lists the servers somebody manages, and those with the bot where they were given access, and nothing else", async () => {
		const at = (id: string, permissions: bigint) => ({ id, name: id, icon: null, permissions: String(permissions) });
		guildsFetched.mockResolvedValueOnce([
			at("900000000000000001", PermissionFlagsBits.ManageGuild),
			at("900000000000000002", PermissionFlagsBits.Administrator),
			at("900000000000000003", PermissionFlagsBits.BanMembers),
			at("900000000000000004", 0n),
			at("900000000000000005", PermissionFlagsBits.ManageChannels),
			at("900000000000000006", 0n),
		]);
		jest.mocked(accessFor).mockResolvedValueOnce([
			{ guildId: "900000000000000004", areas: ["bans"] },
			{ guildId: "900000000000000006", areas: ["warnings", "constructor", "cases"] as never },
		]);
		const botIn = new Map(
			["900000000000000001", "900000000000000003", "900000000000000005", "900000000000000006"].map((id) => [
				id,
				{ memberCount: 10 },
			]),
		);

		const body = (await (await app(envFor(), signedIn("100000000000000014"), botIn).request("/auth/me")).json()) as {
			guilds: { id: string; areas: string[] | null; canInvite: boolean }[];
		};

		expect(body.guilds.map(({ id, areas, canInvite }) => [id.slice(-1), areas, canInvite])).toEqual([
			["1", null, true],
			["6", ["warnings", "cases"], false],
			["2", null, true],
		]);
	});

	/** Discord limits the guild list tightly, and a page that asks twice in a breath was refused the second time. */
	it("asks Discord for the guild list once for a burst of requests", async () => {
		guildsFetched.mockClear();
		const session = signedIn("100000000000000011");

		await app(envFor(), session).request("/auth/me");
		await app(envFor(), session).request("/auth/me");

		expect(guildsFetched).toHaveBeenCalledTimes(1);
	});

	it("answers with the last list it had while Discord is refusing", async () => {
		const userId = "100000000000000012";
		guildLists.set(userId, [guild], Date.now() - 60_000);
		guildsFetched.mockRejectedValueOnce(new UpstreamProblem(429, "Discord did not answer. Try again shortly."));

		const response = await app(envFor(), signedIn(userId)).request("/auth/me");

		expect(response.status).toBe(200);
		expect(((await response.json()) as { guilds: { id: string }[] }).guilds.map((g) => g.id)).toEqual([guild.id]);
	});

	/** Any failed refresh was read as Discord ending the sign-in, so an outage told people their session had expired. */
	it("keeps somebody signed in when their token falls due while Discord is down", async () => {
		const userId = "100000000000000014";
		guildLists.set(userId, [guild], Date.now() - 60_000);
		jest.mocked(refreshTokens).mockRejectedValueOnce(new UpstreamProblem(503, "Discord did not answer."));
		const due = { ...signedIn(userId), tokenExpiresAt: new Date(Date.now() + 60_000) };

		expect((await app(envFor(), due).request("/auth/me")).status).toBe(200);
	});

	it("still says Discord failed when there is no earlier list to fall back on", async () => {
		guildsFetched.mockRejectedValueOnce(new UpstreamProblem(500, "Discord did not answer. Try again shortly."));

		const response = await app(envFor(), signedIn("100000000000000013")).request("/auth/me");

		expect(response.status).toBe(502);
	});

	/** A refresh spends the refresh token, so a second request refreshing at the same moment would be refused by Discord. */
	it("refreshes a token about to expire once, however many requests arrive together", async () => {
		jest.mocked(refreshTokens).mockResolvedValue({
			accessToken: "new",
			refreshToken: "rt2",
			expiresAt: new Date(Date.now() + 604_800_000),
		});
		const instance = app(envFor(), {
			...signedIn("100000000000000077"),
			tokenExpiresAt: new Date(Date.now() + 60_000),
		});

		const answers = await Promise.all([instance.request("/auth/me"), instance.request("/auth/me")]);

		expect(answers.map((response) => response.status)).toEqual([200, 200]);
		expect(refreshTokens).toHaveBeenCalledTimes(1);
	});

	/** A refresh is shared only within one sign-in: another session's token must never answer for this one. */
	it("refreshes each session's own token when two refresh at once, and tries again after a refusal", async () => {
		const renewed = (refreshToken: string) => ({
			accessToken: `new-${refreshToken}`,
			refreshToken: "rt2",
			expiresAt: new Date(Date.now() + 1),
		});
		jest.mocked(refreshTokens).mockImplementation((_oauth, refreshToken) => Promise.resolve(renewed(refreshToken)));
		jest.mocked(readTokens).mockImplementation((_box, session) => ({
			accessToken: "old",
			refreshToken: `of-${(session as { _id: string })._id}`,
		}));
		const expiring = (id: string, userId: string) => ({
			...signedIn(userId),
			_id: id,
			tokenExpiresAt: new Date(Date.now() + 60_000),
		});

		const answers = await Promise.all([
			app(envFor(), expiring("sid-a", "100000000000000078")).request("/auth/me"),
			app(envFor(), expiring("sid-b", "100000000000000079")).request("/auth/me"),
		]);

		expect(answers.map((response) => response.status)).toEqual([200, 200]);
		expect(guildsFetched.mock.calls.map(([token]) => token).sort()).toEqual(["new-of-sid-a", "new-of-sid-b"]);

		jest.mocked(refreshTokens).mockRejectedValueOnce(new Error("invalid_grant"));
		expect((await app(envFor(), expiring("sid-c", "100000000000000080")).request("/auth/me")).status).toBe(401);
		expect((await app(envFor(), expiring("sid-c", "100000000000000081")).request("/auth/me")).status).toBe(200);
		expect(refreshTokens).toHaveBeenCalledTimes(4);
	});

	it("carries no token, secret or refresh token", async () => {
		const raw = await (
			await app(envFor(), {
				_id: "sid",
				userId: OWNER,
				username: "someone",
				tokenExpiresAt: new Date(Date.now() + 604_800_000),
			}).request("/auth/me")
		).text();

		for (const leak of ["a-client-secret", "a-session-secret", "accessToken", "refreshToken", "csrfSecret"]) {
			expect(raw).not.toContain(leak);
		}
	});
});
