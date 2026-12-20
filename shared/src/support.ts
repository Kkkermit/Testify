import { z } from "zod";
import { plainText } from "./text";

export const SUPPORT_LIMITS = {
	questionMin: 3,
	questionMax: 300,
	related: 4,
	articleIdMax: 48,
	titleMax: 80,
	/** Discord allows 4,000 characters across a Components V2 message, and the title and related list need room. */
	bodyMax: 3_000,
} as const;

export const SUPPORT_TOPICS = [
	"getting-started",
	"dashboard",
	"setup",
	"moderation",
	"community",
	"music",
	"troubleshooting",
	"commands",
] as const;

export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export function isSupportTopic(value: string): value is SupportTopic {
	return (SUPPORT_TOPICS as readonly string[]).includes(value);
}

export const SUPPORT_ARTICLE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const supportQuestion = z
	.object({ question: plainText(SUPPORT_LIMITS.questionMin, SUPPORT_LIMITS.questionMax) })
	.strict();

export const supportArticleParams = z.object({
	articleId: z.string().max(SUPPORT_LIMITS.articleIdMax).regex(SUPPORT_ARTICLE_ID),
});

export interface SupportArticleLink {
	id: string;
	title: string;
	topic: SupportTopic;
}

export interface SupportArticle extends SupportArticleLink {
	body: string;
}

export interface SupportReply {
	/** Null when nothing in the help articles answers the question, which is also the answer to anything off-topic. */
	answer: SupportArticle | null;
	related: SupportArticleLink[];
}

/** What the dashboard's typeahead searches: everything but the body, which is fetched when an article is opened. */
export interface SupportCatalogueEntry extends SupportArticleLink {
	kind: "article" | "command";
	featured: boolean;
	keywords: string[];
	questions: string[];
}

export interface SupportIndex {
	articles: SupportCatalogueEntry[];
}

interface TopicGroup<T> {
	topic: SupportTopic;
	articles: T[];
}

/**
 * The written articles by topic, in reading order and alphabetised, as the docs list them on the website and in the
 * page the server writes; every command already has a row on the command list, so its page is left out.
 */
export function articlesByTopic<T extends SupportArticleLink & { kind: "article" | "command" }>(
	entries: readonly T[],
): TopicGroup<T>[] {
	return SUPPORT_TOPICS.filter((topic) => topic !== "commands").flatMap((topic) => {
		const articles = entries
			.filter((entry) => entry.kind === "article" && entry.topic === topic)
			.toSorted((left, right) => left.title.localeCompare(right.title));

		return articles.length === 0 ? [] : [{ topic, articles }];
	});
}

/** Outside hosts an article may link to; any other link is drawn as its text. */
const SUPPORT_LINK_HOSTS = ["discord.com", "support.discord.com", "discord.gg", "github.com"] as const;

const INTERNAL_PATH = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?(?:\?[a-z]+=[a-z0-9-]+)?$/;

interface LinkTarget {
	href: string;
	external: boolean;
}

export function linkTarget(href: string): LinkTarget | null {
	if (INTERNAL_PATH.test(href)) return { href, external: false };

	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}

	const allowed = (SUPPORT_LINK_HOSTS as readonly string[]).includes(url.hostname);
	if (url.protocol !== "https:" || !allowed || url.username !== "" || url.password !== "") return null;

	return { href: url.toString(), external: true };
}

export type ArticleSpan =
	| { kind: "text"; text: string }
	| { kind: "strong"; text: string }
	| { kind: "code"; text: string }
	| { kind: "link"; text: string; href: string; external: boolean };

export type ArticleBlock =
	| { kind: "paragraph"; spans: ArticleSpan[] }
	| { kind: "heading"; spans: ArticleSpan[] }
	| { kind: "tip"; spans: ArticleSpan[] }
	| { kind: "list"; ordered: boolean; items: ArticleSpan[][] };

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function articleSpans(line: string): ArticleSpan[] {
	const spans: ArticleSpan[] = [];
	let cursor = 0;

	for (const match of line.matchAll(INLINE)) {
		const at = match.index;
		if (at > cursor) spans.push({ kind: "text", text: line.slice(cursor, at) });

		const [, strong, code, label, href] = match;
		if (strong !== undefined) spans.push({ kind: "strong", text: strong });
		else if (code !== undefined) spans.push({ kind: "code", text: code });
		else if (label !== undefined && href !== undefined) {
			const target = linkTarget(href);
			spans.push(target === null ? { kind: "text", text: label } : { kind: "link", text: label, ...target });
		}

		cursor = at + match[0].length;
	}

	if (cursor < line.length) spans.push({ kind: "text", text: line.slice(cursor) });
	return spans;
}

const BULLET = /^- /;
const NUMBERED = /^\d+\. /;
const QUOTE = /^> ?/;
const HEADING = /^### /;

type LineKind = "heading" | "bullet" | "numbered" | "tip" | "text";

function kindOf(line: string): LineKind {
	if (line.startsWith("### ")) return "heading";
	if (line.startsWith("- ")) return "bullet";
	if (NUMBERED.test(line)) return "numbered";
	if (QUOTE.test(line)) return "tip";
	return "text";
}

interface Run {
	kind: LineKind;
	lines: string[];
}

function blockOf({ kind, lines }: Run): ArticleBlock {
	switch (kind) {
		case "heading":
			return { kind: "heading", spans: articleSpans(lines.join(" ").replace(HEADING, "")) };
		case "bullet":
		case "numbered": {
			const pattern = kind === "bullet" ? BULLET : NUMBERED;
			return {
				kind: "list",
				ordered: kind === "numbered",
				items: lines.map((line) => articleSpans(line.replace(pattern, ""))),
			};
		}
		case "tip":
			return { kind: "tip", spans: articleSpans(lines.map((line) => line.replace(QUOTE, "")).join(" ")) };
		case "text":
			return { kind: "paragraph", spans: articleSpans(lines.join(" ")) };
	}
}

/** Read line by line, as Markdown is, so a heading or a list needs no blank line before it. */
export function articleBlocks(markdown: string): ArticleBlock[] {
	const runs: Run[] = [];
	let continues = false;

	for (const raw of markdown.split("\n")) {
		const line = raw.trim();
		if (line === "") {
			continues = false;
			continue;
		}

		const kind = kindOf(line);
		const last = runs.at(-1);
		if (continues && kind !== "heading" && last?.kind === kind) last.lines.push(line);
		else runs.push({ kind, lines: [line] });
		continues = kind !== "heading";
	}

	return runs.map(blockOf);
}
