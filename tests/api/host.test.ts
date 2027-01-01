import { servesHost, wrongAddressPage } from "@api/middleware/host";
import { createApi } from "@api/server";
import { type Env } from "@config/env";
import { forgetOtherAddresses, otherAddresses } from "@lib/bot/addressWatch.util";
import { API_ENV } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

const ENV = { DASHBOARD_BASE_URL: "https://dash.example.com", DASHBOARD_BIND: "127.0.0.1" } as Env;

/** A page on a domain somebody pointed at this machine reads it as its own origin, which is DNS rebinding. */
it("answers its own name and the names a proxy or this machine use, and no other public name", () => {
	const cases: [string, boolean][] = [
		["dash.example.com", true],
		["DASH.example.com", true],
		["dash.example.com.", true],
		["localhost", true],
		["app.localhost", true],
		["127.0.0.1", true],
		["192.168.1.20", true],
		["[::1]", true],
		["testify", true],
		["bot.internal", true],
		["nas.local", true],
		["evil.example", false],
		["evil.example.", false],
		["localhost.evil.example", false],
		["dash.example.com.evil.example", false],
		["example.com", false],
	];

	const wrong = cases.filter(([host, served]) => servesHost(host, ENV) !== served);

	expect(wrong).toEqual([]);
	expect(servesHost("evil.example", { DASHBOARD_BIND: "127.0.0.1" })).toBe(true);
});

describe("the app", () => {
	const client = createMockClient();
	const app = createApi(client, { ...API_ENV, DASHBOARD_BASE_URL: "https://dash.example.com" });

	beforeEach(() => {
		forgetOtherAddresses();
	});

	it("refuses a request addressed to another public name, and names it in the log once", async () => {
		const warn = jest.spyOn(client.logger, "warn");
		const first = await app.request("http://evil.example/api/site");
		await app.request("http://evil.example/api/bot");

		expect(first.status).toBe(421);
		expect(((await first.json()) as { error: { code: string } }).error.code).toBe("unknown_host");
		expect(first.headers.get("x-frame-options")).toBe("DENY");
		expect(warn).toHaveBeenCalledTimes(1);
	});

	/** A search engine that holds the `www.` address would otherwise send people to an error page. */
	it("sends www. to the configured name for good, keeping the page asked for, and no other subdomain", async () => {
		const moved = await app.request("https://www.dash.example.com/docs/setup?ref=list");

		expect(moved.status).toBe(301);
		expect((await app.request("https://www.dash.example.com/docs", { method: "HEAD" })).status).toBe(301);
		expect(moved.headers.get("location")).toBe("https://dash.example.com/docs/setup?ref=list");
		expect((await app.request("https://old.dash.example.com/docs/setup")).status).toBe(421);
	});

	it("answers a name that is no address at all without an error in the log", async () => {
		const logged = jest.spyOn(client.logger, "error");
		const asked = { url: "http://www.127.0.0.1/", method: "GET", headers: new Headers() } as Request;

		expect((await app.fetch(asked)).status).toBe(400);
		expect(logged).not.toHaveBeenCalled();
	});

	/** A host's own health check asks by whatever name reaches the port. */
	it("still answers its own name, and the health check under any", async () => {
		expect((await app.request("https://dash.example.com/api/site")).status).not.toBe(421);
		expect((await app.request("http://evil.example/api/health")).status).not.toBe(421);
	});
});

/** A domain pointed at the bot without DASHBOARD_BASE_URL changed was a bare error, and sign-in there failed silently. */
describe("a visit at an address the site is not set up for", () => {
	const client = createMockClient();
	const app = createApi(client, { ...API_ENV, DASHBOARD_BASE_URL: "https://dash.example.com" });

	beforeEach(() => {
		forgetOtherAddresses();
	});

	it("shows a browser what to change, linking the configured address and never echoing the one asked for", async () => {
		const page = await app.request("https://custom.example/guilds", { headers: { accept: "text/html" } });
		const html = await page.text();

		expect(page.status).toBe(421);
		expect(page.headers.get("content-type")).toContain("text/html");
		expect(html).toContain("DASHBOARD_BASE_URL");
		expect(html).toContain('href="https://dash.example.com"');
		expect(html).not.toContain("custom.example");
	});

	it("remembers each refused address and how often it was asked for, for the owner console", async () => {
		await app.request("https://custom.example/");
		await app.request("https://custom.example/guilds");
		await app.request("https://other.example/");

		expect(otherAddresses().map(({ host, count }) => ({ host, count }))).toEqual([
			{ host: "custom.example", count: 2 },
			{ host: "other.example", count: 1 },
		]);
	});

	/** Anybody can send any name, so only the first few are kept however many arrive. */
	it("keeps only the first twenty names", async () => {
		for (let index = 0; index < 30; index += 1) await app.request(`https://scan${String(index)}.example/`);

		expect(otherAddresses()).toHaveLength(20);
	});

	it("escapes the configured address in the page", () => {
		expect(wrongAddressPage('https://x.example/"><script>')).not.toContain("<script>");
	});
});
