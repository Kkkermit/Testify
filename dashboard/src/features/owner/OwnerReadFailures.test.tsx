import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { OwnerPage } from "@/features/owner/OwnerPage";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

/** Every owner tab reports a failed read with a retry rather than an empty or loading state. */

const TABS: { tab: string; endpoint: string; query?: string }[] = [
	{ tab: "overview", endpoint: "/api/owner/stats" },
	// The server list is a second read behind the same tab, and its own early return never reaches it.
	{ tab: "overview", endpoint: "/api/owner/guilds" },
	{ tab: "commands", endpoint: "/api/commands" },
	{ tab: "usage", endpoint: "/api/analytics/usage" },
	// One server's usage is three reads, and each must say it failed on its own rather than blank the rest.
	{ tab: "usage", endpoint: "/api/analytics/guilds/:guildId", query: "&guild=900000000000000001" },
	{ tab: "logs", endpoint: "/api/analytics/logs" },
	{ tab: "logs", endpoint: "/api/analytics/logs/runs" },
	{ tab: "run", endpoint: "/api/owner/runner" },
	{ tab: "audit", endpoint: "/api/owner/audit/activity" },
	// The last day's figures read on their own, above the trail.
	{ tab: "audit", endpoint: "/api/owner/audit/summary" },
	{ tab: "blacklist", endpoint: "/api/owner/blacklist" },
	{ tab: "notifications", endpoint: "/api/owner/notices" },
	{ tab: "runtime", endpoint: "/api/analytics/runtime" },
	// The analytics card reads on its own, beside the runtime facts.
	{ tab: "runtime", endpoint: "/api/control/shardlens" },
	{ tab: "control", endpoint: "/api/control" },
	// The audit switches read on their own, so a failure there leaves the rest of the tab working.
	{ tab: "control", endpoint: "/api/owner/audit/settings" },
];

describe("an owner tab whose read fails", () => {
	it.each(TABS)(
		"offers a retry on $tab for $endpoint rather than an empty screen",
		async ({ tab, endpoint, query = "" }) => {
			server.use(
				http.get(endpoint, () => HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 })),
			);

			renderWithProviders(<OwnerPage />, { path: "/owner", route: `/owner?tab=${tab}${query}` });

			expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
		},
	);

	/** The console owns the page's `<h1>`; a tab-level error that brings its own would make two. */
	it.each(TABS)("keeps one h1 on $tab for $endpoint", async ({ tab, endpoint, query = "" }) => {
		server.use(
			http.get(endpoint, () => HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 })),
		);

		renderWithProviders(<OwnerPage />, { path: "/owner", route: `/owner?tab=${tab}${query}` });

		await screen.findByRole("button", { name: /try again/i });

		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});
});
