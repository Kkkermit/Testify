import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { GUILD_REFUSED_NOTICE, RequireGuild } from "@/app/RequireGuild";
import { GuildPickerPage } from "@/features/guilds/GuildPickerPage";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { overview } from "@/test/fixtures/server";
import { aGuild } from "@/test/fixtures/session";
import { siteInfo } from "@/test/fixtures/site";
import { server } from "@/test/setup";

const GUILD = aGuild.id;

function refusal(status: number, code: string) {
	return HttpResponse.json({ error: { code, message: "" } }, { status });
}

function Screen(): React.JSX.Element {
	const settings = useQuery({
		queryKey: keys.guild(GUILD).settings(),
		queryFn: () => api.get(`/guilds/${GUILD}/settings`),
	});
	const kick = useMutation({ mutationFn: () => api.post(`/guilds/${GUILD}/members/1/kick`, {}) });
	return (
		<div>
			<h1>Server settings</h1>
			<button type="button" onClick={() => void settings.refetch()}>
				Reload
			</button>
			<button type="button" onClick={() => kick.mutate()}>
				Kick
			</button>
		</div>
	);
}

function Landing(): React.JSX.Element {
	const state = useLocation().state as { notice?: string } | null;
	return <p>Landed with {state?.notice ?? "no notice"}</p>;
}

function visit(screen = "settings"): { router: ReturnType<typeof createMemoryRouter> } {
	const router = createMemoryRouter(
		[
			{ element: <RequireGuild />, children: [{ path: `/guilds/:guildId/${screen}`, element: <Screen /> }] },
			{ path: "/guilds", element: <Landing /> },
		],
		{ initialEntries: [`/guilds/${GUILD}/${screen}`] },
	);
	render(
		<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { router };
}

function overviewAnswers(response: () => Response): void {
	server.use(http.get(`/api/guilds/${GUILD}/overview`, response));
}

describe("reaching a server's screens", () => {
	/** A guild list rewritten in the browser offered a server the reader cannot manage; the page drew its screens. */
	it.each([
		["without Manage Server", 403, "missing_manage_guild"],
		["as somebody not in the server", 403, "not_a_member"],
	])("sends somebody %s home with a notice, without drawing the screen", async (_, status, code) => {
		overviewAnswers(() => refusal(status, code));
		const { router } = visit();

		expect(await screen.findByText(`Landed with ${GUILD_REFUSED_NOTICE}`)).toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/guilds");
		expect(screen.queryByRole("heading", { name: "Server settings" })).toBeNull();
	});

	it("draws the screen once the server confirms", async () => {
		visit();

		expect(await screen.findByRole("heading", { name: "Server settings" })).toBeInTheDocument();
	});

	/** The gate says so itself: a screen below it asks again as it mounts, which hid it, unmounted it and asked for ever. */
	it.each([
		["the bot has left", 404, "guild_not_found", /is not in that server/i],
		["the bot is restarting", 503, "unavailable", /something went wrong/i],
	])("says what is wrong, once, when %s", async (_, status, code, title) => {
		let asked = 0;
		overviewAnswers(() => {
			asked += 1;
			return refusal(status, code);
		});
		const { router } = visit();

		expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
		expect(document.title).toMatch(title);
		expect(router.state.location.pathname).toBe(`/guilds/${GUILD}/settings`);
		expect(asked).toBe(1);
	});

	/** Somebody given part of a server who follows a link to another part is told so, and it is never asked for. */
	it("tells somebody given other screens that this one is not theirs, and asks the API nothing for it", async () => {
		const asked: string[] = [];
		overviewAnswers(() => HttpResponse.json({ ...overview, yourAreas: ["bans", "cases"] }));
		server.use(
			http.get(`/api/guilds/${GUILD}/settings`, () => {
				asked.push("settings");
				return HttpResponse.json({});
			}),
		);
		visit();

		expect(await screen.findByText(/your access to this server doesn’t include this screen/i)).toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Server settings" })).toBeNull();
		expect(asked).toEqual([]);
	});

	/** Dashboard access is in nobody's navigation but an admin's, and `/guilds` starts its address, so it was titled Servers. */
	it("does not title a screen left out of the navigation as the server list", async () => {
		overviewAnswers(() => HttpResponse.json({ ...overview, yourAreas: ["bans", "cases"] }));
		visit("access");

		expect(await screen.findByRole("heading", { level: 1, name: "Not part of your access" })).toBeInTheDocument();
	});

	/** An address typed or bookmarked still reaches a screen whose feature the host has since switched off. */
	it("says a switched-off feature's screen is off, and asks the API nothing for it", async () => {
		const asked: string[] = [];
		server.use(
			http.get("/api/site", () => HttpResponse.json({ ...siteInfo, featuresOff: ["music"] })),
			http.get(`/api/guilds/${GUILD}/settings`, () => {
				asked.push("settings");
				return HttpResponse.json({});
			}),
		);
		visit("music");

		expect(await screen.findByText(/switched this part of the bot off/i)).toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1, name: "Music" })).toBeInTheDocument();
		expect(asked).toEqual([]);
	});

	/** Lacking Kick Members is about one action, not about the server, so the re-ask finds access and the manager stays. */
	it("keeps a manager in place when only one action is refused", async () => {
		const user = userEvent.setup();
		let asked = 0;
		overviewAnswers(() => {
			asked += 1;
			return HttpResponse.json(overview);
		});
		server.use(http.post(`/api/guilds/${GUILD}/members/1/kick`, () => refusal(403, "missing_permission")));
		const { router } = visit();
		await screen.findByRole("heading", { name: "Server settings" });

		await user.click(screen.getByRole("button", { name: "Kick" }));
		await waitFor(() => {
			expect(asked).toBe(2);
		});

		expect(await screen.findByRole("heading", { name: "Server settings" })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe(`/guilds/${GUILD}/settings`);
	});

	/** A refused write has to re-ask as a refused read does, or losing Manage Server mid-session leaves the screen up. */
	it("ejects mid-session once a write is refused and the server no longer lets the reader manage it", async () => {
		const user = userEvent.setup();
		const { router } = visit();
		await screen.findByRole("heading", { name: "Server settings" });

		overviewAnswers(() => refusal(403, "missing_manage_guild"));
		server.use(http.post(`/api/guilds/${GUILD}/members/1/kick`, () => refusal(403, "missing_manage_guild")));
		await user.click(screen.getByRole("button", { name: "Kick" }));

		await waitFor(() => {
			expect(router.state.location.pathname).toBe("/guilds");
		});
	});
});

describe("the server list after being sent back from a server", () => {
	it("says why", async () => {
		const router = createMemoryRouter([{ path: "/guilds", element: <GuildPickerPage /> }], {
			initialEntries: [{ pathname: "/guilds", state: { notice: GUILD_REFUSED_NOTICE } }],
		});
		render(
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		);

		expect(
			await screen.findByText(/you need the manage server permission there, or access from its admins/i),
		).toBeInTheDocument();
	});
});
