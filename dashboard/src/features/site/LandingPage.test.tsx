import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { LandingPage } from "@/features/site/LandingPage";
import { hardRedirect } from "@/lib/redirect";
import { expectNoViolations } from "@/test/axe";
import { me } from "@/test/fixtures/session";
import { siteInfo } from "@/test/fixtures/site";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

jest.mock("@/lib/redirect");

function signedOut(): void {
	server.use(
		http.get("/api/auth/me", () =>
			HttpResponse.json({ error: { code: "unauthenticated", message: "x" } }, { status: 401 }),
		),
	);
}

describe("the landing page", () => {
	/** Signing in is the page's one job, so it is the primary action until it is done. */
	it("leads with signing in, and sends the browser straight to Discord", async () => {
		signedOut();
		const user = userEvent.setup();
		renderWithProviders(<LandingPage />);

		await user.click(await screen.findByRole("button", { name: /sign in with discord/i }));

		expect(jest.mocked(hardRedirect)).toHaveBeenCalledWith("/api/auth/login?returnTo=%2Fguilds");
	});

	it("offers the servers once somebody is signed in", async () => {
		renderWithProviders(<LandingPage />);

		expect(await screen.findByRole("link", { name: /open your servers/i })).toHaveAttribute("href", "/guilds");
		expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
	});

	/** The page showed Sign in to somebody already signed in, then swapped it for Open your servers. */
	it("offers neither button until the session has answered", async () => {
		let answer: () => void = () => undefined;
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		server.use(
			http.get("/api/auth/me", async () => {
				await answered;
				return HttpResponse.json(me);
			}),
		);
		renderWithProviders(<LandingPage />);

		await screen.findByRole("link", { name: /add to discord/i });
		expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
		expect(screen.queryByRole("link", { name: /open your servers/i })).toBeNull();

		answer();
		expect(await screen.findByRole("link", { name: /open your servers/i })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
	});

	/** A host with no dashboard would refuse the sign-in, so the button is not offered at all. */
	it("offers no sign-in where this host has no dashboard", async () => {
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, dashboard: false })));
		renderWithProviders(<LandingPage />);

		expect(await screen.findByRole("link", { name: /add to discord/i })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
		expect(screen.queryByRole("link", { name: /open your servers/i })).toBeNull();
	});

	/** The page ships in every copy, so a link that pays one host's owner must never appear on another's. */
	it("links to no paid host unless this copy names one", async () => {
		renderWithProviders(<LandingPage />);

		expect(await screen.findByRole("link", { name: /open your servers/i })).toBeInTheDocument();
		expect(screen.queryByText(/affiliate link/i)).toBeNull();
	});

	it("links to the paid host this copy names, and says beside it that the link is an affiliate one", async () => {
		const hostingPartner = { name: "Example Host", url: "https://host.example/r/abc" };
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, hostingPartner })));
		renderWithProviders(<LandingPage />);

		const link = await screen.findByRole("link", { name: "Have Example Host run it for you" });
		expect(link).toHaveAttribute("href", "/go/partner?from=home");
		expect(link).toHaveAttribute("rel", "sponsored noreferrer");
		expect(screen.getByText(/affiliate link to a paid service/i)).toBeVisible();
	});

	it("shows the host's own badge and artwork when this site carries them, still labelled an affiliate link", async () => {
		const hostingPartner = { name: "Blip Host", url: "https://bliphost.com/r/abc" };
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, hostingPartner })));
		renderWithProviders(<LandingPage />);

		const band = await screen.findByRole("region", { name: /rather not run it yourself/i });
		const link = within(band).getByRole("link", { name: "Partnered with Blip Host" });
		expect(link).toHaveAttribute("href", "/go/partner?from=home");
		expect(link).toHaveAttribute("rel", "sponsored noreferrer");
		expect(link.querySelectorAll("img")).toHaveLength(2);
		expect(band.querySelectorAll("img")).toHaveLength(3);
		expect(within(band).getByText(/affiliate link to a paid service/i)).toBeVisible();
	});

	it("says in words what the moving message box types, and how to type it with the prefix", async () => {
		renderWithProviders(<LandingPage />);

		expect(
			await screen.findByText(/an example of a command typed in discord: \/play query: lofi beats/i),
		).toBeInTheDocument();
		expect(screen.getByText("t?play lofi beats")).toBeInTheDocument();
	});

	/** Running a copy is the one real sequence on the page, so its steps are numbered and each opens its docs page. */
	it("walks a self-hoster through four docs pages in order", async () => {
		renderWithProviders(<LandingPage />);

		const steps = within(
			(await screen.findByRole("heading", { name: /run your own copy/i })).parentElement!,
		).getAllByRole("link");
		expect(steps.map((step) => step.getAttribute("href"))).toEqual([
			"/docs/requirements",
			"/docs/setup",
			"/docs/quick-start",
			"/docs/docker",
		]);
	});

	it("passes axe", async () => {
		const { container } = renderWithProviders(<LandingPage />);

		await screen.findByRole("link", { name: /open your servers/i });
		await expectNoViolations(container);
	});
});
