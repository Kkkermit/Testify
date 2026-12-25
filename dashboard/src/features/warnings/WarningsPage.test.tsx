import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { WarningsPage } from "@/features/warnings/WarningsPage";
import { expectNoViolations } from "@/test/axe";
import { guildWarnings } from "@/test/fixtures/moderation";
import { overview } from "@/test/fixtures/server";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const KATE = "100000000000000002";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<WarningsPage />, {
		route: `/guilds/${GUILD}/warnings`,
		path: "/guilds/:guildId/warnings",
	});
}

describe("the warnings page", () => {
	/** The list is the control, so a change sends the whole of it in one request. */
	it("saves the whole list when one step changes", async () => {
		let body: unknown;
		server.use(
			http.put(`/api/guilds/${GUILD}/warnings/punishments`, async ({ request }) => {
				body = await request.json();
				return HttpResponse.json(body as object);
			}),
		);
		renderPage();

		await userEvent.selectOptions(await screen.findByLabelText("Warning 1"), "timeout-5");

		await waitFor(() => {
			expect(body).toEqual({
				steps: [
					{ action: "timeout", minutes: 5 },
					{ action: "timeout", minutes: 10 },
					{ action: "kick" },
					{ action: "ban" },
				],
				expireAfterDays: null,
			});
		});
	});

	/** Choosing a window rewrites the stored setting, so the steps have to travel with it unchanged. */
	it("keeps the steps when warnings are set to stop counting", async () => {
		let body: unknown;
		server.use(
			http.put(`/api/guilds/${GUILD}/warnings/punishments`, async ({ request }) => {
				body = await request.json();
				return HttpResponse.json(body as object);
			}),
		);
		renderPage();

		await userEvent.selectOptions(await screen.findByLabelText(/^Warnings count for/), "30");

		await waitFor(() => {
			expect(body).toMatchObject({ steps: { length: 4 }, expireAfterDays: 30 });
		});
	});

	/** Somebody is picked from a search, so nobody has to paste an ID. */
	it("warns a member found by name and says what it did", async () => {
		let body: unknown;
		server.use(
			http.post(`/api/guilds/${GUILD}/warnings`, async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({
					warning: guildWarnings.items[0],
					outcome: { count: 3, step: { action: "kick" }, problem: null },
				});
			}),
		);
		renderPage();

		await userEvent.type(await screen.findByLabelText(/Find a member/), "ka");
		await userEvent.click(await screen.findByRole("button", { name: /kate/ }));
		await userEvent.type(screen.getByLabelText("Reason"), "Spamming again");
		await userEvent.click(screen.getByRole("button", { name: "Warn" }));

		expect(await screen.findByText("kate: Warning 3 recorded: Kick.")).toBeInTheDocument();
		expect(body).toEqual({ userId: KATE, reason: "Spamming again" });
	});

	/** A moderator often has an ID from a report rather than a name. */
	it("finds somebody by a pasted Discord ID", async () => {
		let asked = "";
		server.use(
			http.get(`/api/guilds/${GUILD}/members/search`, ({ request }) => {
				asked = new URL(request.url).searchParams.get("q") ?? "";
				return HttpResponse.json([{ userId: KATE, displayName: "kate", username: "kate", avatarUrl: null }]);
			}),
		);
		renderPage();

		await userEvent.type(await screen.findByLabelText(/Find a member/), KATE);

		expect(await screen.findByRole("button", { name: /kate/ })).toBeInTheDocument();
		expect(asked).toBe(KATE);
	});

	/** A card that could only say "nothing here" is noise on a page with two other jobs. */
	it("leaves the list out altogether while the server has no warnings", async () => {
		server.use(
			http.get(`/api/guilds/${GUILD}/warnings`, () => HttpResponse.json({ items: [], total: 0, page: 1, perPage: 5 })),
		);
		renderPage();
		await screen.findByLabelText("Warning 1");

		await waitFor(() => {
			expect(screen.queryByLabelText(/Find a member’s warnings/)).not.toBeInTheDocument();
		});
		expect(screen.queryByRole("heading", { name: "Recent warnings" })).not.toBeInTheDocument();
	});

	/** The row said who and why but not what happened, which is the thing a moderator reviewing it needs. */
	it("says what each warning did", async () => {
		renderPage();

		expect(await screen.findByText("Time out for 10 minutes", { selector: "span" })).toBeInTheDocument();
	});

	it("says beside a warning why it could not be removed", async () => {
		server.use(
			http.delete("/api/guilds/:guildId/warnings/:userId/:warnId", () =>
				HttpResponse.json({ error: { code: "forbidden", message: "They are above you." } }, { status: 403 }),
			),
		);
		renderPage();
		const [remove] = await screen.findAllByRole("button", { name: "Remove" });
		await userEvent.click(remove!);

		expect((await screen.findByText("They are above you.")).closest("li")).toContainElement(remove!);
	});

	it("offers a retry rather than an empty page when the list cannot be read", async () => {
		server.use(http.get(`/api/guilds/${GUILD}/warnings`, () => HttpResponse.error()));
		renderPage();

		expect(await screen.findAllByRole("button", { name: /try again/i })).not.toHaveLength(0);
	});

	it("shows why a change to the steps was refused", async () => {
		server.use(
			http.put(`/api/guilds/${GUILD}/warnings/punishments`, () =>
				HttpResponse.json({ error: { code: "forbidden", message: "You cannot manage that server." } }, { status: 403 }),
			),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: /Remove the last step/ }));

		expect(await screen.findByText(/cannot manage that server/)).toBeInTheDocument();
	});

	/** The API refuses a change to the steps without Moderate Members, so the page offers none and says why. */
	it("shows a manager without Moderate Members what each warning does, and no way to change it", async () => {
		server.use(
			http.get(`/api/guilds/${GUILD}/overview`, () =>
				HttpResponse.json({ ...overview, yourPermissions: ["ManageGuild"] }),
			),
		);
		renderPage();

		expect(
			await screen.findAllByText("You need the Timeout Members permission in this server to use this."),
		).toHaveLength(3);
		expect(screen.getByRole("heading", { name: "Punishments" })).toBeInTheDocument();
		expect(screen.queryByLabelText("Warning 1")).not.toBeInTheDocument();
	});

	it("has no obvious accessibility problems", async () => {
		const { container } = renderPage();
		await screen.findByText("Spamming in general");

		await expectNoViolations(container);
	});
});
