import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router";
import { TicketsPage } from "@/features/tickets/TicketsPage";
import { TranscriptPage } from "@/features/tickets/TranscriptPage";
import { expectNoViolations } from "@/test/axe";
import { transcriptView } from "@/test/fixtures/channels";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const ID = transcriptView.summary.id;
const AT = `/api/guilds/${GUILD}/tickets/transcripts/${ID}`;

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(
		<Routes>
			<Route path="/guilds/:guildId/tickets/transcripts/:transcriptId" element={<TranscriptPage />} />
			<Route path="/guilds/:guildId/tickets" element={<p>Tickets page</p>} />
		</Routes>,
		{ route: `/guilds/${GUILD}/tickets/transcripts/${ID}`, path: "*" },
	);
}

describe("a closed ticket's transcript", () => {
	it("shows who wrote what, with mentions named and markdown drawn", async () => {
		renderPage();
		const messages = await screen.findByRole("region", { name: /^Messages/ });

		expect(within(messages).getByText("level", { selector: "strong" })).toBeInTheDocument();
		expect(within(messages).getByText("@kate")).toBeInTheDocument();
		expect(within(messages).getByText("@Support")).toBeInTheDocument();
		expect(within(messages).getByText("#rules")).toBeInTheDocument();
		expect(within(messages).getByText("BOT")).toBeInTheDocument();
	});

	/** A member's message is shown to staff, so nothing in it may run or lead anywhere but the web. */
	it("keeps what people typed as text, and links only to web addresses", async () => {
		const { container } = renderPage();
		await screen.findByRole("region", { name: /^Messages/ });

		expect(container.querySelector("main script, script")).toBeNull();
		expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
		const hrefs = [...container.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? "");
		expect(hrefs.filter((href) => /^\s*(javascript|data|vbscript):/i.test(href))).toEqual([]);
		expect(screen.getByText("steps.txt").closest("a")).toBeNull();
	});

	it("hides a spoiler until it is pressed", async () => {
		const user = userEvent.setup();
		renderPage();
		const spoiler = await screen.findByRole("button", { name: "Spoiler, press to show" });

		await user.click(spoiler);
		expect(screen.queryByRole("button", { name: "Spoiler, press to show" })).not.toBeInTheDocument();
		expect(screen.getByText("you are the best")).toBeVisible();
	});

	it("asks before deleting, and goes back to the tickets page once it is gone", async () => {
		const user = userEvent.setup();
		let deleted = false;
		server.use(
			http.delete(AT, () => {
				deleted = true;
				return HttpResponse.json({ transcripts: [], hidden: 0 });
			}),
		);
		renderPage();

		await user.click(await screen.findByRole("button", { name: "Delete transcript" }));
		expect(deleted).toBe(false);
		expect(screen.getByText(/deletes the transcript’s post in #transcripts too/)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Delete it" }));
		await screen.findByText("Tickets page");
		expect(deleted).toBe(true);
	});

	/** Deleting the post in Discord asks Manage Messages, so the dashboard does not offer it to anyone without it. */
	it("offers no delete to a reader who could not delete the post in Discord", async () => {
		server.use(http.get(AT, () => HttpResponse.json({ ...transcriptView, canDelete: false })));
		renderPage();
		await screen.findByRole("region", { name: /^Messages/ });

		expect(screen.queryByRole("button", { name: "Delete transcript" })).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Open in Discord/ })).toHaveAttribute("href", transcriptView.discordUrl);
	});

	it.each([
		["transcript_not_found", /no such transcript in this server/],
		["transcript_gone", /post has been deleted from Discord/],
	])("says there is nothing to read for %s, rather than offering a retry", async (code, said) => {
		server.use(http.get(AT, () => HttpResponse.json({ error: { code, message: "x" } }, { status: 404 })));
		renderPage();

		expect(await screen.findByText(said)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
	});

	it("says when the earliest messages were left out", async () => {
		server.use(
			http.get(AT, () =>
				HttpResponse.json({ ...transcriptView, transcript: { ...transcriptView.transcript, earlierLeftOut: true } }),
			),
		);
		renderPage();

		expect(await screen.findByText(/the earliest are left out/)).toBeInTheDocument();
	});

	it("has no accessibility violations", async () => {
		const { container } = renderPage();
		await screen.findByRole("region", { name: /^Messages/ });

		await expectNoViolations(container);
	});
});

describe("closed tickets on the tickets page", () => {
	it("lists each with a link to its transcript, and counts the ones in channels the reader cannot see", async () => {
		renderWithProviders(<TicketsPage />, { route: `/guilds/${GUILD}/tickets`, path: "/guilds/:guildId/tickets" });
		const section = await screen.findByRole("region", { name: "Closed tickets" });

		await waitFor(() => {
			expect(within(section).getByRole("link", { name: /Ticket d4e5f6/ })).toHaveAttribute(
				"href",
				`/guilds/${GUILD}/tickets/transcripts/${ID}`,
			);
		});
		expect(within(section).getByText("1 more went to a channel you can’t see.")).toBeInTheDocument();
	});
});
