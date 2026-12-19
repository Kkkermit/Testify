import { readTranscriptFile } from "@lib/tickets/transcript.util";
import { transcriptHtml } from "@lib/tickets/transcriptHtml.util";
import { type TicketTranscript, type TranscriptMessage } from "@testify/shared";

const OWNER = "100000000000000002";
const STAFF = "100000000000000001";
const ROLE = "300000000000000003";

function message(overrides: Partial<TranscriptMessage> = {}): TranscriptMessage {
	return {
		id: "500000000000000001",
		authorId: OWNER,
		createdAt: "2026-10-25T10:01:00.000Z",
		editedAt: null,
		content: "hello",
		attachments: [],
		embeds: [],
		stickers: [],
		replyTo: null,
		...overrides,
	};
}

function transcript(messages: TranscriptMessage[], overrides: Partial<TicketTranscript> = {}): TicketTranscript {
	return {
		version: 1,
		guildId: "900000000000000001",
		guildName: "Pixel Harbour",
		ticketId: "d4e5f6",
		channelName: "ticket-kate",
		ownerId: OWNER,
		openedAt: "2026-10-25T10:00:00.000Z",
		closedAt: "2026-10-25T11:30:00.000Z",
		closedById: STAFF,
		claimedById: null,
		earlierLeftOut: false,
		people: {
			[OWNER]: { name: "kate", avatar: "https://cdn.discordapp.com/avatars/1/a.webp", bot: false },
			[STAFF]: { name: "sam", avatar: null, bot: false },
		},
		roles: { [ROLE]: { name: "Support", color: 0x3498db } },
		channels: {},
		messages,
		...overrides,
	};
}

interface Tag {
	name: string;
	attributes: Map<string, string>;
}

/**
 * Every tag in the page. What people typed is escaped, so each `<` left in the file is one the renderer wrote, and
 * anything that got through unescaped shows up here as a tag or an attribute the renderer never writes.
 */
function tags(html: string): Tag[] {
	return [...html.matchAll(/<\/?([a-zA-Z][\w-]*)([^>]*)>/g)].map(([, name = "", rest = ""]) => ({
		name: name.toLowerCase(),
		attributes: new Map([...rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key = "", value = ""]) => [key, value])),
	}));
}

const RENDERER_TAGS = new Set(
	"html head meta title style body header h1 dl dt dd main p section img span div strong em u s code pre blockquote small a time br".split(
		" ",
	),
);
const RENDERER_ATTRIBUTES = new Set(
	"lang charset http-equiv content name class id href rel target src alt title style tabindex type".split(" "),
);

const attributeValues = (html: string, tag: string, attribute: string): string[] =>
	tags(html)
		.filter((each) => each.name === tag && each.attributes.has(attribute))
		.map((each) => each.attributes.get(attribute) ?? "");

const textOf = (html: string, className: string): string[] =>
	[...html.matchAll(new RegExp(`class="${className}"[^>]*>([^<]*)<`, "g"))].map(([, text = ""]) => text);

describe("transcriptHtml", () => {
	/** A member who writes markup in a ticket must not get it run by whoever opens the transcript. */
	it("shows what people typed as text, never as markup", () => {
		const hostile =
			'<img src=x onerror="alert(1)"><script>alert(2)</script></script><a href="javascript:alert(3)">x</a>';
		const html = transcriptHtml(
			transcript([message({ content: hostile })], {
				guildName: '<b onmouseover="alert(4)">x</b>',
				ticketId: '"><svg onload=alert(6)>',
				people: { [OWNER]: { name: '"><svg onload=alert(5)>', avatar: null, bot: false } },
			}),
		);

		const found = tags(html);
		expect(found.filter((tag) => !RENDERER_TAGS.has(tag.name) && tag.name !== "script")).toEqual([]);
		expect(found.flatMap((tag) => [...tag.attributes.keys()]).filter((name) => !RENDERER_ATTRIBUTES.has(name))).toEqual(
			[],
		);
		expect(found.filter((tag) => tag.name === "script" && tag.attributes.size > 0)).toEqual([
			{
				name: "script",
				attributes: new Map([
					["type", "application/json"],
					["id", "testify-transcript"],
				]),
			},
		]);
		expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;script&gt;");
	});

	/** The file is opened straight from Discord, on whatever origin the reader's browser gives it. */
	it("forbids scripts, outside requests and forms in its own policy", () => {
		const [policy] = attributeValues(transcriptHtml(transcript([])), "meta", "content").filter((value) =>
			value.includes("default-src"),
		);

		expect(policy).toContain("default-src 'none'");
		expect(policy).not.toMatch(/script-src|unsafe-eval/);
		expect(policy).toContain("form-action 'none'");
		expect(policy).toContain("base-uri 'none'");
	});

	it("links only to web addresses, and shows only Discord's own pictures", () => {
		const html = transcriptHtml(
			transcript([
				message({
					content: "[safe](https://example.com) [bad](javascript:alert(1)) [data](data:text/html,x)",
					attachments: [
						{ name: "log.txt", url: "javascript:alert(1)", size: 12, contentType: "text/plain" },
						{
							name: "shot.png",
							url: "https://cdn.discordapp.com/attachments/1/2/shot.png",
							size: 2048,
							contentType: null,
						},
					],
					embeds: [
						{
							color: 0xff0000,
							author: null,
							title: "Tracker",
							url: "vbscript:msgbox",
							description: null,
							fields: [],
							footer: null,
							image: "https://tracker.example/pixel.png",
						},
					],
				}),
			]),
		);

		expect(attributeValues(html, "a", "href").filter((href) => !href.startsWith("#"))).toEqual([
			"https://example.com/",
			"https://cdn.discordapp.com/attachments/1/2/shot.png",
		]);
		const hosts = attributeValues(html, "img", "src").map((source) => new URL(source.replace(/&amp;/g, "&")).hostname);
		expect(hosts.length).toBeGreaterThan(0);
		expect(hosts.filter((host) => host !== "cdn.discordapp.com" && host !== "media.discordapp.net")).toEqual([]);
		const newTabs = tags(html).filter((tag) => tag.name === "a" && tag.attributes.get("target") === "_blank");
		expect(newTabs.every((tag) => tag.attributes.get("rel")?.includes("noopener") === true)).toBe(true);
	});

	it("names whoever a mention points at, in the role's colour", () => {
		const html = transcriptHtml(
			transcript([message({ content: `<@${STAFF}> please ask <@&${ROLE}> in <#400000000000000009>` })]),
		);

		expect(textOf(html, "mention")).toEqual(["@sam", "@Support", "#unknown-channel"]);
		expect(html).toContain('<span class="mention" style="color: #3498db">@Support</span>');
	});

	/** Discord draws one header for a run of messages from one person, and so does the transcript. */
	it("groups a run of messages from one person under one name", () => {
		const html = transcriptHtml(
			transcript([
				message({ id: "500000000000000001", createdAt: "2026-10-25T10:01:00.000Z" }),
				message({ id: "500000000000000002", createdAt: "2026-10-25T10:02:00.000Z" }),
				message({ id: "500000000000000003", authorId: STAFF, createdAt: "2026-10-25T10:03:00.000Z" }),
				message({ id: "500000000000000004", authorId: STAFF, createdAt: "2026-10-25T10:30:00.000Z" }),
			]),
		);

		const groups = html.split('<section class="group">').slice(1);
		expect(groups.map((group) => group.split('class="message"').length - 1)).toEqual([2, 1, 1]);
	});

	it("shows what a reply answers, and says so when that message is not in the transcript", () => {
		const html = transcriptHtml(
			transcript([
				message({ id: "500000000000000001", content: "**my** level reset" }),
				message({ id: "500000000000000002", authorId: STAFF, content: "fixed", replyTo: "500000000000000001" }),
				message({ id: "500000000000000003", authorId: STAFF, content: "and", replyTo: "500000000000000009" }),
			]),
		);

		expect(html).toContain(
			'<a class="reply muted" href="#m500000000000000001">↪ <strong>kate</strong> my level reset</a>',
		);
		expect(html).toContain("a message no longer in this transcript");
	});

	it("says when the earliest messages were left out, and when nothing was written", () => {
		const notes = (data: TicketTranscript) => textOf(transcriptHtml(data), "note");

		expect(notes(transcript([message()], { earlierLeftOut: true }))).toEqual([
			expect.stringContaining("earliest are left out"),
		]);
		expect(notes(transcript([]))).toEqual(["Nobody wrote anything in this ticket."]);
		expect(notes(transcript([message()]))).toEqual([]);
	});

	/** The dashboard reads the transcript back out of the same file the bot posted. */
	it("carries its data for the dashboard to read back", () => {
		const data = transcript([message({ content: "</script><!-- \u2028" })]);

		expect(readTranscriptFile(transcriptHtml(data))).toEqual(data);
	});

	it("follows the reader's light or dark setting", () => {
		expect(transcriptHtml(transcript([]))).toContain("prefers-color-scheme: dark");
	});
});
