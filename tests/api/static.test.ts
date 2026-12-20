import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { dashboardBuilt, dashboardRoot, resolveAsset, serveDashboard } from "@api/static";
import { INSTANCE_DEFAULTS, resetInstance, useInstance } from "@config/instance";
import { type LinkPreview } from "@lib/site/linkPreview.util";
import { inviteUrl } from "@testify/shared";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "testify-dash-"));
	mkdirSync(join(root, "assets"));
	writeFileSync(join(root, "index.html"), "<!doctype html><div id=root></div>");
	writeFileSync(join(root, "assets", "index-abc123.js"), "console.log(1)");
	writeFileSync(join(root, "assets", "index-abc123.js.map"), '{"sources":["../src/main.tsx"]}');
	writeFileSync(join(root, "robots.txt"), "User-agent: *\nDisallow: /\n");
	writeFileSync(join(root, "apple-touch-icon.png"), "png");
	writeFileSync(join(root, "manifest.webmanifest"), "{}");
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("dashboardRoot", () => {
	/** The root resolves outside the bot's own build output, so the built bot finds `dashboard/dist`. */
	it("points outside the bot's own build output", () => {
		const root = dashboardRoot();

		expect(root.endsWith(join("dashboard", "dist"))).toBe(true);
		expect(root).not.toContain(`${sep}dist${sep}dashboard`);
	});
});

describe("resolveAsset", () => {
	it("finds a built file", () => {
		expect(resolveAsset(root, "/assets/index-abc123.js")).toBe(join(root, "assets", "index-abc123.js"));
	});

	/** The check is on the resolved path, because `..%2f` survives one decode. */
	it("refuses anything that climbs out of the build directory", () => {
		for (const path of ["/../.env", "/..%2f.env", "/assets/../../.env", "/%2e%2e/%2e%2e/.env"]) {
			expect(resolveAsset(root, path)).toBeNull();
		}
	});

	/** Containment uses `relative` rather than a string prefix, which breaks on a root ending in a separator. */
	it("finds a built file whatever shape the root arrives in", () => {
		expect(resolveAsset(`${root}/`, "/assets/index-abc123.js")).toBe(join(root, "assets", "index-abc123.js"));
	});

	it("still refuses a climb when the root ends in a separator", () => {
		expect(resolveAsset(`${root}/`, "/../.env")).toBeNull();
	});

	it("refuses a path it cannot decode", () => {
		expect(resolveAsset(root, "/%")).toBeNull();
	});

	/** A disk that ignores case, a trailing dot or a stream name would otherwise hand a file over under a name no check knows. */
	it("answers only a name the build holds exactly", () => {
		for (const path of ["/ASSETS/INDEX-ABC123.JS", "/assets/index-abc123.js.", "/assets/index-abc123.js::$DATA"]) {
			expect(resolveAsset(root, path)).toBeNull();
		}
		expect(resolveAsset(root, "/assets/index-abc123.js", new Set(["assets/INDEX-abc123.js"]))).toBeNull();
	});

	it("returns nothing for a file that is not there", () => {
		expect(resolveAsset(root, "/assets/nope.js")).toBeNull();
	});

	/** A client route has no extension, and must fall through to index.html rather than 404. */
	it("does not treat an extensionless path as an asset", () => {
		expect(resolveAsset(root, "/guilds/900000000000000001")).toBeNull();
	});
});

describe("serveDashboard", () => {
	function appFor(): Hono<ApiBindings> {
		const app = new Hono<ApiBindings>();
		app.get("/api/health", (context) => context.json({ ok: true }));
		serveDashboard(app, root);

		return app;
	}

	/** Discord reads the page a pasted link points at and runs none of its script, so the page carries the card. */
	it("fills a page with its link preview, and serves it plain when the preview cannot be read", async () => {
		writeFileSync(join(root, "index.html"), "<!doctype html><head><title>Dashboard</title></head><div id=root></div>");
		const filled = new Hono<ApiBindings>();
		serveDashboard(filled, root, (path) =>
			Promise.resolve({
				name: "Helper",
				description: "Hi.",
				imageUrl: null,
				wide: false,
				url: `https://bot.example${path}`,
				clientId: null,
			}),
		);
		const failing = new Hono<ApiBindings>();
		serveDashboard(failing, root, () => Promise.reject(new Error("Discord is down")));

		const page = await (await filled.request("/docs")).text();
		const plain = await (await failing.request("/")).text();

		expect(page).toContain('<meta property="og:url" content="https://bot.example/docs" />');
		expect(page).toContain("<title>Helper</title>");
		expect(plain).toContain("<title>Dashboard</title>");
		expect(plain).not.toContain("og:title");
	});

	/** An admin panel has nothing worth indexing, and a crawler that finds one page finds the sign-in gate. */
	it("serves robots.txt as readable text rather than a download", async () => {
		const response = await appFor().request("/robots.txt");

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/plain");
		expect(await response.text()).toContain("Disallow: /");
	});

	it("serves a hashed asset with a long cache", async () => {
		const response = await appFor().request("/assets/index-abc123.js");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("immutable");
		expect(response.headers.get("content-type")).toContain("text/javascript");
	});

	/** An icon keeps its name when its picture changes, so a year-long cache would pin the old one. */
	it("caches an unhashed file for a day, not a year", async () => {
		const response = await appFor().request("/apple-touch-icon.png");

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
	});

	it("serves the manifest as a manifest", async () => {
		const response = await appFor().request("/manifest.webmanifest");

		expect(response.headers.get("content-type")).toContain("application/manifest+json");
	});

	/** A home-screen icon fetched from `/favicon.ico` used to receive the page itself, with a 200. */
	it("answers a missing file with a 404 rather than the page", async () => {
		for (const path of ["/favicon.ico", "/apple-touch-icon-precomposed.png", "/assets/gone-abc123.js"]) {
			const response = await appFor().request(path);

			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("id=root");
		}
	});

	/** A file's address in the source browser ends in its extension, and a hard refresh on one must still open the page. */
	it("hands a source file's address to the SPA, extension and all", async () => {
		const response = await appFor().request("/source-code/src/core/loader.ts");

		expect(response.status).toBe(200);
		expect(await response.text()).toContain("id=root");
	});

	/** React Router owns every path the API does not, which is what makes a deep link work on a hard refresh. */
	it("hands an unknown path to the SPA, uncached", async () => {
		const response = await appFor().request("/guilds/900000000000000001/levelling");

		expect(response.status).toBe(200);
		expect(await response.text()).toContain("id=root");
		expect(response.headers.get("cache-control")).toBe("no-cache");
	});

	/** A source map left in a build once let anybody browse the dashboard's original source tree in DevTools. */
	it.each(["/assets/index-abc123.js.map", "/assets/index-abc123.js%2Emap", "/assets/./index-abc123.js.map"])(
		"refuses a source map however its address is spelt: %s",
		async (path) => {
			const response = await appFor().request(path);

			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("main.tsx");
		},
	);

	/** Otherwise a typo in an API path silently returns HTML and the client parses it as JSON. */
	it("never answers an /api path with the SPA", async () => {
		expect((await appFor().request("/api/nope")).status).toBe(404);
	});

	it("leaves the real API routes alone", async () => {
		expect((await appFor().request("/api/health")).status).toBe(200);
	});

	/** A bot-only install has never run the dashboard build, and must not crash on start. */
	it("registers nothing when the dashboard has not been built", async () => {
		rmSync(join(root, "index.html"));
		expect(dashboardBuilt(root)).toBe(false);

		const app = new Hono<ApiBindings>();
		serveDashboard(app, root);

		expect((await app.request("/guilds")).status).toBe(404);
	});
});

describe("the pre-rendered pages", () => {
	const SHELL = '<!doctype html><head><title>Dashboard</title></head><body><div id="root"></div></body>';
	const PAGES = {
		"/": { title: "{bot}: a free Discord bot", description: null, html: "<main><p>Home text</p></main>" },
		"/docs": { title: "Docs · {bot}", description: "The docs.", html: "<main><h1>Docs</h1></main>", name: "Docs" },
		"/docs/setup": { title: "Setup · {bot} docs", description: "Every step.", html: "<main><h1>Setup</h1></main>" },
		"/terms": {
			title: "Terms of use · {bot}",
			description: "The rules for using {bot}.",
			html: "<main><p>By adding {bot} to a server</p></main>",
			name: "Terms of use",
		},
	};
	const card = (name = "Helper"): Promise<LinkPreview> =>
		Promise.resolve({
			name,
			description: "Hi.",
			imageUrl: null,
			wide: false,
			url: "https://bot.example/",
			clientId: "123456789012345678",
		});

	/** Every block of structured data a page carries, parsed. */
	function structuredData(page: string): Record<string, unknown>[] {
		return [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
			(match) => JSON.parse(match[1] ?? "") as Record<string, unknown>,
		);
	}

	function appWith(publicUrl: string | null, name?: string): Hono<ApiBindings> {
		writeFileSync(join(root, "index.html"), SHELL);
		mkdirSync(join(root, "prerender"), { recursive: true });
		writeFileSync(join(root, "prerender", "pages.json"), JSON.stringify(PAGES));
		mkdirSync(join(root, "docs"), { recursive: true });
		writeFileSync(join(root, "docs", "setup.md"), "# Setup\n");
		const app = new Hono<ApiBindings>();
		serveDashboard(app, root, () => card(name), publicUrl);
		return app;
	}

	/** Most AI crawlers run no script, so without this every docs page reached them as an empty `<div id="root">`. */
	it("serves a docs page's text, its own title and description, and the one address to credit", async () => {
		const page = await (await appWith("https://bot.example").request("/docs/setup/")).text();

		expect(page).toContain('<div id="root"><main><h1>Setup</h1></main></div>');
		expect(page).toContain("<title>Setup · Helper docs</title>");
		expect(page).toContain('<meta name="description" content="Every step." />');
		expect(page).toContain('<link rel="canonical" href="https://bot.example/docs/setup" />');
	});

	/** A shared link to a docs page used to unfurl titled with the bot's name alone, the same as every other page. */
	it("titles a page's card with the page, and gives a search result the trail down to it", async () => {
		const page = await (await appWith("https://bot.example").request("/docs/setup")).text();

		expect(page).toContain('<meta property="og:title" content="Setup · Helper docs" />');
		expect(page).toContain('<meta name="twitter:title" content="Setup · Helper docs" />');
		expect(page).toContain('<meta property="og:site_name" content="Helper" />');
		expect(structuredData(page)).toEqual([
			{
				"@context": "https://schema.org",
				"@type": "BreadcrumbList",
				itemListElement: [
					{ "@type": "ListItem", position: 1, name: "Helper", item: "https://bot.example/" },
					{ "@type": "ListItem", position: 2, name: "Docs", item: "https://bot.example/docs" },
					{ "@type": "ListItem", position: 3, name: "Setup", item: "https://bot.example/docs/setup" },
				],
			},
		]);
		expect(structuredData(await (await appWith(null).request("/docs/setup")).text())).toEqual([]);
	});

	/** The legal pages speak of the bot by name, and a copy must not be described as somebody else's. */
	it("writes the running bot's name, escaped, wherever a page says {bot}", async () => {
		const app = appWith("https://bot.example", "<b>Sam's</b> & bot");
		const page = await (await app.request("/terms")).text();

		expect(page).toContain("<p>By adding &lt;b&gt;Sam&#39;s&lt;/b&gt; &amp; bot to a server</p>");
		expect(page).toContain('content="The rules for using &lt;b&gt;Sam&#39;s&lt;/b&gt; &amp; bot."');
		expect(page).not.toContain("{bot}");
		expect(page).not.toContain("<b>Sam");
	});

	/** Every address under /docs answered 200 with the home page's title, so a typo was a page a search engine kept. */
	it("answers a docs address that names no page with the app and a 404 a search engine does not keep", async () => {
		const app = appWith("https://bot.example");
		const unknown = await app.request("/docs/no-such-page");
		const known = await app.request("/docs/setup");
		const guide = await app.request("/docs/guides/getting-started");

		expect(unknown.status).toBe(404);
		expect(unknown.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
		expect(await unknown.text()).toContain('<div id="root"></div>');
		expect([known.status, known.headers.get("x-robots-tag")]).toEqual([200, null]);
		expect(guide.status).toBe(200);
		expect((await app.request("/docs/guides")).status).toBe(200);
	});

	/** A copy run with `npm run dev` has no pre-rendered pages, and every docs page there is the app's to draw. */
	it("serves every docs address when the build wrote no pages", async () => {
		writeFileSync(join(root, "index.html"), SHELL);
		const app = new Hono<ApiBindings>();
		const published = serveDashboard(app, root, () => card(), "https://bot.example");

		expect(published).toEqual([]);
		expect((await app.request("/docs/no-such-page")).status).toBe(200);
	});

	it("leaves a page the build did not write as the app alone, and names no canonical address without a public one", async () => {
		const app = appWith(null);
		const guilds = await (await app.request("/guilds")).text();
		const docs = await (await app.request("/docs/setup")).text();

		expect(guilds).toContain('<div id="root"></div>');
		expect(guilds).toContain("<title>Helper</title>");
		expect(docs).not.toContain("canonical");
	});

	/** The bot's name is whatever its owner typed, so it must not be able to close the data block and start a script. */
	it("describes the landing page as software, with no way for a name to break out of the data", async () => {
		const hostile = "</script><script>alert(1)</script>";
		const page = await (await appWith("https://bot.example", hostile).request("/")).text();
		const graph = structuredData(page)[0]?.["@graph"] as Record<string, unknown>[];

		expect(page.match(/<script/g)).toHaveLength(1);
		expect(graph.map((block) => [block["@type"], block.name])).toEqual([
			["SoftwareApplication", hostile],
			["WebSite", hostile],
			["Organization", hostile],
		]);
	});

	/**
	 * A search engine shows the site's name and logo, and links it to the bot's other pages, only from these; a copy that
	 * names no profiles claims nobody's listings.
	 */
	it("names the site, its owner, the release and the invite on the landing page", async () => {
		useInstance({ ...INSTANCE_DEFAULTS, profiles: ["https://top.gg/bot/123456789012345678"] });
		const page = await (await appWith("https://bot.example/").request("/")).text();
		const graph = structuredData(page)[0]?.["@graph"] as Record<string, unknown>[];
		const sameAs = [INSTANCE_DEFAULTS.repository, "https://top.gg/bot/123456789012345678"];

		expect(graph).toEqual([
			expect.objectContaining({
				"@type": "SoftwareApplication",
				softwareVersion: expect.stringMatching(/^\d+\.\d+\.\d+/) as unknown,
				installUrl: inviteUrl("123456789012345678"),
				sameAs,
			}),
			{ "@type": "WebSite", name: "Helper", alternateName: "Helper Bot", url: "https://bot.example/" },
			{
				"@type": "Organization",
				name: "Helper",
				url: "https://bot.example/",
				logo: "https://bot.example/icon-512.png",
				sameAs,
			},
		]);
		expect(graph[0]).not.toHaveProperty("aggregateRating");

		resetInstance();
		const local = await (await appWith(null).request("/")).text();
		expect((structuredData(local)[0]?.["@graph"] as unknown[]).length).toBe(1);
	});

	it("lists every pre-rendered page in a sitemap, and points robots.txt at it, only with a public address", async () => {
		const app = appWith("https://bot.example/");
		const sitemap = await app.request("/sitemap.xml");
		const robots = await (await app.request("/robots.txt")).text();

		expect(sitemap.headers.get("content-type")).toContain("xml");
		expect(await sitemap.text()).toContain(
			"<loc>https://bot.example/</loc></url>\n\t<url><loc>https://bot.example/docs</loc></url>\n\t<url><loc>https://bot.example/docs/setup</loc>",
		);
		expect(robots).toContain("Sitemap: https://bot.example/sitemap.xml");

		rmSync(join(root, "prerender"), { recursive: true });
		rmSync(join(root, "docs"), { recursive: true });
		const local = appWith(null);
		expect((await local.request("/sitemap.xml")).status).toBe(404);
		expect(await (await local.request("/robots.txt")).text()).not.toContain("Sitemap");
	});

	it("serves a docs page's Markdown as text, and keeps the build's own record to itself", async () => {
		const app = appWith("https://bot.example");
		const markdown = await app.request("/docs/setup.md");

		expect(markdown.headers.get("content-type")).toContain("text/markdown");
		expect(await markdown.text()).toBe("# Setup\n");
		expect((await app.request("/prerender/pages.json")).status).toBe(404);
	});
});
