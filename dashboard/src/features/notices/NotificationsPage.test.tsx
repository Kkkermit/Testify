import { type FeedNotice, type NoticeFeed } from "@testify/shared";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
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

	function held<T>(value: () => T): { answer: Promise<T>; release: () => void } {
		let release = (): void => undefined;
		const answer = new Promise<T>((resolve) => {
			release = () => {
				resolve(value());
			};
		});
		return { answer, release };
	}

	const card = (title: string): HTMLElement =>
		screen.getByRole("heading", { name: title }).closest("li") as HTMLElement;

	async function thumbsUp(name: RegExp, title = "Music is down"): Promise<HTMLElement> {
		await screen.findByRole("heading", { name: title });
		return within(card(title)).getByRole("button", { name });
	}

	const given = { notices: [{ ...musicNotice, ackCount: 4, acknowledged: true }], unread: 0 };

	/** The count is the button's whole visible text, so its name has to say what pressing it does and include the count. */
	it("sits on each notification with its count, named for what pressing it does", async () => {
		feedOf({ notices: [musicNotice, OLDER], unread: 0 });

		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		const button = await thumbsUp(/^Give this a thumbs up \(3 so far\)$/);
		expect(button).toHaveTextContent("3");
		expect(button).not.toHaveAttribute("aria-disabled");
		expect(screen.getAllByRole("button", { name: /thumbs up/ })).toHaveLength(2);
	});

	/** Two clicks before the first one draws once sent two requests. */
	it("shows the thumbs up as given straight away, and sends it once however fast it is pressed", async () => {
		feedOf({ notices: [musicNotice], unread: 0 });
		const reply = held(() => HttpResponse.json(given));
		const sent = acks(() => reply.answer);
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		const button = await thumbsUp(/^Give this a thumbs up/);
		fireEvent.click(button);
		fireEvent.click(button);

		const pressed = await thumbsUp(/^You gave this a thumbs up \(4 so far\)$/);
		expect(pressed).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(pressed);
		reply.release();
		expect(await thumbsUp(/^You gave this a thumbs up \(4 so far\)$/)).toBeInTheDocument();
		await waitFor(() => {
			expect(sent.noticeIds).toEqual([musicNotice.id]);
		});
	});

	/** Marking them read answered with the feed from before the press, and took the thumbs up back off the page. */
	it("keeps a thumbs up given while the page was marking them read", async () => {
		const seen = held(() => HttpResponse.json({ notices: [musicNotice], unread: 0 }));
		server.use(
			http.get("/api/notices", () => HttpResponse.json({ notices: [musicNotice], unread: 1 })),
			http.post("/api/notices/seen", () => seen.answer),
		);
		acks(() => HttpResponse.json({ ...given, unread: 1 }));
		const { client } = renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		fireEvent.click(await thumbsUp(/^Give this a thumbs up/));
		await waitFor(() => {
			expect(client.isMutating()).toBe(1);
		});
		seen.release();

		await waitFor(() => {
			expect(client.getQueryData<NoticeFeed>(["notices"])?.unread).toBe(0);
		});
		expect(await thumbsUp(/^You gave this a thumbs up \(4 so far\)$/)).toBeInTheDocument();
	});

	it("takes back a thumbs up the server refuses, and says why beside it", async () => {
		const user = userEvent.setup();
		feedOf({ notices: [musicNotice, OLDER], unread: 0 });
		acks(() =>
			HttpResponse.json({ error: { code: "internal", message: "Something went wrong on our side." } }, { status: 500 }),
		);
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		await user.click(await thumbsUp(/^Give this a thumbs up/));

		expect(await within(card("Music is down")).findByText("Something went wrong on our side.")).toBeInTheDocument();
		expect(await thumbsUp(/^Give this a thumbs up \(3 so far\)$/)).toBeInTheDocument();
		expect(within(card("Casino maintenance")).queryByText("Something went wrong on our side.")).toBeNull();
	});

	/** One taken down while the page was open leaves it on the next read, and focus must not go with its card. */
	it("moves focus to the next notification when a refused press takes its card away", async () => {
		const user = userEvent.setup();
		let removed = false;
		server.use(
			http.get("/api/notices", () =>
				HttpResponse.json({ notices: removed ? [OLDER] : [musicNotice, OLDER], unread: 0 }),
			),
		);
		acks(() => {
			removed = true;
			return HttpResponse.json(
				{ error: { code: "notice_not_found", message: "That notification is not up any more." } },
				{ status: 404 },
			);
		});
		renderWithProviders(<NotificationsPage />, { path: "/notifications" });

		await user.click(await thumbsUp(/^Give this a thumbs up/));

		await waitFor(() => {
			expect(screen.queryByRole("heading", { name: "Music is down" })).toBeNull();
		});
		expect(within(card("Casino maintenance")).getByRole("button", { name: /thumbs up/ })).toHaveFocus();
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
