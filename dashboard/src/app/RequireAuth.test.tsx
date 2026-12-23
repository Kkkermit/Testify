import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { RequireAuth } from "@/app/RequireAuth";
import { me } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

/** Being signed out and the bot being unreachable are different answers, and only one is fixed by signing in. */
it("offers a retry when who is signed in cannot be read, rather than the sign-in page", async () => {
	let up = false;
	server.use(
		http.get("/api/auth/me", () =>
			up ? HttpResponse.json(me) : HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
		),
	);
	const page = renderWithProviders(<RequireAuth />, { path: "/guilds" });

	const retry = await screen.findByRole("button", { name: /try again/i });
	expect(page.pathname()).toBe("/guilds");

	up = true;
	await userEvent.click(retry);
	await page.settled();
	expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
});

/** An old bookmark showed "No such endpoint", with a link that led back to the same page. */
it("says the dashboard is off on a copy that serves only the website", async () => {
	server.use(
		http.get("/api/auth/me", () =>
			HttpResponse.json({ error: { code: "not_found", message: "No such endpoint." } }, { status: 404 }),
		),
	);
	renderWithProviders(<RequireAuth />, { path: "/guilds" });

	expect(await screen.findByRole("heading", { name: /the dashboard is off/i })).toBeInTheDocument();
	expect(screen.getByRole("link", { name: /home page/i })).toHaveAttribute("href", "/");
});
