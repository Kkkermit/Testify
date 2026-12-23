import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { InsightsPage } from "@/features/insights/InsightsPage";
import { expectNoViolations } from "@/test/axe";
import { insightsReport } from "@/test/fixtures/server";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

const RealDateTimeFormat = Intl.DateTimeFormat;

// A reader in New York: every formatter that names no zone of its own formats in theirs.
beforeAll(() => {
	jest
		.spyOn(Intl, "DateTimeFormat")
		.mockImplementation(
			(locale, options) => new RealDateTimeFormat(locale, { timeZone: "America/New_York", ...options }),
		);
});

afterAll(() => {
	jest.restoreAllMocks();
});

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<InsightsPage />, {
		route: `/guilds/${GUILD}/insights`,
		path: "/guilds/:guildId/insights",
	});
}

describe("the insights page", () => {
	it("describes the server from what Discord holds", async () => {
		renderPage();

		expect(await screen.findByText("1,234 (people: 1,187, bots: 47)")).toBeInTheDocument();
		expect(screen.getByText("kermit")).toBeInTheDocument();
		expect(screen.getByText("Medium: on Discord for 5 minutes")).toBeInTheDocument();
	});

	/** A fresh install has counted nothing, and a page of zeros should say why rather than look broken. */
	it("says counting has not started rather than showing unexplained zeros", async () => {
		server.use(
			http.get(`/api/guilds/${GUILD}/insights`, () => HttpResponse.json({ ...insightsReport, countingSince: null })),
		);
		renderPage();

		expect(await screen.findByText(/Nothing has been counted yet/)).toBeInTheDocument();
	});

	/** A stored day read as a local moment named every day one day early for anybody west of UTC. */
	it("names each counted day as the day it is, whatever the reader's time zone", async () => {
		renderPage();

		expect(await screen.findByText(/^Counted since 21 Sept? 2026\./)).toBeInTheDocument();
		expect(screen.getByRole("rowheader", { name: /^21 Sept? 2026$/ })).toBeInTheDocument();
		expect(screen.queryByRole("rowheader", { name: /^20 Sept? 2026$/ })).toBeNull();
	});

	/** The table a screen reader reads under the hours chart printed a busy hour as 1234, unlike every other figure. */
	it("groups the hourly counts the chart's table reads out", async () => {
		const hours = insightsReport.hours.map((count, hour) => (hour === 20 ? 1234 : count));
		server.use(http.get(`/api/guilds/${GUILD}/insights`, () => HttpResponse.json({ ...insightsReport, hours })));
		renderPage();

		const row = (await screen.findByRole("rowheader", { name: "20:00" })).closest("tr");
		expect(row).toHaveTextContent("20:001,234");
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await screen.findByText("10 a day on average");

		await expectNoViolations(container);
	});
});
