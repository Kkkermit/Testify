import { DEFAULT_HONEYPOT_MESSAGE, type HoneypotOverview, type HoneypotPatch } from "@testify/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { withPatch } from "@/features/honeypot/honeypot.utils";
import { HoneypotPage } from "@/features/honeypot/HoneypotPage";
import { expectNoViolations } from "@/test/axe";
import { honeypotOverview } from "@/test/fixtures/moderation";
import { overview } from "@/test/fixtures/server";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(stored: Partial<HoneypotOverview> = {}): ReturnType<typeof renderWithProviders> {
	server.use(http.get("/api/guilds/:guildId/honeypot", () => HttpResponse.json({ ...honeypotOverview, ...stored })));
	return renderWithProviders(<HoneypotPage />, {
		route: `/guilds/${GUILD}/honeypot`,
		path: "/guilds/:guildId/honeypot",
	});
}

function refuse(message: string): void {
	server.use(
		http.patch("/api/guilds/:guildId/honeypot", () =>
			HttpResponse.json({ error: { code: "invalid", message } }, { status: 400 }),
		),
	);
}

function capturePatches(): unknown[] {
	const sent: unknown[] = [];
	server.use(
		http.patch("/api/guilds/:guildId/honeypot", async ({ request }) => {
			const patch = (await request.json()) as HoneypotPatch;
			sent.push(patch);
			return HttpResponse.json(withPatch(honeypotOverview, patch));
		}),
	);
	return sent;
}

describe("the honeypot page", () => {
	it("says what the trap does, how many it has caught and who may post in it", async () => {
		const { container } = renderPage();

		expect(await screen.findByText(/the trap is set in #general/i)).toBeInTheDocument();
		expect(screen.getByText("14")).toBeInTheDocument();
		expect(screen.getByText("12 Nov 2026")).toBeInTheDocument();
		const exempt = within(screen.getByRole("list", { name: /let somebody post there/i }));
		expect(exempt.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
			"Timeout Members",
			"Kick Members",
			"Ban Members",
			"Manage Server",
			"Administrator",
		]);
		await expectNoViolations(container);
	});

	it("cannot be turned on before it has a channel, and says so", async () => {
		renderPage({ enabled: false, channelId: null, isOpen: false, canPost: false, warningPosted: false, caught: 0 });

		expect(await screen.findByRole("switch", { name: /watch the trap channel/i })).toBeDisabled();
		expect(screen.getByText("Choose a trap channel below first.")).toBeInTheDocument();
		expect(screen.queryByText(/@everyone/)).not.toBeInTheDocument();
	});

	it("puts a refused channel back, with the reason beside the picker", async () => {
		const user = userEvent.setup();
		refuse("People talk in #general. Choose a channel nobody uses.");
		renderPage({ enabled: false, channelId: null });

		const picker = await screen.findByRole("combobox", { name: /trap channel/i });
		await user.selectOptions(picker, "#general");

		const field = picker.closest("label");
		expect(await within(field as HTMLElement).findByRole("alert")).toHaveTextContent(/people talk in #general/i);
		expect(picker).toHaveValue("");
	});

	it.each<[string, Partial<HoneypotOverview>, RegExp]>([
		["it cannot ban", { canBan: false }, /needs the Ban Members permission/],
		[
			"it cannot invite",
			{ canInvite: false },
			/Give it Create Invite in a channel @everyone can see, other than the trap/,
		],
		["it cannot post", { canPost: false }, /can’t post in #general, so nothing there warns people/],
		["nobody can post in the channel", { isOpen: false }, /Give @everyone View Channels and Send Messages there/],
		["a catch has no post of its own", { catchHasNoPost: true }, /Turn on “Honeypot catch” in it to get one/],
		["another feature uses the channel", { usedBy: { key: "counting", label: "Counting" } }, /because Counting uses/],
		["the channel is gone", { channelId: "499999999999999999" }, /has been deleted\. Pick another one/],
	])("says what to do when %s", async (_problem, stored, words) => {
		renderPage(stored);

		expect(await screen.findByText(words)).toBeInTheDocument();
	});

	it.each<[Partial<HoneypotOverview>, boolean]>([
		[{}, true],
		[{ canBan: false }, false],
		[{ isOpen: false }, false],
		[{ usedBy: { key: "counting", label: "Counting" } }, false],
	])("promises that posting there removes people only while it does (%j)", async (stored, promised) => {
		renderPage(stored);

		await screen.findByRole("switch");
		expect(screen.queryByText("Whoever posts there from now on is removed.") !== null).toBe(promised);
	});

	it("posts the warning again once it is gone from the channel", async () => {
		const user = userEvent.setup();
		renderPage({ warningPosted: false });
		let posted = 0;
		server.use(
			http.post("/api/guilds/:guildId/honeypot/warning", () => {
				posted += 1;
				server.use(http.get("/api/guilds/:guildId/honeypot", () => HttpResponse.json(honeypotOverview)));
				return HttpResponse.json(honeypotOverview);
			}),
		);

		expect(await screen.findByText(/the warning is no longer in #general/i)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Post the warning again" }));

		await waitFor(() => {
			expect(screen.queryByText(/the warning is no longer in #general/i)).not.toBeInTheDocument();
		});
		expect(posted).toBe(1);
	});

	it("shows a new warning as it is typed, and saves it when the field is left", async () => {
		const user = userEvent.setup();
		const sent = capturePatches();
		renderPage();

		const warning = await screen.findByLabelText(/warning in the channel/i);
		await user.clear(warning);
		await user.type(warning, "**Do not** post in <#400000000000000001>.");
		const preview = within(screen.getByRole("group", { name: "Preview" }));
		expect(preview.getByText(/do not post in this channel/i)).toBeInTheDocument();
		expect(preview.getByText("Do not").tagName).toBe("STRONG");
		expect(preview.getByText("#general")).toBeInTheDocument();
		expect(sent).toEqual([]);
		await user.click(document.body);

		await waitFor(() => {
			expect(sent).toEqual([{ message: "**Do not** post in <#400000000000000001>." }]);
		});
	});

	it("goes back to the usual warning in one press", async () => {
		const user = userEvent.setup();
		const sent = capturePatches();
		renderPage({ message: "Keep out." });

		await user.click(await screen.findByRole("button", { name: "Use the usual warning" }));

		await waitFor(() => {
			expect(sent).toEqual([{ message: "" }]);
		});
		expect(screen.getByLabelText(/warning in the channel/i)).toHaveValue(DEFAULT_HONEYPOT_MESSAGE);
	});

	it("keeps the settings from somebody who could not ban, and still says what the trap does", async () => {
		server.use(
			http.get("/api/guilds/:guildId/overview", () =>
				HttpResponse.json({ ...overview, yourPermissions: ["ManageGuild"] }),
			),
		);
		renderPage();

		expect(await screen.findByText(/you need the Ban Members permission/i)).toBeInTheDocument();
		expect(screen.getByText(/the trap is set in #general/i)).toBeInTheDocument();
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
	});
});
