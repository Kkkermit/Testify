import { type AuditLogConfigResponse, type AuditLogPatch, type ChannelSummary } from "@testify/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AuditLogPage } from "@/features/audit-log/AuditLogPage";
import { expectNoViolations } from "@/test/axe";
import { auditLogConfig, splitAuditLog } from "@/test/fixtures/moderation";
import { someChannels } from "@/test/fixtures/server";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const MOD_LOG = "400000000000000010";
const MEMBER_LOGS = "400000000000000011";

const text = (id: string, name: string): ChannelSummary => ({
	id,
	name,
	kind: "text",
	position: 9,
	parentId: null,
	canSend: true,
});

function renderPage(config: AuditLogConfigResponse = auditLogConfig) {
	server.use(
		http.get("/api/guilds/:guildId/audit-log", () => HttpResponse.json(config)),
		http.get("/api/guilds/:guildId/channels", () =>
			HttpResponse.json([...someChannels, text(MOD_LOG, "mod-log"), text(MEMBER_LOGS, "member-logs")]),
		),
	);
	return renderWithProviders(<AuditLogPage />, {
		path: "/guilds/:guildId/audit-log",
		route: `/guilds/${GUILD}/audit-log`,
	});
}

function capturePatch(answer: AuditLogConfigResponse = auditLogConfig): AuditLogPatch[] {
	const sent: AuditLogPatch[] = [];
	server.use(
		http.patch("/api/guilds/:guildId/audit-log", async ({ request }) => {
			sent.push((await request.json()) as AuditLogPatch);
			return HttpResponse.json(answer);
		}),
	);
	return sent;
}

function refuseWith(message: string): void {
	server.use(
		http.patch("/api/guilds/:guildId/audit-log", () =>
			HttpResponse.json({ error: { code: "invalid", message } }, { status: 400 }),
		),
	);
}

const save = (): HTMLElement => screen.getByRole("button", { name: /save changes/i });
const picker = (name: string | RegExp): HTMLElement => screen.getByRole("combobox", { name });
const openGroup = async (name: string): Promise<HTMLElement> =>
	screen.findByRole("button", { name: new RegExp(`^${name} \\d of \\d events`) });

function asksBeforeUnload(): boolean {
	const event = new Event("beforeunload", { cancelable: true });
	window.dispatchEvent(event);
	return event.defaultPrevented;
}

describe("the audit log page", () => {
	/** Nothing is written until Save, or half a configuration ends up applied. */
	it("writes nothing until Save is pressed, and then only what changed", async () => {
		const user = userEvent.setup();
		const sent = capturePatch();

		renderPage();
		await user.click(await openGroup("Messages"));
		await user.click(screen.getByRole("checkbox", { name: /message edited/i }));
		expect(sent).toEqual([]);

		await user.click(save());

		await waitFor(() => {
			expect(sent).toEqual([{ events: { messageUpdate: true } }]);
		});
	});

	/** The draft is held until Save, so leaving with it unsaved has to be asked about. */
	it("asks before leaving with changes unsaved, and not once they are discarded", async () => {
		const user = userEvent.setup();
		renderPage();

		await user.click(await screen.findByRole("checkbox", { name: "Roles" }));
		expect(asksBeforeUnload()).toBe(true);

		await user.click(screen.getByRole("button", { name: /discard/i }));
		expect(asksBeforeUnload()).toBe(false);
	});

	/** One checkbox per part of the server, so eighteen events are five decisions rather than eighteen. */
	it("ticks a whole group at once, and leaves the others alone", async () => {
		const user = userEvent.setup();
		renderPage();

		await user.click(await screen.findByRole("checkbox", { name: "Roles" }));

		expect(await openGroup("Roles")).toHaveTextContent("3 of 3 events");
		expect(await openGroup("Messages")).toHaveTextContent("1 of 2 events");
	});

	/** The `all` shorthand is the difference between logging future events and being frozen at today's list. */
	it("says that a full selection covers events added later, and will not save an empty one", async () => {
		const user = userEvent.setup();
		renderPage();

		await user.click(await screen.findByRole("button", { name: /select all/i }));
		expect(screen.getByText(/added in a future update/i)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /clear all/i }));
		expect(screen.getByText(/at least one event/i)).toBeInTheDocument();
		expect(save()).toBeDisabled();
	});

	it("shows nothing but the switch while the log is off, and needs a main channel to turn it on", async () => {
		const user = userEvent.setup();
		renderPage({ ...splitAuditLog, enabled: false, channelId: null, routes: [], problems: [] });

		const record = await screen.findByRole("switch", { name: /record server events/i });
		expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

		await user.click(record);
		expect(save()).toBeDisabled();

		await user.selectOptions(picker(/main channel/i), "#mod-log");
		expect(save()).toBeEnabled();
	});

	it("gives a group its own channel without touching the main one, and says where the rest go", async () => {
		const user = userEvent.setup();
		const sent = capturePatch();
		renderPage();

		await user.selectOptions(await screen.findByRole("combobox", { name: "Channel for Members" }), "#member-logs");
		expect(picker("Channel for Roles")).toHaveDisplayValue("#general · Same as the main channel");
		await user.click(save());

		await waitFor(() => {
			expect(sent).toEqual([{ routes: [{ scope: "Members", channelId: MEMBER_LOGS }] }]);
		});
	});

	/** Eighteen more pickers would bury the five that matter, so an event's is asked for, and takes the focus. */
	it("offers an event a channel of its own only when asked, and names it once the group is closed", async () => {
		const user = userEvent.setup();
		renderPage();

		const members = await openGroup("Members");
		await user.click(members);
		expect(screen.queryByRole("combobox", { name: /member banned/i })).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Own channel Member banned" }));
		const own = picker("Channel for Member banned");
		expect(own).toHaveFocus();
		expect(own).toHaveDisplayValue("#general · Same as Members");

		await user.selectOptions(own, "#mod-log");
		await user.click(members);
		expect(screen.getByText("Member banned goes to #mod-log")).toBeInTheDocument();
	});

	/** The answer to a save, or somebody else's change arriving, used to take every edit not saved yet with it. */
	it("keeps what was edited while a save was on its way", async () => {
		const user = userEvent.setup();
		let answer = (): void => undefined;
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		const saved = { ...auditLogConfig, routes: [{ scope: "Members" as const, channelId: MEMBER_LOGS }] };
		renderPage();
		const roles = await screen.findByRole("checkbox", { name: "Roles" });

		server.use(
			http.patch("/api/guilds/:guildId/audit-log", async () => {
				await answered;
				return HttpResponse.json(saved);
			}),
			http.get("/api/guilds/:guildId/audit-log", () => HttpResponse.json(saved)),
		);
		await user.selectOptions(picker("Channel for Members"), "#member-logs");
		await user.click(save());
		await user.click(roles);
		answer();

		await waitFor(() => {
			expect(save()).toBeEnabled();
		});
		expect(roles).toBeChecked();
		expect(picker(/^Channel for Members/)).toHaveDisplayValue("#member-logs");
	});

	/** A channel that broke since is a warning, never a reason to refuse the rest of the page. */
	it("marks each channel losing logs until another is picked, and still saves everything else", async () => {
		const user = userEvent.setup();
		const sent = capturePatch(splitAuditLog);
		renderPage(splitAuditLog);

		const members = await screen.findByRole("group", { name: "Members" });
		expect(await openGroup("Members")).toHaveAttribute("aria-expanded", "true");
		expect(within(members).getByText(/can’t post in #locked.*Send Messages, Embed Links/)).toBeInTheDocument();
		expect(within(members).getByText(/This channel was deleted/)).toBeInTheDocument();
		expect(screen.getByText(/can’t say who made a change until Testify has the View Audit Log/)).toBeInTheDocument();

		await user.click(screen.getByRole("checkbox", { name: "Roles" }));
		await user.click(save());
		await waitFor(() => {
			expect(sent.map((patch) => Object.keys(patch))).toEqual([["events"]]);
		});

		await user.selectOptions(picker(/^Channel for Members/), "#member-logs");
		expect(within(members).queryByText(/can’t post in #locked/)).not.toBeInTheDocument();
	});

	it("puts a refusal beside the picker it is about, until another channel is picked there", async () => {
		const user = userEvent.setup();
		refuseWith("I need these permissions in #member-logs: Embed Links");
		renderPage();

		await user.selectOptions(await screen.findByRole("combobox", { name: /main channel/i }), "#mod-log");
		await user.selectOptions(picker("Channel for Members"), "#member-logs");
		await user.click(save());

		const members = screen.getByRole("group", { name: "Members" });
		expect(await within(members).findByRole("alert")).toHaveTextContent(/#member-logs: Embed Links/);

		await user.selectOptions(picker(/^Channel for Members/), "#general");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	/** The test reads what is saved, so sending it with a change pending would test something else. */
	it("sends a test only once everything is saved, and says what arrived in each channel", async () => {
		const user = userEvent.setup();
		renderPage();

		await user.click(await screen.findByRole("checkbox", { name: "Roles" }));
		const send = screen.getByRole("button", { name: /send a test/i });
		expect(send).toBeDisabled();
		expect(send).toHaveAccessibleDescription(/save your changes first/i);

		await user.click(screen.getByRole("button", { name: /discard/i }));
		await user.click(send);

		expect(await screen.findByText("Arrived in #general.")).toBeInTheDocument();
		expect(screen.getByText(/Didn’t arrive in #locked\. .*Send Messages/)).toBeInTheDocument();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const user = userEvent.setup();
		const { container } = renderPage(splitAuditLog);
		await user.click(await openGroup("Messages"));

		await expectNoViolations(container);
	});
});
