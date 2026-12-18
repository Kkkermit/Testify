import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { OwnerPage } from "@/features/owner/OwnerPage";
import { runtimeInfo } from "@/test/fixtures/owner";
import { siteInfo } from "@/test/fixtures/site";
import { activity } from "@/test/fixtures/usageSections";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function runtimeWith(overrides: Partial<typeof runtimeInfo>): void {
	server.use(http.get("/api/analytics/runtime", () => HttpResponse.json({ ...runtimeInfo, ...overrides })));
}

describe("the runtime tab's hosting checks", () => {
	it("shows where sign-in comes back to and where the cards' fonts come from, with no warning when both are right", async () => {
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText("https://dash.example.com")).toBeInTheDocument();
		expect(screen.getByText("This host’s fonts")).toBeInTheDocument();
		expect(screen.getByText("The bot’s own fonts")).toBeInTheDocument();
		expect(screen.queryByText(/sign-in fails/)).not.toBeInTheDocument();
	});

	/** The address Discord sends a sign-in back to, when only the bot's own machine can open it. */
	it("says what to change when the address only this machine opens", async () => {
		runtimeWith({
			dashboardAddress: { configured: "http://localhost:3000", problems: ["local"], elsewhere: [] },
		});
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText(/Only this machine opens this address/)).toBeInTheDocument();
	});

	/** A domain pointed at the bot without DASHBOARD_BASE_URL changed shows up as refused visits there. */
	it("lists the addresses the site refused, how often, and what to change", async () => {
		runtimeWith({
			dashboardAddress: {
				configured: "https://testify.bliphost.app",
				problems: [],
				elsewhere: [{ host: "bot.example.org", count: 12, lastAt: "2026-07-31T12:00:00.000Z" }],
			},
		});
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		const refused = await screen.findByRole("region", { name: "Asked for at other addresses" });
		expect(within(refused).getByText("bot.example.org")).toBeInTheDocument();
		expect(within(refused).getByText(/12 requests/)).toBeInTheDocument();
		expect(within(refused).getByText(/\/api\/auth\/callback/)).toBeInTheDocument();
	});

	it.each([
		{ emoji: "missing", cjk: "bundled" },
		{ emoji: "system", cjk: "missing" },
	] as const)("warns that cards draw boxes when a kind of character has no font at all (%o)", async (cardFonts) => {
		runtimeWith({ cardFonts });
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText("Missing")).toBeInTheDocument();
		expect(screen.getByText(/npm run fonts:fallback/)).toBeInTheDocument();
	});
});

describe("the activity view's hosting partner panel", () => {
	const usage = (): void => {
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=usage&view=activity" });
	};

	it("splits the clicks on the partner link by where they were followed from", async () => {
		server.use(
			http.get("/api/site", () =>
				HttpResponse.json({ ...siteInfo, hostingPartner: { name: "Blip Host", url: "https://bliphost.com/r/abc" } }),
			),
		);
		usage();

		expect(await screen.findByText("Hosting partner link")).toBeInTheDocument();
		expect(screen.getByText("Home page")).toBeInTheDocument();
		expect(screen.getByText("/bot info")).toBeInTheDocument();
		expect(screen.getByText("Dashboard sidebar")).toBeInTheDocument();
	});

	/** A copy that has just named a host sees where the clicks will show before the first one comes. */
	it("is shown with no clicks yet on a copy that names a host", async () => {
		server.use(
			http.get("/api/site", () =>
				HttpResponse.json({ ...siteInfo, hostingPartner: { name: "Blip Host", url: "https://bliphost.com/r/abc" } }),
			),
			http.get("/api/analytics/activity", () => HttpResponse.json({ ...activity, partner: { total: 0, places: [] } })),
		);
		usage();

		expect(await screen.findByText("Hosting partner link")).toBeInTheDocument();
	});

	/** A copy that never named a host has nothing to count, so the panel stays out of its way. */
	it("is left out on a copy that names no host and never had a click", async () => {
		server.use(
			http.get("/api/analytics/activity", () => HttpResponse.json({ ...activity, partner: { total: 0, places: [] } })),
		);
		usage();

		expect(await screen.findByText("Dashboard changes")).toBeInTheDocument();
		expect(screen.queryByText("Hosting partner link")).not.toBeInTheDocument();
	});
});
