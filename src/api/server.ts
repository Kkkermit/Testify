import { type Server } from "node:http";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { except } from "hono/combine";
import { compress } from "hono/compress";
import { type ApiBindings, readerOf } from "@api/context";
import { ApiProblem, asProblem, badRequest, notFound, problemBody, UpstreamProblem } from "@api/errors";
import { refuseBlacklisted } from "@api/middleware/blacklist";
import { verifyCsrf } from "@api/middleware/csrf";
import { refuseSwitchedOff } from "@api/middleware/features";
import { refuseUnknownHost } from "@api/middleware/host";
import { rateLimit, visitorHeader } from "@api/middleware/rateLimit";
import { refuseScanners } from "@api/middleware/scanners";
import { securityHeaders } from "@api/middleware/security";
import { loadSession } from "@api/middleware/session";
import { oauthConfigFrom } from "@api/oauth";
import { RefusalTally } from "@api/refusals";
import { account } from "@api/routes/account";
import { analytics } from "@api/routes/analytics";
import { appeals } from "@api/routes/appeals";
import { auth } from "@api/routes/auth";
import { bot } from "@api/routes/bot";
import { commands } from "@api/routes/commands";
import { control } from "@api/routes/control";
import { guilds } from "@api/routes/guilds";
import { health } from "@api/routes/health";
import { notices } from "@api/routes/notices";
import { owner } from "@api/routes/owner";
import { partner } from "@api/routes/partner";
import { screens } from "@api/routes/screens";
import { siteRoutes } from "@api/routes/site";
import { status, statusDetails } from "@api/routes/status";
import { supportArticles, supportQuestions } from "@api/routes/support";
import { dashboardRoot, serveDashboard } from "@api/static";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { type Env } from "@config/env";
import { instanceConfig } from "@config/instance";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { RateLimiter } from "@core/rateLimiter";
import { botVersion, siteUrl } from "@lib/bot";
import { announcePages, GitHubReader, guidesOf, readLinkPreview } from "@lib/site";
import { APPEAL_LIMITS, PARTNER_PATH } from "@testify/shared";

/** Bodies are config patches, never uploads. */
const MAX_BODY_BYTES = 128 * 1024;

/** Generous for a person clicking around, and nowhere near enough to scrape with. */
const GENERAL_LIMIT = { limit: 300, windowMs: MINUTE_MS };

/** Tighter, and counted separately so a spent sign-in allowance does not also block reading a page. */
const SIGN_IN_LIMIT = { limit: 20, windowMs: MINUTE_MS };

const SIGN_IN_PAGES: ReadonlySet<string> = new Set(["/api/auth/login", "/api/auth/callback"]);

/** Large, and holding neither a secret nor anything the caller wrote, which is what makes them safe to compress. */
const FIXED_ANSWERS = ["/api/support", "/api/support/articles/*", "/api/site/*", "/api/commands"];

const TURNED_AWAY: ReadonlySet<number> = new Set([401, 403, 429]);

/** A question may cost the owner a model call, so it is counted apart and far tighter than reading a page. */
const SUPPORT_LIMIT = { limit: 10, windowMs: MINUTE_MS };

/** Deleting somebody's data touches every collection, so it is counted apart from everything else. */
const ERASE_LIMIT = { limit: 3, windowMs: MINUTE_MS };

/** Each appeal is a post in a staff channel, so one person cannot send a stream of them. */
const APPEAL_LIMIT = { limit: APPEAL_LIMITS.perMinute, windowMs: MINUTE_MS };

/** A file not already held is fetched from GitHub, so one visitor cannot spend the hour's budget for everybody. */
const SOURCE_LIMIT = { limit: 10, windowMs: MINUTE_MS };

/** One address can be a household, an office or a school, so its ceiling is a multiple of one person's. */
const ADDRESS_MULTIPLIER = 6;

function limiterPair(window: { limit: number; windowMs: number }): {
	perCaller: RateLimiter;
	perAddress: RateLimiter;
} {
	return {
		perCaller: new RateLimiter(window),
		perAddress: new RateLimiter({ ...window, limit: window.limit * ADDRESS_MULTIPLIER }),
	};
}

/**
 * The website's and the dashboard's HTTP API, inside the bot process so it reads the live cache; every route runs
 * behind an error boundary.
 */
export function createApi(
	client: TestifyClient,
	env: Env,
	refusals = new RefusalTally(client.logger),
): Hono<ApiBindings> {
	const app = new Hono<ApiBindings>();
	const general = limiterPair(GENERAL_LIMIT);
	const signIn = limiterPair(SIGN_IN_LIMIT);
	const asking = limiterPair(SUPPORT_LIMIT);
	const erasing = limiterPair(ERASE_LIMIT);
	const appealing = limiterPair(APPEAL_LIMIT);
	const reading = limiterPair(SOURCE_LIMIT);
	const header = visitorHeader(env);
	const oauth = oauthConfigFrom(env);
	const github = new GitHubReader({
		repository: instanceConfig().repository,
		version: botVersion(),
		token: env.SITE_GITHUB_TOKEN,
		logger: client.logger,
	});

	app.use("*", async (context, next) => {
		context.set("client", client);
		context.set("env", env);
		context.set("oauth", oauth);
		await next();
	});

	// First, so it sees every sign-in that fails: each ends as a redirect to the sign-in page, never as an error status.
	app.use("/api/auth/*", async (context, next) => {
		await next();
		const why = /^\/sign-in\?error=(\w+)/.exec(context.res.headers.get("Location") ?? "")?.[1];
		if (why !== undefined) refusals.add(`sign_in_${why}`);
	});
	app.use("*", securityHeaders(env));
	app.use("*", refuseUnknownHost(env));
	// The app's own files are counted apart, so loading pages never spends what the API is asked with.
	app.use("/api/*", rateLimit(general, { name: "general", header }));
	// A crawler refused robots.txt stops reading the site altogether, so the two files it starts from are not counted.
	app.use("*", except(["/api/*", "/robots.txt", "/sitemap.xml"], rateLimit(general, { name: "site", header })));
	app.use("*", refuseScanners(refusals, env));
	app.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: () => raise(badRequest("That request is too large.")) }));
	// The one flow an unauthenticated caller can reach that costs a Discord round trip.
	app.use("/api/auth/login", rateLimit(signIn, { name: "sign-in", header }));
	app.use("/api/auth/callback", rateLimit(signIn, { name: "sign-in", header }));
	app.use("/api/support/ask", rateLimit(asking, { name: "support", header }));
	app.use("/api/auth/erase", rateLimit(erasing, { name: "erase", header }));
	app.use("/api/site/file", rateLimit(reading, { name: "source", header }));
	// Sending an appeal posts to a staff channel; reading the list does not, so only the send takes this limit.
	if (env.DASHBOARD_ENABLED) {
		app.on("POST", "/api/appeals/*", rateLimit(appealing, { name: "appeal", header }));
	}
	for (const path of FIXED_ANSWERS) app.use(path, compress({ encoding: "gzip" }));
	// Public, so before the session: somebody signed in can still open them while the database is away.
	app.route("/api/health", health);
	app.route("/api/bot", bot);
	app.route("/api/site", siteRoutes(github));
	app.route("/api/support", supportArticles);
	app.route("/api/status", status);
	// Before `verifyCsrf`, which compares against the session's stored secret when there is one.
	app.use("/api/*", loadSession);
	app.use("*", verifyCsrf);
	app.use("/api/*", refuseBlacklisted);
	app.use("/api/*", refuseSwitchedOff);

	app.onError((error, context) => {
		const problem = asProblem(error, context.get("guild"), readerOf(context));

		if (problem instanceof UpstreamProblem) {
			// Bounded and counted, since every open page goes on asking through an outage.
			const line = upstreamLine(problem);
			if (refusals.outage(problem.code, `${String(problem.upstreamStatus)}:${line}`)) {
				client.logger.warn(
					{
						service: problem.service,
						status: problem.upstreamStatus,
						path: context.req.path,
						method: context.req.method,
					},
					line,
				);
			}
		} else if (
			!(error instanceof ApiProblem) &&
			problem.status >= 500 &&
			!reportDatabaseTrouble(client.logger, "API", error)
		) {
			client.logger.error(
				{ err: toError(error), path: context.req.path, method: context.req.method },
				"[API_ERROR] A request to the website failed.",
			);
		} else {
			// The website asks who is signed in of every visitor, so nobody being is not worth a count.
			if (TURNED_AWAY.has(problem.status) && context.req.path !== "/api/auth/me") refusals.add(problem.code);
			client.logger.debug(
				{
					code: problem.code,
					path: context.req.path,
					method: context.req.method,
					// The field and the rule it broke, never the value, since `code: "invalid"` alone says nothing.
					...(problem.issues.length > 0 ? { issues: problem.issues.map((i) => `${i.path} ${i.message}`) } : {}),
				},
				"[API] A request to the website was refused.",
			);
		}

		// Kept by a cache in front, one visitor's refusal would be everybody's.
		context.header("Cache-Control", "no-store");
		for (const [name, value] of Object.entries(problem.headers)) context.header(name, value);
		// The browser itself is on these, so a refusal goes to the page that offers another try, never to raw JSON.
		if (SIGN_IN_PAGES.has(context.req.path)) return context.redirect("/sign-in?error=failed", 302);
		return context.json(problemBody(problem), problem.status);
	});

	app.notFound((context) => context.json(problemBody(notFound()), 404));

	app.route(PARTNER_PATH, partner);

	// IndexNow reads the key back from the site, which is how it knows the pages it was sent came from the owner.
	const indexNowKey = env.INDEXNOW_KEY;
	if (indexNowKey !== undefined) {
		app.get(`/${indexNowKey}.txt`, (context) => {
			context.header("Content-Type", "text/plain; charset=utf-8");
			return context.body(indexNowKey);
		});
	}

	// Without the dashboard these do not exist at all, rather than answering every request with a refusal.
	if (env.DASHBOARD_ENABLED) {
		app.route("/api/auth", auth);
		app.route("/api/account", account);
		app.route("/api/appeals", appeals);
		app.route("/api/commands", commands);
		app.route("/api/guilds", guilds);
		app.route("/api/owner", owner);
		app.route("/api/analytics", analytics);
		app.route("/api/screens", screens);
		app.route("/api/status/details", statusDetails);
		app.route("/api/notices", notices);
		app.route("/api/support", supportQuestions);
		app.route("/api/control", control);
	}

	return app;
}

function upstreamLine({ service, advice, theirs }: UpstreamProblem): string {
	if (advice !== null) return `[API] ${service} refused a request. ${advice}`;
	return theirs
		? `[API] ${service} could not answer a request. The page offers another try; nothing in the bot failed.`
		: `[API] ${service} refused a request, and its status says why. The page offers another try.`;
}

/** `bodyLimit` wants a response from `onError`, and throwing from inside it is what reaches the boundary. */
function raise(problem: ApiProblem): never {
	throw problem;
}

export function listenAdvice(error: NodeJS.ErrnoException, port: number): string {
	if (error.code === "EADDRINUSE") {
		return `[WEBSITE_ERROR] Port ${String(port)} is already in use. Stop whatever is on it, set DASHBOARD_PORT to a free port, or set SITE_ENABLED=false if you want no website. The bot is running without it.`;
	}
	if (error.code === "EACCES") {
		return `[WEBSITE_ERROR] Port ${String(port)} needs elevated privileges. Use a port above 1024. The bot is running without the website.`;
	}

	return "[WEBSITE_ERROR] The website could not start listening. The bot is running without it.";
}

const LISTEN_RETRIES = 5;
const LISTEN_RETRY_MS = 3 * SECOND_MS;

/** A dashboard request is a config patch or a page read; neither has reason to hold a socket open for minutes. */
const REQUEST_TIMEOUT_MS = 30 * SECOND_MS;

/** How long a client may dribble its request headers before the socket is closed, so slowloris cannot tie connections up. */
const HEADERS_TIMEOUT_MS = 20 * SECOND_MS;

/**
 * Behind a TLS-terminating proxy the socket address is the proxy's, so without trusting it the per-address rate limit
 * sees one address for the whole internet and counts every visitor as the same caller.
 */
function warnIfProxyUntrusted(client: TestifyClient, env: Env): void {
	if (!env.DASHBOARD_TRUST_PROXY && env.NODE_ENV === "production" && env.DASHBOARD_BASE_URL?.startsWith("https://")) {
		client.logger.warn(
			"[WEBSITE] DASHBOARD_TRUST_PROXY is off, but the website is on HTTPS, so a proxy is in front of it and every visitor is counted as one. Set DASHBOARD_TRUST_PROXY=true.",
		);
	}
}

/** Only a port somebody else still holds is worth waiting for; a missing permission will never arrive. */
export function worthRetrying(error: NodeJS.ErrnoException): boolean {
	return error.code === "EADDRINUSE" || error.code === "EAGAIN";
}

interface RunningApi {
	/** Resolves with the port actually bound, which is only the configured one when it was not 0. */
	ready: Promise<number>;
	close(): Promise<void>;
}

interface ListenOptions {
	retries?: number;
	retryDelayMs?: number;
}

/** Started after `client.login()`, so a request can never arrive before the cache is warm. */
export function startApi(client: TestifyClient, env: Env, options: ListenOptions = {}): RunningApi {
	const retries = options.retries ?? LISTEN_RETRIES;
	const retryDelayMs = options.retryDelayMs ?? LISTEN_RETRY_MS;
	const refusals = new RefusalTally(client.logger);
	const app = createApi(client, env, refusals);

	warnIfProxyUntrusted(client, env);

	// After the API and nowhere else: it is a catch-all, so anything registered behind it never runs.
	const published = serveDashboard(
		app,
		dashboardRoot(),
		(path) => readLinkPreview(client, env, path),
		env.DASHBOARD_BASE_URL ?? null,
		guidesOf(client),
	);

	const { promise: ready, resolve: listening, reject: failed } = Promise.withResolvers<number>();

	let server: Server | null = null;
	let retry: NodeJS.Timeout | null = null;
	let closed = false;

	function attempt(remaining: number): void {
		if (closed) return;

		server = serve({ fetch: app.fetch, port: env.DASHBOARD_PORT, hostname: env.DASHBOARD_BIND }, (info) => {
			const api = `http://${env.DASHBOARD_BIND}:${String(info.port)}`;
			client.logger.info(
				{ api, open: siteUrl(env) ?? api },
				"[WEBSITE] The website is listening. Open it at the `open` address.",
			);
			listening(info.port);
		}) as Server;

		// A request is a config patch or a page read, so a socket held open longer than this is a slow-loris, not a user.
		server.requestTimeout = REQUEST_TIMEOUT_MS;
		server.headersTimeout = HEADERS_TIMEOUT_MS;

		// A Node server throws on an unhandled `error` event, so a busy port needs a listener here.
		server.on("error", (error: NodeJS.ErrnoException) => {
			if (remaining > 0 && worthRetrying(error)) {
				client.logger.warn(
					{ port: env.DASHBOARD_PORT, attemptsLeft: remaining },
					"[WEBSITE] The website's port is still in use. Trying again in a few seconds.",
				);
				retry = setTimeout(() => attempt(remaining - 1), retryDelayMs);
				retry.unref();
				return;
			}

			client.logger.error(
				{ err: error, port: env.DASHBOARD_PORT, bind: env.DASHBOARD_BIND },
				listenAdvice(error, env.DASHBOARD_PORT),
			);
			failed(error);
		});
	}

	attempt(retries);
	// Once the site can answer IndexNow's check for the key; a website that never listens has nothing to announce.
	void ready.then(
		() => announcePages(env, published, client.logger),
		() => undefined,
	);

	const running: RunningApi = {
		ready,
		close: () =>
			new Promise<void>((resolve) => {
				closed = true;
				refusals.tell();
				if (retry !== null) clearTimeout(retry);
				if (server === null) return resolve();

				server.close(() => {
					resolve();
				});
			}),
	};

	client.api = running;
	return running;
}
