import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AppShell } from "@/app/AppShell";
import { RequireAuth } from "@/app/RequireAuth";
import { hardRedirect } from "@/lib/redirect";
import { aGuild, me } from "@/test/fixtures/session";
import { siteInfo } from "@/test/fixtures/site";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

jest.mock("@/lib/redirect");

describe("the app shell", () => {
	/** A keyboard user should not tab through the whole sidebar to reach the page. */
	it("starts with a skip link", () => {
		renderWithProviders(<AppShell />, { path: "/guilds" });

		expect(screen.getByRole("link", { name: /skip to content/i })).toHaveAttribute("href", "#content");
	});

	/** Language is the fourth card on the appearance page, and `/appearance` alone opens it at the first. */
	it("sends the language button to the language setting rather than the top of the page", () => {
		renderWithProviders(<AppShell />, { path: "/guilds" });

		expect(screen.getByRole("link", { name: "English" })).toHaveAttribute("href", "/appearance#language");
	});

	/** The sidebar is on every screen of every copy, so a host's badge is there only where the config names one. */
	it("shows the hosting partner this copy names at the foot of the sidebar, labelled an affiliate link", async () => {
		const hostingPartner = { name: "Blip Host", url: "https://bliphost.com/r/abc" };
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, hostingPartner })));
		renderWithProviders(<AppShell />, { path: "/guilds" });

		const [badge] = await screen.findAllByRole("link", { name: "Partnered with Blip Host" });
		// Through the site's counted redirect, which names the sidebar and leads on to the host.
		expect(badge).toHaveAttribute("href", "/go/partner?from=sidebar");
		expect(badge).toHaveAttribute("rel", "sponsored noreferrer");
		expect(screen.getAllByText("Affiliate link to a paid service").length).toBeGreaterThan(0);
		// The icon-only rail, which has no room for the badge.
		const row = screen.getByRole("link", { name: "Partnered with Blip Host · Affiliate link to a paid service" });
		expect(row).toHaveAttribute("href", "/go/partner?from=sidebar");
	});

	/** Pinned to the bottom of the screen, it was cut off on iPhones that lay the page out taller than what shows. */
	it("puts the hosting partner under Sign out in the drawer, and closes the drawer when it is opened", async () => {
		const hostingPartner = { name: "Blip Host", url: "https://bliphost.com/r/abc" };
		server.use(http.get("/api/site", () => HttpResponse.json({ ...siteInfo, hostingPartner })));
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findAllByRole("link", { name: "Partnered with Blip Host" });

		await user.click(screen.getByRole("button", { name: "Menu" }));
		const drawer = within(screen.getByTestId("sidebar-drawer"));
		const badge = drawer.getByRole("link", { name: "Partnered with Blip Host" });
		const signOut = drawer.getByRole("button", { name: "Sign out" });
		expect(signOut.compareDocumentPosition(badge)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

		// jsdom cannot follow a link, which is all this stops.
		badge.addEventListener("click", (event) => {
			event.preventDefault();
		});
		await user.click(badge);
		expect(screen.queryByTestId("sidebar-drawer")).toBeNull();
	});

	/** The drawer is not drawn at that width, so the page stayed inert and unscrollable under nothing. */
	it("closes the drawer when a phone turned on its side is wide enough for the rail", async () => {
		const media = { matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() };
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		const menu = await screen.findByRole("button", { name: "Menu" });
		const { matchMedia } = globalThis;
		globalThis.matchMedia = () => media as unknown as MediaQueryList;
		await user.click(menu);
		globalThis.matchMedia = matchMedia;
		expect(screen.getByTestId("sidebar-drawer")).toBeInTheDocument();

		media.matches = true;
		act(() => {
			for (const [, turned] of media.addEventListener.mock.calls as [string, () => void][]) turned();
		});

		expect(screen.queryByTestId("sidebar-drawer")).toBeNull();
		expect(screen.getByRole("main")).not.toHaveAttribute("inert");
	});

	/** iOS fills the status bar with the strip's colour, so the page's own would leave a seam above the header. */
	it("gives the status bar the phone header's colour", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds" });
		const header = (await screen.findByRole("button", { name: "Menu" })).closest("header");

		expect(header).toHaveClass("bg-sidebar");
		expect(document.querySelector(".status-bar-edge")).toHaveClass("bg-sidebar");
	});

	/** The reader's own picture is where their account is found, in the sidebar and in the phone's header. */
	it("opens the reader's account from their picture, and no longer lists it among the footer links", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds" });

		const sidebar = screen.getByTestId("sidebar");
		const account = await within(sidebar).findByRole("link", { name: /someone/ });
		expect(account).toHaveAttribute("href", "/account");
		expect(within(sidebar).getAllByRole("link", { name: /Your account/ })).toHaveLength(1);
		expect(within(sidebar).queryByRole("link", { name: "Your data" })).toBeNull();

		const phone = screen.getByRole("banner");
		expect(within(phone).getByRole("link", { name: "Your account" })).toHaveAttribute("href", "/account");
	});

	describe("the server switcher", () => {
		const second = { ...aGuild, id: "900000000000000009", name: "Second Server" };

		beforeEach(() => {
			server.use(http.get("/api/auth/me", () => HttpResponse.json({ ...me, guilds: [...me.guilds, second] })));
		});

		it("offers the same screen in every other server the bot is in", async () => {
			const user = userEvent.setup();
			renderWithProviders(<AppShell />, {
				path: "/guilds/:guildId/levelling",
				route: `/guilds/${aGuild.id}/levelling?tab=rewards`,
			});

			await user.click(await screen.findByRole("button", { name: "Test Server, change server" }));

			const others = screen.getByRole("list", { name: "Your other servers" });
			expect(within(others).getByRole("link", { name: "Second Server" })).toHaveAttribute(
				"href",
				`/guilds/${second.id}/levelling?tab=rewards`,
			);
			expect(within(others).queryByRole("link", { name: "Somewhere Else" })).not.toBeInTheDocument();
			expect(screen.getByRole("link", { name: "All servers" })).toHaveAttribute("href", "/guilds");
		});

		it("closes on Escape and hands focus back", async () => {
			const user = userEvent.setup();
			renderWithProviders(<AppShell />, { path: "/guilds/:guildId", route: `/guilds/${aGuild.id}` });

			const switcher = await screen.findByRole("button", { name: "Test Server, change server" });
			await user.click(switcher);
			await user.tab();
			await user.keyboard("{Escape}");

			expect(switcher).toHaveAttribute("aria-expanded", "false");
			expect(switcher).toHaveFocus();
		});
	});

	/** A collapsed section that hid the current page would leave no way back to its siblings. */
	it("starts open when the current page is inside it", async () => {
		renderWithProviders(<AppShell />, {
			path: "/guilds/:guildId/treasure",
			route: `/guilds/${aGuild.id}/treasure`,
		});
		await screen.findByRole("link", { name: "Overview" });

		expect(screen.getByRole("button", { name: "Economy" })).toHaveAttribute("aria-expanded", "true");
		expect(screen.getByRole("button", { name: "Moderation" })).toHaveAttribute("aria-expanded", "false");
	});

	/** `aria-controls` has to point at a list that exists. */
	it("points each toggle at the list it opens", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds/:guildId", route: `/guilds/${aGuild.id}` });
		await screen.findByRole("link", { name: "Overview" });

		const controls = screen.getByRole("button", { name: "Moderation" }).getAttribute("aria-controls");

		expect(controls).not.toBeNull();
		expect(document.getElementById(controls ?? "")).not.toBeNull();
	});

	/** The sidebar holds screens, not a server's channels, which can run to hundreds. */
	it("offers the server's channels as one Channels entry rather than listing them", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds/:guildId", route: `/guilds/${aGuild.id}` });
		const sidebar = await screen.findByTestId("sidebar");

		expect(await within(sidebar).findByRole("link", { name: "Channels" })).toHaveAttribute(
			"href",
			`/guilds/${aGuild.id}/channels`,
		);
		expect(within(sidebar).queryByRole("link", { name: /general/ })).toBeNull();
	});

	/** Every screen stays reachable whatever a section is set to — the rail has no toggles to open. */
	it("keeps every screen in the drawer's markup", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds/:guildId", route: `/guilds/${aGuild.id}` });
		await screen.findByRole("link", { name: "Overview" });

		for (const name of ["Levelling", "Welcome", "AutoMod", "Audit log", "Sticky", "Treasure", "Music", "Settings"]) {
			expect(screen.getByRole("link", { name })).toBeInTheDocument();
		}
	});

	/** Hiding it is not access control — the API refuses too — but a manager has no use for the link. */
	it("hides the owner console from someone who is not the bot owner", async () => {
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });

		expect(screen.queryByRole("link", { name: "Owner console" })).toBeNull();
	});

	/** Without clearing the cache the next person at this browser sees the previous one's guild list. */
	it("drops every cached answer when signing out", async () => {
		const user = userEvent.setup();
		server.use(http.post("/api/auth/logout", () => new HttpResponse(null, { status: 204 })));

		const { client } = renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByText("someone");

		await user.click(screen.getByRole("button", { name: /sign out/i }));

		await waitFor(() => {
			expect(jest.mocked(hardRedirect)).toHaveBeenCalledWith("/sign-in");
		});
		expect(client.getQueryCache().getAll()).toHaveLength(0);
	});

	/** A sign-out that failed once did nothing at all, which on a shared computer reads as having signed out. */
	it("says the reader is still signed in when signing out fails", async () => {
		jest.mocked(hardRedirect).mockClear();
		const user = userEvent.setup();
		server.use(
			http.post("/api/auth/logout", () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByText("someone");

		await user.click(within(screen.getByTestId("sidebar")).getByRole("button", { name: /sign out/i }));

		expect(await screen.findByText(/you are still signed in/i)).toBeInTheDocument();
		expect(jest.mocked(hardRedirect)).not.toHaveBeenCalled();
	});

	/** `hidden` is `display: none`, which would leave every nav link named nothing; jsdom computes no styles, so the class is what is asserted. */
	it("hides the nav labels visually rather than removing them", async () => {
		server.use(http.get("/api/auth/me", () => HttpResponse.json({ ...me, isOwner: true })));
		renderWithProviders(<AppShell />, { path: "/guilds" });

		// The owner link is the last to appear, so waiting on it means the whole nav is rendered.
		const owner = await screen.findByRole("link", { name: "Owner console" });
		const label = owner.querySelector("span:not([aria-hidden])");

		expect(label).toHaveClass("max-lg:sr-only");
		expect(label).not.toHaveClass("hidden");
	});
});

describe("the mobile menu", () => {
	/** Escape closed the drawer from under the focused link, which left a keyboard reader on the page's body. */
	it("opens the drawer, and closes on Escape with focus back on the menu button", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });

		const menu = screen.getByRole("button", { name: "Menu" });
		await user.click(menu);

		expect(menu).toHaveAttribute("aria-expanded", "true");
		expect(screen.getByTestId("sidebar-drawer")).toBeInTheDocument();

		await user.keyboard("{Escape}");

		await waitFor(() => {
			expect(screen.queryByTestId("sidebar-drawer")).toBeNull();
		});
		expect(menu).toHaveFocus();
	});

	/** A drawer left open covers the page it was used to reach. */
	it("closes when a link inside it is used", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });

		await user.click(screen.getByRole("button", { name: "Menu" }));
		const drawer = screen.getByTestId("sidebar-drawer");

		await user.click(within(drawer).getByRole("link", { name: "Servers" }));

		await waitFor(() => {
			expect(screen.queryByTestId("sidebar-drawer")).toBeNull();
		});
	});

	/** A tap inside the drawer must not close it, or a section could never be opened on a phone. */
	it("stays open when a section toggle inside it is pressed", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds/:guildId", route: `/guilds/${aGuild.id}` });
		await screen.findByRole("link", { name: "Overview" });

		await user.click(screen.getByRole("button", { name: "Menu" }));
		const drawer = screen.getByTestId("sidebar-drawer");
		const moderation = within(drawer).getByRole("button", { name: "Moderation" });
		await user.click(moderation);

		expect(screen.getByTestId("sidebar-drawer")).toBeInTheDocument();
		expect(moderation).toHaveAttribute("aria-expanded", "true");
	});

	/**
	 * The drawer could not scroll, so a swipe moved the page behind it, and Tab walked out of it onto controls nobody
	 * could see under its shade.
	 */
	it("scrolls itself and holds the page behind still and out of Tab's reach while open", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });
		const main = screen.getByRole("main");
		const header = screen.getByRole("button", { name: "Menu" }).closest("header");

		await user.click(screen.getByRole("button", { name: "Menu" }));
		expect(screen.getByTestId("sidebar-drawer")).toHaveClass("overflow-y-auto");
		expect(document.body.style.overflow).toBe("hidden");
		expect(main).toHaveAttribute("inert");
		expect(header).toHaveAttribute("inert");

		await user.keyboard("{Escape}");
		await waitFor(() => {
			expect(screen.queryByTestId("sidebar-drawer")).toBeNull();
		});
		expect(document.body.style.overflow).toBe("");
		expect(main).not.toHaveAttribute("inert");
		expect(header).not.toHaveAttribute("inert");
	});

	/** Pinned to the drawer's foot, the account block left a band of nothing above it on a tall phone. */
	it("follows the sections with the account block in the drawer, and pins it only on the desktop rail", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });
		const footOf = (nav: HTMLElement) => nav.lastElementChild;

		expect(footOf(screen.getByTestId("sidebar"))).toHaveClass("mt-auto");

		await user.click(screen.getByRole("button", { name: "Menu" }));
		expect(footOf(screen.getByTestId("sidebar-drawer"))).not.toHaveClass("mt-auto");
	});

	it("puts focus back on the menu button when it is dismissed", async () => {
		const user = userEvent.setup();
		renderWithProviders(<AppShell />, { path: "/guilds" });
		await screen.findByRole("link", { name: "Servers" });

		const menu = screen.getByRole("button", { name: "Menu" });
		await user.click(menu);
		await user.click(screen.getByRole("button", { name: "Close the menu" }));

		await waitFor(() => {
			expect(menu).toHaveFocus();
		});
	});
});

describe("RequireAuth", () => {
	/** 401 is a normal answer here — it means "show the sign-in screen", not "something broke". */
	it("does not treat a signed-out visitor as an error", async () => {
		server.use(
			http.get("/api/auth/me", () =>
				HttpResponse.json({ error: { code: "unauthenticated", message: "no" } }, { status: 401 }),
			),
		);

		renderWithProviders(<RequireAuth />, { path: "/guilds" });

		await waitFor(() => {
			expect(document.body.textContent).not.toMatch(/something went wrong/i);
		});
	});
});
