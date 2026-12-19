import {
	imageKey,
	isOnlyEmoji,
	messageText,
	parseDiscordMarkdown,
	pictureSource,
	SAVED_IMAGE,
	stickerUrl,
	ticketTranscript,
	TRANSCRIPT_IMAGE_HOSTS,
} from "@testify/shared";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SHOT = "https://cdn.discordapp.com/attachments/1/2/shot.png?ex=1&is=2&hm=3";

describe("imageKey", () => {
	/** The bot saves a picture under this key and the browser looks it up by the same, so both must agree. */
	it("is the same for the same address, and differs for another, even one character apart", () => {
		expect(imageKey(SHOT)).toBe(imageKey(SHOT));
		expect(imageKey(SHOT)).toMatch(/^[\da-f]{16}$/);
		expect(imageKey(SHOT)).not.toBe(imageKey(SHOT.replace("hm=3", "hm=4")));
		expect(new Set(Array.from({ length: 2_000 }, (_, index) => imageKey(`${SHOT}&n=${String(index)}`))).size).toBe(
			2_000,
		);
	});
});

describe("pictureSource", () => {
	it("draws a saved copy first, then the address on an allowed host, and nothing else", () => {
		expect(pictureSource(SHOT, { [imageKey(SHOT)]: PNG })).toBe(PNG);
		expect(pictureSource(SHOT, {})).toBe(SHOT);
		expect(pictureSource(SHOT, {}, new Set(["media.discordapp.net"]))).toBeNull();
		expect(pictureSource("https://evil.example/x.png", {})).toBeNull();
		expect(pictureSource("http://cdn.discordapp.com/x.png", {})).toBeNull();
		expect(pictureSource("javascript:alert(1)", {})).toBeNull();
		expect(pictureSource(null, {})).toBeNull();
	});

	/** A saved copy is drawn as it is, so anything but a picture must not get through as one. */
	it("draws no saved copy that is not a plain picture", () => {
		for (const bad of [
			"data:image/svg+xml;base64,PHN2Zz4=",
			"data:text/html;base64,PGh0bWw+",
			'data:image/png;base64,AAA")}body{display:none}',
			"javascript:alert(1)",
		]) {
			expect(SAVED_IMAGE.test(bad)).toBe(false);
			expect(pictureSource("https://evil.example/x.png", { [imageKey("https://evil.example/x.png")]: bad })).toBeNull();
		}
	});

	it("allows only Discord's hosts by default", () => {
		expect([...TRANSCRIPT_IMAGE_HOSTS].every((host) => /\.discordapp\.(com|net)$/.test(host))).toBe(true);
	});
});

describe("messageText", () => {
	it("reads a Components V2 message's words from its text displays and sections", () => {
		expect(
			messageText({
				content: "",
				components: [
					{
						type: "container",
						accent: null,
						spoiler: false,
						children: [
							{ type: "text", content: "one" },
							{ type: "section", texts: ["two"], accessory: null },
						],
					},
				],
			}),
		).toBe("one\ntwo");
	});
});

describe("stickerUrl", () => {
	it("is a picture for PNG, APNG and GIF stickers, and nothing for Lottie", () => {
		expect(stickerUrl({ id: "800000000000000009", format: "png" })).toMatch(/stickers\/800000000000000009\.png/);
		expect(stickerUrl({ id: "800000000000000009", format: "gif" })).toMatch(/\.gif\?/);
		expect(stickerUrl({ id: "800000000000000009", format: "lottie" })).toBeNull();
	});
});

describe("isOnlyEmoji", () => {
	it("is true for a message of nothing but emoji, as Discord draws large", () => {
		expect(isOnlyEmoji(parseDiscordMarkdown("😀 <:pog:800000000000000001>"))).toBe(true);
		expect(isOnlyEmoji(parseDiscordMarkdown("👍🏽 🇬🇧 👨‍👩‍👧"))).toBe(true);
		expect(isOnlyEmoji(parseDiscordMarkdown("hi 😀"))).toBe(false);
		expect(isOnlyEmoji(parseDiscordMarkdown("   "))).toBe(false);
		expect(isOnlyEmoji(parseDiscordMarkdown("😀".repeat(31)))).toBe(false);
	});
});

describe("ticketTranscript", () => {
	it("refuses a message kind it does not draw", () => {
		const message = { kind: "automod" };
		expect(ticketTranscript.shape.messages.element.shape.kind.safeParse(message.kind).success).toBe(false);
	});
});
