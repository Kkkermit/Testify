import { DEFAULT_BOT_NAME } from "@testify/shared";
import { Marked, type Tokens } from "marked";
import {
	DOC_PAGES,
	type DocPage,
	LOADERS,
	PAGES_BY_FILE,
	PAGES_BY_SECTION,
	pagesByHeading,
	sourcesOf,
	titleContext,
} from "@/features/docs/docs.pages";
import {
	alertOf,
	decodeEntities,
	destinationOf,
	type LinkContext,
	REQUIRED_VARIABLES,
	sectionsOf,
	variablesIn,
} from "@/features/docs/markdown.utils";
import { headingLevel, type MarkdownSource, prepareDoc } from "@/features/docs/markdownDoc.utils";
import { prerenderLegal } from "@/features/legal/prerender";
import { prerenderHomes } from "@/features/site/prerender";
import en from "@/i18n/locales/en.json";
import { escapeHtml } from "@/lib/html";
import { titleOf } from "@/lib/title";

/** A public page as a crawler reads it before any script runs; `{bot}` in any of it is the running bot's name. */
export interface PrerenderedPage {
	title: string;
	description: string | null;
	html: string;
	/** What the page is called in a trail of pages down to it. */
	name?: string;
	/** The language the page is written in, which the server puts on `<html lang>`; English when absent. */
	lang?: string;
	/** The address of each language's version of the page, by `hreflang` code, `x-default` included. */
	alternates?: Record<string, string>;
}

interface PrerenderedSite {
	pages: Record<string, PrerenderedPage>;
	/** Each docs page as Markdown, by slug, for `/docs/<slug>.md`. */
	markdown: Record<string, string>;
	llms: string;
	llmsFull: string;
}

/** Where the server writes the running bot's name, which the build cannot know. */
const BOT = "{bot}";

/** What the server fills in on every page, which a docs page writing about it must keep. */
const FILLED = /\{(bot|prefix)\}/g;

/** The English for a key the pages name, such as `docs.pages.setup`, with `{{bot}}` written as the project's name. */
function english(key: string): string {
	const value = key
		.split(".")
		.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
	if (typeof value !== "string") throw new Error(`No English for ${key}.`);
	return value.replaceAll("{{bot}}", DEFAULT_BOT_NAME);
}

const ALERT_WORDS: Record<string, string> = {
	note: "Note",
	tip: "Tip",
	important: "Important",
	warning: "Warning",
	caution: "Caution",
};

function linkContext(
	file: string,
	anchors: ReadonlySet<string>,
	repository: string,
	pagesByHeading: Readonly<Record<string, string>>,
): LinkContext {
	return {
		file,
		anchors,
		pagesByFile: PAGES_BY_FILE,
		pagesBySection: PAGES_BY_SECTION,
		pagesByHeading,
		repository,
	};
}

/** Heading ids and links as the website draws them; raw HTML is dropped, and a written `{bot}` is not filled in. */
export function renderSources(
	sources: readonly MarkdownSource[],
	repository: string,
	headings: Readonly<Record<string, string>> = {},
): string {
	const doc = prepareDoc(sources);
	const anchors = new Set(doc.headings.map((heading) => heading.id));

	const html = doc.blocks
		.map((block) => {
			const context = linkContext(block.file, anchors, repository, headings);
			const marked = new Marked({
				gfm: true,
				renderer: {
					heading(token) {
						const level = headingLevel(token.depth);
						const id = doc.ids.get(token);
						const attribute = id === undefined ? "" : ` id="${escapeHtml(id)}"`;
						return `<h${String(level)}${attribute}>${this.parser.parseInline(token.tokens)}</h${String(level)}>\n`;
					},
					html: () => "",
					image: (token: Tokens.Image) => escapeHtml(decodeEntities(token.text)),
					link(token) {
						const text = this.parser.parseInline(token.tokens);
						const to = destinationOf(token.href, context);
						if (to.kind === "none") return text;
						const href = to.kind === "route" ? to.to : to.kind === "anchor" ? `#${to.id}` : to.href;
						const rel = to.kind === "external" ? ' rel="noreferrer"' : "";
						return `<a href="${escapeHtml(href)}"${rel}>${text}</a>`;
					},
					blockquote(token) {
						const alert = alertOf(token.text);
						if (alert === null) return `<blockquote>${this.parser.parse(token.tokens)}</blockquote>\n`;
						const body = this.parser.parse(new Marked({ gfm: true }).lexer(alert.body));
						return `<aside><p><strong>${ALERT_WORDS[alert.kind] ?? ""}</strong></p>${body}</aside>\n`;
					},
				},
			});
			return marked.parser(block.tokens);
		})
		.join("\n");
	return html.replace(FILLED, "&#123;$1}");
}

/** The configuration page is a table read from `.env.example`, so a crawler gets the same table. */
function configurationHtml(template: string): string {
	const required = new Set<string>(REQUIRED_VARIABLES);
	const rows = variablesIn(template).map(
		(variable) =>
			`<tr><td><code>${escapeHtml(variable.name)}</code></td><td>${required.has(variable.name) ? "Required" : "Optional"}</td><td>${escapeHtml(variable.description)}</td></tr>`,
	);
	return `<table><thead><tr><th>Variable</th><th></th><th>What it does</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

/** Summaries only on the index, where they are the page; on a short help article they were most of its words. */
function pageLinks(summaries: boolean): string {
	const items = DOC_PAGES.map((page) => {
		const summary = summaries ? `: ${escapeHtml(english(page.summaryKey))}` : "";
		return `<li><a href="/docs/${page.slug}">${escapeHtml(english(page.titleKey))}</a>${summary}</li>`;
	});
	return `<nav aria-label="Docs"><h2>Docs</h2><ul>${items.join("")}</ul></nav>`;
}

function article(title: string, lead: string | null, body: string, index = false): string {
	const intro = lead === null ? "" : `<p>${escapeHtml(lead)}</p>`;
	return `<main><article><h1>${escapeHtml(title)}</h1>${intro}${body}</article>${pageLinks(index)}</main>`;
}

/** Code, which is kept as it is, or a link: in brackets, in a raw HTML tag, or listed at the foot of the file. */
const CODE_OR_LINK =
	/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$|`[^`\n]+`|(\]\(|(?:href|src)="|^\[[^\]\n]+\]:[ \t]+)([^)"\s]+)/gm;

/** A page's Markdown is read from `/docs/<slug>.md`, so its links lead to the other pages' Markdown and to GitHub. */
function withMarkdownLinks(markdown: string, context: LinkContext): string {
	return markdown.replace(CODE_OR_LINK, (found: string, _fence?: string, before?: string, href?: string) => {
		if (before === undefined || href === undefined) return found;
		const to = destinationOf(href, context);
		if (to.kind === "external") return `${before}${to.href}`;
		if (to.kind !== "route") return found;

		const [, slug, hash = ""] = /^\/docs\/([\w-]+)(#.*)?$/.exec(to.to) ?? [];
		return slug === undefined
			? `${before}${to.to.replace(/^\/source-code/, `${context.repository}/blob/HEAD`)}`
			: `${before}/docs/${slug}.md${hash}`;
	});
}

function pageMarkdown(
	page: DocPage,
	sources: readonly MarkdownSource[],
	template: string,
	repository: string,
	headings: Readonly<Record<string, string>>,
): string {
	const head = `# ${english(page.titleKey)}\n\n${english(page.summaryKey)}\n`;
	if (page.kind === "configuration") {
		const rows = variablesIn(template).map(
			(variable) => `| \`${variable.name}\` | ${variable.description.replaceAll("|", "\\|")} |`,
		);
		return `${head}\n| Variable | What it does |\n| --- | --- |\n${rows.join("\n")}\n`;
	}
	const anchors = new Set(prepareDoc(sources).headings.map((heading) => heading.id));
	const bodies = sources.map((source) => {
		const body = source.markdown.trim();
		return withMarkdownLinks(
			source.dropTitle === true ? body.replace(/^# .*\s+/, "") : body,
			linkContext(source.file, anchors, repository, headings),
		);
	});
	return `${[head, ...bodies].join("\n")}\n`;
}

export async function prerenderSite(repository: string, version: string): Promise<PrerenderedSite> {
	// The home pages and the index first, so a sitemap read top-down starts where a visitor would.
	const pages: Record<string, PrerenderedPage> = {
		...prerenderHomes({ repository, version }),
		"/docs": { title: "", description: null, html: "" },
	};
	const markdown: Record<string, string> = {};
	const template = await LOADERS[".env.example"]();
	const readme = await LOADERS["README.md"]();
	const headings = await pagesByHeading();

	for (const page of DOC_PAGES) {
		const sources = page.kind === "markdown" ? await sourcesOf(page) : [];
		const body =
			page.kind === "markdown"
				? renderSources(sources, repository, headings)
				: page.kind === "configuration"
					? configurationHtml(template)
					: "";
		const context = titleContext(page);
		pages[`/docs/${page.slug}`] = {
			title: titleOf(english(page.titleKey), context === null ? undefined : english(context), BOT),
			description: english(page.summaryKey),
			html: article(english(page.titleKey), english(page.summaryKey), body),
			name: english(page.titleKey),
		};
		markdown[page.slug] = pageMarkdown(page, sources, template, repository, headings);
	}

	pages["/docs"] = {
		title: titleOf(english("docs.titleContext"), BOT),
		description: english("docs.subtitle"),
		html: article(english("docs.title"), english("docs.subtitle"), "", true),
		name: english("docs.title"),
	};

	Object.assign(pages, prerenderLegal());

	const about = sectionsOf(readme, [`What is ${DEFAULT_BOT_NAME}?`])[0] ?? "";

	const summary = withMarkdownLinks(
		about.replace(/^#+ .*\n/, "").trim(),
		linkContext("README.md", new Set(), repository, headings),
	);
	const list = DOC_PAGES.map(
		(page) => `- [${english(page.titleKey)}](/docs/${page.slug}.md): ${english(page.summaryKey)}`,
	);
	const llms = [
		`# ${DEFAULT_BOT_NAME}`,
		"",
		`> ${summary.split("\n\n")[0]?.replaceAll("\n", " ") ?? ""}`,
		"",
		summary.split("\n\n").slice(1).join("\n\n"),
		"",
		"## Docs",
		"",
		...list,
		"",
		"## Optional",
		"",
		`- [Source code](${repository}): the repository, under the MIT licence`,
		"- [Every page in one file](/llms-full.txt)",
		"",
	].join("\n");
	const llmsFull = DOC_PAGES.map((page) => markdown[page.slug] ?? "").join("\n\n---\n\n");

	return { pages, markdown, llms, llmsFull };
}
