import { type Client, Collection, MessageReferenceType } from "discord.js";
import { type TicketRecord } from "@database/models/tickets.schema";
import {
	captureTranscript,
	embeddedData,
	embeddedPictures,
	readPostedTranscript,
	readTranscriptFile,
	transcriptFileName,
} from "@lib/tickets/transcript.util";
import {
	imageKey,
	type TicketTranscript,
	ticketTranscript,
	TRANSCRIPT_LIMITS,
	type TranscriptMessage,
} from "@testify/shared";
import { apiMessage, PEOPLE, SCREENSHOT, ticketConversation, ticketWorld, WORLD } from "@tests/helpers/discordWorld";

const ticket: TicketRecord = {
	guildId: WORLD.guild,
	ownerId: WORLD.owner,
	memberIds: [],
	ticketId: "d4e5f6",
	channelId: WORLD.ticket,
	isLocked: false,
	isClaimed: true,
	claimedById: WORLD.staff,
	createdAt: new Date("2026-10-25T10:00:00.000Z"),
	updatedAt: new Date("2026-10-25T10:00:00.000Z"),
};

async function capture(messages = ticketConversation()): Promise<TicketTranscript> {
	const world = ticketWorld(messages, [PEOPLE.kate, PEOPLE.sam, PEOPLE.mo]);
	const closer = await world.client.users.fetch(WORLD.staff);
	return captureTranscript(world.channel, ticket, closer, new Date("2026-10-25T11:30:00.000Z"));
}

const withText = (data: TicketTranscript, text: string): TranscriptMessage | undefined =>
	data.messages.find((message) => message.content.includes(text));

/** Each limit changed for one test, and put back however it ends. */
async function withLimit<T>(key: "maxMessages" | "maxDataBytes", value: number, run: () => Promise<T>): Promise<T> {
	const limits = TRANSCRIPT_LIMITS as Record<string, number>;
	const saved = limits[key] ?? 0;
	limits[key] = value;
	try {
		return await run();
	} finally {
		limits[key] = saved;
	}
}

describe("captureTranscript, from what Discord sends", () => {
	let data: TicketTranscript;
	beforeAll(async () => {
		data = await capture();
	});

	it("is valid transcript data", () => {
		expect(ticketTranscript.safeParse(data).success).toBe(true);
	});

	/** The old transcripts named people as the server showed them, which the global profile does not. */
	it("names people by their nickname, with their server avatar and role colour", () => {
		expect(data.people[WORLD.owner]).toEqual({
			name: "Kate 🌸",
			username: "kate",
			avatar: `https://cdn.discordapp.com/guilds/${WORLD.guild}/users/${WORLD.owner}/avatars/9a9a.webp?size=64`,
			bot: false,
			color: 0xe91e63,
		});
		expect(data.people[WORLD.staff]?.color).toBe(0x3498db);
		expect(data.people[WORLD.left]).toEqual(expect.objectContaining({ name: "drifter", color: 0 }));
		expect(data.guildIcon).toBe(`https://cdn.discordapp.com/icons/${WORLD.guild}/a1b2c3.webp?size=128`);
	});

	it("keeps the slash command a bot's message answers, and who ran it", () => {
		const card = data.messages.find((message) => message.command !== null);

		expect(card?.command).toEqual({ name: "rank", userId: WORLD.owner });
	});

	it("keeps a pin as a notice that points at the pinned message, and leaves out notices it does not draw", () => {
		const asked = withText(data, "My **level** reset");
		const pin = data.messages.find((message) => message.kind === "pin");

		expect(pin).toEqual(expect.objectContaining({ authorId: WORLD.staff, replyTo: asked?.id }));
		expect(data.messages.map((message) => message.kind)).not.toContain(undefined);
		expect(data.messages).toHaveLength(9);
	});

	it("keeps reactions, stickers and the buttons under a message", () => {
		const thanks = withText(data, "Thank you!");
		const welcome = withText(data, `<@${WORLD.owner}>`);

		expect(thanks?.reactions).toEqual([{ emoji: { id: null, name: "👍", animated: false }, count: 2 }]);
		expect(thanks?.stickers).toEqual([{ id: "800000000000000009", name: "Wave", format: "png" }]);
		expect(welcome?.components).toEqual([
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
					{ type: "button", label: "Claim", style: "success", emoji: null, url: null, disabled: false },
				],
			},
		]);
	});

	/** The bot's own panels are Components V2, whose words and layout are in components rather than the content. */
	it("keeps a Components V2 panel's layout as well as its words", () => {
		const panel = data.messages.find((message) =>
			message.components.some((component) => component.type === "container"),
		);

		expect(panel?.components).toEqual([
			{
				type: "container",
				accent: 0x2ecc71,
				spoiler: false,
				children: [
					{ type: "text", content: `## Resolved\n<@${WORLD.owner}>, ask <@&${WORLD.vip}> for perks.` },
					{ type: "separator", divider: true, large: true },
					{
						type: "section",
						texts: ["Your card"],
						accessory: {
							type: "thumbnail",
							image: {
								url: "https://cdn.discordapp.com/attachments/1/2/thumb.png",
								description: "Card",
								spoiler: false,
							},
						},
					},
					{
						type: "row",
						items: [
							{
								type: "button",
								label: "Docs",
								style: "link",
								emoji: null,
								url: "https://testify.example/docs",
								disabled: false,
							},
						],
					},
				],
			},
		]);
	});

	/** A bot that attaches its card names it `attachment://card.png`, which no browser can load. */
	it("keeps an embed's pictures by Discord's proxy, never by an attachment:// address", () => {
		const [card] = data.messages.find((message) => message.command !== null)?.embeds ?? [];

		expect(card?.image).toEqual({
			url: expect.stringMatching(/^https:\/\/media\.discordapp\.net\/attachments\/.*\/card\.png/) as string,
			width: 934,
			height: 282,
		});
		expect(card?.thumbnail?.url).toBe("https://images-ext-1.discordapp.net/external/y/thumb.png");
		expect(card?.author).toEqual({
			name: "Kate",
			url: null,
			icon: "https://images-ext-1.discordapp.net/external/x/a.webp",
		});
		expect(card?.footer).toEqual({ text: "Levels", icon: "https://cdn.discordapp.com/emojis/800000000000000002.png" });
		expect(card?.timestamp).toBe("2026-10-25T10:05:00.000Z");
	});

	it("names whoever a mention in an embed or a panel points at", () => {
		expect(data.people[PEOPLE.mo.id]?.name).toBe("Mo");
		expect(data.roles[WORLD.vip]).toEqual({ name: "VIP", color: 0xe91e63 });
		expect(data.roles[WORLD.support]).toEqual({ name: "Support", color: 0x3498db });
		expect(data.channels[WORLD.rules]).toBe("rules");
	});

	it("keeps what a reply answers, even a message older than the transcript", () => {
		const late = withText(data, "That matches last week.");

		expect(late?.reply).toEqual({ authorId: WORLD.owner, content: "From last week: my level was 12 😀😀" });
		expect(data.messages.some((message) => message.id === late?.replyTo)).toBe(false);
	});

	it("keeps the words and files of a message forwarded into the ticket", async () => {
		const forwarded = apiMessage(PEOPLE.kate, {
			message_reference: {
				type: MessageReferenceType.Forward,
				channel_id: WORLD.ticket,
				message_id: "1000000000000009",
			},
			message_snapshots: [{ message: { ...apiMessage(PEOPLE.sam, { content: "Pay me or else" }) } }] as never,
		});

		const [kept] = (await capture([forwarded])).messages;

		expect(kept).toMatchObject({ content: "-# Forwarded\nPay me or else", replyTo: null, reply: null });
	});

	it("marks a message that pinged everyone", () => {
		expect(withText(data, "@everyone")?.mentionsEveryone).toBe(true);
		expect(withText(data, "Thank you!")?.mentionsEveryone).toBe(false);
	});

	it("keeps an attachment's size and alt text, and whether it is a spoiler", () => {
		expect(withText(data, "My **level** reset")?.attachments).toEqual([
			{
				name: "rank.png",
				url: SCREENSHOT,
				size: 48_213,
				contentType: "image/png",
				width: 2_048,
				height: 512,
				description: "My rank card",
				spoiler: false,
			},
		]);
	});
});

describe("how much of a ticket a transcript keeps", () => {
	const chatter = (count: number) =>
		Array.from({ length: count }, (_, index) => apiMessage(PEOPLE.kate, { content: `message ${String(index)}` }));

	it("keeps the newest past the limit, and says the earliest were left out", async () => {
		const data = await withLimit("maxMessages", 150, () => capture(chatter(230)));

		expect(data.messages).toHaveLength(150);
		expect(data.messages.at(-1)?.content).toBe("message 229");
		expect(data.earlierLeftOut).toBe(true);
	});

	/** A channel of exactly the limit used to say earlier messages were left out when there were none. */
	it("says nothing was left out when a ticket holds exactly the limit", async () => {
		const data = await withLimit("maxMessages", 200, () => capture(chatter(200)));

		expect(data.messages).toHaveLength(200);
		expect(data.earlierLeftOut).toBe(false);
	});

	/** Discord refuses a file over its upload limit, which would lose the whole transcript. */
	it("drops the earliest messages to stay under the size the file can be", async () => {
		const long = Array.from({ length: 40 }, (_, index) =>
			apiMessage(PEOPLE.kate, { content: `${String(index)} ${"x".repeat(1_000)}` }),
		);
		const data = await withLimit("maxDataBytes", 20_000, () => capture(long));

		expect(Buffer.byteLength(JSON.stringify(data))).toBeLessThanOrEqual(20_000);
		expect(data.messages.at(-1)?.content.startsWith("39 ")).toBe(true);
		expect(data.earlierLeftOut).toBe(true);
	});

	it("never cuts an emoji in half when it shortens a reply's preview", async () => {
		const original = apiMessage(PEOPLE.kate, { content: `a${"😀".repeat(150)}` });
		const reply = apiMessage(PEOPLE.sam, {
			content: "yes",
			message_reference: { type: 0, message_id: original.id, channel_id: WORLD.ticket, guild_id: WORLD.guild },
			referenced_message: original,
		});
		const data = await capture([original, reply]);
		const preview = data.messages.at(-1)?.reply?.content ?? "";

		expect(preview.length).toBeLessThanOrEqual(200);
		expect(preview).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
	});
});

const sample = (overrides: Partial<TicketTranscript> = {}): TicketTranscript => ({
	version: 1,
	guildId: WORLD.guild,
	guildName: "Pixel Harbour",
	guildIcon: null,
	ticketId: "d4e5f6",
	channelName: "ticket-kate",
	ownerId: WORLD.owner,
	openedAt: "2026-10-25T10:00:00.000Z",
	closedAt: "2026-10-25T11:30:00.000Z",
	closedById: WORLD.staff,
	claimedById: null,
	earlierLeftOut: false,
	people: { [WORLD.owner]: { name: "kate", username: "kate", avatar: null, bot: false, color: 0 } },
	roles: {},
	channels: {},
	messages: [
		{
			id: "500000000000000001",
			authorId: WORLD.owner,
			createdAt: "2026-10-25T10:01:00.000Z",
			editedAt: null,
			kind: "default",
			content: "</script><script>alert(1)</script> \u2028 & <!-- -->",
			command: null,
			attachments: [],
			embeds: [],
			components: [],
			reactions: [],
			stickers: [],
			replyTo: null,
			reply: null,
			mentionsEveryone: false,
		},
	],
	...overrides,
});

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("the data and pictures in a transcript file", () => {
	/** A member's `</script>` must not end the data block and start a script of their own. */
	it("comes back out exactly, whatever the messages say", () => {
		const block = embeddedData(sample());

		expect(block.match(/<\/script>/gi)).toHaveLength(1);
		expect(block).not.toMatch(/<!--|\u2028/);
		expect(readTranscriptFile(`<html>${block}</html>`)).toEqual({ transcript: sample(), images: {} });
	});

	it("carries each saved picture once, under its key", () => {
		const key = imageKey(SCREENSHOT);
		const html = `<html>${embeddedPictures({ [key]: PNG })}${embeddedData(sample())}</html>`;

		expect(readTranscriptFile(html)?.images).toEqual({ [key]: PNG });
	});

	/** A picture rule is CSS, so anything but a plain base64 picture could end the rule and style the page. */
	it("writes and reads back nothing but real pictures under real keys", () => {
		const hostile = {
			[imageKey("a")]: 'data:image/png;base64,AAA")}body{display:none}.x{background:url("',
			[imageKey("b")]: "data:image/svg+xml;base64,PHN2Zz4=",
			"../../x": PNG,
		};
		const written = embeddedPictures(hostile);
		const forged =
			'<style id="testify-pictures">\n.p-0123456789abcdef{background-image:url("javascript:alert(1)")}\n</style>';

		expect(written).not.toMatch(/svg|display:none|\.\.\//);
		expect(readTranscriptFile(`${forged}${embeddedData(sample())}`)?.images).toEqual({});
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
		guildId: WORLD.guild,
		ticketId: "d4e5f6",
		channelId: WORLD.transcripts,
		messageId: "500000000000000099",
	};

	function clientWith(post: unknown, body: string): Client {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status: 200 }));
		const channel = {
			guildId: WORLD.guild,
			isTextBased: () => true,
			isDMBased: () => false,
			messages: { fetch: jest.fn(() => Promise.resolve(post)) },
		};
		return {
			user: { id: WORLD.bot },
			channels: { fetch: jest.fn(() => Promise.resolve(channel)) },
		} as unknown as Client;
	}

	const postWith = (authorId: string, url: string) => ({
		author: { id: authorId },
		attachments: new Collection([["1", { name: "ticket-d4e5f6.html", size: 1_000, url }]]),
	});

	const file = (data: TicketTranscript) =>
		`<html>${embeddedPictures({ [imageKey(SCREENSHOT)]: PNG })}${embeddedData(data)}</html>`;
	const CDN = "https://cdn.discordapp.com/attachments/1/2/ticket-d4e5f6.html";

	afterEach(() => jest.restoreAllMocks());

	it("reads the transcript and its pictures from the bot's own post", async () => {
		const read = await readPostedTranscript(clientWith(postWith(WORLD.bot, CDN), file(sample())), record);

		expect(read).toEqual({ found: true, transcript: sample(), images: { [imageKey(SCREENSHOT)]: PNG } });
	});

	/** Anybody can post a file with the same name in the channel the record points at. */
	it("reads nothing from a post the bot did not make", async () => {
		const read = await readPostedTranscript(clientWith(postWith(WORLD.owner, CDN), file(sample())), record);

		expect(read).toEqual({ found: false, reason: "gone" });
		expect(global.fetch).not.toHaveBeenCalled();
	});

	it("downloads from nowhere but Discord's own file hosts", async () => {
		const read = await readPostedTranscript(
			clientWith(postWith(WORLD.bot, "https://evil.example/t.html"), file(sample())),
			record,
		);

		expect(read).toEqual({ found: false, reason: "unreadable" });
		expect(global.fetch).not.toHaveBeenCalled();
	});

	it("refuses a file whose data is another server's or another ticket's", async () => {
		const elsewhere = await readPostedTranscript(
			clientWith(postWith(WORLD.bot, CDN), file(sample({ guildId: "900000000000000009" }))),
			record,
		);
		const otherTicket = await readPostedTranscript(
			clientWith(postWith(WORLD.bot, CDN), file(sample({ ticketId: "zzz" }))),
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
