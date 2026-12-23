import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isValidElement } from "react";
import { createMemoryRouter, type RouteObject, RouterProvider } from "react-router";
import { RequireAuth } from "@/app/RequireAuth";
import { homePath, i18next, LOCALES } from "@/i18n";
import de from "@/i18n/locales/de.json";
import en from "@/i18n/locales/en.json";
import fr from "@/i18n/locales/fr.json";
import { routes } from "@/routes";

/** Which pages open without signing in, read from the real route tree so a page moved behind the gate is noticed. */
function signedOutPaths(tree: readonly RouteObject[], gated = false): string[] {
	return tree.flatMap((route) => {
		const behind = gated || (isValidElement(route.element) && route.element.type === RequireAuth);
		const own = route.path !== undefined && !behind ? [route.path] : [];
		return [...own, ...signedOutPaths(route.children ?? [], behind)];
	});
}

describe("the pages outside the sign-in gate", () => {
	it("are the website's, the legal pages, appearance and status", () => {
		expect(signedOutPaths(routes).sort()).toEqual(
			[
				"*",
				"/",
				"/de",
				"/es",
				"/fr",
				"/it",
				"/ja",
				"/nl",
				"/ru",
				"/appearance",
				"/docs",
				"/docs/:slug",
				"/docs/guides/:articleId",
				"/privacy",
				"/sign-in",
				"/source-code/*",
				"/status",
				"/terms",
			].sort(),
		);
	});
});

describe("the status and appearance pages", () => {
	/** They used to open in the dashboard for somebody signed in, so the two looked like pages that needed an account. */
	it.each(["/status", "/appearance"])("open %s in the website, signed in or not", async (path) => {
		render(
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
				<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
			</QueryClientProvider>,
		);

		expect(await screen.findByRole("navigation", { name: "Website" })).toBeInTheDocument();
		expect(await screen.findByRole("link", { name: "Open your servers" })).toBeInTheDocument();
	});
});

describe("the home page in each language", () => {
	// Reduced motion holds the landing page's composer on its finished line, so nothing keeps typing under the test.
	beforeAll(() => {
		document.documentElement.setAttribute("data-motion", "reduced");
	});

	afterEach(async () => {
		cleanup();
		localStorage.removeItem("testify:locale");
		await i18next.changeLanguage("en");
	});

	afterAll(() => {
		document.documentElement.removeAttribute("data-motion");
	});

	function open(path: string): ReturnType<typeof createMemoryRouter> {
		const router = createMemoryRouter(routes, { initialEntries: [path] });
		render(
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		);
		return router;
	}

	/** A language the dashboard adds needs a home a link can open, or its versions point search engines at a 404. */
	it("has a route for every language's home", () => {
		const paths = signedOutPaths(routes);

		expect(LOCALES.map(homePath).filter((path) => !paths.includes(path))).toEqual([]);
	});

	/** Opened from a search result or a link, the address decides, whatever the reader last chose. */
	it("opens a language's address in that language", async () => {
		await i18next.changeLanguage("de");
		open("/fr");

		expect(await screen.findByRole("heading", { level: 1, name: fr.landing.title })).toBeInTheDocument();
		expect(document.documentElement.lang).toBe("fr");
	});

	/** The root names no language, so the reader's own choice still opens it, and choosing English shows English there. */
	it("moves between the versions by the language links, the English one included", async () => {
		const user = userEvent.setup();
		await i18next.changeLanguage("de");
		const router = open("/");

		expect(await screen.findByRole("heading", { level: 1, name: de.landing.title })).toBeInTheDocument();

		await user.click(screen.getByRole("link", { name: "Français" }));
		expect(await screen.findByRole("heading", { level: 1, name: fr.landing.title })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/fr");

		await user.click(screen.getByRole("link", { name: "English" }));
		expect(await screen.findByRole("heading", { level: 1, name: en.landing.title })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/");
	});
});
