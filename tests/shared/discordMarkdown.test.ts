import { markdownPreview, type MarkdownNode, parseDiscordMarkdown, safeHref } from "@testify/shared";

const ID = "123456789012345678";

/** Every link the tree holds, at any depth. */
function links(nodes: MarkdownNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.type === "link" ? [node.href] : []),
		...("children" in node ? links(node.children) : []),
	]);
}

describe("parseDiscordMarkdown", () => {
	it("reads Discord's styles, nested as Discord nests them", () => {
		expect(parseDiscordMarkdown("**bold** *it* __under__ ~~gone~~ ||secret||")).toEqual([
			{ type: "strong", children: [{ type: "text", text: "bold" }] },
			{ type: "text", text: " " },
			{ type: "em", children: [{ type: "text", text: "it" }] },
			{ type: "text", text: " " },
			{ type: "underline", children: [{ type: "text", text: "under" }] },
			{ type: "text", text: " " },
			{ type: "strike", children: [{ type: "text", text: "gone" }] },
			{ type: "text", text: " " },
			{ type: "spoiler", children: [{ type: "text", text: "secret" }] },
		]);
		expect(parseDiscordMarkdown("***both***")).toEqual([
			{ type: "strong", children: [{ type: "em", children: [{ type: "text", text: "both" }] }] },
		]);
	});

	/** `snake_case_name` is a name, not italics, which is how Discord reads an underscore inside a word. */
	it("leaves an underscore inside a word alone", () => {
		expect(parseDiscordMarkdown("my_variable_name")).toEqual([{ type: "text", text: "my_variable_name" }]);
	});

	it("keeps everything inside code exactly as written", () => {
		expect(parseDiscordMarkdown("`**not bold**`")).toEqual([{ type: "code", text: "**not bold**" }]);
		expect(parseDiscordMarkdown("```js\nconst a = '<b>';\n```")).toEqual([
			{ type: "codeBlock", language: "js", text: "const a = '<b>';" },
		]);
	});

	it("reads mentions, custom emoji and timestamps by their ids", () => {
		expect(parseDiscordMarkdown(`<@${ID}><@!${ID}><@&${ID}><#${ID}><a:wave:${ID}><t:1700000000:R>`)).toEqual([
			{ type: "user", id: ID },
			{ type: "user", id: ID },
			{ type: "role", id: ID },
			{ type: "channel", id: ID },
			{ type: "emoji", name: "wave", id: ID, animated: true },
			{ type: "timestamp", at: 1_700_000_000, style: "R" },
		]);
	});

	it("reads quotes, headings and small print at the start of a line", () => {
		const nodes = parseDiscordMarkdown("# Title\n> quoted\nplain\n-# small");
		expect(nodes.map((node) => node.type)).toEqual(["heading", "break", "quote", "text", "break", "subtext"]);
	});

	/** 490 of them, one inside the next, once pushed a transcript thousands of pixels wide. */
	it("never puts a quote inside a quote, as Discord does not", () => {
		const [quote, ...others] = parseDiscordMarkdown(">>> >>> one\n> two");
		expect(others).toEqual([]);
		expect(quote).toMatchObject({ type: "quote" });
		expect(JSON.stringify(quote).match(/"quote"/g)).toHaveLength(1);
	});

	it("draws no link whose label names an address, as Discord does not", () => {
		expect(links(parseDiscordMarkdown("[https://good.example](https://evil.example/)"))).toEqual([]);
		expect(links(parseDiscordMarkdown("[good](https://evil.example/)"))).toEqual(["https://evil.example/"]);
	});

	/** A closed ticket reads up to 1,000 of these in one go, which once held the whole bot up for 12 seconds. */
	it.each(["_a ", "_a_b;", ">>> \n", "https://\u202e"])("reads a message of nothing but %j quickly", (piece) => {
		const message = piece.repeat(2_000).slice(0, 2_000);
		const start = performance.now();
		for (let read = 0; read < 100; read += 1) parseDiscordMarkdown(message);
		expect(performance.now() - start).toBeLessThan(500);
	});

	it("trims sentence punctuation from a bare link, as Discord does", () => {
		expect(links(parseDiscordMarkdown("see https://example.com/page.)"))).toEqual(["https://example.com/page"]);
	});

	/** A transcript is opened by staff, so a link a member wrote must never run script in their browser. */
	it("makes a link of nothing but a web address", () => {
		const attempts = [
			"<javascript:alert(1)>",
			"[click](javascript:alert(1))",
			"[click](JaVaScRiPt:alert(1))",
			"[click](data:text/html,<script>alert(1)</script>)",
			"[click](vbscript:msgbox(1))",
			"[click]( javascript:alert(1))",
			"<java\tscript:alert(1)>",
			'[click](https://ok.example/"onmouseover="alert(1))',
		];

		expect(attempts.flatMap((text) => links(parseDiscordMarkdown(text)))).toEqual([]);
		expect(links(parseDiscordMarkdown("[ok](https://discord.com/terms) <https://discord.com>"))).toEqual([
			"https://discord.com/terms",
			"https://discord.com/",
		]);
	});

	/** It runs on every message of every ticket, so no input may throw or run away. */
	it("reads any text without throwing, and finishes quickly on the worst nesting", () => {
		let seed = 7;
		const random = (): number => {
			seed = (seed * 16_807) % 2_147_483_647;
			return seed / 2_147_483_647;
		};
		const pieces = [
			"*",
			"**",
			"_",
			"__",
			"~~",
			"||",
			"`",
			"```",
			"<",
			">",
			"[",
			"](",
			")",
			"\\",
			"#",
			"> ",
			"\n",
			"a",
			" ",
			"https://x.y",
			"<@1>",
			`<@${ID}>`,
		];

		for (let round = 0; round < 2_000; round++) {
			const text = Array.from(
				{ length: 1 + Math.floor(random() * 60) },
				() => pieces[Math.floor(random() * pieces.length)],
			).join("");
			expect(links(parseDiscordMarkdown(text)).every((href) => safeHref(href) === href)).toBe(true);
		}

		const started = performance.now();
		parseDiscordMarkdown(`${"**__~~||*".repeat(400)}x${"*||~~__**".repeat(400)}`);
		parseDiscordMarkdown("[".repeat(3_000) + "](".repeat(1_000));
		expect(performance.now() - started).toBeLessThan(1_000);
	});
});

describe("markdownPreview", () => {
	it("is the words a reader would see, with names for mentions and the caller's words for a missing one", () => {
		const names = { people: { [ID]: { name: "kate" } }, roles: {}, channels: { [ID]: "rules" } };
		const unnamed = { user: "somebody", role: "a role", channel: "a channel" };
		const gone = "200000000000000009";

		expect(markdownPreview(`**Hi** <@${ID}>, read <#${ID}>\n> now`, names, unnamed)).toBe("Hi @kate, read #rules now");
		expect(markdownPreview("||spoiler||", names, unnamed)).toBe("▒▒▒");
		expect(markdownPreview(`<@${gone}> <@&${ID}> <#${gone}>`, names, unnamed)).toBe("@somebody @a role #a channel");
	});
});

describe("@everyone and @here", () => {
	it("reads them as mentions, but not inside a word or once escaped", () => {
		expect(parseDiscordMarkdown("@everyone hi @here")).toEqual([
			{ type: "everyone", name: "everyone" },
			{ type: "text", text: " hi " },
			{ type: "everyone", name: "here" },
		]);
		expect(parseDiscordMarkdown("mail@everyone.com")).toEqual([{ type: "text", text: "mail@everyone.com" }]);
		expect(parseDiscordMarkdown("\\@everyone")).toEqual([{ type: "text", text: "@everyone" }]);
	});
});
