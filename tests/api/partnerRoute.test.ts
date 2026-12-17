import { createApi } from "@api/server";
import { type Env } from "@config/env";
import { INSTANCE_DEFAULTS, useInstance } from "@config/instance";
import { type TestifyClient } from "@core/client";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/connection", () => ({ databaseConnected: jest.fn(() => true) }));

const PARTNER = { name: "Blip Host", url: "https://bliphost.com/r/abc" };

function api(): { app: ReturnType<typeof createApi>; track: jest.Mock } {
	const track = jest.fn();
	const client = createMockClient({ shardlens: { track } } as unknown as Partial<TestifyClient>);
	const app = createApi(client, {
		DASHBOARD_ENABLED: false,
		SITE_ENABLED: true,
		DASHBOARD_PORT: 3_000,
		DASHBOARD_BIND: "127.0.0.1",
	} as Env);
	return { app, track };
}

afterEach(() => {
	useInstance(INSTANCE_DEFAULTS);
});

describe("the hosting partner's counted link", () => {
	it("counts where the click came from, with nobody named, and sends the browser to the host", async () => {
		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });
		const { app, track } = api();

		const response = await app.request("/go/partner?from=greeting");

		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toBe(PARTNER.url);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(track).toHaveBeenCalledWith("partner_click", { from: "greeting" }, undefined);
	});

	/** The address is written by anybody who edits a link, so it can never choose where the browser goes. */
	it("leads only to the configured host, whatever the address asks, and counts an unknown place as other", async () => {
		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });
		const { app, track } = api();

		const elsewhere = ["url", "to", "next", "redirect", "return"].map((name) => `${name}=https://evil.example`);
		const response = await app.request(`/go/partner?from=https://evil.example&${elsewhere.join("&")}`);

		expect(response.headers.get("location")).toBe(PARTNER.url);
		expect(track).toHaveBeenCalledWith("partner_click", { from: "other" }, undefined);
	});

	it("counts nothing for a link checker's HEAD", async () => {
		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });
		const { app, track } = api();

		const response = await app.request("/go/partner?from=home", { method: "HEAD" });

		expect(response.status).toBe(302);
		expect(track).not.toHaveBeenCalled();
	});

	it("does not exist on a copy that names no host", async () => {
		const { app, track } = api();

		expect((await app.request("/go/partner?from=home")).status).toBe(404);
		expect(track).not.toHaveBeenCalled();
	});
});
