import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { OwnerPage } from "@/features/owner/OwnerPage";
import { expectNoViolations } from "@/test/axe";
import { activityPage, directMessagePage } from "@/test/fixtures/owner";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function renderTab(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=audit" });
}

/** Every read of the trail, so a test can see what a filter asked for. */
function watchReads(): URLSearchParams[] {
	const reads: URLSearchParams[] = [];
	server.use(
		http.get("/api/owner/audit/activity", ({ request }) => {
			reads.push(new URL(request.url).searchParams);
			return HttpResponse.json(activityPage);
		}),
	);
	return reads;
}

async function openMessages(user: ReturnType<typeof userEvent.setup>): Promise<void> {
	await user.click(await screen.findByRole("button", { name: "Direct messages" }));
}

describe("the audit trail tab", () => {
	it("shows the last day's figures beside the trail", async () => {
		renderTab();

		const figure = (label: string) => screen.getByText(label).nextElementSibling;
		expect(await screen.findByText("Things done")).toBeInTheDocument();
		expect(figure("Things done")).toHaveTextContent("128");
		// Three failed and four refused.
		expect(figure("Failed or refused")).toHaveTextContent("7");
		expect(figure("Owner-only commands")).toHaveTextContent("5");
	});

	it("lists who did what, where, and what an owner-only command was sent", async () => {
		const user = userEvent.setup();
		renderTab();

		const list = await screen.findByRole("list", { name: "Everything done" });
		const first = within(list).getAllByRole("listitem")[0]!;
		expect(within(first).getByText("jordan")).toBeInTheDocument();
		expect(within(first).getByText("/eval")).toBeInTheDocument();
		expect(within(first).getByText("Owner-only")).toBeInTheDocument();

		await user.click(within(first).getByText("What was sent (1)"));

		expect(within(first).getByText("client.guilds.cache.size")).toBeVisible();
	});

	/** A refusal reads as the usage tab words it, and somebody trying an owner-only command can be blocked from here. */
	it("words a refused attempt and offers to block whoever made it", async () => {
		renderTab();

		const list = await screen.findByRole("list", { name: "Everything done" });
		const refused = within(list).getAllByRole("listitem")[1]!;
		expect(within(refused).getByText("Refused")).toBeInTheDocument();
		expect(within(refused).getByText(/Only the bot’s owners may run it/)).toBeInTheDocument();
		expect(within(refused).getByRole("link", { name: "Block them" })).toHaveAttribute(
			"href",
			"/owner?tab=blacklist&block=100000000000000007",
		);
	});

	it("says why each entry was refused or failed, and links a bug to its lines in the logs", async () => {
		renderTab();

		const list = await screen.findByRole("list", { name: "Everything done" });
		const why = within(list)
			.getAllByRole("listitem")
			.map((entry) => within(entry).queryByText("Why:")?.parentElement?.textContent);

		expect(why).toEqual([
			undefined,
			"Why: Only the bot’s owners may run it.",
			undefined,
			"Why: The person lacked a permission. Needs Manage Server.",
			expect.stringMatching(/^Why: They were told: You can have 25 reminders .* until its reminder is gone\.$/),
			"Why: Something went wrong in the bot. Find DXQV6Z in the logs",
			"Why: No reason was kept for this one.",
		]);
		expect(within(list).getByRole("link", { name: "Find DXQV6Z in the logs" })).toHaveAttribute(
			"href",
			"/owner?tab=logs&q=DXQV6Z",
		);
	});

	it("words a dashboard change as its summary, not its action name", async () => {
		renderTab();

		const list = await screen.findByRole("list", { name: "Everything done" });
		const change = within(list).getAllByRole("listitem")[2]!;
		expect(within(change).getByText("Changed the welcome message")).toBeInTheDocument();
		expect(within(change).queryByText("welcome.update")).not.toBeInTheDocument();
	});

	/** The person narrowed to stays in the page's state, never its address. */
	it("narrows to one person from their name, and lets the narrowing go", async () => {
		const user = userEvent.setup();
		const reads = watchReads();
		renderTab();

		await user.click(await screen.findByRole("button", { name: "Only what jordan did" }));

		await waitFor(() => {
			expect(reads.at(-1)?.get("user")).toBe("100000000000000001");
		});
		expect(window.location.search).not.toContain("100000000000000001");

		await user.click(screen.getByRole("button", { name: "Remove Only 100000000000000001" }));

		await waitFor(() => {
			expect(reads.at(-1)?.has("user")).toBe(false);
		});
	});

	/** jsdom measures nothing, so this pins the classes; `sweep.mjs --longest` is what measures the page. */
	it("wraps a server named at Discord's limit inside its chip rather than widening the page", async () => {
		const user = userEvent.setup();
		const name = "W".repeat(100);
		const [first] = activityPage.entries;
		server.use(
			http.get("/api/owner/audit/activity", () =>
				HttpResponse.json({ ...activityPage, entries: [{ ...first!, guild: { id: first!.guild!.id, name } }] }),
			),
		);
		renderTab();

		await user.click(await screen.findByRole("button", { name: `Only what happened in ${name}` }));

		const chip = within(screen.getByRole("list", { name: "Narrowed to" })).getByText(`Only ${name}`);
		expect(chip).toHaveClass("min-w-0", "wrap-anywhere");
	});

	it("asks for owner-only commands alone when that switch is on", async () => {
		const user = userEvent.setup();
		const reads = watchReads();
		renderTab();

		await user.click(await screen.findByRole("switch", { name: /Only owner-only commands/ }));

		await waitFor(() => {
			expect(reads.at(-1)?.get("developer")).toBe("true");
		});
	});

	it("will not look somebody up by something that is not a Discord ID", async () => {
		const user = userEvent.setup();
		const reads = watchReads();
		renderTab();
		await screen.findByRole("list", { name: "Everything done" });
		const before = reads.length;

		await user.type(screen.getByLabelText("One person, by Discord ID"), "jordan");
		await user.click(screen.getByRole("button", { name: "Look up" }));

		expect(await screen.findByText(/That is not a Discord ID/)).toBeInTheDocument();
		expect(reads).toHaveLength(before);
	});

	it("says when nothing has been recorded", async () => {
		server.use(http.get("/api/owner/audit/activity", () => HttpResponse.json({ ...activityPage, entries: [] })));
		renderTab();

		expect(await screen.findByText("Nothing recorded yet.")).toBeInTheDocument();
	});

	/** The figures are a second read: when they fail the trail still shows. */
	it("keeps the trail when the last day's figures will not load", async () => {
		server.use(
			http.get("/api/owner/audit/summary", () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);
		renderTab();

		expect(await screen.findByText(/did not load/)).toBeInTheDocument();
		expect(await screen.findByRole("list", { name: "Everything done" })).toBeInTheDocument();
	});

	it("has no accessibility violations", async () => {
		const { container } = renderTab();
		await screen.findByRole("list", { name: "Everything done" });

		await expectNoViolations(container);
	});
});

describe("the direct messages view", () => {
	it("shows what was sent and why mod mail is not here", async () => {
		const user = userEvent.setup();
		renderTab();
		await openMessages(user);

		expect(await screen.findByText(directMessagePage.messages[0]!.content)).toBeInTheDocument();
		expect(screen.getByText(/open mod mail conversation is never kept here/)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Attachment 1" })).toHaveAttribute("rel", "noreferrer noopener");
	});

	/** The addresses are whatever the sender's message carried, so only the web becomes a link. */
	it("links no attachment whose address could run script or leave the web", async () => {
		const user = userEvent.setup();
		const [first] = directMessagePage.messages;
		const hostile = [
			"JaVaScRiPt:alert(1)",
			"java\tscript:alert(1)",
			" https://example.com/padded",
			"data:text/html,<script>alert(1)</script>",
			"//example.com/protocol-relative",
			"http://example.com/plain",
		];
		server.use(
			http.get("/api/owner/audit/direct-messages", () =>
				HttpResponse.json({
					...directMessagePage,
					messages: [{ ...first!, attachmentUrls: [...hostile, "https://cdn.discordapp.com/attachments/1/2/a.png"] }],
				}),
			),
		);
		renderTab();
		await openMessages(user);

		expect(await screen.findByRole("link", { name: "Attachment 7" })).toHaveAttribute(
			"href",
			"https://cdn.discordapp.com/attachments/1/2/a.png",
		);
		for (const number of [1, 2, 3, 4, 5, 6]) {
			expect(screen.queryByRole("link", { name: `Attachment ${String(number)}` })).not.toBeInTheDocument();
			expect(screen.getByText(`Attachment ${String(number)}`)).toBeInTheDocument();
		}
	});

	it("sends a reply as typed and clears the box", async () => {
		const user = userEvent.setup();
		let sent: unknown;
		server.use(
			http.post("/api/owner/audit/direct-messages/:id/reply", async ({ request, params }) => {
				sent = { id: params.id, body: await request.json() };
				return new HttpResponse(null, { status: 204 });
			}),
		);
		renderTab();
		await openMessages(user);

		await user.click(await screen.findByRole("button", { name: "Reply" }));
		await user.type(screen.getByLabelText("Reply to riley"), "Fixed, try again now.");
		await user.click(screen.getByRole("button", { name: "Send" }));

		expect(await screen.findByText("Sent to riley.")).toBeInTheDocument();
		expect(sent).toEqual({ id: directMessagePage.messages[0]!.id, body: { content: "Fixed, try again now." } });
		expect(screen.getByLabelText("Reply to riley")).toHaveValue("");
	});

	it("says so when the person does not take direct messages from the bot", async () => {
		const user = userEvent.setup();
		server.use(
			http.post("/api/owner/audit/direct-messages/:id/reply", () =>
				HttpResponse.json(
					{
						error: {
							code: "dms_closed",
							message: "They do not accept direct messages from the bot, so nothing was sent.",
						},
					},
					{ status: 409 },
				),
			),
		);
		renderTab();
		await openMessages(user);

		await user.click(await screen.findByRole("button", { name: "Reply" }));
		await user.type(screen.getByLabelText("Reply to riley"), "Hello");
		await user.click(screen.getByRole("button", { name: "Send" }));

		expect(await screen.findByText(/nothing was sent/)).toBeInTheDocument();
		expect(screen.queryByText("Sent to riley.")).not.toBeInTheDocument();
	});

	it("warns that nothing new is kept while recording is off", async () => {
		const user = userEvent.setup();
		server.use(
			http.get("/api/owner/audit/direct-messages", () => HttpResponse.json({ ...directMessagePage, recording: false })),
		);
		renderTab();
		await openMessages(user);

		expect(await screen.findByText(/Direct messages are not being recorded/)).toBeInTheDocument();
	});

	it("reports a failed read with a retry", async () => {
		const user = userEvent.setup();
		server.use(
			http.get("/api/owner/audit/direct-messages", () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);
		renderTab();
		await openMessages(user);

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});
});

describe("the audit switches on the control tab", () => {
	it("sends the one switch that changed", async () => {
		const user = userEvent.setup();
		let sent: unknown;
		server.use(
			http.patch("/api/owner/audit/settings", async ({ request }) => {
				sent = await request.json();
				return HttpResponse.json({ commands: true, components: true, dashboard: true, directMessages: false });
			}),
		);
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=control" });

		const dms = await screen.findByRole("switch", { name: /^Direct messages/ });
		expect(dms).toBeChecked();
		await user.click(dms);

		await waitFor(() => {
			expect(sent).toEqual({ directMessages: false });
		});
		await waitFor(() => {
			expect(screen.getByRole("switch", { name: /^Direct messages/ })).not.toBeChecked();
		});
	});

	it("puts a switch back and says so when the change is refused", async () => {
		const user = userEvent.setup();
		server.use(
			http.patch("/api/owner/audit/settings", () =>
				HttpResponse.json(
					{ error: { code: "internal", message: "The settings could not be saved." } },
					{ status: 500 },
				),
			),
		);
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=control" });

		await user.click(await screen.findByRole("switch", { name: /^Commands/ }));

		expect(await screen.findByText("The settings could not be saved.")).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: /^Commands/ })).toBeChecked();
	});
});
