import { screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AccessPage } from "@/features/access/AccessPage";
import { expectNoViolations } from "@/test/axe";
import { helper } from "@/test/fixtures/access";
import { memberMatches } from "@/test/fixtures/moderation";
import { aGuild } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function renderPage() {
	return renderWithProviders(<AccessPage />, {
		path: "/guilds/:guildId/access",
		route: `/guilds/${aGuild.id}/access`,
	});
}

async function choose(user: UserEvent): Promise<void> {
	const [member] = memberMatches;
	await user.type(await screen.findByLabelText(/find a member/i), member?.displayName ?? "");
	await user.click(await screen.findByRole("button", { name: new RegExp(member?.displayName ?? "") }));
}

describe("the dashboard access screen", () => {
	it("lists who has access, what they can open, who gave it and when they were last here", async () => {
		const { container } = renderPage();

		const row = await screen.findByRole("link", { name: /helper/i });
		expect(row).toHaveAttribute("href", `/guilds/${aGuild.id}/access/${helper.userId}`);
		expect(within(row).getByText(/2 screens · added by someone/i)).toBeInTheDocument();
		expect(within(row).getByText(/last here/i)).toBeInTheDocument();
		await expectNoViolations(container);
	});

	/** A section's box ticks every screen under it, so giving somebody all of moderation is one tick. */
	it("gives a member a whole section, in the order the screens are listed", async () => {
		const user = userEvent.setup();
		let sent: unknown = null;
		server.use(
			http.post("/api/guilds/:guildId/access", async ({ request }) => {
				sent = await request.json();
				return HttpResponse.json(helper, { status: 201 });
			}),
		);
		renderPage();

		await choose(user);
		await user.click(screen.getByRole("checkbox", { name: "Moderation" }));
		await user.click(screen.getByRole("checkbox", { name: "AutoMod" }));
		await user.click(screen.getByRole("button", { name: /give access to 11 screens/i }));

		expect(sent).toEqual({
			userId: memberMatches[0]?.userId,
			areas: [
				"raid-protection",
				"honeypot",
				"warnings",
				"cases",
				"bans",
				"appeals",
				"modmail",
				"channel-tools",
				"tickets",
				"audit-log",
				"changes",
			],
		});
		expect(await screen.findByLabelText(/find a member/i)).toHaveValue("");
	});

	it("will not send with no member or no screen chosen, and words the server's refusal", async () => {
		const user = userEvent.setup();
		server.use(
			http.post("/api/guilds/:guildId/access", () =>
				HttpResponse.json({ error: { code: "already_full", message: "x" } }, { status: 409 }),
			),
		);
		renderPage();

		await choose(user);
		expect(screen.getByRole("button", { name: /give access/i })).toBeDisabled();
		await user.click(screen.getByRole("checkbox", { name: "Bans" }));
		await user.click(screen.getByRole("button", { name: /give access to 1 screen/i }));

		expect(await screen.findByText(/they already see every screen here/i)).toBeInTheDocument();
	});
});
