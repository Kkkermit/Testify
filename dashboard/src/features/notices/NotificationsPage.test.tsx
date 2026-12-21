import { type FeedNotice, type NoticeFeed } from "@testify/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { NoticeBanner } from "@/features/notices/components/NoticeBanner";
import { NotificationsPage } from "@/features/notices/NotificationsPage";
import { expectNoViolations } from "@/test/axe";
import { musicNotice } from "@/test/fixtures/bot";
import { me } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const OLDER: FeedNotice = {
	...musicNotice,
	id: "b".repeat(24),
	title: "Casino maintenance",
	body: "Blackjack is back.",
	tone: "fixed",
	publishedAt: "2026-10-01T10:00:00.000Z",
	updatedAt: "2026-10-03T10:00:00.000Z",
};

function feedOf(feed: NoticeFeed, seen: { count: number } = { count: 0 }): void {
	server.use(
		http.get("/api/notices", () => HttpResponse.json(feed)),
		http.post("/api/notices/seen", () => {
			seen.count += 1;
			return HttpResponse.json({ ...feed, unread: 0 });
		}),
	);
}

describe("the notifications page", () => {
	/** Reading the page is reading them, and the badges stay put while they are read rather than vanishing. */
	it("marks what is new, then marks it read once, keeping the badge", async () => {
		const seen = { count: 0 };
		feedOf({ notices: [musicNotice, OLDER], unread: 1 }, seen);

		const { container } = renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		const newest = (await screen.findByRole("heading", { name: "Music is down" })).closest("li");
		const older = screen.getByRole("heading", { name: "Casino maintenance" }).closest("li");
		await waitFor(() => {
			expect(seen.count).toBe(1);
		});

		expect(within(newest as HTMLElement).getByText("New")).toBeInTheDocument();
		expect(within(older as HTMLElement).queryByText("New")).toBeNull();
		expect(within(older as HTMLElement).getByText(/edited/)).toBeInTheDocument();
		await expectNoViolations(container);
	});

	/** Only a pointer: the owner console behind it refuses everybody else on its own. */
	it("points only the bot's owners at the place to manage them", async () => {
		server.use(http.get("/api/auth/me", () => HttpResponse.json({ ...me, isOwner: true })));
		const { unmount } = renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		expect(await screen.findByRole("link", { name: "Manage notifications" })).toHaveAttribute(
			"href",
			"/owner?tab=notifications",
		);
		unmount();

		server.use(http.get("/api/auth/me", () => HttpResponse.json(me)));
		const { client } = renderWithProviders(<NotificationsPage />, { path: "/notifications" });
		await waitFor(() => {
			expect(client.getQueryData(["me"])).toBeDefined();
		});
		expect(screen.queryByRole("link", { name: "Manage notifications" })).toBeNull();
	});

	it("says when one comes down", async () => {
		feedOf({ notices: [{ ...musicNotice, endsAt: "2026-11-02T09:00:00.000Z" }], unread: 0 });

		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		expect(await screen.findByText(/Up until/)).toBeInTheDocument();
	});

	it("asks nothing of the server when nothing is new", async () => {
		const seen = { count: 0 };
		feedOf({ notices: [OLDER], unread: 0 }, seen);

		const { client } = renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		expect(await screen.findByRole("heading", { name: "Casino maintenance" })).toBeInTheDocument();
		expect(client.isMutating()).toBe(0);
		expect(seen.count).toBe(0);
	});

	it("says so when there is nothing to read", async () => {
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		expect(await screen.findByText("Nothing to tell you right now")).toBeInTheDocument();
	});

	/** An unread list that failed must not read as an empty one. */
	it("says the list could not be read, and offers a retry", async () => {
		server.use(http.get("/api/notices", () => HttpResponse.json({}, { status: 500 })));

		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
		expect(screen.queryByText("Nothing to tell you right now")).toBeNull();
	});
});

describe("the thumbs up on a notification", () => {
	function acks(answer: () => Promise<Response> | Response): { noticeIds: string[] } {
		const sent = { noticeIds: [] as string[] };
		server.use(
			http.post("/api/notices/:noticeId/ack", ({ params }) => {
				sent.noticeIds.push(String(params.noticeId));
				return answer();
			}),
		);
		return sent;
	}

	async function thumbsUp(name: RegExp): Promise<HTMLElement> {
		const card = (await screen.findByRole("heading", { name: "Music is down" })).closest("li") as HTMLElement;
		return within(card).getByRole("button", { name });
	}

	/** The count is the button's whole visible text, so its name has to say what pressing it does and include the count. */
	it("sits on each notification with its count, named for what pressing it does", async () => {
		feedOf({ notices: [musicNotice, OLDER], unread: 0 });

		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		const button = await thumbsUp(/^Give this a thumbs up \(3 so far\)$/);
		expect(button).toHaveTextContent("3");
		expect(button).not.toHaveAttribute("aria-disabled");
		expect(screen.getAllByRole("button", { name: /thumbs up/ })).toHaveLength(2);
	});

	/** Given at once rather than after the round trip, and only once however often it is pressed. */
	it("shows the thumbs up as given straight away, and sends it once", async () => {
		const user = userEvent.setup();
		feedOf({ notices: [musicNotice], unread: 0 });
		let answer: (() => void) | undefined;
		const sent = acks(
			() =>
				new Promise<Response>((resolve) => {
					answer = () => {
						resolve(HttpResponse.json({ notices: [{ ...musicNotice, ackCount: 4, acknowledged: true }], unread: 0 }));
					};
				}),
		);
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		await user.click(await thumbsUp(/^Give this a thumbs up/));

		const given = await thumbsUp(/^You gave this a thumbs up \(4 so far\)$/);
		expect(given).toHaveAttribute("aria-disabled", "true");
		await user.click(given);
		await waitFor(() => {
			expect(sent.noticeIds).toEqual([musicNotice.id]);
		});
		answer?.();
		expect(await thumbsUp(/^You gave this a thumbs up \(4 so far\)$/)).toBeInTheDocument();
		expect(sent.noticeIds).toEqual([musicNotice.id]);
	});

	/** Given in Discord or in another tab, it already shows as given here, and pressing it asks nothing. */
	it("shows one the reader already gave as given, and sends nothing when it is pressed", async () => {
		const user = userEvent.setup();
		feedOf({ notices: [{ ...musicNotice, acknowledged: true }], unread: 0 });
		const sent = acks(() => HttpResponse.json({}));
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		await user.click(await thumbsUp(/^You gave this a thumbs up \(3 so far\)$/));

		expect(sent.noticeIds).toEqual([]);
	});

	/** A notification taken down while the page was open refuses the press, and says so beside the button it came from. */
	it("takes back a thumbs up the server refuses, and says why beside it", async () => {
		const user = userEvent.setup();
		feedOf({ notices: [musicNotice, OLDER], unread: 0 });
		acks(() =>
			HttpResponse.json(
				{ error: { code: "notice_not_found", message: "That notification is not up any more." } },
				{ status: 404 },
			),
		);
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		await user.click(await thumbsUp(/^Give this a thumbs up/));

		const card = screen.getByRole("heading", { name: "Music is down" }).closest("li") as HTMLElement;
		expect(await within(card).findByText("That notification is not up any more.")).toBeInTheDocument();
		expect(await thumbsUp(/^Give this a thumbs up \(3 so far\)$/)).toBeInTheDocument();
		const older = screen.getByRole("heading", { name: "Casino maintenance" }).closest("li") as HTMLElement;
		expect(within(older).queryByText("That notification is not up any more.")).toBeNull();
	});
});

describe("the notifications banner", () => {
	it("counts what is new and links to it", async () => {
		feedOf({ notices: [musicNotice], unread: 1 });

		renderWithProviders(<NoticeBanner />, { path: "/guilds" });

		const banner = await screen.findByRole("complementary", { name: "New notifications" });
		expect(banner).toHaveTextContent("You have 1 new notification");
		expect(within(banner).getByRole("link", { name: "Read them" })).toHaveAttribute("href", "/notifications");
	});

	it("stays away when nothing is new, and on the page that reads them", async () => {
		const shown: string[] = [];
		for (const [path, unread] of [
			["/guilds", 0],
			["/notifications", 1],
		] as const) {
			feedOf({ notices: [musicNotice], unread });
			const { client, unmount } = renderWithProviders(<NoticeBanner />, { path });
			await waitFor(() => {
				expect(client.getQueryData(["notices"])).toBeDefined();
			});
			if (screen.queryByRole("complementary") !== null) shown.push(`${path} with ${String(unread)} unread`);
			unmount();
		}

		expect(shown).toEqual([]);
	});
});
