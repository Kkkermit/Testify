import { instanceConfig } from "@config/instance";
import { type TestifyClient } from "@core/client";
import { escapeHtml, type PrerenderedPage } from "@lib/site/linkPreview.util";
import { SUPPORT_TOPIC_LABELS } from "@lib/support/support.constants";
import { supportContext, supportDesk } from "@lib/support/supportDesk.util";
import {
	type ArticleBlock,
	articleBlocks,
	articlesByTopic,
	type ArticleSpan,
	type SupportArticle,
	type SupportArticleLink,
	supportArticleParams,
	type SupportCatalogueEntry,
} from "@testify/shared";

export const GUIDES_PATH = "/docs/guides";

/** Search results cut a description at about this length, so it ends at a word before then. */
const DESCRIPTION_MAX = 160;
const DESCRIPTION_SHORT = 80;

const ARTICLE = /<article>[\s\S]*<\/article>/;

export interface Guide {
	article: SupportArticle;
	related: SupportArticleLink[];
}

/** What the website reads from the help desk, as this copy fills it in: its name, prefix and switched-off features. */
export interface GuideSource {
	/** Every entry this copy shows: the written articles, which the guides page lists, and the command pages. */
	catalogue(): readonly SupportCatalogueEntry[];
	/** One entry and the ones beside it, or null for an id this copy does not show. */
	read(id: string): Guide | null;
}

export function guidesOf(client: TestifyClient): GuideSource {
	const help = () => supportContext(instanceConfig().defaultPrefix);

	return {
		catalogue: () => supportDesk(client).catalogue(help()),
		read: (id) => {
			const desk = supportDesk(client);
			const article = desk.article(id, help());
			return article === null ? null : { article, related: desk.relatedTo(id, help()) };
		},
	};
}

export function guidePaths(source: GuideSource): string[] {
	return articlesByTopic(source.catalogue()).flatMap((group) =>
		group.articles.map((article) => `${GUIDES_PATH}/${article.id}`),
	);
}

function spanHtml(span: ArticleSpan): string {
	switch (span.kind) {
		case "text":
			return escapeHtml(span.text);
		case "strong":
			return `<strong>${escapeHtml(span.text)}</strong>`;
		case "code":
			return `<code>${escapeHtml(span.text)}</code>`;
		case "link":
			return `<a href="${escapeHtml(span.href)}"${span.external ? ' rel="noreferrer"' : ""}>${escapeHtml(span.text)}</a>`;
	}
}

const spansHtml = (spans: readonly ArticleSpan[]): string => spans.map(spanHtml).join("");

/** The same blocks the website draws an article from, so a link the website would not follow is text here too. */
function blockHtml(block: ArticleBlock): string {
	switch (block.kind) {
		case "heading":
			return `<h2>${spansHtml(block.spans)}</h2>`;
		case "tip":
			return `<aside><p>${spansHtml(block.spans)}</p></aside>`;
		case "paragraph":
			return `<p>${spansHtml(block.spans)}</p>`;
		case "list": {
			const tag = block.ordered ? "ol" : "ul";
			return `<${tag}>${block.items.map((item) => `<li>${spansHtml(item)}</li>`).join("")}</${tag}>`;
		}
	}
}

const plain = (spans: readonly ArticleSpan[]): string =>
	spans
		.map((span) => span.text)
		.join("")
		.replace(/\s+/g, " ")
		.trim();

/** A list item usually ends without a stop, so one is added for the items to read as sentences in a row. */
const blockText = (block: ArticleBlock): string =>
	block.kind === "list"
		? block.items
				.map(plain)
				.map((item) => (/[.!?:;]$/.test(item) ? item : `${item}.`))
				.join(" ")
		: plain(block.spans);

/**
 * The article's first paragraph as plain text, cut at a word so a search result shows it whole; one as short as
 * "These need Administrator." runs on into what follows it.
 */
function guideDescription(article: SupportArticle): string {
	const blocks = articleBlocks(article.body);
	const first = Math.max(
		0,
		blocks.findIndex((block) => block.kind === "paragraph"),
	);
	let text = "";
	for (const block of blocks.slice(first).filter((each) => each.kind !== "heading")) {
		if (text.length >= DESCRIPTION_SHORT) break;
		text = `${text} ${blockText(block)}`.trim();
	}
	if (text === "") return article.title;
	if (text.length < DESCRIPTION_MAX) return text;

	const cut = text.slice(0, DESCRIPTION_MAX - 2);
	const space = cut.lastIndexOf(" ");
	return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

const linkItem = (link: SupportArticleLink): string =>
	`<li><a href="${GUIDES_PATH}/${escapeHtml(link.id)}">${escapeHtml(link.title)}</a></li>`;

function guideListHtml(entries: readonly SupportCatalogueEntry[]): string {
	return articlesByTopic(entries)
		.map(
			(group) =>
				`<section><h2>${escapeHtml(SUPPORT_TOPIC_LABELS[group.topic])}</h2><ul>${group.articles.map(linkItem).join("")}</ul></section>`,
		)
		.join("");
}

function guideArticleHtml({ article, related }: Guide): string {
	const body = articleBlocks(article.body).map(blockHtml).join("");
	const beside =
		related.length === 0 ? "" : `<section><h2>Related guides</h2><ul>${related.map(linkItem).join("")}</ul></section>`;
	return `<article><h1>${escapeHtml(article.title)}</h1>${body}${beside}<p><a href="${GUIDES_PATH}">All guides</a></p></article>`;
}

/** Every help article in one Markdown text, for the docs' text files, which the build writes without them. */
export function guidesMarkdown(source: GuideSource): string {
	return articlesByTopic(source.catalogue())
		.map((group) => {
			const articles = group.articles.map(({ id, title }) =>
				[`### [${title}](${GUIDES_PATH}/${id})`, source.read(id)?.article.body.trim() ?? ""].join("\n\n"),
			);
			return [`## ${SUPPORT_TOPIC_LABELS[group.topic]}`, ...articles].join("\n\n");
		})
		.join("\n\n");
}

type GuideAnswer = { kind: "page"; page: PrerenderedPage } | { kind: "missing" };

/**
 * The page at a guide's address, drawn inside the guides page the build wrote so it carries the same docs navigation;
 * `missing` for an address under the guides naming nothing this copy shows, and null for any other address.
 */
export function guideAt(path: string, source: GuideSource, shell: PrerenderedPage): GuideAnswer | null {
	if (path === GUIDES_PATH) {
		const list = guideListHtml(source.catalogue());
		const html = shell.html.includes("</article>")
			? shell.html.replace("</article>", () => `${list}</article>`)
			: `${shell.html}${list}`;
		return { kind: "page", page: { ...shell, html } };
	}
	if (!path.startsWith(`${GUIDES_PATH}/`)) return null;

	const id = path.slice(GUIDES_PATH.length + 1);
	const guide = supportArticleParams.safeParse({ articleId: id }).success ? source.read(id) : null;
	if (guide === null) return { kind: "missing" };

	const article = guideArticleHtml(guide);
	return {
		kind: "page",
		page: {
			// In the format the website titles a page, with `{bot}` for the server to fill as it does on every docs page.
			title: [guide.article.title, "Discord bot docs", "{bot}"].join(" · "),
			description: guideDescription(guide.article),
			html: ARTICLE.test(shell.html) ? shell.html.replace(ARTICLE, () => article) : `<main>${article}</main>`,
		},
	};
}
