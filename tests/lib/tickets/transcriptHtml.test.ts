import { readTranscriptFile } from "@lib/tickets/transcript.util";
import { transcriptHtml } from "@lib/tickets/transcriptHtml.util";
import { imageKey, type TicketTranscript, type TranscriptImages, type TranscriptMessage } from "@testify/shared";

const OWNER = "100000000000000002";
const STAFF = "100000000000000001";
const BOT = "200000000000000001";
const ROLE = "300000000000000003";
const AVATAR = "https://cdn.discordapp.com/avatars/100000000000000002/a.webp?size=64";
const SHOT = "https://cdn.discordapp.com/attachments/1/2/shot.png?ex=1&is=2&hm=3";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

function message(overrides: Partial<TranscriptMessage> = {}): TranscriptMessage {
	return {
		id: "500000000000000001",
		authorId: OWNER,
		createdAt: "2026-10-25T10:01:00.000Z",
		editedAt: null,
		kind: "default",
		content: "hello",
		command: null,
		attachments: [],
		embeds: [],
		components: [],
		reactions: [],
		stickers: [],
		replyTo: null,
		reply: null,
		mentionsEveryone: false,
		...overrides,
	};
}

function transcript(messages: TranscriptMessage[], overrides: Partial<TicketTranscript> = {}): TicketTranscript {
	return {
		version: 1,
		guildId: "900000000000000001",
		guildName: "Pixel Harbour",
		guildIcon: null,
		ticketId: "d4e5f6",
		channelName: "ticket-kate",
		ownerId: OWNER,
		openedAt: "2026-10-25T10:00:00.000Z",
		closedAt: "2026-10-25T11:30:00.000Z",
		closedById: STAFF,
		claimedById: null,
		earlierLeftOut: false,
		people: {
			[OWNER]: { name: "kate", username: "kate", avatar: AVATAR, bot: false, color: 0xe91e63 },
			[STAFF]: { name: "sam", username: "sam", avatar: null, bot: false, color: 0 },
			[BOT]: { name: "Testify", username: "Testify", avatar: null, bot: true, color: 0 },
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
 * Every tag in the page; typed text is escaped, so each `<` left in the file is one the renderer wrote, and a tag or
 * an attribute the renderer never writes is one that got through.
 */
function tags(html: string): Tag[] {
	return [...html.matchAll(/<\/?([a-zA-Z][\w-]*)([^>]*)>/g)].map(([, name = "", rest = ""]) => ({
		name: name.toLowerCase(),
		attributes: new Map([...rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, key = "", value = ""]) => [key, value])),
	}));
}

const RENDERER_TAGS = new Set(
	"html head meta title style body header h1 h2 dl dt dd main footer p div span img a strong em u s code pre blockquote small time br hr label input".split(
		" ",
	),
);
const RENDERER_ATTRIBUTES = new Set(
	"lang charset http-equiv content name class id href rel target src alt title style type role aria-label aria-hidden loading".split(
		" ",
	),
);

const attributeValues = (html: string, tag: string, attribute: string): string[] =>
	tags(html)
		.filter((each) => each.name === tag && each.attributes.has(attribute))
		.map((each) => each.attributes.get(attribute) ?? "");

const page = (data: TicketTranscript, images: TranscriptImages = {}): string => transcriptHtml(data, images);

describe("transcriptHtml", () => {
	/** A member who writes markup in a ticket must not get it run by whoever opens the transcript. */
	it("shows what people typed as text, never as markup", () => {
		const hostile =
			'<img src=x onerror="alert(1)"><script>alert(2)</script></script><a href="javascript:alert(3)">x</a>';
		const html = page(
			transcript(
				[
					message({
						content: hostile,
						attachments: [
							{
								name: '"><svg onload=alert(7)>',
								url: SHOT,
								size: 1,
								contentType: "text/plain",
								width: null,
								height: null,
								description: null,
								spoiler: false,
							},
						],
						components: [{ type: "text", content: hostile }],
						reactions: [{ emoji: { id: null, name: "<b>x</b>", animated: false }, count: 1 }],
					}),
					message({ id: "500000000000000002", kind: "thread", content: hostile }),
				],
				{
					guildName: '<b onmouseover="alert(4)">x</b>',
					ticketId: '"><svg onload=alert(6)>',
					channelName: "</title><script>alert(8)</script>",
					people: { [OWNER]: { name: '"><svg onload=alert(5)>', username: "x", avatar: null, bot: false, color: 0 } },
				},
			),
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
		const [policy] = attributeValues(page(transcript([])), "meta", "content").filter((value) =>
			value.includes("default-src"),
		);

		expect(policy).toContain("default-src 'none'");
		expect(policy).not.toMatch(/script-src|unsafe-eval|connect-src|\*/);
		expect(policy).toContain("form-action 'none'");
		expect(policy).toContain("base-uri 'none'");
		expect(policy).toMatch(/img-src data: https:\/\/cdn\.discordapp\.com /);
	});

	it("links only to web addresses, and shows only Discord's own pictures", () => {
		const html = page(
			transcript([
				message({
					content: "[safe](https://example.com) [bad](javascript:alert(1)) [data](data:text/html,x)",
					attachments: [
						{
							name: "log.txt",
							url: "javascript:alert(1)",
							size: 12,
							contentType: "text/plain",
							width: null,
							height: null,
							description: null,
							spoiler: false,
						},
						{
							name: "tracker.png",
							url: "https://tracker.example/p.png",
							size: 1,
							contentType: "image/png",
							width: 10,
							height: 10,
							description: null,
							spoiler: false,
						},
					],
					embeds: [
						{
							color: 0xff0000,
							author: { name: "Tracker", url: "vbscript:msgbox", icon: "https://tracker.example/icon.png" },
							title: "Tracker",
							url: "vbscript:msgbox",
							description: null,
							fields: [],
							image: { url: "https://tracker.example/pixel.png", width: null, height: null },
							thumbnail: null,
							footer: null,
							timestamp: null,
						},
					],
					components: [
						{
							type: "row",
							items: [
								{
									type: "button",
									label: "Go",
									style: "link",
									emoji: null,
									url: "javascript:alert(9)",
									disabled: false,
								},
							],
						},
					],
				}),
			]),
		);

		expect(attributeValues(html, "a", "href").filter((href) => !href.startsWith("#"))).toEqual([
			"https://example.com/",
			"https://tracker.example/p.png",
		]);
		const hosts = attributeValues(html, "img", "src").map((source) => new URL(source.replace(/&amp;/g, "&")).hostname);
		expect(hosts.filter((host) => !host.endsWith("discordapp.com") && !host.endsWith("discordapp.net"))).toEqual([]);
		const newTabs = tags(html).filter((tag) => tag.name === "a" && tag.attributes.get("target") === "_blank");
		expect(newTabs.every((tag) => tag.attributes.get("rel")?.includes("noopener") === true)).toBe(true);
	});

	/** A screenshot's Discord link stops working within a day, so the page draws the copy saved in the file. */
	it("draws a saved picture from the file, once in its stylesheet however often it appears", () => {
		const face = "data:image/png;base64,ZmFjZQ==";
		const images = { [imageKey(SHOT)]: PNG, [imageKey(AVATAR)]: face };
		const html = page(
			transcript([
				message({
					attachments: [
						{
							name: "shot.png",
							url: SHOT,
							size: 1,
							contentType: "image/png",
							width: 800,
							height: 400,
							description: "My rank",
							spoiler: false,
						},
					],
				}),
				message({ id: "500000000000000002", createdAt: "2026-10-25T10:30:00.000Z" }),
			]),
			images,
		);

		expect([html.split(PNG).length, html.split(face).length]).toEqual([2, 2]);
		expect(html).toContain(`class="pic p-${imageKey(SHOT)} attachment-picture" role="img" aria-label="My rank"`);
		expect(html.match(new RegExp(`p-${imageKey(AVATAR)} avatar`, "g"))).toHaveLength(2);
		expect(attributeValues(html, "img", "src")).toEqual([]);
		expect(readTranscriptFile(html)?.images).toEqual(images);
	});

	/** A copy that is not a plain picture is never written to the stylesheet, so the page must not point at it either. */
	it("draws a picture from its Discord address when its saved copy is not a picture", () => {
		const html = page(
			transcript([
				message({
					attachments: [
						{
							name: "shot.png",
							url: SHOT,
							size: 1,
							contentType: "image/png",
							width: 800,
							height: 400,
							description: null,
							spoiler: false,
						},
					],
				}),
			]),
			{ [imageKey(SHOT)]: "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+" },
		);

		expect(html).not.toContain(`p-${imageKey(SHOT)}`);
		expect(attributeValues(html, "img", "src")).toContain(SHOT.replace(/&/g, "&amp;"));
	});

	it("names a person in their role colour, and a bot with its tag", () => {
		const html = page(transcript([message(), message({ id: "500000000000000002", authorId: BOT, content: "hi" })]));

		expect(html).toContain('<span class="name" style="color: #e91e63">kate</span>');
		expect(html).toContain('<span class="name">Testify</span><span class="tag">BOT</span>');
	});

	it("names whoever a mention points at, in the role's colour, and marks a message that pinged everyone", () => {
		const html = page(
			transcript([
				message({ content: `<@${STAFF}> ask <@&${ROLE}> in <#400000000000000009> @everyone`, mentionsEveryone: true }),
			]),
		);

		expect(html).toContain('<span class="mention">@sam</span>');
		expect(html).toContain('<span class="mention" style="color: #3498db; background: #3498db1a">@Support</span>');
		expect(html).toContain('<span class="mention">#unknown-channel</span>');
		expect(html).toContain('<span class="mention">@everyone</span>');
		expect(html).toContain('class="message first mentioned"');
	});

	/** Discord draws one header for a run of messages from one person, and so does the transcript. */
	it("groups a run of messages from one person under one name", () => {
		const html = page(
			transcript([
				message({ id: "500000000000000001", createdAt: "2026-10-25T10:01:00.000Z" }),
				message({ id: "500000000000000002", createdAt: "2026-10-25T10:02:00.000Z" }),
				message({ id: "500000000000000003", authorId: STAFF, createdAt: "2026-10-25T10:03:00.000Z" }),
				message({ id: "500000000000000004", authorId: STAFF, createdAt: "2026-10-25T10:30:00.000Z" }),
			]),
		);

		expect(html.match(/class="message first"/g)).toHaveLength(3);
		expect(html.match(/class="message"/g)).toHaveLength(1);
	});

	it("shows who ran the command a bot's message answers", () => {
		const html = page(transcript([message({ authorId: BOT, content: "", command: { name: "rank", userId: OWNER } })]));

		expect(html).toMatch(/kate<\/span><span class="muted"> used <\/span><span class="command">\/rank<\/span>/);
	});

	it("shows what a reply answers, linked when it is in the transcript and said plainly when it is gone", () => {
		const html = page(
			transcript([
				message({ id: "500000000000000001", content: "**my** level reset" }),
				message({
					id: "500000000000000002",
					authorId: STAFF,
					replyTo: "500000000000000001",
					reply: { authorId: OWNER, content: "**my** level reset" },
				}),
				message({
					id: "500000000000000003",
					authorId: STAFF,
					replyTo: "500000000000000008",
					reply: { authorId: OWNER, content: "old" },
				}),
				message({ id: "500000000000000004", authorId: STAFF, replyTo: "500000000000000009", reply: null }),
			]),
		);

		expect(html).toContain('<a href="#m500000000000000001">my level reset</a>');
		expect(html).toContain("<span>old</span>");
		expect(html).toContain("Original message was deleted");
	});

	it("draws Discord's notices as a line of their own", () => {
		const html = page(
			transcript([
				message({ id: "500000000000000001" }),
				message({ id: "500000000000000002", authorId: STAFF, kind: "pin", content: "", replyTo: "500000000000000001" }),
				message({ id: "500000000000000003", kind: "join", content: "" }),
				message({ id: "500000000000000004", kind: "thread", content: "Refunds" }),
			]),
		);

		expect(html).toContain('sam</span> pinned <a href="#m500000000000000001">a message</a> to this channel.');
		expect(html).toContain("kate</span> joined the server.");
		expect(html).toContain("kate</span> started a thread: <strong>Refunds</strong>");
	});

	it("draws the buttons, a panel's layout and the reactions under a message", () => {
		const html = page(
			transcript([
				message({
					authorId: BOT,
					content: "",
					components: [
						{
							type: "container",
							accent: 0x2ecc71,
							spoiler: false,
							children: [
								{ type: "text", content: "## Resolved" },
								{ type: "separator", divider: true, large: false },
								{
									type: "row",
									items: [
										{
											type: "button",
											label: "Close",
											style: "danger",
											emoji: { id: null, name: "🔒", animated: false },
											url: null,
											disabled: false,
										},
										{
											type: "button",
											label: "Docs",
											style: "link",
											emoji: null,
											url: "https://testify.example/docs",
											disabled: false,
										},
										{ type: "select", placeholder: null, disabled: false },
									],
								},
							],
						},
					],
					reactions: [{ emoji: { id: null, name: "👍", animated: false }, count: 2 }],
				}),
			]),
		);

		expect(html).toContain('<div class="container accented" style="border-left-color: #2ecc71">');
		expect(html).toContain('<span class="heading h2">Resolved</span>');
		expect(html).toContain(
			'<span class="button b-danger"><span class="emoji-text inline">🔒</span><span>Close</span></span>',
		);
		expect(html).toContain('href="https://testify.example/docs"');
		expect(html).toContain("Make a selection");
		expect(html).toContain('<span class="reaction"><span class="emoji-text reaction">👍</span><span>2</span></span>');
	});

	it("hides a spoiler until it is chosen, without a script", () => {
		const html = page(transcript([message({ content: "||secret||" })]));

		expect(html).toContain(
			'<label class="spoiler"><input type="checkbox" aria-label="Spoiler, select to show"><span>secret</span></label>',
		);
	});

	it("draws a message of nothing but emoji large, as Discord does", () => {
		const html = page(
			transcript([
				message({ content: "<:pog:800000000000000001>" }),
				message({ id: "500000000000000002", content: "hi <:pog:800000000000000001>" }),
			]),
		);

		expect(html).toContain('class="emoji jumbo"');
		expect(html).toContain('class="emoji inline"');
	});

	it("says when the earliest messages were left out, and when nothing was written", () => {
		const notes = (data: TicketTranscript) =>
			[...page(data).matchAll(/class="(?:note|start)">([^<]*)</g)].map(([, text = ""]) => text);

		expect(notes(transcript([message()], { earlierLeftOut: true }))).toEqual([
			expect.stringContaining("earliest are left out"),
		]);
		expect(notes(transcript([]))).toEqual([
			"This is the start of the #ticket-kate channel.",
			"Nobody wrote anything in this ticket.",
		]);
	});

	/** The dashboard reads the transcript back out of the same file the bot posted. */
	it("carries its data for the dashboard to read back", () => {
		const data = transcript([message({ content: "</script><!-- \u2028" })]);

		expect(readTranscriptFile(transcriptHtml(data))).toEqual({ transcript: data, images: {} });
	});

	it("follows the reader's light or dark setting", () => {
		expect(page(transcript([]))).toContain("prefers-color-scheme: light");
	});
});
