import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { insertToken } from "@/features/welcome/welcome.utils";
import { WelcomePage } from "@/features/welcome/WelcomePage";
import { expectNoViolations } from "@/test/axe";
import { goodbyeConfig, welcomeConfig } from "@/test/fixtures/community";
import { asksBeforeUnload } from "@/test/leaving";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage() {
	return renderWithProviders(<WelcomePage />, {
		path: "/guilds/:guildId/welcome",
		route: `/guilds/${GUILD}/welcome`,
	});
}

function capturePatch(): { body: unknown; sent: number } {
	const captured: { body: unknown; sent: number } = { body: undefined, sent: 0 };
	server.use(
		http.patch("/api/guilds/:guildId/welcome", async ({ request }) => {
			captured.body = await request.json();
			captured.sent += 1;
			return HttpResponse.json(welcomeConfig);
		}),
	);
	return captured;
}

describe("insertToken", () => {
	/** A blurred textarea reports no caret, and dropping the token entirely would look broken. */
	it("inserts at the caret, and appends when there is none or it is out of range", () => {
		expect(insertToken("Hello  there", "{user}", 6)).toBe("Hello {user} there");
		expect(insertToken("Hello", "{user}", null)).toBe("Hello{user}");
		expect(insertToken("Hi", "{user}", 99)).toBe("Hi{user}");
	});
});

describe("the welcome page", () => {
	/** A greeting nobody can see is the failure this screen exists to prevent. */
	it("marks a channel the bot cannot post in as unusable", async () => {
		renderPage();
		const greeting = await screen.findByRole("region", { name: "Greeting" });

		expect(within(greeting).getByRole("option", { name: /locked/i })).toBeDisabled();
	});

	it("renders Discord's marks rather than showing the asterisks", async () => {
		renderPage();

		const preview = await screen.findByRole("region", { name: "Greeting" });

		const name = within(preview).getByText("Test Server");
		expect(name).toHaveClass("font-bold");
		expect(name.closest("p")?.textContent).not.toContain("**");
	});

	/** The template is the one field that is typed, so it must not save on every keystroke. */
	it("saves the message only once it is committed", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();

		renderPage();
		const box = await screen.findByLabelText("Message");
		await user.clear(box);
		await user.type(box, "Hello!");

		expect(captured.body).toBeUndefined();

		await user.click(screen.getByRole("button", { name: /save message/i }));

		await waitFor(() => {
			expect(captured.body).toEqual({ message: "Hello!" });
		});
		// Pressing Save left the field first, and that saved it too, so every press was two writes.
		expect(captured.sent).toBe(1);
	});

	/** Leaving the field saved it with everything after the `<` cut off, over the message members were being sent. */
	it("saves nothing holding HTML, and asks before the tab is closed on it", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();

		renderPage();
		const box = await screen.findByLabelText("Message");
		await user.clear(box);
		await user.type(box, "Read this if your rank x<y today");
		await user.click(document.body);

		expect(box).toHaveValue("Read this if your rank x<y today");
		expect(screen.getByRole("button", { name: /save message/i })).toBeDisabled();
		expect(captured.sent).toBe(0);
		expect(asksBeforeUnload()).toBe(true);
	});

	/** Leaving the field for Discard saved what was typed before Discard threw it away. */
	it("saves nothing when the edit is discarded", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();

		renderPage();
		const box = await screen.findByLabelText("Message");
		await user.clear(box);
		await user.type(box, "Hello!");
		await user.click(screen.getByRole("button", { name: /discard/i }));
		await user.click(document.body);

		expect(box).toHaveValue(welcomeConfig.message);
		expect(captured.sent).toBe(0);
	});

	it("tries a draft without putting it live", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		const tried = jest.fn();
		server.use(
			http.post("/api/guilds/:guildId/test-post", async ({ request }) => {
				tried(await request.json());
				return new HttpResponse(null, { status: 204 });
			}),
		);

		renderPage();
		const box = await screen.findByLabelText("Message");
		await user.clear(box);
		await user.type(box, "Hello!");
		await user.click(screen.getAllByRole("button", { name: /send me a test/i })[0]!);
		fireEvent.blur(box);

		await waitFor(() => {
			expect(tried).toHaveBeenCalledWith(expect.objectContaining({ message: "Hello!" }));
		});
		expect(captured.sent).toBe(0);
		expect(screen.getByRole("button", { name: /save message/i })).toBeInTheDocument();
	});

	it("refuses to save a message longer than Discord accepts", async () => {
		const user = userEvent.setup();
		renderPage();

		const box = await screen.findByLabelText("Message");
		await user.clear(box);
		// Pasting rather than typing, or the test spends a second and a half on keystrokes.
		await user.click(box);
		await user.paste("x".repeat(1_501));

		expect(await screen.findByText(/longer than Discord will accept/i)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /save message/i })).toBeNull();
	});

	/** A switch that stays on while the server said no is a lie; one that flips back must say why. */
	it("puts the switch back and says why when the server refuses", async () => {
		const user = userEvent.setup();
		server.use(
			http.patch("/api/guilds/:guildId/welcome", async () => {
				await delay(20);
				return HttpResponse.json(
					{ error: { code: "missing_manage_guild", message: "You need Manage Server in that server." } },
					{ status: 403 },
				);
			}),
		);

		renderPage();
		const toggle = await screen.findByRole("switch", { name: /greet new members/i });
		await user.click(toggle);

		await waitFor(() => {
			expect(toggle).toBeChecked();
		});
		const refusal = await screen.findByText(/need manage server/i);
		const next = screen.getAllByRole("group", { name: "Sent as" })[0]!;
		expect(refusal.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
	});

	/** Every control the API would refuse without a channel is disabled instead, or the page hands out 400s nobody expected. */
	it("gates everything on the channel, rather than letting the API refuse it", async () => {
		server.use(
			http.get("/api/guilds/:guildId/welcome", () =>
				HttpResponse.json({ ...welcomeConfig, channelId: null, enabled: false }),
			),
		);

		renderPage();

		expect(await screen.findByRole("switch", { name: /greet new members/i })).toBeDisabled();
		expect(screen.getByRole("radio", { name: /card/i })).toBeDisabled();
		expect(screen.getByLabelText("Message")).toBeDisabled();
		expect(screen.getByText(/^The greeting has no channel yet, so new members are not greeted\./)).toBeInTheDocument();
	});
});

describe("the goodbye card", () => {
	function captureGoodbye(): { body: unknown } {
		const captured: { body: unknown } = { body: undefined };
		server.use(
			http.patch("/api/guilds/:guildId/goodbye", async ({ request }) => {
				captured.body = await request.json();
				return HttpResponse.json(goodbyeConfig);
			}),
		);
		return captured;
	}

	const card = () => screen.findByRole("region", { name: "Goodbye" });

	/** Two "Sent as" groups on one page must not share a radio name, or choosing one clears the other. */
	it("keeps its style apart from the greeting's", async () => {
		const user = userEvent.setup();
		const captured = captureGoodbye();

		renderPage();
		await user.click(within(await card()).getByRole("radio", { name: /embed/i }));

		await waitFor(() => {
			expect(captured.body).toEqual({ style: "embed" });
		});
		expect(
			within(screen.getByRole("region", { name: "Greeting" })).getByRole("radio", { name: /image card/i }),
		).toBeChecked();
	});

	/** The bot refuses to switch on with no channel, so the page disables it rather than collecting a 400. */
	it("gates everything on the channel", async () => {
		server.use(
			http.get("/api/guilds/:guildId/goodbye", () =>
				HttpResponse.json({ ...goodbyeConfig, channelId: null, enabled: false }),
			),
		);

		renderPage();
		const goodbye = await card();

		expect(within(goodbye).getByRole("switch", { name: /say goodbye/i })).toBeDisabled();
		expect(within(goodbye).getByLabelText("Goodbye message")).toBeDisabled();
		expect(within(goodbye).getByText("Pick a channel first.")).toBeInTheDocument();
	});

	/** A goodbye that would never arrive has to say so, or the switch reads as working. */
	it("warns when the bot cannot post in the channel", async () => {
		server.use(http.get("/api/guilds/:guildId/goodbye", () => HttpResponse.json({ ...goodbyeConfig, canSend: false })));

		renderPage();

		expect(within(await card()).getByText(/can’t post in that channel/i)).toBeInTheDocument();
	});

	it("says why when the server refuses", async () => {
		const user = userEvent.setup();
		server.use(
			http.patch("/api/guilds/:guildId/goodbye", () =>
				HttpResponse.json(
					{ error: { code: "bad_request", message: "Pick a channel for the goodbye first." } },
					{ status: 400 },
				),
			),
		);

		renderPage();
		const goodbye = await card();
		await user.click(within(goodbye).getByRole("switch", { name: /say goodbye/i }));

		expect(await within(goodbye).findByText(/pick a channel for the goodbye first/i)).toBeInTheDocument();
		expect(within(goodbye).getByRole("switch", { name: /say goodbye/i })).toBeChecked();
	});

	/** It reads on its own, so a failure here must leave the greeting usable. */
	it("fails on its own, leaving the greeting working", async () => {
		server.use(http.get("/api/guilds/:guildId/goodbye", () => HttpResponse.json({}, { status: 500 })));

		renderPage();

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: /greet new members/i })).toBeEnabled();
	});
});

describe("WelcomePage accessibility", () => {
	it("has no automatically detectable violations", async () => {
		const { container } = renderPage();
		await screen.findByRole("switch", { name: /greet new members/i });
		await screen.findByRole("switch", { name: /say goodbye/i });

		await expectNoViolations(container);
	});
});
