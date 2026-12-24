import { AuditLogEvent } from "discord.js";
import { type AuditAct } from "@lib/moderation/auditActs.util";
import { type AuditEntry, auditPost } from "@lib/moderation/auditPost.util";
import { buttonsOf, componentCountOf, duplicateIds, textOf } from "@tests/helpers/containers";

const USER = "100000000000000001";
const AT = new Date("2026-12-24T12:00:00.000Z").getTime();

const deleted: AuditEntry = {
	event: "messageDelete",
	emoji: "🗑️",
	title: "Message deleted",
	tone: "deleted",
	lines: [
		{ label: "Written by", value: `<@${USER}>` },
		{ label: "In", value: "<#400000000000000001>" },
	],
	quotes: [{ label: "What it said", text: "hello" }],
	ids: { User: USER },
	person: { id: USER, bot: false, is: "here" },
};

const act = (more: Partial<AuditAct> = {}): AuditAct => ({
	action: AuditLogEvent.MessageDelete,
	targetId: USER,
	by: { id: "100000000000000002", name: "man_dy" },
	reason: "off *topic*",
	channelId: null,
	rule: null,
	changes: {},
	...more,
});

const drawn = (entry: Partial<AuditEntry> = {}, context: { act?: AuditAct; screenUrl?: string } = {}) =>
	auditPost({ ...deleted, ...entry }, { at: AT, act: context.act ?? null, screenUrl: context.screenUrl ?? null });

const labels = (rendered: ReturnType<typeof auditPost>): unknown[] => buttonsOf(rendered).map(({ label }) => label);

describe("an audit log post", () => {
	it("says who and why straight after what it happened to, and when, with the ids to copy", () => {
		const text = textOf(drawn({}, { act: act() }));

		expect(text).toMatch(/Written by.*\n.*Done by:\*\* <@100000000000000002> \(man\\_dy\)\n.*off \\\*topic\\\*\n.*In/);
		expect(text).toContain(`<t:${String(AT / 1_000)}:f>`);
		expect(text).toContain(`User \`${USER}\``);
	});

	it("names nobody when Discord did not say, and AutoMod's rule when that acted", () => {
		expect(textOf(drawn())).not.toContain("Done by");
		expect(textOf(drawn({}, { act: act({ rule: "Bad words" }) }))).toContain("AutoMod, for the rule Bad words");
	});

	it("takes what the audit entry teaches it, so somebody kicked is not said to have left", () => {
		const text = textOf(drawn({ knowing: () => ({ title: "Member kicked" }) }, { act: act() }));

		expect(text).toContain("Member kicked");
		expect(text).not.toContain("Message deleted");
	});

	it("quotes what was typed without its markdown, and pings nobody", () => {
		const post = drawn({ quotes: [{ label: "What it said", text: "# @everyone\n**bold**" }] });

		expect(textOf(post)).toContain("> \\# @everyone\n> \\*\\*bold\\*\\*");
		expect(post).toMatchObject({ allowedMentions: { parse: [] } });
	});

	/** Discord refuses the whole message past 4,000 characters of text together or 40 components, so nothing is logged. */
	it("fits Discord's limits however much was typed", () => {
		const nasty = ["*_`~|>#[]()\\".repeat(400), "\n".repeat(4_000), "> \n".repeat(1_300), "漢👩‍👩‍👧‍👦".repeat(700)];

		for (const text of nasty) {
			const post = drawn(
				{
					lines: Array.from({ length: 30 }, (_, at) => ({ label: `Line ${String(at)}`, value: text.slice(0, 1_000) })),
					quotes: [
						{ label: "Before", text },
						{ label: "After", text },
					],
					thumbnail: { url: "https://cdn.discordapp.com/a.png", alt: text },
				},
				{ act: act({ reason: text }), screenUrl: "https://testify.example.com/guilds/1" },
			);

			expect(textOf(post).length).toBeLessThanOrEqual(4_000);
			expect(componentCountOf(post)).toBeLessThanOrEqual(40);
			expect(textOf(post)).toContain("**After**");
		}
	});

	it("gives a short edit's unused room to the longer side", () => {
		const text = "a".repeat(3_000);
		const post = drawn({
			quotes: [
				{ label: "Before", text },
				{ label: "After", text: "short" },
			],
		});

		expect(textOf(post)).toContain(text);
	});

	it("offers what makes sense for the person: a bot or somebody gone is not warned, a banned one is unbanned", () => {
		const person = (is: "here" | "gone" | "banned", bot = false): unknown[] =>
			labels(drawn({ person: { id: USER, bot, is } }));

		expect(person("here")).toEqual(["Member info", "Cases", "Warn", "Time out"]);
		expect(person("here", true)).toEqual(["Member info", "Cases"]);
		expect(person("gone")).toEqual(["Member info", "Cases"]);
		expect(person("banned")).toEqual(["Member info", "Cases", "Unban"]);
	});

	it("links to where it happened, and to the dashboard only when told an address Discord would take", () => {
		const jump = { label: "Go to the channel", url: "https://discord.com/channels/1/2" };
		expect(labels(drawn({ jump })).slice(4)).toEqual(["Go to the channel"]);

		const linked = drawn({ jump }, { screenUrl: "https://testify.example.com/guilds/1" });
		expect(labels(linked).slice(4)).toEqual(["Go to the channel", "Open in the dashboard"]);
		expect(duplicateIds(linked)).toEqual([]);
	});
});
