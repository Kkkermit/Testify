import { DOC_PAGES } from "@/features/docs/docs.pages";
import { prerenderSite, renderSources } from "@/features/docs/prerender";

const REPOSITORY = "https://github.com/Kkkermit/Testify";
const VERSION = "2.8.0";

describe("prerenderSite", () => {
	/** Most AI crawlers run no script, so the website's text has to be in the HTML the server sends. */
	it("writes every docs page, the docs index and the home page in every language, each with a title and its text", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const homes = ["/", "/de", "/es", "/fr", "/it", "/ja", "/nl", "/ru"];
		const paths = [...homes, "/docs", ...DOC_PAGES.map((page) => `/docs/${page.slug}`), "/terms", "/privacy"];

		const thin = paths.filter((path) => {
			const page = site.pages[path];
			return page === undefined || !page.title.includes("{bot}") || page.html.length < 200;
		});
		expect({ pages: Object.keys(site.pages).sort(), thin }).toEqual({ pages: [...paths].sort(), thin: [] });
	});

	/** The docs hold HTML for GitHub's renderer, and none of it may reach the page: the website draws none of it either. */
	it("drops every raw HTML tag a file holds, and links only to pages, the source browser, anchors, the web or the invite", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const problems = Object.entries(site.pages).flatMap(([path, page]) => [
			...[...page.html.matchAll(/<(script|img|div|picture|details|iframe|style|source)\b/g)].map(
				(match) => `${path}: <${match[1] ?? ""}>`,
			),
			...[...page.html.matchAll(/href="([^"]*)"/g)]
				.map((match) => match[1] ?? "")
				.filter(
					(href) =>
						!/^(?:https?:\/\/|mailto:|#|\/docs(?:\/|$)|\/source-code\/|\/(?:[a-z]{2}|terms|privacy)?$|\{invite\}$)/.test(
							href,
						),
				)
				.map((href) => `${path}: ${href}`),
		]);

		expect(problems).toEqual([]);
	});

	/** The server writes the bot's name and prefix wherever a page says `{bot}` or `{prefix}`, so docs about them keep them. */
	it("keeps a `{bot}` or `{prefix}` the docs write about from being filled in", () => {
		const html = renderSources(
			[{ file: "docs/faq.md", markdown: "A help article writes `{bot}` for the name and `{prefix}` for the prefix." }],
			REPOSITORY,
		);

		expect(html).toContain("<code>&#123;bot}</code>");
		expect(html).toContain("<code>&#123;prefix}</code>");
		expect(html).not.toMatch(/\{(?:bot|prefix)\}/);
	});

	/** Only the home page is written in each language; a docs page is the repository's English and says so to the server. */
	it("leaves every page but the homes without a language or versions, so the server keeps them English", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const marked = Object.entries(site.pages)
			.filter(([, page]) => page.lang !== undefined || page.alternates !== undefined)
			.map(([path]) => path);

		expect(marked).toEqual(["/", "/de", "/es", "/fr", "/it", "/ja", "/nl", "/ru"]);
	});

	it("gives each heading the id the website gives it, so a link to a section lands on it", async () => {
		const setup = (await prerenderSite(REPOSITORY, VERSION)).pages["/docs/setup"]?.html ?? "";

		expect(setup).toContain('<h2 id="requirements">Requirements</h2>');
		expect(setup).toContain('<h3 id="1-install-the-tools">1. Install the tools</h3>');
	});

	/** llms.txt is read from the site's root, so its links have to work from there and reach every page's Markdown. */
	it("lists every page in llms.txt, as Markdown that exists, with no link left relative to the repository", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const docs = site.llms.split("## Docs")[1] ?? "";
		const listed = [...docs.matchAll(/\]\(\/docs\/([\w-]+)\.md\)/g)].map((match) => match[1]);
		const relative = [...site.llms.matchAll(/\]\((?!https?:|\/)([^)]+)\)/g)].map((match) => match[1]);

		expect({ listed, relative }).toEqual({ listed: DOC_PAGES.map((page) => page.slug), relative: [] });
		expect(Object.keys(site.markdown)).toEqual(DOC_PAGES.map((page) => page.slug));
		expect(site.llmsFull).toContain("DISCORD_TOKEN");
	});

	/** A page's Markdown is fetched on its own, where a path relative to the repository leads to a page that is not there. */
	it("links from each page's Markdown only to other pages' Markdown, their own headings and the web, leaving code alone", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const pages = new Set(DOC_PAGES.map((page) => `/docs/${page.slug}.md`));
		const broken = Object.entries(site.markdown).flatMap(([slug, markdown]) =>
			[...markdown.replace(/^[ \t]*```[\s\S]*?^[ \t]*```$|`[^`\n]+`/gm, "").matchAll(/\]\(([^)\s]+)/g)]
				.map((match) => match[1] ?? "")
				.filter((href) => !/^(?:https?:|mailto:|#)/.test(href) && !pages.has(href.split("#")[0] ?? ""))
				.map((href) => `${slug}: ${href}`),
		);

		expect(broken).toEqual([]);
		expect(site.markdown["quick-start"]).toContain("(/docs/setup.md#running-it-in-docker)");
		expect(site.markdown.docker).toContain(`(${REPOSITORY}/blob/HEAD/Dockerfile)`);
	});

	/** Every copy serves these, so a referral link in the README must reach none of them. */
	it("carries no referral link or deploy button from the README into any page, Markdown file or llms.txt", async () => {
		const site = await prerenderSite(REPOSITORY, VERSION);
		const everything = JSON.stringify(site);

		expect(everything).not.toMatch(/https:\/\/[^\s"')]+\/r\/\w+/);
		expect(everything).not.toContain("1-Click Deploy");
	});
});
