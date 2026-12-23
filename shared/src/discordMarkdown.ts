/**
 * Discord's message markdown, read into a tree that both the transcript file and the dashboard draw. Nothing in it is
 * HTML: each renderer escapes the text it is given, and a link is only ever an http or https address.
 */

export type MarkdownNode =
	| { type: "text"; text: string }
	| { type: "strong" | "em" | "underline" | "strike" | "spoiler"; children: MarkdownNode[] }
	| { type: "code"; text: string }
	| { type: "codeBlock"; language: string | null; text: string }
	| { type: "quote" | "subtext"; children: MarkdownNode[] }
	| { type: "heading"; level: 1 | 2 | 3; children: MarkdownNode[] }
	| { type: "link"; href: string; children: MarkdownNode[] }
	| { type: "user" | "role" | "channel"; id: string }
	| { type: "everyone"; name: "everyone" | "here" }
	| { type: "emoji"; name: string; id: string; animated: boolean }
	| { type: "timestamp"; at: number; style: string }
	| { type: "break" };

/** Deeper than this, a delimiter is read as the character it is: nobody nests six styles, and recursion stays shallow. */
const MAX_DEPTH = 5;

/** The longest text read at all; Discord's own limits are 4,000 for a message and 4,096 for an embed's description. */
const MAX_LENGTH = 6_000;

const DELIMITERS = [
	{ marker: "**", type: "strong" },
	{ marker: "__", type: "underline" },
	{ marker: "~~", type: "strike" },
	{ marker: "||", type: "spoiler" },
	{ marker: "*", type: "em" },
	{ marker: "_", type: "em" },
] as const;

const ESCAPABLE = new Set([..."\\*_~`|<>[]()#-:@"]);

/** An address a reader may follow: http or https, with nothing a browser would read as another scheme. */
export function safeHref(candidate: string): string | null {
	if (!/^https?:\/\/[^\s<>"']+$/i.test(candidate)) return null;
	try {
		return new URL(candidate).href;
	} catch {
		return null;
	}
}

const isWordCharacter = (character: string | undefined): boolean =>
	character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** Punctuation that ends a sentence rather than an address, as Discord trims it from a bare link. */
function trimLink(raw: string): string {
	let link = raw;
	while (/[.,!?:;'"]$/.test(link) || (link.endsWith(")") && !link.includes("("))) link = link.slice(0, -1);
	return link;
}

function pushText(nodes: MarkdownNode[], text: string): void {
	if (text === "") return;
	const last = nodes.at(-1);
	if (last?.type === "text") last.text += text;
	else nodes.push({ type: "text", text });
}

/** `<@1>`, `<@!1>`, `<@&1>`, `<#1>`, `<:name:1>`, `<a:name:1>`, `<t:0:R>` and `<https://…>`, or null for anything else. */
function angled(source: string, at: number): { node: MarkdownNode; end: number } | null {
	const close = source.indexOf(">", at);
	if (close === -1 || close - at > 120) return null;
	const inner = source.slice(at + 1, close);
	const end = close + 1;

	let match = /^@!?(\d{17,20})$/.exec(inner);
	if (match?.[1] !== undefined) return { node: { type: "user", id: match[1] }, end };
	match = /^@&(\d{17,20})$/.exec(inner);
	if (match?.[1] !== undefined) return { node: { type: "role", id: match[1] }, end };
	match = /^#(\d{17,20})$/.exec(inner);
	if (match?.[1] !== undefined) return { node: { type: "channel", id: match[1] }, end };
	match = /^(a?):(\w{2,32}):(\d{17,20})$/.exec(inner);
	if (match?.[2] !== undefined && match[3] !== undefined) {
		return { node: { type: "emoji", name: match[2], id: match[3], animated: match[1] === "a" }, end };
	}
	match = /^t:(-?\d{1,13})(?::([tTdDfFR]))?$/.exec(inner);
	if (match?.[1] !== undefined) {
		return { node: { type: "timestamp", at: Number(match[1]), style: match[2] ?? "f" }, end };
	}
	const href = safeHref(inner);
	if (href !== null) return { node: { type: "link", href, children: [{ type: "text", text: inner }] }, end };
	return null;
}

/** `[label](https://…)`, the label styled but never linked again; one that names an address of its own is not a link. */
function maskedLink(source: string, at: number, depth: number): { node: MarkdownNode; end: number } | null {
	const labelEnd = source.indexOf("](", at);
	if (labelEnd === -1 || labelEnd - at > 200 || source.slice(at + 1, labelEnd).includes("[")) return null;
	const urlEnd = source.indexOf(")", labelEnd + 2);
	if (urlEnd === -1 || urlEnd - labelEnd > 2_000) return null;
	const href = safeHref(source.slice(labelEnd + 2, urlEnd).replace(/^<|>$/g, ""));
	const label = source.slice(at + 1, labelEnd);
	if (href === null || label.trim() === "" || /https?:\/\//i.test(label)) return null;
	return { node: { type: "link", href, children: inline(label, depth + 1, false) }, end: urlEnd + 1 };
}

/** Where a styled run closes: the same marker later on, and for `_` not inside a word; -1 when none is left. */
function closingOf(source: string, marker: string, from: number): number {
	let search = from;
	for (;;) {
		const found = source.indexOf(marker, search);
		if (found === -1 || found === from) return found;
		const longer = marker.length === 1 && source[found + 1] === marker;
		const inWord = marker === "_" && isWordCharacter(source[found + 1]);
		if (!longer && !inWord) return found;
		search = found + (longer ? 2 : 1);
	}
}

function inline(source: string, depth = 0, links = true): MarkdownNode[] {
	const nodes: MarkdownNode[] = [];
	// Markers with nothing left to close them, or a line of unclosed ones is searched to its end once for each.
	const unclosed = new Set<string>();
	/** The end of a run of text that starts like an address and is not one, so the run is read as one once. */
	let notLinkUntil = 0;
	let index = 0;

	while (index < source.length) {
		const character = source[index] ?? "";
		const rest = source.slice(index);

		if (character === "\\" && ESCAPABLE.has(source[index + 1] ?? "")) {
			pushText(nodes, source[index + 1] ?? "");
			index += 2;
			continue;
		}

		if (character === "`") {
			const fence = rest.startsWith("``") ? "``" : "`";
			const close = source.indexOf(fence, index + fence.length);
			if (close > index + fence.length) {
				nodes.push({ type: "code", text: source.slice(index + fence.length, close).trim() || " " });
				index = close + fence.length;
				continue;
			}
		}

		if (character === "<") {
			const found = angled(source, index);
			if (found !== null && (links || found.node.type !== "link")) {
				nodes.push(found.node);
				index = found.end;
				continue;
			}
		}

		if (character === "@" && !isWordCharacter(source[index - 1])) {
			const mass = /^@(everyone|here)\b/.exec(rest);
			if (mass?.[1] === "everyone" || mass?.[1] === "here") {
				nodes.push({ type: "everyone", name: mass[1] });
				index += mass[0].length;
				continue;
			}
		}

		if (character === "[" && links && depth < MAX_DEPTH) {
			const found = maskedLink(source, index, depth);
			if (found !== null) {
				nodes.push(found.node);
				index = found.end;
				continue;
			}
		}

		if (links && index >= notLinkUntil && /^https?:\/\//i.test(rest)) {
			const raw = /^[^\s<]+/.exec(rest)?.[0] ?? "";
			const link = trimLink(raw);
			const href = safeHref(link);
			if (href !== null) {
				nodes.push({ type: "link", href, children: [{ type: "text", text: link }] });
				index += link.length;
				continue;
			}
			notLinkUntil = index + raw.length;
		}

		if (depth < MAX_DEPTH - 1 && rest.startsWith("***")) {
			const close = source.indexOf("***", index + 3);
			if (close > index + 3 && source.slice(index + 3, close).trim() !== "") {
				const children = inline(source.slice(index + 3, close), depth + 2, links);
				nodes.push({ type: "strong", children: [{ type: "em", children }] });
				index = close + 3;
				continue;
			}
		}

		if (depth < MAX_DEPTH) {
			const delimiter = DELIMITERS.find(
				({ marker }) =>
					rest.startsWith(marker) &&
					!unclosed.has(marker) &&
					!(marker === "_" && isWordCharacter(source[index - 1])) &&
					!(marker.length === 1 && source[index + 1] === marker),
			);
			if (delimiter !== undefined) {
				const start = index + delimiter.marker.length;
				const close = closingOf(source, delimiter.marker, start);
				if (close === -1) unclosed.add(delimiter.marker);
				if (close > start && source.slice(start, close).trim() !== "") {
					nodes.push({ type: delimiter.type, children: inline(source.slice(start, close), depth + 1, links) });
					index = close + delimiter.marker.length;
					continue;
				}
			}
		}

		pushText(nodes, character);
		index++;
	}

	return nodes;
}

/** A line's own markdown: a quote, a heading or small print, each holding inline markdown, or just the line. */
function line(text: string): MarkdownNode[] {
	const heading = /^(#{1,3}) (.+)$/.exec(text);
	if (heading?.[1] !== undefined && heading[2] !== undefined) {
		return [{ type: "heading", level: heading[1].length as 1 | 2 | 3, children: inline(heading[2]) }];
	}
	const subtext = /^-# (.+)$/.exec(text);
	if (subtext?.[1] !== undefined) return [{ type: "subtext", children: inline(subtext[1]) }];
	return inline(text);
}

/** Lines between code fences, with quotes gathered: `> ` quotes one line, `>>> ` the rest, and neither inside a quote. */
function lines(text: string, inQuote = false): MarkdownNode[] {
	const nodes: MarkdownNode[] = [];
	const all = text.split("\n");
	let quoted: MarkdownNode[] | null = null;

	for (let position = 0; position < all.length; position++) {
		const current = all[position] ?? "";

		const rest = inQuote ? null : /^>>> ([\s\S]*)$/.exec(current);
		if (rest !== null) {
			if (nodes.length > 0) nodes.push({ type: "break" });
			nodes.push({ type: "quote", children: lines([rest[1] ?? "", ...all.slice(position + 1)].join("\n"), true) });
			break;
		}

		const quote = inQuote ? null : /^> (.*)$/.exec(current);
		if (quote !== null) {
			if (quoted === null) {
				if (nodes.length > 0) nodes.push({ type: "break" });
				quoted = [];
				nodes.push({ type: "quote", children: quoted });
			} else {
				quoted.push({ type: "break" });
			}
			quoted.push(...line(quote[1] ?? ""));
			continue;
		}

		const afterQuote = quoted !== null;
		quoted = null;
		if (position > 0 && nodes.length > 0 && !afterQuote) nodes.push({ type: "break" });
		nodes.push(...line(current));
	}

	return nodes;
}

/** Reads `source` as Discord would draw it, code blocks first since nothing inside one is markdown. */
export function parseDiscordMarkdown(source: string): MarkdownNode[] {
	const text = source.slice(0, MAX_LENGTH).replace(/\r\n?/g, "\n");
	const nodes: MarkdownNode[] = [];
	const fence = /```(?:([\w+-]{1,20})\n)?([\s\S]*?)```/g;
	let last = 0;

	for (const match of text.matchAll(fence)) {
		const before = text.slice(last, match.index).replace(/\n$/, "");
		if (before !== "") nodes.push(...lines(before));
		nodes.push({ type: "codeBlock", language: match[1] ?? null, text: (match[2] ?? "").replace(/^\n|\n$/g, "") });
		last = match.index + match[0].length;
		if (text[last] === "\n") last++;
	}

	const after = text.slice(last);
	if (after !== "") nodes.push(...lines(after));
	return nodes;
}

/** Who a mention names, for drawing `<@id>` as the person's name. */
export interface MarkdownNames {
	people: Record<string, { name: string } | undefined>;
	roles: Record<string, { name: string } | undefined>;
	channels: Record<string, string | undefined>;
}

/** What a mention reads as when its person, role or channel is not among the names; each surface words it. */
export interface UnnamedMentions {
	user: string;
	role: string;
	channel: string;
}

/** The words a reader would see, without the markers: for a one-line preview of a message being replied to. */
export function markdownPreview(source: string, names: MarkdownNames, unnamed: UnnamedMentions): string {
	const text = (nodes: MarkdownNode[]): string =>
		nodes
			.map((node) => {
				switch (node.type) {
					case "text":
					case "code":
					case "codeBlock":
						return node.text;
					case "break":
						return " ";
					case "user":
						return `@${names.people[node.id]?.name ?? unnamed.user}`;
					case "role":
						return `@${names.roles[node.id]?.name ?? unnamed.role}`;
					case "channel":
						return `#${names.channels[node.id] ?? unnamed.channel}`;
					case "everyone":
						return `@${node.name}`;
					case "emoji":
						return `:${node.name}:`;
					case "timestamp":
						return "";
					case "spoiler":
						return "▒▒▒";
					case "strong":
					case "em":
					case "underline":
					case "strike":
					case "quote":
					case "heading":
					case "subtext":
					case "link":
						return text(node.children);
				}
			})
			.join("");
	return text(parseDiscordMarkdown(source)).replace(/\s+/g, " ").trim();
}

const EMOJI_ONLY =
	/^(?:\s|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\u20e3)*$/u;

/** Whether a message is nothing but emoji, at most 30 of them, which Discord draws large. */
export function isOnlyEmoji(nodes: MarkdownNode[]): boolean {
	let count = 0;
	for (const node of nodes) {
		if (node.type === "emoji") count++;
		else if (node.type === "text" && EMOJI_ONLY.test(node.text))
			count += [...node.text.matchAll(/\p{Extended_Pictographic}/gu)].length;
		else return false;
	}
	return count > 0 && count <= 30;
}
