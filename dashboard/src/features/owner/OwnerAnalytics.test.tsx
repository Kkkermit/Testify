import { type LogFeed } from "@testify/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { barWidth } from "@/components/primitives/UsageBars";
import { commandBar, levelFrom, shortDay, windowFrom } from "@/features/owner/owner.utils";
import { OwnerPage } from "@/features/owner/OwnerPage";
import { i18next } from "@/i18n";
import { expectNoViolations } from "@/test/axe";
import { groupsIn, logFeed, logRuns, PAST_RUN, shardlensStatus, usageReport } from "@/test/fixtures/owner";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function renderTab(tab: string) {
	return renderWithProviders(<OwnerPage />, { path: "/owner", route: `/owner?tab=${tab}` });
}

describe("windowFrom", () => {
	/** The API aggregates three windows and 400s on anything else, so a URL cannot ask for a fourth. */
	it("falls back to 30 days for anything the API does not serve", () => {
		for (const raw of [null, "", "1", "365", "abc", "-7"]) expect(windowFrom(raw)).toBe(30);
	});
});

describe("levelFrom", () => {
	it("shows every level by default, and never one the API refuses", () => {
		expect(levelFrom(null)).toBe("trace");
		expect(levelFrom("nonsense")).toBe("trace");
		expect(levelFrom("debug")).toBe("debug");
		expect(levelFrom("error")).toBe("error");
	});
});

describe("barWidth", () => {
	/** A row with one use is still a row; a 0%-wide bar looks like a rendering failure. */
	it("scales against the busiest row, keeps a tiny value visible and draws nothing for a zero", () => {
		expect(barWidth(50, 100)).toBe(50);
		expect(barWidth(100, 100)).toBe(100);
		expect(barWidth(1, 10_000)).toBe(2);
		expect(barWidth(0, 100)).toBe(0);
		expect(barWidth(5, 0)).toBe(0);
	});
});

describe("commandBar", () => {
	/** A right-click action is named as Discord's menu shows it, with no slash nobody could type. */
	it("puts a slash before a command and none before a right-click action", () => {
		const t = i18next.t.bind(i18next);
		const row = { category: "moderation", count: 1, failures: 0 } as const;
		expect([
			commandBar({ ...row, command: "warn", menu: false }, t).label,
			commandBar({ ...row, command: "Time out", menu: true }, t).label,
		]).toEqual(["/warn", "Time out"]);
	});
});

describe("shortDay", () => {
	it("shortens a day key, in UTC so it cannot slip a day", () => {
		// The format follows the reader's locale, so the assertion is on the parts rather than their order.
		expect(shortDay("2026-08-01")).toMatch(/Aug/);
		expect(shortDay("2026-08-01")).toMatch(/\b1\b/);
	});
});

describe("the usage tab", () => {
	/** A right-click action has no slash and no page of its own, so a link to one opened a refusal. */
	it("names a right-click action as Discord does, and links only commands", async () => {
		renderTab("usage");

		expect(await screen.findByText("Time out")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /time out/i })).not.toBeInTheDocument();
		expect(screen.queryByText("/Time out")).not.toBeInTheDocument();
		expect(screen.getAllByRole("link", { name: "/rank" })[0]).toHaveAttribute(
			"href",
			expect.stringContaining("command=rank"),
		);
	});

	/** Ranked by the slow tail, with the typical time beside it, so one hung run reads differently from a slow command. */
	it("names the slowest commands with their slow and typical times", async () => {
		renderTab("usage");

		expect(await screen.findByRole("heading", { name: "Slowest commands" })).toBeInTheDocument();
		expect(screen.getByText("4.2s")).toBeInTheDocument();
		expect(screen.getByText("40 runs · typically 850 ms")).toBeInTheDocument();
		expect(screen.getByText("1,300 runs · typically 90 ms")).toBeInTheDocument();
		expect(screen.getByText(/how long Discord waited for the bot’s first reply/i)).toBeInTheDocument();
	});

	/** The figures include the bot's own counts from before Shardlens, so the page says how many. */
	it("says how many runs were counted before Shardlens, and nothing when none were", async () => {
		server.use(http.get("/api/analytics/usage", () => HttpResponse.json({ ...usageReport, countedBefore: 1_500 })));
		const { unmount } = renderTab("usage");

		expect(await screen.findByText(/Includes 1,500 runs the bot counted itself before Shardlens/)).toBeInTheDocument();
		unmount();

		server.resetHandlers();
		renderTab("usage");
		// A command nobody has run is a zero on the least-used list, not an absence.
		expect(await screen.findByText("/flush")).toBeInTheDocument();
		expect(screen.queryByText(/before Shardlens/)).not.toBeInTheDocument();
	});

	/** The bars are decoration; the numbers behind them have to be readable without them. */
	it("puts the daily figures in a table for a screen reader", async () => {
		renderTab("usage");

		expect(await screen.findByRole("table", { name: /commands run per day/i })).toBeInTheDocument();
	});
});

/** The feed a few seconds on, with one more line at its top. */
const withNewer = (message: string): LogFeed => ({
	...logFeed,
	lines: [{ seq: 1_000, at: "2026-08-01T12:01:00.000Z", level: "info", message, context: {} }, ...logFeed.lines],
});

describe("the logs tab", () => {
	/** Every level is offered, so a debug line can be found. */
	it("offers every level the bot can write", async () => {
		renderTab("logs");
		await screen.findByText("Logged in");

		for (const label of ["All", "Debug", "Info", "Warnings", "Errors", "Fatal"]) {
			expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
		}
	});

	/** An empty list at "All" otherwise reads as an idle bot rather than a level that never writes those lines. */
	it("says when the bot's own level is suppressing everything below it", async () => {
		renderTab("logs");

		expect(await screen.findByText(/LOG_LEVEL=info/)).toBeInTheDocument();
	});

	/** A run can last for days, so a line from the run going now carries its date as well as its time. */
	it("stamps every line with its date, day first, and its time", async () => {
		renderTab("logs");
		const line = (await screen.findByText("Logged in")).closest("li");

		const at = new Date("2026-08-01T11:59:00.000Z");
		const day = [at.getDate(), at.getMonth() + 1].map((part) => String(part).padStart(2, "0")).join("/");
		expect(line).toHaveTextContent(new RegExp(`^${day}/2026 \\d{2}:\\d{2}:\\d{2}`));
	});

	it("says plainly that secrets were stripped before storage", async () => {
		renderTab("logs");

		expect(await screen.findByText(/token, a password or a connection string was removed/i)).toBeInTheDocument();
	});

	/** Six starts are kept, and a run with no shutdown recorded is the one that crashed, so it reads as one. */
	it("lists the runs kept, the one going now first, and marks one that never shut down", async () => {
		renderTab("logs");

		const runs = await screen.findByRole("group", { name: "Runs" });
		const radios = within(runs).getAllByRole("radio");

		expect(radios).toHaveLength(2);
		expect(within(runs).getByRole("radio", { name: /Running now/ })).toBeChecked();
		expect(within(runs).getByText(/No shutdown recorded, last line/)).toHaveClass("text-destructive-text");
		expect(within(runs).getByText("3 warnings")).toBeInTheDocument();
		expect(screen.getByText(/last 6 starts are kept/)).toBeInTheDocument();
	});

	/** A past run is read from the database: it cannot change, so nothing pauses it, and its error opens to its whole stack. */
	it("opens a past run, its error's whole stack and what caused it", async () => {
		const user = userEvent.setup();
		const { search } = renderTab("logs");

		await user.click(await screen.findByRole("radio", { name: /30 Jul 2026/ }));
		const line = await screen.findByText("A command failed.");
		await user.click(line);

		expect(search()).toContain(`run=${PAST_RUN}`);
		expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
		expect(screen.getByText(/at handleErrors \(rest\.js:762:13\)/)).toBeVisible();
		expect(screen.getByText("Caused by")).toBeVisible();
		expect(screen.getByText(/at clear\.js:61:5/)).toBeVisible();
		expect(screen.getByText(/"code": 50035/)).toBeVisible();
		expect(line.closest("li")).toHaveTextContent("command clear");
	});

	/** A reference from an old failure is in one of six runs, and the list says which before anybody opens one. */
	it("says how many lines a search finds in each run", async () => {
		server.use(
			http.get("/api/analytics/logs/runs", ({ request }) => {
				const searched = new URL(request.url).searchParams.get("q") !== null;
				return HttpResponse.json({
					...logRuns,
					runs: logRuns.runs.map((run) => ({ ...run, matched: searched ? (run.current ? 0 : 4) : null })),
				});
			}),
		);
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=logs&q=DXQV6Z" });

		expect(await screen.findByText("4 matches")).toBeInTheDocument();
		expect(screen.getByText("0 matches")).toBeInTheDocument();
	});

	/** An address naming a run that a seventh start has since deleted shows the run going now, not a 404. */
	it("falls back to the run going now for a run it no longer keeps", async () => {
		renderWithProviders(<OwnerPage />, {
			path: "/owner",
			route: "/owner?tab=logs&run=00000000-0000-4000-8000-000000000009",
		});

		expect(await screen.findByText("Logged in")).toBeInTheDocument();
		expect(screen.getByRole("radio", { name: /Running now/ })).toBeChecked();
	});

	/** Deleting waits out the undo window, so a mistaken click costs nothing. */
	it("deletes a past run only once the undo window has passed", async () => {
		const deleted: string[] = [];
		server.use(
			http.delete("/api/control/logs/:runId", ({ params }) => {
				deleted.push(String(params.runId));
				return new HttpResponse(null, { status: 204 });
			}),
		);
		const user = userEvent.setup();
		const { search } = renderTab("logs");

		await user.click(await screen.findByRole("radio", { name: /30 Jul 2026/ }));
		await user.click(await screen.findByRole("button", { name: "Delete this run’s logs" }));

		expect(screen.queryByRole("radio", { name: /30 Jul 2026/ })).toBeNull();
		expect(search()).not.toContain("run=");
		expect(screen.getByText(/Deleted the logs of the run started/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Undo" }));
		expect(await screen.findByRole("radio", { name: /30 Jul 2026/ })).toBeInTheDocument();
		expect(deleted).toEqual([]);
	});

	/** The run going now cannot be deleted from the list, only emptied, and its lines go at once. */
	it("clears the run going now rather than deleting it", async () => {
		const user = userEvent.setup();
		renderTab("logs");

		await screen.findByText("Logged in");
		await user.click(screen.getByRole("button", { name: "Clear this run’s logs" }));

		expect(screen.queryByText("Logged in")).toBeNull();
		expect(screen.getByRole("radio", { name: /Running now/ })).toBeInTheDocument();
		expect(screen.getByText(/Deleted the logs of the run going now/)).toBeInTheDocument();
		// Left waiting, the delete is sent as the page closes and lands in the next test.
		await user.click(screen.getByRole("button", { name: "Undo" }));
	});

	/** A paused feed, or a past run, otherwise shows what it read until the tab is opened again. */
	it("reads the logs again on demand and says that it has", async () => {
		const user = userEvent.setup();
		renderTab("logs");
		await screen.findByText("Logged in");

		server.use(http.get("/api/analytics/logs/groups", () => HttpResponse.json(groupsIn(withNewer("[X] Still here")))));
		await user.click(screen.getByRole("button", { name: "Refresh" }));

		expect(await screen.findByText("Still here")).toBeInTheDocument();
		expect((await screen.findByText(/^Refreshed at /)).closest("[role=status]")).toHaveClass("text-success");
	});

	/** A failed refresh says why, and keeps the lines it already had rather than swapping them for an error page. */
	it("says why a refresh failed, and keeps the lines it had", async () => {
		const user = userEvent.setup();
		renderTab("logs");
		await screen.findByText("Logged in");

		server.use(
			http.get("/api/analytics/logs/groups", () =>
				HttpResponse.json({ error: { code: "internal", message: "The log store is busy." } }, { status: 500 }),
			),
		);
		await user.click(screen.getByRole("button", { name: "Refresh" }));

		const note = await screen.findByText(
			/^Couldn’t refresh the logs\. The log store is busy\. The lines shown were read at /,
		);
		expect(note.closest("[role=status]")).toHaveClass("text-destructive-text");
		expect(screen.getByText("Logged in")).toBeInTheDocument();
		expect(screen.queryByText(/^Refreshed at /)).toBeNull();
	});

	const refused = async () =>
		(await screen.findByText(/Requests the website refused/)).closest("details") as HTMLElement;

	/** The same hourly line said for days is one thing to read, and its own figures wait until it is opened. */
	it("shows a repeated line once with its count, and each time it was logged when opened", async () => {
		const user = userEvent.setup();
		const { container } = renderTab("logs");
		const group = await refused();

		expect(group).toHaveTextContent(/3 lines.*First seen .*, last seen /);
		expect(screen.getByText(/5 of 5 different lines from 68 matching/)).toBeInTheDocument();
		expect(screen.queryByRole("list", { name: "Each time it was logged" })).toBeNull();

		await user.click(within(group).getByText(/Requests the website refused/));
		const times = await within(group).findByRole("list", { name: "Each time it was logged" });

		expect(within(times).getAllByRole("listitem")).toHaveLength(3);
		expect(times).toHaveTextContent('{"scanner":180}');
		expect(times).not.toHaveTextContent("Requests the website refused");
		await expectNoViolations(container);
	});

	it("lists the newest fifty of a group, and all of them when asked", async () => {
		const user = userEvent.setup();
		renderTab("logs");
		await user.click(await screen.findByText("/leaderboard took 3.0s to answer."));
		const times = await screen.findByRole("list", { name: "Each time it was logged" });

		expect(within(times).getAllByRole("listitem")).toHaveLength(50);
		expect(screen.getByText("Showing the newest 50 of 60.")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Show all 60" }));

		expect(await screen.findByText("Showing all 60.")).toBeInTheDocument();
		expect(within(times).getAllByRole("listitem")).toHaveLength(60);
		expect(screen.getByRole("button", { name: "Show only the newest 50" })).toHaveFocus();
	});

	/** Ids and line numbers start again with each run, so a restart or a pause could show another moment's lines. */
	it("opens a group on the run and the moment its row was read from", async () => {
		const user = userEvent.setup();
		const asked: string[] = [];
		server.use(
			http.get("/api/analytics/logs", ({ request }) => {
				asked.push(new URL(request.url).search);
				return HttpResponse.json({ ...logFeed, lines: [], matched: 0 });
			}),
		);
		renderTab("logs");
		await user.click(await screen.findByText("/leaderboard took 3.0s to answer."));

		const times = await screen.findByRole("list", { name: "Each time it was logged" });
		expect(within(times).getAllByRole("listitem")).toHaveLength(1);
		const newest = groupsIn(logFeed).groups.find(({ count }) => count === 60)?.newest;
		expect(asked.at(-1)).toContain(`until=${String(newest?.seq)}`);
		expect(asked.at(-1)).toContain(`run=${logFeed.run}`);
	});

	/** Read every five seconds, so a line that moved down or gained a twin must not close what somebody is reading. */
	it.each(["", "&lines=all"])("keeps an open line open when a newer one arrives (%s)", async (shown) => {
		const user = userEvent.setup();
		renderWithProviders(<OwnerPage />, { path: "/owner", route: `/owner?tab=logs${shown}` });
		const sentence = (await screen.findAllByText(/^\/ban failed/))[0]!;
		const line = sentence.closest("details")!;
		await user.click(sentence);

		const newer = withNewer("[X] Still here");
		server.use(
			http.get("/api/analytics/logs", () => HttpResponse.json(newer)),
			http.get("/api/analytics/logs/groups", () => HttpResponse.json(groupsIn(newer))),
		);
		await user.click(screen.getByRole("button", { name: "Refresh" }));

		expect(await screen.findByText("Still here")).toBeInTheDocument();
		expect(line).toBeInTheDocument();
		expect(line.open).toBe(true);
	});

	it("shows every line when asked, and keeps the choice in the address", async () => {
		const user = userEvent.setup();
		const { search } = renderTab("logs");
		await refused();

		await user.click(screen.getByRole("button", { name: "Every line" }));

		expect(await screen.findAllByText(/Requests the website refused/)).toHaveLength(3);
		expect(search()).toContain("lines=all");
		expect(screen.getByText(/68 of 68 matching lines/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Group repeats" }));
		await refused();
		expect(search()).not.toContain("lines=");
	});
});

describe("the runtime tab", () => {
	/** A self-hosted bot that phones home on a timer is not something to ship by default. */
	it("links the releases page rather than claiming to have checked", async () => {
		renderTab("runtime");

		const link = await screen.findByRole("link", { name: /releases on github/i });

		expect(link).toHaveAttribute("href", "https://github.com/Kkkermit/Testify/releases");
		expect(screen.getByText(/never contacts a server to check/i)).toBeInTheDocument();
	});
});

describe("the Shardlens card", () => {
	it("says where the analytics go, links the collector's dashboard and shows what is waiting", async () => {
		renderTab("runtime");

		expect(await screen.findByText(/sending to https:\/\/stats\.example\.com every few seconds/i)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /open the shardlens dashboard/i })).toHaveAttribute(
			"href",
			"https://stats.example.com",
		);
		expect(screen.getByText("network")).toBeInTheDocument();
	});

	/** A send that went and one that did not look the same unless the card says which. */
	it("says what Send now did, whether it worked or not", async () => {
		const user = userEvent.setup();
		renderTab("runtime");

		await user.click(await screen.findByRole("button", { name: /send now/i }));
		expect(await screen.findByText("Sent what was waiting.")).toBeInTheDocument();

		server.use(
			http.post("/api/control/shardlens/send", () =>
				HttpResponse.json({ sent: 0, problem: "network", status: shardlensStatus }),
			),
		);
		await user.click(screen.getByRole("button", { name: /send now/i }));
		expect(await screen.findByText(/could not send \(network\)/i)).toBeInTheDocument();
	});

	/** The collector inside the bot listens on the bot's own machine, so its link has to say it opens nowhere else. */
	it("says the counting is kept in the bot's own MongoDB, and where its dashboard opens", async () => {
		server.use(
			http.get("/api/control/shardlens", () =>
				HttpResponse.json({ ...shardlensStatus, collector: "http://127.0.0.1:8080", inBot: true }),
			),
		);
		renderTab("runtime");

		expect(await screen.findByText(/inside the bot, kept in the bot’s own MongoDB/i)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /open the shardlens dashboard/i })).toHaveAttribute(
			"href",
			"http://127.0.0.1:8080",
		);
		expect(screen.getByText(/opens only on the machine the bot runs on.*npx shardlens dashboard/i)).toBeInTheDocument();
	});

	it("offers nothing to press while it is off", async () => {
		server.use(
			http.get("/api/control/shardlens", () =>
				HttpResponse.json({ ...shardlensStatus, state: "off", collector: null, lastProblem: null }),
			),
		);
		renderTab("runtime");

		expect(await screen.findByText(/nothing is attached and nothing is sent/i)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /send now/i })).not.toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /open the shardlens dashboard/i })).not.toBeInTheDocument();
	});
});

describe("moving between the tabs", () => {
	/** Changing the window must not throw away the tab, which a whole-query replace would. */
	it("keeps the tab when another parameter changes", async () => {
		const user = userEvent.setup();
		const { search } = renderTab("usage");
		await screen.findByText("1,240");

		await user.click(screen.getByRole("button", { name: "90d" }));

		expect(search()).toContain("tab=usage");
		expect(search()).toContain("days=90");
	});
});

describe("the analytics tabs accessibility", () => {
	it.each(["usage", "logs", "runtime"])("has no automatically detectable violations on %s", async (tab) => {
		const { container, settled } = renderTab(tab);
		await screen.findByRole("tab", { name: "Runtime" });

		await settled();
		await expectNoViolations(container);
	});
});
