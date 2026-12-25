import { screen, waitFor, within } from "@testing-library/react";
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

/** The hero, where the page's own buttons are; the first getting-started step repeats Add to Discord further down. */
async function hero(): Promise<HTMLElement> {
	return screen.findByRole("region", { name: /run your server from the message box/i });
}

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

		await within(await hero()).findByRole("link", { name: /add to discord/i });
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

		expect(await within(await hero()).findByRole("link", { name: /add to discord/i })).toBeInTheDocument();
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

	/** A crawler reaches the other languages' versions only by links it can follow, each named in its own language. */
	it("links the home page in every language, by each language's own name", async () => {
		renderWithProviders(<LandingPage />);

		const links = within(await screen.findByRole("navigation", { name: "Language" })).getAllByRole("link");
		expect(
			links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("hreflang"), link.lang]),
		).toEqual([
			["English", "/", "en", "en"],
			["Deutsch", "/de", "de", "de"],
			["Español", "/es", "es", "es"],
			["Français", "/fr", "fr", "fr"],
			["Italiano", "/it", "it", "it"],
			["日本語", "/ja", "ja", "ja"],
			["Nederlands", "/nl", "nl", "nl"],
			["Русский", "/ru", "ru", "ru"],
		]);
		expect(links.filter((link) => link.getAttribute("aria-current") !== null).map((link) => link.lang)).toEqual(["en"]);
	});

	/** Telling somebody everything was deleted while the usage analytics still held them would be untrue. */
	it("says the data was deleted, and what the usage analytics still hold when they could not be reached", async () => {
		const { unmount } = renderWithProviders(<LandingPage />, { state: { erased: true, analyticsLeft: false } });
		expect(await screen.findByText(/your data has been deleted/i)).toBeInTheDocument();
		expect(screen.queryByText(/usage analytics/)).toBeNull();
		unmount();

		renderWithProviders(<LandingPage />, { state: { erased: true, analyticsLeft: true } });
		const said = await screen.findByText(/usage analytics couldn’t be reached/);
		expect(said).toHaveTextContent("/privacy erase");
		expect(said).not.toHaveTextContent(/your data has been deleted/i);
	});

	it("passes axe", async () => {
		const { container } = renderWithProviders(<LandingPage />);

		await screen.findByRole("link", { name: /open your servers/i });
		await expectNoViolations(container);
	});
});

describe("what the landing page explains", () => {
	const card = async (title: string): Promise<HTMLElement> => {
		const heading = await screen.findByRole("heading", { level: 3, name: title });
		return heading.closest("li") ?? heading;
	};
	const chips = (element: HTMLElement): string[] =>
		within(within(element).getByRole("list", { name: "Commands" }))
			.getAllByRole("listitem")
			.map((item) => item.textContent);

	it("names the commands behind each feature, and links to every command", async () => {
		renderWithProviders(<LandingPage />);

		expect(chips(await card("Moderation"))).toEqual(["/warn", "/case", "/automod", "/raid-protection", "/honeypot"]);
		expect(await screen.findByRole("link", { name: /see all \d+ commands/i })).toHaveAttribute(
			"href",
			"/docs/commands",
		);
	});

	/** The page ships in every copy, so a copy without music must not offer it, or count its commands. */
	it("leaves out what this copy switched off, card and commands alike", async () => {
		const first = renderWithProviders(<LandingPage />);
		const before = (await screen.findByRole("link", { name: /see all \d+ commands/i })).textContent;
		first.unmount();
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, featuresOff: ["music", "giveaways"] })));
		renderWithProviders(<LandingPage />);

		const games = await card("Giveaways and games");
		await waitFor(() => {
			expect(chips(games)).toEqual(["/poll", "/game", "/fun"]);
		});
		expect(screen.queryByRole("heading", { level: 3, name: "Music" })).toBeNull();
		expect(screen.getByRole("link", { name: /see all \d+ commands/i }).textContent).not.toBe(before);
	});

	it("walks through setting it up in three steps, with this copy's prefix", async () => {
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, defaultPrefix: "!" })));
		renderWithProviders(<LandingPage />);

		const region = await screen.findByRole("region", { name: "Set it up in your server" });
		await within(region).findByRole("link", { name: /add to discord/i });
		const steps = within(region).getAllByRole("listitem");
		expect(steps).toHaveLength(3);
		expect(steps[0]).toHaveTextContent(/add to discord/i);
		expect(steps[1]).toHaveTextContent("/welcome setup");
		expect(steps[1]).toHaveTextContent(/dashboard/);
		expect(steps[2]).toHaveTextContent("/rank");
		expect(steps[2]).toHaveTextContent("!rank");
	});

	/** On a copy without the dashboard, nothing may send a reader to a screen that is not there. */
	it("says nothing of the dashboard where this copy has none", async () => {
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, dashboard: false })));
		renderWithProviders(<LandingPage />);

		const steps = within(await screen.findByRole("region", { name: "Set it up in your server" })).getAllByRole(
			"listitem",
		);
		expect(steps[1]).toHaveTextContent("/help lists every command");
		expect(steps[1]).not.toHaveTextContent(/dashboard/);
		expect(screen.queryByText(/can i switch off commands/i)).toBeNull();
		expect(screen.getByText("Does it cost anything?")).toBeInTheDocument();
	});

	it("answers common questions, links the privacy notice, and leads to the full FAQ", async () => {
		const user = userEvent.setup();
		renderWithProviders(<LandingPage />);

		await user.click(await screen.findByText("What does it keep about my server?"));

		expect(await screen.findByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy");
		expect(screen.getByRole("link", { name: "More answers in the FAQ" })).toHaveAttribute("href", "/docs/faq");
	});
});
