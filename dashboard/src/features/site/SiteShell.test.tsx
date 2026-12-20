import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SiteShell } from "@/features/site/SiteShell";
import { i18next } from "@/i18n";
import { renderWithProviders } from "@/test/renderWithProviders";

// Reduced motion holds the landing page's composer on its finished line, so nothing keeps typing under the test.
beforeEach(() => {
	document.documentElement.setAttribute("data-motion", "reduced");
});

afterEach(async () => {
	document.documentElement.removeAttribute("data-motion");
	localStorage.removeItem("testify:locale");
	await i18next.changeLanguage("en");
});

describe("the site's header", () => {
	/** A reader of the docs chooses a language too, and it is kept through sign-in. */
	it("changes the language from the site, and keeps it where the dashboard reads it", async () => {
		const user = userEvent.setup();
		renderWithProviders(<SiteShell />, { path: "/docs" });

		await user.selectOptions(await screen.findByRole("combobox", { name: "Language" }), "de");

		// Once in the header and once in the footer, both now in German.
		expect(await screen.findAllByRole("link", { name: "Doku" })).toHaveLength(2);
		expect(screen.getAllByRole("link", { name: "Quellcode" })).toHaveLength(2);
		expect(localStorage.getItem("testify:locale")).toBe("de");
	});

	/** On a home page the address names the language, so picking another goes to that language's home. */
	it("goes to the chosen language's home from a home page, and back to the root for English", async () => {
		const user = userEvent.setup();
		const shell = renderWithProviders(<SiteShell />, { path: "/:home?", route: "/" });

		await user.selectOptions(await screen.findByRole("combobox", { name: "Language" }), "ja");
		expect(shell.pathname()).toBe("/ja");

		await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "en");
		expect(shell.pathname()).toBe("/");
	});

	it("links the bot's name to the home page in the language being read", async () => {
		await i18next.changeLanguage("nl");
		renderWithProviders(<SiteShell />, { path: "/docs" });

		expect(await screen.findByRole("link", { name: /startpagina/ })).toHaveAttribute("href", "/nl");
	});

	/** Theme and language belong to the reader, so the website reaches them without an account. */
	it("links the appearance settings from the header and the footer", async () => {
		renderWithProviders(<SiteShell />);

		const links = await screen.findAllByRole("link", { name: "Appearance" });
		expect(links.map((link) => link.getAttribute("href"))).toEqual(["/appearance", "/appearance"]);
	});
});
