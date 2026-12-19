import { picturesOf, savePictures } from "@lib/tickets/transcriptImages.util";
import { imageKey, type TicketTranscript, TRANSCRIPT_LIMITS, type TranscriptMessage } from "@testify/shared";

const OWNER = "100000000000000002";
const SHOT = "https://cdn.discordapp.com/attachments/1/2/shot.png?ex=1&is=2&hm=3";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const GIF = Buffer.from("GIF89a\x01\x00\x01\x00", "latin1");
const HTML = Buffer.from("<html><script>alert(1)</script></html>");

function message(fields: Partial<TranscriptMessage>): TranscriptMessage {
	return {
		id: "500000000000000001",
		authorId: OWNER,
		createdAt: "2026-10-25T10:01:00.000Z",
		editedAt: null,
		kind: "default",
		content: "",
		command: null,
		attachments: [],
		embeds: [],
		components: [],
		reactions: [],
		stickers: [],
		replyTo: null,
		reply: null,
		mentionsEveryone: false,
		...fields,
	};
}

function transcript(messages: TranscriptMessage[], avatar: string | null = null): TicketTranscript {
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
		closedById: OWNER,
		claimedById: null,
		earlierLeftOut: false,
		people: { [OWNER]: { name: "kate", username: "kate", avatar, bot: false, color: 0 } },
		roles: {},
		channels: {},
		messages,
	};
}

const screenshot = (url: string, width: number | null = 800, height: number | null = 400, contentType = "image/png") =>
	message({
		attachments: [
			{ name: "shot.png", url, size: 1_000, contentType, width, height, description: null, spoiler: false },
		],
	});

/** Answers each address with what `serve` gives it, and records the order addresses were asked for. */
function serving(serve: (url: string) => Buffer | null | { body: Buffer; length: number }): string[] {
	const asked: string[] = [];
	jest.spyOn(global, "fetch").mockImplementation((input) => {
		const url = input instanceof Request ? input.url : input.toString();
		asked.push(url);
		const answer = serve(url);
		if (answer === null) return Promise.resolve(new Response("gone", { status: 404 }));
		if (Buffer.isBuffer(answer)) return Promise.resolve(new Response(answer, { status: 200 }));
		return Promise.resolve(
			new Response(answer.body, { status: 200, headers: { "content-length": String(answer.length) } }),
		);
	});
	return asked;
}

afterEach(() => jest.restoreAllMocks());

describe("picturesOf", () => {
	it("puts avatars and emoji before what people attached, and each picture once", () => {
		const avatar = "https://cdn.discordapp.com/avatars/1/a.webp?size=64";
		const data = transcript(
			[
				screenshot(SHOT),
				message({
					content: "<:pog:800000000000000001>",
					reactions: [{ emoji: { id: "800000000000000001", name: "pog", animated: false }, count: 1 }],
				}),
				screenshot(SHOT),
			],
			avatar,
		);

		expect(picturesOf(data).map((wanted) => wanted.url)).toEqual([
			avatar,
			"https://cdn.discordapp.com/emojis/800000000000000001.webp?size=48",
			SHOT,
		]);
	});

	/** Embed pictures can point anywhere on the web; only Discord's own copies are ever fetched. */
	it("never asks for a picture anywhere but Discord's hosts", () => {
		const data = transcript([
			screenshot("https://evil.example/shot.png"),
			message({
				embeds: [
					{
						color: null,
						author: null,
						title: null,
						url: null,
						description: null,
						fields: [],
						image: { url: "http://169.254.169.254/latest/meta-data", width: null, height: null },
						thumbnail: { url: "https://images-ext-1.discordapp.net/external/x/y.png", width: null, height: null },
						footer: null,
						timestamp: null,
					},
				],
			}),
		]);

		expect(picturesOf(data).map((wanted) => wanted.url)).toEqual([
			"https://images-ext-1.discordapp.net/external/x/y.png",
		]);
	});

	it("leaves out a file that is not a picture, and an SVG, which is a document", () => {
		const data = transcript([
			screenshot(SHOT, null, null, "image/svg+xml"),
			screenshot(SHOT, null, null, "text/plain"),
		]);

		expect(picturesOf(data)).toEqual([]);
	});

	it("asks Discord's media proxy for a wide screenshot scaled down, with the original to fall back on", () => {
		const [wanted] = picturesOf(transcript([screenshot(SHOT, 4_096, 1_024)]));
		const scaled = new URL(wanted?.from[0] ?? "");

		expect(scaled.hostname).toBe("media.discordapp.net");
		expect(scaled.searchParams.get("width")).toBe(String(TRANSCRIPT_LIMITS.imageWidth));
		expect(scaled.searchParams.get("height")).toBe(String(TRANSCRIPT_LIMITS.imageWidth / 4));
		expect(scaled.searchParams.get("hm")).toBe("3");
		expect(wanted?.from[1]).toBe(SHOT);
	});
});

describe("savePictures", () => {
	it("saves a picture as a data URI under the key of the address the transcript names", async () => {
		serving(() => PNG);

		const images = await savePictures(transcript([screenshot(SHOT)]));

		expect(images).toEqual({ [imageKey(SHOT)]: `data:image/png;base64,${PNG.toString("base64")}` });
	});

	/** A server's answer is believed only when its first bytes are a picture, whatever it says it is. */
	it("keeps nothing that is not a picture, however it is served", async () => {
		serving(() => HTML);

		expect(await savePictures(transcript([screenshot(SHOT)]))).toEqual({});
	});

	it("falls back to the original when the media proxy will not answer", async () => {
		const asked = serving((url) => (url.includes("media.discordapp.net") ? null : GIF));

		const images = await savePictures(transcript([screenshot(SHOT)]));

		expect(asked).toEqual([expect.stringContaining("media.discordapp.net"), SHOT]);
		expect(images[imageKey(SHOT)]).toMatch(/^data:image\/gif;base64,/);
	});

	it("leaves a picture larger than the limit as a link, by its declared size or by what arrives", async () => {
		const huge = Buffer.concat([PNG, Buffer.alloc(TRANSCRIPT_LIMITS.maxImageBytes)]);
		serving((url) => (url.includes("media") ? { body: PNG, length: TRANSCRIPT_LIMITS.maxImageBytes + 1 } : huge));

		expect(await savePictures(transcript([screenshot(SHOT)]))).toEqual({});
	});

	it("stops saving once the budget is spent", async () => {
		const big = Buffer.concat([PNG, Buffer.alloc(TRANSCRIPT_LIMITS.maxImageBytes - PNG.length)]);
		serving(() => big);
		const many = Array.from({ length: 6 }, (_, index) => screenshot(`${SHOT}&n=${String(index)}`));

		const images = await savePictures(transcript(many));

		expect(Object.keys(images)).toHaveLength(Math.floor(TRANSCRIPT_LIMITS.imageBudgetBytes / big.length));
	});

	/** A ticket with many pictures must not hold its close up past the deadline. */
	it("starts nothing after the deadline", async () => {
		const asked = serving(() => PNG);
		let clock = 0;
		const now = (): number => (clock += TRANSCRIPT_LIMITS.imageDeadlineMs);

		expect(await savePictures(transcript([screenshot(SHOT)]), now)).toEqual({});
		expect(asked).toEqual([]);
	});
});
