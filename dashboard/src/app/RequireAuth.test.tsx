import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { RequireAuth } from "@/app/RequireAuth";
import { keys } from "@/lib/queries";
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

it("sends somebody signed out mid-visit to sign in again, saying why and coming back to the same screen", async () => {
	const page = renderWithProviders(<RequireAuth />, { path: "/guilds/1/welcome", route: "/guilds/1/welcome?tab=a" });
	await page.settled();
	expect(page.pathname()).toBe("/guilds/1/welcome");

	server.use(http.get("/api/auth/me", () => new HttpResponse(null, { status: 401 })));
	await act(() => page.client.invalidateQueries({ queryKey: keys.me() }));

	await waitFor(() => {
		expect(page.pathname()).toBe("/sign-in");
	});
	expect(page.search()).toBe("?returnTo=%2Fguilds%2F1%2Fwelcome%3Ftab%3Da&error=ended");
});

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

it("keeps an open screen when a proxy answers 404 while the bot restarts", async () => {
	const page = renderWithProviders(<RequireAuth />, { path: "/guilds" });
	await page.settled();

	server.use(http.get("/api/auth/me", () => new HttpResponse("404 page not found", { status: 404 })));
	await act(() => page.client.invalidateQueries({ queryKey: keys.me() }));

	await page.settled();

	expect(page.client.getQueryState(keys.me())?.status).toBe("error");
	expect(screen.queryByRole("heading", { name: /the dashboard is off/i })).toBeNull();
});
