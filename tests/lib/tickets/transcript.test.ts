import {
	type APITextDisplayComponent,
	type Client,
	Collection,
	ComponentType,
	type Message,
	MessageFlags,
	MessageType,
	TextDisplayComponent,
	type TextChannel,
	type User,
} from "discord.js";
import { type TicketRecord } from "@database/models/tickets.schema";
import {
	captureTranscript,
	embeddedData,
	readPostedTranscript,
	readTranscriptFile,
	transcriptFileName,
} from "@lib/tickets/transcript.util";
import { ticketTranscript, TRANSCRIPT_LIMITS, type TicketTranscript } from "@testify/shared";

const GUILD = "900000000000000001";
const OWNER = "100000000000000002";
const STAFF = "100000000000000001";
const BOT = "200000000000000001";
const ROLE = "300000000000000003";
const RULES = "400000000000000001";

const person = (id: string, name: string, bot = false) =>
	({
		id,
		username: name,
		globalName: null,
		bot,
		displayAvatarURL: () => `https://cdn.discordapp.com/avatars/${id}/abc.webp?size=64`,
	}) as unknown as User;

const kate = person(OWNER, "kate");
const sam = person(STAFF, "sam");

let nextId = 500_000_000_000_000_000n;

function written(author: User, content: string, extra: Partial<Record<string, unknown>> = {}): Message {
	nextId += 1n;
	return {
		id: String(nextId),
		type: MessageType.Default,
		author,
		member: null,
		content,
		flags: { has: () => false },
		components: [],
		attachments: new Collection(),
		embeds: [],
		stickers: new Collection(),
		reference: null,
		channelId: "400000000000000020",
		createdAt: new Date(Number(nextId % 1_000_000n) * 1000),
		editedAt: null,
		mentions: { users: new Collection(), roles: new Collection(), channels: new Collection() },
		...extra,
	} as unknown as Message;
}

/** A ticket channel answering `messages.fetch` newest first, a page at a time, as Discord does. */
function channelWith(messages: Message[]) {
	const newestFirst = [...messages].reverse();
	const fetch = jest.fn(({ limit, before }: { limit: number; before?: string }) => {
		const start = before === undefined ? 0 : newestFirst.findIndex((message) => message.id === before) + 1;
		return Promise.resolve(
			new Collection(newestFirst.slice(start, start + limit).map((message) => [message.id, message])),
		);
	});
	return {
		name: "ticket-kate",
		guild: { id: GUILD, name: "Pixel Harbour", members: { cache: new Collection([[OWNER, { displayName: "Kate" }]]) } },
		client: { users: { fetch: jest.fn((id: string) => Promise.resolve(id === STAFF ? sam : kate)) } },
		messages: { fetch },
	} as unknown as TextChannel;
}

const ticket: TicketRecord = {
	guildId: GUILD,
	ownerId: OWNER,
	memberIds: [],
	ticketId: "d4e5f6",
	channelId: "400000000000000020",
	isLocked: false,
	isClaimed: true,
	claimedById: STAFF,
	createdAt: new Date("2026-10-25T10:00:00.000Z"),
	updatedAt: new Date("2026-10-25T10:00:00.000Z"),
};

describe("captureTranscript", () => {
	it("keeps what people wrote, oldest first, with the names behind every mention", async () => {
		const role = { id: ROLE, name: "Support", colors: { primaryColor: 0x3498db } };
		const messages = [
			written(person(BOT, "Testify", true), `<@${OWNER}> <@&${ROLE}>`, {
				mentions: {
					users: new Collection([[OWNER, kate]]),
					roles: new Collection([[ROLE, role]]),
					channels: new Collection([[RULES, { id: RULES, name: "rules" }]]),
				},
			}),
			written(kate, "my level reset"),
			written(sam, "fixed it"),
		];

		const data = await captureTranscript(channelWith(messages), ticket, sam, new Date("2026-10-25T11:30:00.000Z"));

		expect(data.messages.map((message) => message.content)).toEqual([
			`<@${OWNER}> <@&${ROLE}>`,
			"my level reset",
			"fixed it",
		]);
		expect(data.people[OWNER]?.name).toBe("Kate");
		expect(data.people[BOT]).toEqual(expect.objectContaining({ name: "Testify", bot: true }));
		expect(data.roles[ROLE]).toEqual({ name: "Support", color: 0x3498db });
		expect(data.channels[RULES]).toBe("rules");
		expect(data.earlierLeftOut).toBe(false);
		expect(ticketTranscript.safeParse(data).success).toBe(true);
	});

	it("leaves out Discord's own notices, such as a pin", async () => {
		const messages = [written(kate, "hello"), written(sam, "", { type: MessageType.ChannelPinnedMessage })];

		const data = await captureTranscript(channelWith(messages), ticket, sam);

		expect(data.messages).toHaveLength(1);
	});

	/** The bot's own panels are Components V2, whose words are in text displays rather than in the content. */
	it("reads the words of a Components V2 message", async () => {
		// discord.js builds these from what Discord sends; its constructor is private only in the typings.
		const TextDisplay = TextDisplayComponent as unknown as new (data: APITextDisplayComponent) => TextDisplayComponent;
		const shown = new TextDisplay({ type: ComponentType.TextDisplay, content: "Your ticket is open." });
		const message = written(person(BOT, "Testify", true), "", {
			flags: { has: (flag: MessageFlags) => flag === MessageFlags.IsComponentsV2 },
			components: [{ components: [shown] }],
		});

		const data = await captureTranscript(channelWith([message]), ticket, sam);

		expect(data.messages[0]?.content).toBe("Your ticket is open.");
	});

	it("keeps the newest messages past the limit, and says the earliest were left out", async () => {
		const limits = TRANSCRIPT_LIMITS as { maxMessages: number };
		const saved = limits.maxMessages;
		limits.maxMessages = 150;
		try {
			const messages = Array.from({ length: 230 }, (_, index) => written(kate, `message ${String(index)}`));
			const data = await captureTranscript(channelWith(messages), ticket, sam);

			expect(data.messages).toHaveLength(150);
			expect(data.messages.at(-1)?.content).toBe("message 229");
			expect(data.earlierLeftOut).toBe(true);
		} finally {
			limits.maxMessages = saved;
		}
	});

	/** Discord refuses a file over its upload limit, which would lose the whole transcript. */
	it("drops the earliest messages to stay under the size the file can be", async () => {
		const limits = TRANSCRIPT_LIMITS as { maxDataBytes: number };
		const saved = limits.maxDataBytes;
		limits.maxDataBytes = 20_000;
		try {
			const messages = Array.from({ length: 40 }, (_, index) => written(kate, `${String(index)} ${"x".repeat(1_000)}`));
			const data = await captureTranscript(channelWith(messages), ticket, sam);

			expect(Buffer.byteLength(JSON.stringify(data))).toBeLessThanOrEqual(20_000);
			expect(data.messages.at(-1)?.content.startsWith("39 ")).toBe(true);
			expect(data.earlierLeftOut).toBe(true);
		} finally {
			limits.maxDataBytes = saved;
		}
	});
});

const sample = (overrides: Partial<TicketTranscript> = {}): TicketTranscript => ({
	version: 1,
	guildId: GUILD,
	guildName: "Pixel Harbour",
	ticketId: "d4e5f6",
	channelName: "ticket-kate",
	ownerId: OWNER,
	openedAt: "2026-10-25T10:00:00.000Z",
	closedAt: "2026-10-25T11:30:00.000Z",
	closedById: STAFF,
	claimedById: null,
	earlierLeftOut: false,
	people: { [OWNER]: { name: "kate", avatar: null, bot: false } },
	roles: {},
	channels: {},
	messages: [
		{
			id: "500000000000000001",
			authorId: OWNER,
			createdAt: "2026-10-25T10:01:00.000Z",
			editedAt: null,
			content: "</script><script>alert(1)</script> \u2028 & <!-- -->",
			attachments: [],
			embeds: [],
			stickers: [],
			replyTo: null,
		},
	],
	...overrides,
});

describe("the data in a transcript file", () => {
	/** A member's `</script>` must not end the data block and start a script of their own. */
	it("comes back out exactly, whatever the messages say", () => {
		const block = embeddedData(sample());

		expect(block.match(/<\/script>/gi)).toHaveLength(1);
		expect(block).not.toMatch(/<!--|\u2028/);
		expect(readTranscriptFile(`<html>${block}</html>`)).toEqual(sample());
	});

	it("is null for a file the bot did not write", () => {
		expect(readTranscriptFile("<html>nothing here</html>")).toBeNull();
		expect(readTranscriptFile('<script type="application/json" id="testify-transcript">{not json</script>')).toBeNull();
		expect(readTranscriptFile(embeddedData({ ...sample(), version: 2 } as unknown as TicketTranscript))).toBeNull();
	});

	it("is named for its ticket, with nothing a path could use", () => {
		expect(transcriptFileName("d4e5f6")).toBe("ticket-d4e5f6.html");
		expect(transcriptFileName("../../x")).toBe("ticket-x.html");
	});
});

describe("readPostedTranscript", () => {
	const record = {
		guildId: GUILD,
		ticketId: "d4e5f6",
		channelId: "400000000000000002",
		messageId: "500000000000000099",
	};

	function clientWith(post: unknown, body: string): Client {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status: 200 }));
		const channel = {
			guildId: GUILD,
			isTextBased: () => true,
			isDMBased: () => false,
			messages: { fetch: jest.fn(() => Promise.resolve(post)) },
		};
		return { user: { id: BOT }, channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as unknown as Client;
	}

	const postWith = (authorId: string, url: string) => ({
		author: { id: authorId },
		attachments: new Collection([["1", { name: "ticket-d4e5f6.html", size: 1_000, url }]]),
	});

	const file = (data: TicketTranscript) => `<html>${embeddedData(data)}</html>`;
	const CDN = "https://cdn.discordapp.com/attachments/1/2/ticket-d4e5f6.html";

	afterEach(() => jest.restoreAllMocks());

	it("reads the transcript from the bot's own post", async () => {
		const read = await readPostedTranscript(clientWith(postWith(BOT, CDN), file(sample())), record);

		expect(read).toEqual({ found: true, transcript: sample() });
	});

	/** Anybody can post a file with the same name in the channel the record points at. */
	it("reads nothing from a post the bot did not make", async () => {
		const read = await readPostedTranscript(clientWith(postWith(OWNER, CDN), file(sample())), record);

		expect(read).toEqual({ found: false, reason: "gone" });
		expect(global.fetch).not.toHaveBeenCalled();
	});

	it("downloads from nowhere but Discord's own file hosts", async () => {
		const read = await readPostedTranscript(
			clientWith(postWith(BOT, "https://evil.example/t.html"), file(sample())),
			record,
		);

		expect(read).toEqual({ found: false, reason: "unreadable" });
		expect(global.fetch).not.toHaveBeenCalled();
	});

	it("refuses a file whose data is another server's or another ticket's", async () => {
		const elsewhere = await readPostedTranscript(
			clientWith(postWith(BOT, CDN), file(sample({ guildId: "900000000000000009" }))),
			record,
		);
		const otherTicket = await readPostedTranscript(
			clientWith(postWith(BOT, CDN), file(sample({ ticketId: "zzz" }))),
			record,
		);

		expect([elsewhere, otherTicket]).toEqual([
			{ found: false, reason: "unreadable" },
			{ found: false, reason: "unreadable" },
		]);
	});

	it("says the post is gone once it has been deleted from Discord", async () => {
		const read = await readPostedTranscript(clientWith(null, ""), record);

		expect(read).toEqual({ found: false, reason: "gone" });
	});
});
