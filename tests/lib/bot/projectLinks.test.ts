import { type Env } from "@config/env";
import { INSTANCE_DEFAULTS, useInstance } from "@config/instance";
import { partnerButton, partnerLink, partnerNote } from "@lib/bot/projectLinks.util";

const PARTNER = { name: "Blip Host", url: "https://bliphost.com/r/abc" };

function envWith(overrides: Partial<Env>): Env {
	return { DASHBOARD_ENABLED: true, SITE_ENABLED: true, ...overrides } as Env;
}

afterEach(() => {
	useInstance(INSTANCE_DEFAULTS);
});

describe("the bot's Run your own copy link", () => {
	/** Only the copy whose config names a host shows one; every other copy of the bot shows nothing. */
	it("is offered only by a copy whose config names a hosting partner", () => {
		expect(partnerLink(envWith({ DASHBOARD_BASE_URL: "https://testify.example" }), "info")).toBeNull();

		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });
		expect(partnerLink(envWith({ DASHBOARD_BASE_URL: "https://testify.example" }), "info")).not.toBeNull();
	});

	/** The redirect is how the owner console learns which reply people follow the link from. */
	it("goes through the website's counted redirect, naming the reply it came from", () => {
		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });

		expect(partnerLink(envWith({ DASHBOARD_BASE_URL: "https://testify.example/" }), "help")).toEqual({
			name: "Blip Host",
			url: "https://testify.example/go/partner?from=help",
		});
	});

	/** A button to an address only the bot's own machine can open would lead nobody anywhere. */
	it("leads straight to the host when the website has no public address or does not run", () => {
		useInstance({ ...INSTANCE_DEFAULTS, hostingPartner: PARTNER });

		expect(partnerLink(envWith({}), "info")?.url).toBe(PARTNER.url);
		expect(partnerLink(envWith({ DASHBOARD_BASE_URL: "http://localhost:3000" }), "info")?.url).toBe(PARTNER.url);
		expect(
			partnerLink(
				envWith({ DASHBOARD_ENABLED: false, SITE_ENABLED: false, DASHBOARD_BASE_URL: "https://testify.example" }),
				"info",
			)?.url,
		).toBe(PARTNER.url);
	});

	it("is a link button with the affiliate note beside it, the host's name shown as text", () => {
		const link = { name: "[Free](https://evil.example)", url: "https://testify.example/go/partner?from=info" };

		expect(partnerButton(link).toJSON()).toMatchObject({ label: "Run your own copy", url: link.url });
		expect(partnerNote(link)).toContain("affiliate link to \\[Free](https://evil.example)");
	});
});
