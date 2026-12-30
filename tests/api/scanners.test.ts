import { isProbe } from "@api/middleware/scanners";
import { createApi } from "@api/server";
import { HOUR_MS, MINUTE_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { SCREEN_ROUTES } from "@testify/shared";
import { API_ENV } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

const SCANNER = "8.8.8.8";
const VISITOR = "1.1.1.1";
/** The other end of every connection, as it is on a host whose proxy has a public address. */
const PROXY = { incoming: { socket: { remoteAddress: "9.9.9.9", remotePort: 443, remoteFamily: "IPv4" } } };

const readyClient = (): TestifyClient => createMockClient({ isReady: () => true } as never);

function siteFor(DASHBOARD_TRUST_PROXY = true, client: TestifyClient = readyClient()) {
	const app = createApi(client, { ...API_ENV, DASHBOARD_TRUST_PROXY });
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
	it("is answered as missing, then turned away from everything for a while, and nobody else is", async () => {
		const { ask, scan } = siteFor();

		expect(await scan(SCANNER)).toEqual([...Array<number>(10).fill(404), 429, 429]);
		const turnedAway = await ask("/guides", SCANNER);
		expect(turnedAway.status).toBe(429);
		expect(Number(turnedAway.headers.get("retry-after"))).toBeGreaterThan(14 * 60);
		expect(turnedAway.headers.get("cache-control")).toBe("no-store");
		expect((await ask("/guides", VISITOR)).status).not.toBe(429);
		// Whoever else uses the address, an uptime monitor among them, must not be told the bot is down.
		expect((await ask("/api/health", SCANNER)).status).toBe(200);

		jest.advanceTimersByTime(15 * MINUTE_MS);
		expect((await ask("/guides", SCANNER)).status).not.toBe(429);
	});

	/** A proxy's address is every visitor's, so blocking it would turn away every crawler and monitor for one scan. */
	it("is not blocked where the address may be a proxy's", async () => {
		const rows: [string, boolean, string, Record<string, string>][] = [
			["a proxy nobody said to trust", false, SCANNER, {}],
			["a proxy that names nobody", true, "", {}],
			["two proxies", true, `${VISITOR}, ${SCANNER}`, {}],
			["a private address", true, "10.0.0.2", {}],
			["a CDN", true, SCANNER, { "cdn-loop": "cloudflare" }],
		];

		const blocked: string[] = [];
		for (const [where, trustProxy, from, headers] of rows) {
			if ((await siteFor(trustProxy).scan(from, headers)).includes(429)) blocked.push(where);
		}
		expect(blocked).toEqual([]);
	});

	/** An office, a phone network or a VPN is one address, and a page elsewhere can make a browser ask for anything. */
	it("never turns away a person's browser, even at an address that is blocked", async () => {
		const { ask, scan } = siteFor();
		await scan(SCANNER);

		expect((await ask("/guides", SCANNER, { "sec-fetch-site": "none" })).status).not.toBe(429);
		expect(await scan(VISITOR, { "sec-fetch-site": "cross-site" })).toEqual(Array(12).fill(404));
		expect((await ask("/guides", VISITOR)).status).not.toBe(429);
	});

	it("is told to the operator once an hour, by what it looked for and never by its address", async () => {
		const client = readyClient();
		const told = jest.spyOn(client.logger, "info");
		const { ask, scan } = siteFor(true, client);

		await ask(`/${"x".repeat(500)}.sql`, SCANNER);
		await scan(SCANNER);
		jest.advanceTimersByTime(HOUR_MS);

		expect(told).toHaveBeenCalledTimes(1);
		expect(told.mock.calls[0]?.[0]).toEqual({
			refused: { scanner: 13, scanner_blocked: 3 },
			lookedFor: [`/${"x".repeat(59)}`, "/.env"],
		});
		expect(JSON.stringify(told.mock.calls)).not.toContain(SCANNER);

		await ask("/.git/config", SCANNER);
		jest.advanceTimersByTime(HOUR_MS);
		expect(told.mock.calls[1]?.[0]).toEqual({
			refused: { scanner: 1 },
			lookedFor: ["/.git/config"],
		});
	});
});
