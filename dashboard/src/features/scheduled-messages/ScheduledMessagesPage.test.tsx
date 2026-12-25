import { type ScheduledMessageList } from "@testify/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { ScheduledMessagesPage } from "@/features/scheduled-messages/ScheduledMessagesPage";
import { expectNoViolations } from "@/test/axe";
import { scheduledMessageList } from "@/test/fixtures/channels";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const ENTRY = scheduledMessageList.messages[0]!;

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ScheduledMessagesPage />, {
		route: `/guilds/${GUILD}/scheduled-messages`,
		path: "/guilds/:guildId/scheduled-messages",
	});
}

const row = async (): Promise<HTMLElement> =>
	(await screen.findByRole("heading", { name: /#general ·/ })).closest("li") as HTMLElement;

const addCard = (): HTMLElement => screen.getByRole("region", { name: /schedule a message/i });

const inADay = (): string => toLocalInput(new Date(Date.now() + 24 * 60 * 60 * 1000));

describe("the scheduled messages page", () => {
	/** The picker shows the reader's own clock; what reaches the API is that instant in UTC. */
	it("schedules one at the time picked, sent as UTC", async () => {
		const user = userEvent.setup();
		let body: { nextAt?: string } | undefined;
		server.use(
			http.post(`/api/guilds/${GUILD}/scheduled-messages`, async ({ request }) => {
				body = (await request.json()) as typeof body;
				return HttpResponse.json(scheduledMessageList, { status: 201 });
			}),
		);
		renderPage();
		await row();

		const card = addCard();
		const when = inADay();
		await user.selectOptions(within(card).getByLabelText(/^Post in/), "400000000000000001");
		await user.type(within(card).getByLabelText(/^First post/), when);
		await user.selectOptions(within(card).getByLabelText(/^Repeats/), "daily");
		await user.type(within(card).getByLabelText(/^Message/), "Daily standup");
		await user.click(within(card).getByRole("button", { name: /schedule message/i }));

		await waitFor(() => {
			expect(body).toEqual({
				channelId: "400000000000000001",
				message: "Daily standup",
				repeat: "daily",
				nextAt: new Date(when).toISOString(),
			});
		});
	});

	it("refuses a time already gone before sending anything", async () => {
		const user = userEvent.setup();
		renderPage();
		await row();

		const card = addCard();
		await user.selectOptions(within(card).getByLabelText(/^Post in/), "400000000000000001");
		await user.type(within(card).getByLabelText(/^First post/), "2020-01-01T10:00");
		await user.type(within(card).getByLabelText(/^Message/), "Too late");

		expect(within(card).getByText(/already gone/i)).toBeInTheDocument();
		expect(within(card).getByRole("button", { name: /schedule message/i })).toBeDisabled();
	});

	/** Saving new words must send the stored time back untouched, or a post due now could not be corrected. */
	it("saves an edited row with its time exactly as stored", async () => {
		const user = userEvent.setup();
		let saved: { id: string; body: unknown } | undefined;
		server.use(
			http.put(`/api/guilds/${GUILD}/scheduled-messages/:id`, async ({ params, request }) => {
				saved = { id: String(params.id), body: await request.json() };
				return HttpResponse.json(scheduledMessageList);
			}),
		);
		renderPage();

		const entry = await row();
		await user.type(within(entry).getByLabelText(/^Message/), " Bring snacks.");
		await user.click(within(entry).getByRole("button", { name: /save/i }));

		await waitFor(() => {
			expect(saved).toEqual({
				id: ENTRY.id,
				body: {
					channelId: ENTRY.channelId,
					message: `${ENTRY.message} Bring snacks.`,
					repeat: "weekly",
					nextAt: ENTRY.nextAt,
				},
			});
		});
	});

	/** The bot posting it moves the time on, and that threw away the words being typed for the next one. */
	it("keeps the words being typed when the post goes out meanwhile, and saves them for the next time", async () => {
		const user = userEvent.setup();
		const sent: unknown[] = [];
		const nextAt = new Date(Date.parse(ENTRY.nextAt) + 7 * 24 * 60 * 60 * 1000).toISOString();
		const { client } = renderPage();
		await user.type(within(await row()).getByLabelText(/^Message/), " Bring snacks.");

		server.use(
			http.get(`/api/guilds/${GUILD}/scheduled-messages`, () =>
				HttpResponse.json({ limit: 10, messages: [{ ...ENTRY, nextAt }] }),
			),
			http.put(`/api/guilds/${GUILD}/scheduled-messages/:id`, async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json(scheduledMessageList);
			}),
		);
		await act(() => client.invalidateQueries());
		const entry = await row();
		expect(within(entry).getByLabelText(/^First post|^Next post/)).toHaveValue(toLocalInput(nextAt));
		await user.click(within(entry).getByRole("button", { name: /save/i }));

		await waitFor(() => {
			expect(sent).toEqual([expect.objectContaining({ message: `${ENTRY.message} Bring snacks.`, nextAt })]);
		});
	});

	it("warns when the bot cannot post in the channel", async () => {
		const blocked: ScheduledMessageList = { limit: 10, messages: [{ ...ENTRY, canSend: false }] };
		server.use(http.get(`/api/guilds/${GUILD}/scheduled-messages`, () => HttpResponse.json(blocked)));
		renderPage();

		expect(within(await row()).getByText(/will be skipped/i)).toBeInTheDocument();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container, settled } = renderPage();
		await row();

		await settled();
		await expectNoViolations(container);
	});
});
