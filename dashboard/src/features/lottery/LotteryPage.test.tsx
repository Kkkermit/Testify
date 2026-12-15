import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { LotteryPage } from "@/features/lottery/LotteryPage";
import { expectNoViolations } from "@/test/axe";
import { lotterySettings } from "@/test/fixtures/economy";
import { asksBeforeUnload } from "@/test/leaving";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<LotteryPage />, { route: `/guilds/${GUILD}/lottery`, path: "/guilds/:guildId/lottery" });
}

function serve(settings: Partial<typeof lotterySettings>): void {
	server.use(http.get(`/api/guilds/${GUILD}/lottery`, () => HttpResponse.json({ ...lotterySettings, ...settings })));
}

function capturePatch(): { body: Record<string, unknown> | null } {
	const captured: { body: Record<string, unknown> | null } = { body: null };
	server.use(
		http.patch(`/api/guilds/${GUILD}/lottery`, async ({ request }) => {
			captured.body = (await request.json()) as Record<string, unknown>;
			return HttpResponse.json(lotterySettings);
		}),
	);
	return captured;
}

describe("the lottery page", () => {
	/** Freezing stops entries without ending the draw, so it must not carry the rest of the form with it. */
	it("sends only the freeze flag when freezing", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();
		await screen.findByRole("button", { name: /freeze/i });

		await user.click(screen.getByRole("button", { name: /freeze/i }));

		await waitFor(() => {
			expect(captured.body).toEqual({ frozen: true });
		});
	});

	/** Freezing answers with the whole lottery, which once put the changes being made back to what was saved. */
	it("keeps unsaved changes when the lottery is frozen", async () => {
		const user = userEvent.setup();
		let stored = lotterySettings;
		server.use(
			http.get(`/api/guilds/${GUILD}/lottery`, () => HttpResponse.json(stored)),
			http.patch(`/api/guilds/${GUILD}/lottery`, () => {
				stored = { ...stored, frozen: true };
				return HttpResponse.json(stored);
			}),
		);
		renderPage();

		const winners = await screen.findByLabelText(/winners a draw/i);
		await user.clear(winners);
		await user.type(winners, "3");
		await user.click(screen.getByRole("button", { name: /^freeze$/i }));

		expect(await screen.findByRole("button", { name: /unfreeze/i })).toBeInTheDocument();
		expect(screen.getByLabelText(/winners a draw/i)).toHaveValue(3);
	});

	/** Ending a lottery puts its settings back, which once revived the change already saved as if it were unsaved. */
	it("shows what ending the lottery left, not a change saved before it", async () => {
		const user = userEvent.setup();
		let stored = lotterySettings;
		server.use(
			http.get(`/api/guilds/${GUILD}/lottery`, () => HttpResponse.json(stored)),
			http.patch(`/api/guilds/${GUILD}/lottery`, async ({ request }) => {
				stored = { ...stored, ...((await request.json()) as Partial<typeof lotterySettings>) };
				return HttpResponse.json(stored);
			}),
			http.delete(`/api/guilds/${GUILD}/lottery`, () => {
				stored = { ...lotterySettings, enabled: false };
				return HttpResponse.json(stored);
			}),
		);
		renderPage();

		const winners = await screen.findByLabelText(/winners a draw/i);
		await user.clear(winners);
		await user.type(winners, "3");
		await user.click(screen.getByRole("button", { name: /save changes/i }));
		await waitFor(() => {
			expect(stored.maxWinners).toBe(3);
		});
		await user.click(screen.getByRole("button", { name: /end it/i }));
		await user.click(screen.getByRole("button", { name: /yes, end it/i }));

		expect(await screen.findByRole("button", { name: /start the lottery/i })).toBeInTheDocument();
		expect(screen.getByLabelText(/winners a draw/i)).toHaveValue(lotterySettings.maxWinners);
	});

	/** A server with no lottery yet is creating one, and "Save changes" would not say that. */
	it("offers to start one when none is running", async () => {
		serve({ enabled: false, announcementChannelId: null, prizePool: 0, ticketsSold: 0, entrants: 0 });
		renderPage();

		expect(await screen.findByRole("button", { name: /start the lottery/i })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^freeze$/i })).not.toBeInTheDocument();
	});

	it("refuses more winners than the limit before sending", async () => {
		const user = userEvent.setup();
		renderPage();
		await screen.findByLabelText(/winners a draw/i);

		await user.clear(screen.getByLabelText(/winners a draw/i));
		await user.type(screen.getByLabelText(/winners a draw/i), "99");

		expect(await screen.findByText(/between 1 and 10 winners/i)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
	});

	/** Ending a lottery takes the pot with it, so a single stray click must not do it. */
	it("asks before ending the lottery", async () => {
		const user = userEvent.setup();
		let ended = false;
		server.use(
			http.delete(`/api/guilds/${GUILD}/lottery`, () => {
				ended = true;
				return HttpResponse.json({ ...lotterySettings, enabled: false });
			}),
		);
		renderPage();
		await screen.findByRole("button", { name: /end it/i });

		await user.click(screen.getByRole("button", { name: /end it/i }));
		expect(ended).toBe(false);

		await user.click(screen.getByRole("button", { name: /yes, end it/i }));

		await waitFor(() => {
			expect(ended).toBe(true);
		});
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await screen.findByLabelText(/ticket price/i);

		await expectNoViolations(container);
	});

	/** A draft held until Save was lost to one stray click in the sidebar, with nothing asking first. */
	it("asks before an unsaved edit is left behind", async () => {
		const user = userEvent.setup();
		renderPage();
		const field = await screen.findByLabelText(/winners a draw/i);
		expect(asksBeforeUnload()).toBe(false);

		await user.type(field, "1");

		expect(asksBeforeUnload()).toBe(true);
	});
});
