import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { AnnouncementsPage } from "@/features/announcements/AnnouncementsPage";
import { AuditLogPage } from "@/features/audit-log/AuditLogPage";
import { GiveawaysPage } from "@/features/giveaways/GiveawaysPage";
import { LevellingPage } from "@/features/levelling/LevellingPage";
import { LotteryPage } from "@/features/lottery/LotteryPage";
import { MembersPage } from "@/features/members/MembersPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { StickyPage } from "@/features/sticky/StickyPage";
import { TicketsPage } from "@/features/tickets/TicketsPage";
import { TreasurePage } from "@/features/treasure/TreasurePage";
import { WelcomePage } from "@/features/welcome/WelcomePage";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

/** Every guild screen reports a failed read with a retry, and keeps a single `<h1>`. */

const GUILD = "900000000000000001";

const SCREENS: { name: string; path: string; endpoint: string; element: React.JSX.Element }[] = [
	{ name: "audit log", path: "audit-log", endpoint: "audit-log", element: <AuditLogPage /> },
	{ name: "treasure", path: "treasure", endpoint: "treasure", element: <TreasurePage /> },
	{ name: "tickets", path: "tickets", endpoint: "tickets", element: <TicketsPage /> },
	{ name: "lottery", path: "lottery", endpoint: "lottery", element: <LotteryPage /> },
	{ name: "giveaways", path: "giveaways", endpoint: "giveaways", element: <GiveawaysPage /> },
	{ name: "welcome, for its channels", path: "welcome", endpoint: "channels", element: <WelcomePage /> },
	{
		name: "announcements, for its channels",
		path: "announcements",
		endpoint: "channels",
		element: <AnnouncementsPage />,
	},
	{ name: "levelling, for its roles", path: "levelling", endpoint: "roles", element: <LevellingPage /> },
	{ name: "settings, for its roles", path: "settings", endpoint: "roles", element: <SettingsPage /> },
	{ name: "members", path: "members", endpoint: "members", element: <MembersPage /> },
];

describe("a guild screen whose read fails", () => {
	it.each(SCREENS)(
		"offers a retry on $name rather than a skeleton, under the one h1",
		async ({ path, endpoint, element }) => {
			server.use(
				http.get(`/api/guilds/:guildId/${endpoint}`, () =>
					HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
				),
			);

			renderWithProviders(element, { path: `/guilds/:guildId/${path}`, route: `/guilds/${GUILD}/${path}` });

			expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
			expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		},
	);
});

/** Drawn without the list, every channel a setting names read as deleted. */
it("waits for the channel list rather than calling a channel deleted", async () => {
	server.use(http.get("/api/guilds/:guildId/channels", () => delay("infinite")));

	const page = renderWithProviders(<WelcomePage />, {
		path: "/guilds/:guildId/welcome",
		route: `/guilds/${GUILD}/welcome`,
	});

	await waitFor(() => expect(page.client.isFetching()).toBe(1));
	expect(document.querySelector(".skeleton-sheen")).toBeInTheDocument();
	expect(screen.queryByText(/deleted channel/i)).toBeNull();
});

it("keeps a half-typed form when the screen cannot be read again", async () => {
	const user = userEvent.setup();
	const page = renderWithProviders(<StickyPage />, {
		path: "/guilds/:guildId/sticky",
		route: `/guilds/${GUILD}/sticky`,
	});
	const message = (await screen.findAllByRole("textbox", { name: "Message" })).at(-1)!;
	await user.type(message, "Read the rules first");

	server.use(http.get("/api/guilds/:guildId/sticky", () => HttpResponse.error()));
	await act(() => page.client.refetchQueries());

	expect(message).toHaveValue("Read the rules first");
	expect(message).toBeInTheDocument();
});
