import { type Env } from "@config/env";
import { addressProblems, addressProblemText, dashboardLink, dashboardUrl } from "@lib/bot/dashboard.util";

function envFor(overrides: Partial<Env> = {}): Env {
	return { DASHBOARD_ENABLED: true, DASHBOARD_BIND: "127.0.0.1", DASHBOARD_PORT: 3_000, ...overrides } as Env;
}

describe("dashboardUrl", () => {
	/** In development Vite serves the page and proxies to the API, so the bound port is not the one to open. */
	it("prefers the address a browser is pointed at over the one the API binds", () => {
		expect(dashboardUrl(envFor({ DASHBOARD_BASE_URL: "http://localhost:5174" }))).toBe("http://localhost:5174");
	});
});

/** Discord refuses a whole message over one link button whose address it does not like. */
it("gives a link button only an address other machines could open", () => {
	const linked = (DASHBOARD_BASE_URL: string): string | null => dashboardLink(envFor({ DASHBOARD_BASE_URL }), "/x");

	expect(linked("https://testify.example")).toBe("https://testify.example/x");
	for (const local of ["http://localhost:3000", "http://127.0.0.1:3000", "http://0.0.0.0:3000", "http://nas:3000"]) {
		expect(linked(local)).toBeNull();
	}
	expect(dashboardLink(envFor({ DASHBOARD_ENABLED: false }), "/x")).toBeNull();
});

/** Discord sends a sign-in back to DASHBOARD_BASE_URL, so an address people cannot reach there breaks every sign-in. */
describe("addressProblems", () => {
	it("flags an address only this machine opens while the site listens for others", () => {
		const env = envFor({ DASHBOARD_BASE_URL: "http://localhost:3000", DASHBOARD_BIND: "0.0.0.0" });

		expect(addressProblems(env)).toEqual(["local"]);
		expect(addressProblemText("local", env)).toContain("set it to the address they open");
	});

	it("flags plain http on a public name, which a host serving https redirects away from", () => {
		expect(
			addressProblems(envFor({ DASHBOARD_BASE_URL: "http://testify.bliphost.app", DASHBOARD_BIND: "0.0.0.0" })),
		).toEqual(["http"]);
	});

	it("finds nothing wrong with https on a public name, or with a bot only ever opened on this machine", () => {
		expect(
			addressProblems(envFor({ DASHBOARD_BASE_URL: "https://testify.example", DASHBOARD_BIND: "0.0.0.0" })),
		).toEqual([]);
		expect(addressProblems(envFor({ DASHBOARD_BASE_URL: "http://localhost:5174" }))).toEqual([]);
		expect(
			addressProblems(
				envFor({ DASHBOARD_ENABLED: false, DASHBOARD_BASE_URL: "http://localhost:3000", DASHBOARD_BIND: "0.0.0.0" }),
			),
		).toEqual([]);
	});
});
