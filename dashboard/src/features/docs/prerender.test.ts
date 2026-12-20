import { DEFAULT_BOT_NAME } from "@testify/shared";
import { Lexer, type Tokens } from "marked";
import { DOC_FILES, DOC_PAGES, LOADERS } from "@/features/docs/docs.pages";
import { headingName, headingSlug, inlineText, sectionsOf, withoutMarkup } from "@/features/docs/markdown.utils";
import { prerenderSite, renderSources } from "@/features/docs/prerender";

const REPOSITORY = "https://github.com/Kkkermit/Testify";

describe("prerenderSite", () => {
	/** Most AI crawlers run no script, so the website's text has to be in the HTML the server sends. */
	it("writes every docs page, the docs index and the landing page, each with a title and its text", async () => {
		const site = await prerenderSite(REPOSITORY);
		const paths = ["/", "/docs", ...DOC_PAGES.map((page) => `/docs/${page.slug}`), "/terms", "/privacy"];

		const thin = paths.filter((path) => {
			const page = site.pages[path];
			return page === undefined || !page.title.includes("{bot}") || page.html.length < 200;
		});
		expect({ pages: Object.keys(site.pages).sort(), thin }).toEqual({ pages: [...paths].sort(), thin: [] });
	});

	/** The docs hold HTML for GitHub's renderer, and none of it may reach the page: the website draws none of it either. */
	it("drops every raw HTML tag a file holds, and links only to pages, the source browser, anchors or the web", async () => {
		const site = await prerenderSite(REPOSITORY);
		const problems = Object.entries(site.pages).flatMap(([path, page]) => [
			...[...page.html.matchAll(/<(script|img|div|picture|details|iframe|style|source)\b/g)].map(
				(match) => `${path}: <${match[1] ?? ""}>`,
			),
			...[...page.html.matchAll(/href="([^"]*)"/g)]
				.map((match) => match[1] ?? "")
				.filter((href) => !/^(?:https?:\/\/|mailto:|#|\/docs(?:\/|$)|\/source-code\/|\/$)/.test(href))
				.map((href) => `${path}: ${href}`),
		]);

		expect(problems).toEqual([]);
	});

	/** The server writes the bot's name wherever a page says `{bot}`, so docs that explain the placeholder must keep it. */
	it("keeps a `{bot}` the docs write about from being filled with the bot's name", () => {
		const html = renderSources(
			[{ file: "docs/faq.md", markdown: "A help article writes `{bot}` for the name." }],
			REPOSITORY,
		);

		expect(html).toContain("<code>&#123;bot}</code>");
		expect(html).not.toContain("{bot}");
	});

	it("gives each heading the id the website gives it, so a link to a section lands on it", async () => {
		const setup = (await prerenderSite(REPOSITORY)).pages["/docs/setup"]?.html ?? "";

		expect(setup).toContain('<h2 id="requirements">Requirements</h2>');
		expect(setup).toContain('<h3 id="1-install-the-tools">1. Install the tools</h3>');
	});

	/** llms.txt is read from the site's root, so its links have to work from there and reach every page's Markdown. */
	it("lists every page in llms.txt, as Markdown that exists, with no link left relative to the repository", async () => {
		const site = await prerenderSite(REPOSITORY);
		const listed = [...site.llms.matchAll(/\]\(\/docs\/([\w-]+)\.md\)/g)].map((match) => match[1]);
		const relative = [...site.llms.matchAll(/\]\((?!https?:|\/)([^)]+)\)/g)].map((match) => match[1]);

		expect({ listed, relative }).toEqual({ listed: DOC_PAGES.map((page) => page.slug), relative: [] });
		expect(Object.keys(site.markdown)).toEqual(DOC_PAGES.map((page) => page.slug));
		expect(site.llmsFull).toContain("DISCORD_TOKEN");
	});

	/** Every copy serves these, so a referral link in the README must reach none of them. */
	it("carries no referral link or deploy button from the README into any page, Markdown file or llms.txt", async () => {
		const site = await prerenderSite(REPOSITORY);
		const everything = JSON.stringify(site);

		expect(everything).not.toMatch(/https:\/\/[^\s"')]+\/r\/\w+/);
		expect(everything).not.toContain("1-Click Deploy");
	});

	/**
	 * The landing page is the README's opening, whose links name files and their headings; the FAQ's comparison sat
	 * under a section the FAQ page shows, and still led crawlers to the source browser, which they are kept out of.
	 */
	it("sends no link on the landing page to the source browser when a docs page shows what it points at", async () => {
		const opening = sectionsOf(await LOADERS["README.md"](), [`What is ${DEFAULT_BOT_NAME}?`, "Features"]).join("\n");
		const home = (await prerenderSite(REPOSITORY)).pages["/"]?.html ?? "";
		const links = [...opening.matchAll(/\]\((docs\/[\w./-]+\.md)(?:#([\w-]+))?\)/g)].map(
			([, file = "", hash = ""]) => ({
				file,
				hash,
			}),
		);

		const shown = await Promise.all(
			links.map(async (link) => ({ ...link, page: await pageShowing(link.file, link.hash) })),
		);
		const covered = shown.filter((link) => link.page !== null);
		const stray = covered
			.filter((link) => !home.includes(`href="/docs/${String(link.page)}${link.hash === "" ? "" : `#${link.hash}`}"`))
			.map((link) => `${link.file}#${link.hash}`);

		expect(covered.length).toBeGreaterThan(0);
		expect(stray).toEqual([]);
	});
});

/** The page that shows a file, or the heading a link names inside it, worked out from the file's own headings. */
async function pageShowing(file: string, hash: string): Promise<string | null> {
	const whole = DOC_PAGES.find(
		(page) => page.kind === "markdown" && page.sources.some((source) => source.file === file && !source.sections),
	);
	if (whole !== undefined) return whole.slug;
	if (hash === "" || !(DOC_FILES as readonly string[]).includes(file)) return null;

	const headings = Lexer.lex(withoutMarkup(await LOADERS[file as keyof typeof LOADERS]()), { gfm: true }).filter(
		(token): token is Tokens.Heading => token.type === "heading",
	);
	const at = headings.findIndex((heading) => headingSlug(inlineText(heading.text)) === hash);
	if (at === -1) return null;

	// The heading itself and every heading it sits under, nearest first.
	const within: string[] = [];
	let depth = Infinity;
	for (const heading of headings.slice(0, at + 1).reverse()) {
		if (heading.depth >= depth) continue;
		depth = heading.depth;
		within.push(headingName(heading.text));
	}

	const page = DOC_PAGES.find(
		(candidate) =>
			candidate.kind === "markdown" &&
			candidate.sources.some(
				(source) => source.file === file && (source.sections ?? []).some((name) => within.includes(headingName(name))),
			),
	);
	return page?.slug ?? null;
}
