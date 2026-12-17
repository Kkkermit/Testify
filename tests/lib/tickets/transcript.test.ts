import { ExportReturnType, generateFromMessages } from "discord-html-transcripts";
import { ChannelType, Collection, type Message, MessageType, type TextChannel } from "discord.js";
import { linkScheme, withSafeLinks } from "@lib/tickets/transcript.util";

const channel = {
	id: "400000000000000009",
	name: "ticket-0007",
	type: ChannelType.GuildText,
	topic: null,
	isDMBased: () => false,
	isThread: () => false,
	isVoiceBased: () => false,
	guild: { name: "Server", iconURL: () => null, roles: { fetch: () => Promise.resolve(null) } },
	client: { channels: { fetch: () => Promise.resolve(null) }, users: { fetch: () => Promise.resolve(null) } },
} as unknown as TextChannel;

function written(content: string): Message {
	return {
		id: "500000000000000001",
		type: MessageType.Default,
		system: false,
		author: {
			id: "100000000000000001",
			username: "sam",
			displayName: "sam",
			bot: false,
			system: false,
			flags: null,
			displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
		},
		member: null,
		content,
		embeds: [],
		attachments: new Collection(),
		components: [],
		reactions: { cache: new Collection() },
		stickers: new Collection(),
		createdAt: new Date(0),
		createdTimestamp: 0,
		editedAt: null,
		editedTimestamp: null,
		reference: null,
		interaction: null,
		hasThread: false,
		thread: null,
		mentions: { everyone: false, users: new Collection(), roles: new Collection() },
		pinned: false,
		webhookId: null,
		poll: null,
		flags: { has: () => false },
		channel,
		guild: channel.guild,
		messageSnapshots: new Collection(),
	} as unknown as Message;
}

async function transcriptOf(content: string): Promise<string> {
	const html = await generateFromMessages([written(content)], channel, {
		returnType: ExportReturnType.String,
		poweredBy: false,
	});
	return withSafeLinks(html);
}

function links(html: string): string[] {
	return [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((match) => match[1] ?? "");
}

describe("a ticket transcript", () => {
	// React 18 warns about the very link this guards against while rendering it.
	beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
	afterEach(() => jest.restoreAllMocks());

	/** The renderer turns `<scheme:/…>` into a live link, so a member could leave script for staff to click. */
	it("keeps no script link a member typed in the ticket", async () => {
		const html = await transcriptOf("logs here <javascript://%0Aalert(document.domain)>");

		expect(links(html)).toEqual(["#"]);
		expect(html).not.toMatch(/href="\s*javascript:/i);
	});

	it("keeps a web link working", async () => {
		const html = await transcriptOf("see <https://discord.com/terms>");

		expect(links(html)).toEqual(["https://discord.com/terms"]);
	});
});

describe("withSafeLinks", () => {
	it.each([
		["javascript:alert(1)"],
		["JaVaScRiPt:alert(1)"],
		["java\tscript:alert(1)"],
		["\u0001 javascript:alert(1)"],
		["&#106;avascript:alert(1)"],
		["javascript&#x3a;alert(1)"],
		["data:text/html,hi"],
		["vbscript:msgbox(1)"],
	])("points %j nowhere", (url) => {
		expect(withSafeLinks(`<a href="${url}">x</a><img src="${url}"/>`)).toBe('<a href="#">x</a><img src="#"/>');
	});

	it.each([["https://discord.com/a?b=1&amp;c=2"], ["http://example.com"], ["mailto:a@b.c"], ["#m-1"], ["/relative"]])(
		"leaves %j alone",
		(url) => {
			const html = `<a href="${url}">x</a>`;
			expect(withSafeLinks(html)).toBe(html);
		},
	);

	/** A literal `&#106;` typed by somebody is escaped to `&amp;#106;`, which a browser never reads as a letter. */
	it("reads an escaped ampersand as the text it is", () => {
		const html = '<a href="&amp;#106;avascript:x">x</a>';
		expect(withSafeLinks(html)).toBe(html);
	});
});

describe("linkScheme", () => {
	it("is null for a relative address", () => {
		expect(linkScheme("/tickets")).toBeNull();
		expect(linkScheme("#top")).toBeNull();
	});
});
