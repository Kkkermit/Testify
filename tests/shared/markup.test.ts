import { containsMarkup, welcomePatchSchema, withoutDiscordTokens } from "@testify/shared";

/** The API refuses markup the browser would strip, while Discord's own syntax survives both. */
describe("containsMarkup", () => {
	it.each([
		["a user mention", "Welcome <@123456789012345678>"],
		["a legacy user mention", "Hi <@!123456789012345678>"],
		["a role mention", "You are <@&123456789012345678>"],
		["a channel mention", "Read <#123456789012345678>"],
		["a custom emoji", "<:party:123456789012345678>"],
		["an animated emoji", "<a:party:123456789012345678>"],
		["a timestamp with a style", "<t:1700000000:R>"],
		["a bare timestamp", "<t:1700000000>"],
		["a slash command mention", "</pet rehome:123456789012345678>"],
		["a guild navigation link", "<id:customize>"],
		["a link kept from unfolding", "Read <https://example.com/a?b=1&c=2#d>"],
		["a bare comparison", "5 < 10"],
		["an emoticon", "<3 you"],
	])("allows %s", (_name, value) => {
		expect(containsMarkup(value)).toBe(false);
	});

	it.each([
		["a script tag", "<script>alert(1)</script>"],
		["an image with a handler", "<img src=x onerror=alert(1)>"],
		["a formatting tag", "Hi <b>there</b>"],
		["a closing tag on its own", "</div>"],
		["a comment", "<!-- hidden -->"],
		["a tag whose name only looks like a link", "<https://x onclick=alert(1)>"],
		["an anchor", "<a href='https://evil.example'>click</a>"],
	])("refuses %s", (_name, value) => {
		expect(containsMarkup(value)).toBe(true);
	});

	/** An id one digit short of a snowflake is not a mention, so it must not buy a tag its way through. */
	it("does not treat a malformed mention as Discord syntax", () => {
		expect(withoutDiscordTokens("<@123>")).toBe("<@123>");
	});
});

describe("the schemas that carry free text", () => {
	it("refuses a welcome message containing a tag", () => {
		const result = welcomePatchSchema.safeParse({ message: "Welcome <script>alert(1)</script>" });
		expect(result.success).toBe(false);
	});

	it("accepts a welcome message that is only Discord syntax", () => {
		const parsed = welcomePatchSchema.parse({
			message: "Welcome <@123456789012345678> to <#123456789012345678>! <a:wave:123456789012345678>",
		});
		expect(parsed.message).toContain("<a:wave:123456789012345678>");
	});
});
