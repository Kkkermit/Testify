import { isProbe } from "@api/middleware/scanners";
import { createApi } from "@api/server";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@config/constants";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { SCREEN_ROUTES } from "@testify/shared";
import { API_ENV } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

const SCANNER = "8.8.8.8";
const VISITOR = "1.1.1.1";
/** The other end of every connection, as it is on a host whose proxy has a public address. */
const PROXY = { incoming: { socket: { remoteAddress: "9.9.9.9", remotePort: 443, remoteFamily: "IPv4" } } };

const readyClient = (): TestifyClient => createMockClient({ isReady: () => true } as never);

function siteFor(env: Partial<Env> = {}, client: TestifyClient = readyClient()) {
	const hosted = { DASHBOARD_TRUST_PROXY: true, DASHBOARD_BASE_URL: "https://bot.example" };
	const app = createApi(client, { ...API_ENV, ...hosted, ...env });
	const ask = async (path: string, from: string, headers: Record<string, string> = {}): Promise<Response> =>
		app.request(path, { headers: { ...(from === "" ? {} : { "x-forwarded-for": from }), ...headers } }, PROXY);
	const scan = async (from: string, headers?: Record<string, string>): Promise<number[]> => {
		const statuses: number[] = [];
		for (let asked = 0; asked < 12; asked++) statuses.push((await ask("/.env", from, headers)).status);
		return statuses;
	};
	return { ask, scan };
}

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] }));
afterEach(() => jest.useRealTimers());

describe("isProbe", () => {
	it("knows the files scanners ask for", () => {
		const asked = [
			"/.env",
			"/.ENV.production",
			"/api/.env",
			"//.git/config",
			"/img../.git/config",
			"/.svn/entries",
			"/backup.sql",
			"/wp-content/uploads/dump.bak",
			"/wp-login.php",
			"/xmlrpc.php",
			"/admin/configs/application.ini",
			"/storage/logs/laravel.log",
			"/backup.tar.gz",
			"/docker-compose.yml",
		];

		expect(asked.filter((path) => !isProbe(path))).toEqual([]);
	});

	/** Whatever matches answers 404, so a page of the site that did would be gone. */
	it("matches no address the site serves", () => {
		const real = [
			...SCREEN_ROUTES,
			"/",
			"/docs/setup.md",
			"/docs/guides/music",
			"/robots.txt",
			"/sitemap.xml",
			"/llms.txt",
			"/manifest.webmanifest",
			"/favicon.ico",
			"/favicon.png",
			"/fonts/rubik-latin.woff2",
			"/assets/index-DcuaxMRj.js",
			"/assets/index-DcuaxMRj.js.map",
			"/.well-known/security.txt",
			"/source-code/.env.example",
			"/source-code/.github/workflows/ci.yml",
			"/api/health",
			"/api/guilds/100000000000000001/audit-log",
		];

		expect(real.filter(isProbe)).toEqual([]);
	});
});

describe("a scanner", () => {
	it("is answered as missing, then loses the dashboard for a while, and nobody else does", async () => {
		const { ask, scan } = siteFor();

		expect(await scan(SCANNER)).toEqual([...Array<number>(10).fill(404), 429, 429]);
		const turnedAway = await ask("/api/bot", SCANNER);
		expect(turnedAway.status).toBe(429);
		expect(Number(turnedAway.headers.get("retry-after"))).toBeGreaterThan(14 * 60);
		expect(turnedAway.headers.get("cache-control")).toBe("no-store");
		for (let asked = 0; asked < 12; asked++) expect((await ask("/api/bot", VISITOR)).status).not.toBe(429);

		jest.advanceTimersByTime(15 * MINUTE_MS);
		expect((await ask("/api/bot", SCANNER)).status).not.toBe(429);
	});

	it("is blocked on Railway, whose own address can end the forwarded ones", async () => {
		const { scan } = siteFor({ RAILWAY_PROJECT_ID: "project" });
		expect(await scan(`${SCANNER}, ${VISITOR}`, { "x-real-ip": SCANNER })).toContain(429);
	});

	/** A proxy's address is every visitor's, and a browser on plain HTTP cannot be told from a scanner. */
	it("is not blocked where that could turn away somebody else", async () => {
		const rows: [string, Partial<Env>, string, Record<string, string>][] = [
			["a proxy nobody said to trust", { DASHBOARD_TRUST_PROXY: false }, SCANNER, {}],
			["a site on plain HTTP", { DASHBOARD_BASE_URL: "http://bot.example" }, SCANNER, {}],
			["a proxy that names nobody", {}, "", {}],
			["two proxies", {}, `${VISITOR}, ${SCANNER}`, {}],
			["a private address", {}, "10.0.0.2", {}],
			["a CDN", {}, SCANNER, { "cdn-loop": "cloudflare" }],
			["a page elsewhere making a browser ask", {}, VISITOR, { "sec-fetch-site": "cross-site" }],
		];

		const blocked: string[] = [];
		for (const [where, env, from, headers] of rows) {
			if ((await siteFor(env).scan(from, headers)).includes(429)) blocked.push(where);
		}
		expect(blocked).toEqual([]);
	});

	/** An office, a phone network or a VPN is one address. */
	it("costs nobody else at its address the dashboard, or a crawler or a monitor the site", async () => {
		const { ask, scan } = siteFor();
		await scan(SCANNER);

		expect((await ask("/api/bot", SCANNER, { "sec-fetch-site": "same-origin" })).status).not.toBe(429);
		for (const path of ["/", "/docs", "/robots.txt", "/sitemap.xml", "/api/health"]) {
			expect([path, (await ask(path, SCANNER)).status]).not.toEqual([path, 429]);
		}
	});

	it("is told to the operator within the hour once it is blocked and once a day otherwise, never by its address", async () => {
		const client = readyClient();
		const told = jest.spyOn(client.logger, "info");
		const { ask, scan } = siteFor({}, client);

		await ask(`/${"x".repeat(500)}.sql`, SCANNER);
		await scan(SCANNER);
		jest.advanceTimersByTime(HOUR_MS);

		expect(told).toHaveBeenCalledTimes(1);
		expect(told.mock.calls[0]?.[0]).toEqual({
			refused: { scanner: 13, scanner_blocked: 3 },
			lookedFor: [`/${"x".repeat(59)}`, "/.env"],
			spanMs: HOUR_MS,
		});
		expect(JSON.stringify(told.mock.calls)).not.toContain(SCANNER);

		await ask("/.git/config", `${VISITOR}, ${SCANNER}`);
		jest.advanceTimersByTime(DAY_MS - 1);
		expect(told).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(1);
		expect(told.mock.calls[1]?.[0]).toEqual({
			refused: { scanner: 1, scanner_unplaced: 1 },
			lookedFor: ["/.git/config"],
			spanMs: DAY_MS,
		});
	});
});
