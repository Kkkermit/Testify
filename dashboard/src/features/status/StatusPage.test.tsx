import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { StatusPage } from "@/features/status/StatusPage";
import { expectNoViolations } from "@/test/axe";
import { botStatusDetails } from "@/test/fixtures/bot";
import { me } from "@/test/fixtures/session";
import { siteInfo } from "@/test/fixtures/site";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function renderPage() {
	return renderWithProviders(<StatusPage />, { path: "/status", route: "/status" });
}

function answer(body: unknown, status = 200): void {
	server.use(http.get("/api/status", () => HttpResponse.json(body as never, { status })));
}

const signedOut = http.get("/api/auth/me", () =>
	HttpResponse.json({ error: { code: "unauthenticated", message: "no" } }, { status: 401 }),
);

describe("StatusPage signed out", () => {
	/** The bot's insides are for somebody signed in, so a visitor's page never even asks for them. */
	it("says whether the bot is up, and offers to sign in for the rest without asking for it", async () => {
		const asked = jest.fn();
		server.use(
			signedOut,
			http.get("/api/status/details", () => {
				asked();
				return HttpResponse.json(botStatusDetails);
			}),
		);
		renderPage();

		expect(await screen.findByRole("heading", { name: "Everything is working" })).toBeInTheDocument();
		expect(screen.getByText("42 ms")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?returnTo=%2Fstatus");
		expect(screen.queryByRole("heading", { name: "Health checks" })).toBeNull();
		expect(screen.queryByText("Database")).toBeNull();
		expect(asked).not.toHaveBeenCalled();
	});

	it("offers no sign-in on a host with no dashboard, and never asks who is reading", async () => {
		const asked = jest.fn();
		server.use(
			http.get("/api/site", () => HttpResponse.json({ ...siteInfo, dashboard: false })),
			http.get("/api/auth/me", () => {
				asked();
				return HttpResponse.json(me);
			}),
		);
		renderPage();

		expect(await screen.findByRole("heading", { name: "Everything is working" })).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
		expect(asked).not.toHaveBeenCalled();
	});
});

describe("StatusPage", () => {
	it("shows how quickly Discord, the database and commands are answering", async () => {
		renderPage();

		expect(await screen.findByText("42 ms")).toBeInTheDocument();
		expect(await screen.findByText("6 ms")).toBeInTheDocument();
		expect(screen.getByText("1,240 ms")).toBeInTheDocument();
	});

	it("groups the digits of a busy bot's counts", async () => {
		const commands = { ...botStatusDetails.commands, runs: 128_456, failures: 1_211 };
		server.use(http.get("/api/status/details", () => HttpResponse.json({ ...botStatusDetails, commands })));
		renderPage();

		expect(await screen.findByText(/^128,456 runs .*; 1,211 failed$/)).toBeInTheDocument();
	});

	/** yt-dlp's age only matters to whoever hosts the bot, and marked the whole page degraded for everyone else. */
	it("does not list the music binaries", async () => {
		renderPage();

		await screen.findByRole("heading", { name: "Health checks" });
		expect(screen.queryByRole("heading", { name: "Packages" })).not.toBeInTheDocument();
		expect(screen.queryByText("yt-dlp")).not.toBeInTheDocument();
		expect(screen.queryByText("FFmpeg")).not.toBeInTheDocument();
	});

	/** A day before the first heartbeat is not an outage, so the average must not count it. */
	it("averages uptime over the days it has heartbeats for", async () => {
		renderPage();

		expect(await screen.findByText("96.66% up")).toBeInTheDocument();
	});

	it("gives a screen reader the history as tables", async () => {
		renderPage();

		expect(await screen.findByRole("table", { name: "Uptime per day" })).toBeInTheDocument();
		expect(screen.getByRole("table", { name: "State per half hour" })).toBeInTheDocument();
	});

	/** The dashboard lives inside the bot, so a status request that fails is itself the outage. */
	it("says the bot is not answering when the status cannot be read", async () => {
		answer({ error: { code: "internal", message: "boom" } }, 502);
		renderPage();

		expect(await screen.findByRole("heading", { name: "Testify is not answering" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
	});

	/** The public half still answers when the rest cannot, such as while the database that holds the session is away. */
	it("keeps the rest of the page when only the details cannot be read", async () => {
		server.use(
			http.get("/api/status/details", () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);
		renderPage();

		expect(await screen.findByRole("alert")).toHaveTextContent("boom");
		expect(screen.getByRole("heading", { name: "Everything is working" })).toBeInTheDocument();
	});

	it("has no detectable accessibility violations, signed in or out", async () => {
		const signedIn = renderPage();
		await screen.findByRole("heading", { name: "Health checks" });
		await expectNoViolations(signedIn.container);
		signedIn.unmount();

		server.use(signedOut);
		const visitor = renderPage();
		await screen.findByRole("link", { name: "Sign in" });
		await expectNoViolations(visitor.container);
	});
});
