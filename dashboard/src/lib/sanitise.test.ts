import { i18next } from "@/i18n";
import { markupWarning, sanitiseInput } from "@/lib/sanitise";

/** Discord's own markup survives: mentions, custom emoji and timestamps. */
describe("sanitiseInput", () => {
	it.each([
		["a user mention", "Welcome <@123456789012345678>!"],
		["a legacy user mention", "Hi <@!123456789012345678>"],
		["a role mention", "You are <@&123456789012345678>"],
		["a channel mention", "Read <#123456789012345678>"],
		["a custom emoji", "Nice <:party:123456789012345678>"],
		["an animated emoji", "Nice <a:party:123456789012345678>"],
		["a timestamp", "Starts <t:1700000000:R>"],
		["a bare timestamp", "At <t:1700000000>"],
		["a slash command mention", "Try </pet rehome:123456789012345678>"],
		["a link kept from unfolding", "Read <https://example.com/a?b=1&c=2>"],
	])("leaves %s untouched", (_name, value) => {
		expect(sanitiseInput(value)).toBe(value);
	});

	it("keeps the placeholder tokens a welcome template is written with", () => {
		expect(sanitiseInput("{user} joined {server}, count {count}")).toBe("{user} joined {server}, count {count}");
	});

	it("strips a script tag and its contents", () => {
		expect(sanitiseInput("<script>alert(1)</script>Hello")).toBe("Hello");
	});

	it("strips an event handler that never reaches a parser as text", () => {
		expect(sanitiseInput("<img src=x onerror=alert(1)>")).toBe("");
	});

	it("keeps the text inside a formatting tag it removes", () => {
		expect(sanitiseInput("Hi <b>there</b>")).toBe("Hi there");
	});

	/** Entity-encoding this would show the reader `5 &lt; 10` in Discord, which is not what they typed. */
	it("leaves a bare less-than as a character", () => {
		expect(sanitiseInput("5 < 10 and 10 > 5")).toBe("5 < 10 and 10 > 5");
		expect(sanitiseInput("Tom & Jerry")).toBe("Tom & Jerry");
	});

	/** Read as HTML, `&region` is `®ion`, `&copy` is `©` and a typed `&lt;` is `<`. */
	it.each(["https://example.com/?a=1&region=eu&copy=2&not=3", "use &lt;b&gt; for bold, and &amp; for &"])(
		"never reads what was typed as an HTML entity: %s",
		(text) => {
			expect(sanitiseInput(text)).toBe(text);
		},
	);

	it("strips a tag that taking another out put together", () => {
		expect(sanitiseInput("<<b></b>script>alert(1)</script>")).not.toMatch(/<[a-z/]/i);
	});

	it("survives a value that is only markup", () => {
		expect(sanitiseInput("<div><span></span></div>")).toBe("");
	});

	it("cannot be fooled by a hand-typed placeholder sentinel", () => {
		expect(sanitiseInput("0 plain")).not.toContain("<");
	});
});

describe("markupWarning", () => {
	it("says nothing about a message that is only Discord syntax", () => {
		expect(markupWarning("Welcome <@123456789012345678> to <#123456789012345678>")).toBeNull();
	});

	/** The warning is read at render, so a German page once showed it in English. */
	it("warns about a real tag, in the language the page is shown in", async () => {
		expect(markupWarning("Hi <b>there</b>")).toMatch(/HTML is not allowed/);

		await i18next.changeLanguage("de");
		try {
			expect(markupWarning("Hi <b>there</b>")).toMatch(/nicht erlaubt/);
		} finally {
			await i18next.changeLanguage("en");
		}
	});
});
