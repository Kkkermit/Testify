import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { AnnouncementsPage } from "@/features/announcements/AnnouncementsPage";
import { BanAppealsPage } from "@/features/appeals/BanAppealsPage";
import { AuditLogPage } from "@/features/audit-log/AuditLogPage";
import { BansPage } from "@/features/bans/BansPage";
import { ChannelPage } from "@/features/channels/ChannelPage";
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

const HALF_TYPED: {
	name: string;
	path: string;
	at: string;
	element: React.JSX.Element;
	open: () => Promise<HTMLElement>;
}[] = [
	{
		name: "a sticky message",
		path: "sticky",
		at: "sticky",
		element: <StickyPage />,
		open: async () => (await screen.findAllByRole("textbox", { name: "Message" })).at(-1)!,
	},
	{
		name: "a post edited on its channel’s page",
		path: "channels/:channelId",
		at: "channels/400000000000000001",
		element: <ChannelPage />,
		open: async () => {
			const welcome = await screen.findByRole("region", { name: "Welcome messages" });
			await userEvent.click(await within(welcome).findByRole("button", { name: "Change the message" }));
			return within(welcome).getByRole("textbox");
		},
	},
	{
		name: "the reason for an unban",
		path: "bans",
		at: "bans",
		element: <BansPage />,
		open: async () => {
			await userEvent.click(await screen.findByRole("button", { name: "Unban spammer" }));
			return screen.getByRole("textbox", { name: /reason/i });
		},
	},
	{
		name: "the reason for refusing an appeal",
		path: "appeals",
		at: "appeals",
		element: <BanAppealsPage />,
		open: async () => (await screen.findAllByRole("textbox", { name: /reason/i }))[0]!,
	},
	{
		name: "the reason for a kick",
		path: "members",
		at: "members",
		element: <MembersPage />,
		open: async () => {
			await userEvent.click(await screen.findByRole("button", { name: "Actions for Kate" }));
			await userEvent.click(screen.getByRole("button", { name: "Kick" }));
			return screen.getByLabelText("Reason");
		},
	},
];

it.each(HALF_TYPED)(
	"keeps $name half typed when the screen cannot be read again",
	async ({ path, at, element, open }) => {
		const page = renderWithProviders(element, { path: `/guilds/:guildId/${path}`, route: `/guilds/${GUILD}/${at}` });
		const box = await open();
		await userEvent.clear(box);
		await userEvent.type(box, "Read the rules first");

		server.use(http.get("/api/guilds/:guildId/*", () => HttpResponse.error()));
		await act(async () => {
			await page.client.refetchQueries();
			// The page hears of a failed read a tick after the read itself settles.
			await new Promise((resolve) => setTimeout(resolve, 0));
		});

		expect(box).toHaveValue("Read the rules first");
		expect(box).toBeInTheDocument();
	},
);
