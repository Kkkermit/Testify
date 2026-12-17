import { DOC_PAGES } from "@/features/docs/docs.pages";
import { prerenderSite } from "@/features/docs/prerender";

const REPOSITORY = "https://github.com/Kkkermit/Testify";

describe("prerenderSite", () => {
	/** Most AI crawlers run no script, so the website's text has to be in the HTML the server sends. */
	it("writes every docs page, the docs index and the landing page, each with a title and its text", async () => {
		const site = await prerenderSite(REPOSITORY);
		const paths = ["/", "/docs", ...DOC_PAGES.map((page) => `/docs/${page.slug}`)];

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
});
