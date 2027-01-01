import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { gunzipSync } from "node:zlib";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { dashboardBuilt, dashboardRoot, resolveAsset, serveDashboard } from "@api/static";
import { HOUR_MS } from "@config/constants";
import { INSTANCE_DEFAULTS, resetInstance, useInstance } from "@config/instance";
import { BOT_LANGUAGES } from "@config/languages";
import { type Guide, type GuideSource, guidesOf } from "@lib/site/guidePages.util";
import { type PublishedPages } from "@lib/site/indexNow.util";
import { type LinkPreview } from "@lib/site/linkPreview.util";
import { resetSupportDesk } from "@lib/support/supportDesk.util";
import { inviteUrl, type SupportCatalogueEntry } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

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

	it("gzips a script and a page for a caller that takes it, sends them plain to one that does not, and leaves a picture be", async () => {
		const app = appFor();
		const taking = { headers: { "Accept-Encoding": "gzip, br" } };
		const read = async (path: string, init?: RequestInit) => {
			const response = await app.request(path, init);
			const body = Buffer.from(await response.arrayBuffer());
			const encoding = response.headers.get("content-encoding");
			return {
				encoding,
				vary: response.headers.get("vary"),
				text: (encoding === "gzip" ? gunzipSync(body) : body).toString(),
			};
		};

		const script = { vary: "Accept-Encoding", text: "console.log(1)" };
		expect(await read("/assets/index-abc123.js", taking)).toEqual({ ...script, encoding: "gzip" });
		expect(await read("/assets/index-abc123.js")).toEqual({ ...script, encoding: null });
		expect(await read("/guilds", taking)).toMatchObject({ encoding: "gzip", text: expect.stringContaining("id=root") });
		expect(await read("/apple-touch-icon.png", taking)).toEqual({ encoding: null, vary: null, text: "png" });
	});

	it("sends the built page's own file name to the home page", async () => {
		const response = await appFor().request("/index.html");

		expect(response.status).toBe(301);
		expect(response.headers.get("location")).toBe("/");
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

	/** `extname("/.env")` is empty, so a scanner asking for one was handed the app with a 200, as if it had found it. */
	it.each(["/.env", "/%2eenv", "/.git/config", "/guilds/1/.env", "/.well-known/nothing", "/wp-login.php/"])(
		"answers a hidden file with a 404 rather than the page: %s",
		async (path) => {
			const response = await appFor().request(path);

			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("id=root");
		},
	);

	/** A file's address in the source browser ends in its extension, and a hard refresh on one must still open the page. */
	it.each(["/source-code/src/core/loader.ts", "/source-code/.env.example", "/source-code/.github/workflows/ci.yml"])(
		"hands a source file's address to the SPA, extension and all: %s",
		async (path) => {
			const response = await appFor().request(path);

			expect(response.status).toBe(200);
			expect(await response.text()).toContain("id=root");
		},
	);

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

		expect(page).toContain('<div id="root"><div class="prerendered"><main><h1>Setup</h1></main></div></div>');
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
		expect(unknown.headers.get("x-robots-tag")).toBe("noindex");
		expect(await unknown.text()).toContain('<div id="root"></div>');
		expect([known.status, known.headers.get("x-robots-tag")]).toEqual([200, null]);
		expect(guide.status).toBe(200);
		expect((await app.request("/docs/guides")).status).toBe(200);
	});

	/** Read from the app's own routes, so a new screen cannot be served as a missing page. */
	it("answers an address the app has no screen for with a 404, and every screen it has with a 200", async () => {
		const routes = readFileSync(join(__dirname, "../../dashboard/src/routes.tsx"), "utf8");
		const written = new Set([...BOT_LANGUAGES.map((language) => `/${language}`), "/terms", "/privacy"]);
		const screens = [...routes.matchAll(/path: "(\/[^"]*)"/g)]
			.map((match) => match[1] ?? "")
			.filter((path) => !written.has(path) && path !== "/docs/:slug");
		const app = appWith("https://bot.example");
		const statusOf = async (path: string): Promise<number> => (await app.request(path)).status;

		expect(screens.length).toBeGreaterThan(50);
		for (const path of screens) expect({ path, status: await statusOf(path) }).toEqual({ path, status: 200 });
		for (const path of ["/wp-admin", "/phpmyadmin/", "/api", "/index.php/admin", "/guild"]) {
			expect({ path, status: await statusOf(path) }).toEqual({ path, status: 404 });
		}
	});

	/** A copy run with `npm run dev` has no pre-rendered pages, and every docs page there is the app's to draw. */
	it("serves every docs address when the build wrote no pages", async () => {
		writeFileSync(join(root, "index.html"), SHELL);
		const app = new Hono<ApiBindings>();
		const published = serveDashboard(app, root, () => card(), "https://bot.example");

		expect([...published.hashes()]).toEqual([]);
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

	/** An assistant handed the file's text has no address to put in front of `/docs/setup.md`. */
	it("gives every link in a file read on its own the site's address, and leaves it alone without one", async () => {
		const text = "- [Setup](/docs/setup.md)\n- [Code](https://github.com/a/b)\n\n[more]: /docs/faq.md\n";
		const full =
			"- [Setup](https://bot.example/docs/setup.md)\n- [Code](https://github.com/a/b)\n\n[more]: https://bot.example/docs/faq.md\n";
		const readWith = async (publicUrl: string | null, headers: Record<string, string> = {}): Promise<string> => {
			writeFileSync(join(root, "llms.txt"), text);
			const answer = await appWith(publicUrl).request("/llms.txt", { headers });
			if (answer.headers.get("content-encoding") !== "gzip") return answer.text();
			return gunzipSync(Buffer.from(await answer.arrayBuffer())).toString("utf8");
		};

		expect(await readWith("https://bot.example/")).toBe(full);
		expect(await readWith("https://bot.example/", { "Accept-Encoding": "gzip" })).toBe(full);
		expect(await readWith(null)).toBe(text);
	});
});

describe("a docs page asked for again, or as Markdown", () => {
	const files = { "/docs/setup": { title: "Setup · {bot}", description: "Every step.", html: "<main>Setup</main>" } };

	function docsApp(): { app: Hono<ApiBindings>; published: PublishedPages } {
		writeFileSync(join(root, "index.html"), '<!doctype html><head></head><body><div id="root"></div></body>');
		mkdirSync(join(root, "prerender"), { recursive: true });
		writeFileSync(join(root, "prerender", "pages.json"), JSON.stringify(files));
		mkdirSync(join(root, "docs"), { recursive: true });
		writeFileSync(join(root, "docs", "setup.md"), "# Setup\n");
		const app = new Hono<ApiBindings>();
		return { app, published: serveDashboard(app, root, undefined, "https://bot.example") };
	}

	/** Otherwise every recrawl fetches the whole site again. */
	it("answers a copy already held with 304 and no body, gzipped or not", async () => {
		const { app } = docsApp();
		for (const path of ["/docs/setup", "/docs/setup.md"]) {
			for (const headers of [{}, { "Accept-Encoding": "gzip" }]) {
				const tag = (await app.request(path, { headers })).headers.get("etag") ?? "";
				const again = await app.request(path, { headers: { ...headers, "If-None-Match": tag } });

				expect({ path, status: again.status }).toEqual({ path, status: 304 });
				expect(await again.text()).toBe("");
			}
		}
	});

	it("gives a reader that prefers Markdown the page's Markdown, and a browser or a search engine the page", async () => {
		const { app } = docsApp();
		const typeFor = async (accept?: string): Promise<string | null> =>
			(await app.request("/docs/setup", { headers: accept === undefined ? {} : { Accept: accept } })).headers.get(
				"content-type",
			);

		expect(await typeFor("text/markdown, text/html, */*")).toContain("text/markdown");
		for (const accept of [
			undefined,
			"*/*",
			"text/html,application/xhtml+xml,*/*;q=0.8",
			"text/markdown;q=0.5, text/html",
			"*/*, text/markdown;q=0.1",
		]) {
			expect({ accept, type: await typeFor(accept) }).toEqual({ accept, type: "text/html; charset=UTF-8" });
		}
		expect((await app.request("/docs/setup")).headers.get("vary")).toContain("Accept,");
	});

	/** A search engine trusts a date only while it is true, so a page with none recorded gives none. */
	it("dates a page in the sitemap once its last change is known", async () => {
		const { app, published } = docsApp();
		expect(await (await app.request("/sitemap.xml")).text()).not.toContain("lastmod");

		published.date(new Map([["https://bot.example/docs/setup", new Date("2027-01-01T10:00:00Z")]]));

		expect(await (await app.request("/sitemap.xml")).text()).toContain(
			"<loc>https://bot.example/docs/setup</loc><lastmod>2027-01-01T10:00:00.000Z</lastmod>",
		);
	});
});

describe("the home page in every language", () => {
	const SHELL =
		'<!doctype html><html lang="en"><head><title>Dashboard</title></head><body><div id="root"></div></body></html>';
	const VERSIONS = { en: "/", fr: "/fr", ja: "/ja", "x-default": "/" };
	const hero = (lede: string): string =>
		`<main><h1>${lede}</h1><p>{bot} <code>{prefix}rank</code></p><p><!--invite--><a href="{invite}">Add</a><!--/invite--> <a href="/docs">Docs</a></p></main>`;
	const PAGES = {
		"/": {
			title: "Free Discord bot · {bot}",
			description: "{bot} is a free Discord bot.",
			html: hero("Run your server"),
			lang: "en",
			alternates: VERSIONS,
		},
		"/fr": {
			title: "Bot Discord gratuit · {bot}",
			description: "{bot} est un bot Discord gratuit.",
			html: hero("Gérez votre serveur"),
			lang: "fr",
			alternates: VERSIONS,
		},
		"/docs": { title: "Docs · {bot}", description: "The docs.", html: "<main><h1>Docs</h1></main>", name: "Docs" },
	};
	const card = (clientId: string | null = "123456789012345678"): Promise<LinkPreview> =>
		Promise.resolve({ name: "Helper", description: "Hi.", imageUrl: null, wide: false, url: null, clientId });

	function appWith(publicUrl: string | null, clientId?: string | null): Hono<ApiBindings> {
		writeFileSync(join(root, "index.html"), SHELL);
		mkdirSync(join(root, "prerender"), { recursive: true });
		writeFileSync(join(root, "prerender", "pages.json"), JSON.stringify(PAGES));
		const app = new Hono<ApiBindings>();
		serveDashboard(app, root, () => card(clientId), publicUrl);
		return app;
	}

	const alternatesOf = (page: string): string[] =>
		[...page.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)" \/>/g)].map(
			([, language, url]) => `${String(language)} ${String(url)}`,
		);

	afterEach(() => resetInstance());

	/** Without its own language on `<html>`, a search engine and a screen reader both take the French page for English. */
	it("serves a language's home in that language, with its own title, description and address", async () => {
		const response = await appWith("https://bot.example").request("/fr");
		const page = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("x-robots-tag")).toBeNull();
		expect(page).toContain('<html lang="fr">');
		expect(page).toContain("<title>Bot Discord gratuit · Helper</title>");
		expect(page).toContain('<meta name="description" content="Helper est un bot Discord gratuit." />');
		expect(page).toContain('<link rel="canonical" href="https://bot.example/fr" />');
		expect(page).toContain("<h1>Gérez votre serveur</h1>");
		expect(await (await appWith("https://bot.example").request("/docs")).text()).toContain('<html lang="en">');
	});

	/** Each version names every other, itself included, or a search engine ignores the set; only at a public address. */
	it("names every language's version of a home at its public address, and none without one", async () => {
		const app = appWith("https://bot.example/");
		const expected = ["en https://bot.example/", "fr https://bot.example/fr", "ja https://bot.example/ja"];

		expect(alternatesOf(await (await app.request("/")).text())).toEqual([
			...expected,
			"x-default https://bot.example/",
		]);
		expect(alternatesOf(await (await app.request("/fr")).text())).toEqual([
			...expected,
			"x-default https://bot.example/",
		]);
		expect(alternatesOf(await (await app.request("/docs")).text())).toEqual([]);

		const local = await (await appWith(null).request("/fr")).text();
		expect(alternatesOf(local)).toEqual([]);
		expect(local).toContain('<html lang="fr">');
	});

	/** The invite needs the bot's application id, so a link the build wrote must never reach the page with no address. */
	it("writes this copy's name, prefix and invite into a home, and drops the invite until Discord has said who the bot is", async () => {
		useInstance({ ...INSTANCE_DEFAULTS, defaultPrefix: "!" });
		const known = await (await appWith(null).request("/fr")).text();
		const unknown = await (await appWith(null, null).request("/fr")).text();

		expect(known).toContain(
			`<p>Helper <code>!rank</code></p><p><a href="${inviteUrl("123456789012345678").replaceAll("&", "&amp;")}">Add</a> <a href="/docs">Docs</a></p>`,
		);
		expect(unknown).toContain('<p>Helper <code>!rank</code></p><p> <a href="/docs">Docs</a></p>');
		expect(`${known}${unknown}`).not.toMatch(/\{(?:bot|prefix|invite)\}|<!--\/?invite-->/);
	});

	/** A language's home is the home page in another language, not a page beneath the English one. */
	it("describes a language's home as the software, in its language, with no trail under the English home", async () => {
		const page = await (await appWith("https://bot.example").request("/fr")).text();
		const blocks = [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
			(match) => JSON.parse(match[1] ?? "") as Record<string, unknown>,
		);
		const graph = blocks[0]?.["@graph"] as Record<string, unknown>[] | undefined;

		expect(blocks).toHaveLength(1);
		expect(graph?.[0]).toEqual(
			expect.objectContaining({
				"@type": "SoftwareApplication",
				description: "Helper est un bot Discord gratuit.",
				inLanguage: "fr",
			}),
		);
		expect(page).not.toContain("BreadcrumbList");
	});

	it("lists every language's version beside each home in the sitemap, and none beside a page with no versions", async () => {
		const sitemap = await (await appWith("https://bot.example").request("/sitemap.xml")).text();
		const versions = [
			'<xhtml:link rel="alternate" hreflang="en" href="https://bot.example/" />',
			'<xhtml:link rel="alternate" hreflang="fr" href="https://bot.example/fr" />',
			'<xhtml:link rel="alternate" hreflang="ja" href="https://bot.example/ja" />',
			'<xhtml:link rel="alternate" hreflang="x-default" href="https://bot.example/" />',
		].join("\n\t\t");

		expect(sitemap).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
		expect(sitemap).toContain(`<url><loc>https://bot.example/fr</loc>\n\t\t${versions}\n\t</url>`);
		expect(sitemap).toContain(`<url><loc>https://bot.example/</loc>\n\t\t${versions}\n\t</url>`);
		expect(sitemap).toContain("<url><loc>https://bot.example/docs</loc></url>");
	});
});

describe("the help articles as pages", () => {
	const SHELL = '<!doctype html><head><title>Dashboard</title></head><body><div id="root"></div></body>';
	const NAV = '<nav aria-label="Docs"><h2>Docs</h2><ul><li><a href="/docs/setup">Setup</a></li></ul></nav>';
	const PAGES = {
		"/docs/setup": { title: "Setup · Docs · {bot}", description: "Every step.", html: "<main><h1>Setup</h1></main>" },
		"/docs/guides": {
			title: "Guides · Docs · {bot}",
			description: "Setting up each feature.",
			html: `<main><article><h1>Guides</h1><p>Setting up each feature.</p></article>${NAV}</main>`,
		},
	};
	const entry = (id: string, title: string, topic: SupportCatalogueEntry["topic"]): SupportCatalogueEntry => ({
		id,
		title,
		topic,
		kind: topic === "commands" ? "command" : "article",
		featured: false,
		keywords: [],
		questions: [],
	});
	const CATALOGUE = [
		entry("tickets", "Support tickets", "setup"),
		entry("add-the-bot", "Adding Helper to your server", "getting-started"),
		entry("levelling", "Levelling", "setup"),
		entry("command-play", "The /play command", "commands"),
	];
	const GUIDES: Record<string, Guide> = {
		"add-the-bot": {
			article: {
				id: "add-the-bot",
				title: "Adding Helper to your server",
				topic: "getting-started",
				body: "### Steps\n1. Open the **invite** link.\n\nYou need `Manage Server` in a server to add a bot to it.\n> Ask an admin.",
			},
			related: [{ id: "tickets", title: "Support tickets", topic: "setup" }],
		},
	};
	const fakeSource = (guides: Record<string, Guide> = GUIDES): GuideSource => ({
		catalogue: () => CATALOGUE,
		read: (id) => guides[id] ?? null,
	});
	const card = (): Promise<LinkPreview> =>
		Promise.resolve({ name: "Helper", description: "Hi.", imageUrl: null, wide: false, url: null, clientId: null });

	function appWith(source: GuideSource, pages: Record<string, unknown> = PAGES): Hono<ApiBindings> {
		writeFileSync(join(root, "index.html"), SHELL);
		mkdirSync(join(root, "prerender"), { recursive: true });
		writeFileSync(join(root, "prerender", "pages.json"), JSON.stringify(pages));
		const app = new Hono<ApiBindings>();
		serveDashboard(app, root, card, "https://bot.example", source);
		return app;
	}

	beforeEach(() => resetSupportDesk());

	/** An article is written by the server, not the build, so the trail has to end on it rather than on the guides. */
	it("ends an article's breadcrumb trail on the article, under the docs and the guides", async () => {
		const pages = {
			...PAGES,
			"/": { title: "{bot}", description: null, html: "<main></main>" },
			"/docs": { title: "Docs · {bot}", description: "The docs.", html: "<main></main>", name: "Docs" },
		};
		const page = await (await appWith(fakeSource(), pages).request("/docs/guides/add-the-bot")).text();
		const data = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(page)?.[1] ?? "{}";
		const trail = (JSON.parse(data) as { itemListElement?: { name: string; item: string }[] }).itemListElement ?? [];

		expect(trail.map((step) => [step.name, step.item])).toEqual([
			["Helper", "https://bot.example/"],
			["Docs", "https://bot.example/docs"],
			["Guides", "https://bot.example/docs/guides"],
			["Adding Helper to your server", "https://bot.example/docs/guides/add-the-bot"],
		]);
	});

	/** The guides were fetched in the browser, so a search engine reading the HTML found 104 empty pages. */
	it("serves an article as its own page: title, description, address, text, related guides and the docs beside it", async () => {
		const response = await appWith(fakeSource()).request("/docs/guides/add-the-bot/");
		const page = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-cache");
		expect(response.headers.get("x-robots-tag")).toBeNull();
		expect(page).toContain("<title>Adding Helper to your server · Discord bot docs · Helper</title>");
		expect(page).toContain(
			'<meta name="description" content="You need Manage Server in a server to add a bot to it. Ask an admin." />',
		);
		expect(page).toContain('<link rel="canonical" href="https://bot.example/docs/guides/add-the-bot" />');
		expect(page).toContain(
			'<div id="root"><div class="prerendered"><main><article><h1>Adding Helper to your server</h1><h2>Steps</h2><ol><li>Open the <strong>invite</strong> link.</li></ol>',
		);
		expect(page).toContain("<aside><p>Ask an admin.</p></aside>");
		expect(page).toContain('<li><a href="/docs/guides/tickets">Support tickets</a></li>');
		expect(page).toContain(`</article>${NAV}</main></div></div>`);
	});

	/** The build writes the docs' text files without the articles, since only the server knows them. */
	it("adds every article to the text copies of the docs, and dates each by its own words", async () => {
		appWith(fakeSource());
		mkdirSync(join(root, "docs"), { recursive: true });
		for (const name of ["llms-full.txt", "docs/guides.md", "docs/setup.md"])
			writeFileSync(join(root, name), "# Docs\n");
		const full = new Hono<ApiBindings>();
		const published = serveDashboard(full, root, card, "https://bot.example", fakeSource());
		const article =
			"### [Adding Helper to your server](https://bot.example/docs/guides/add-the-bot)\n\n### Steps\n1. Open the **invite** link.";

		expect(await (await full.request("/llms-full.txt")).text()).toContain(article);
		expect(await (await full.request("/docs/guides.md")).text()).toContain(article);
		expect(await (await full.request("/docs/setup.md")).text()).toBe("# Docs\n");
		expect(published.hashes().get("/docs/guides/add-the-bot")).toBeDefined();
	});

	/** Reading every article holds up the bot's one thread, and a stranger may ask as often as the limit allows. */
	it("fills the articles in once for everybody asking, and again when a new name should show", async () => {
		const source = fakeSource();
		const read = jest.spyOn(source, "read");
		writeFileSync(join(root, "llms-full.txt"), "# Docs\n");
		const clock = jest.spyOn(Date, "now").mockReturnValue(0);
		const app = appWith(source);

		await app.request("/llms-full.txt");
		const once = read.mock.calls.length;
		for (const headers of [{}, { "Accept-Encoding": "gzip" }]) await app.request("/llms-full.txt", { headers });
		expect(read).toHaveBeenCalledTimes(once);

		clock.mockReturnValue(HOUR_MS);
		await app.request("/llms-full.txt");
		expect(read).toHaveBeenCalledTimes(once * 2);
	});

	/** The list of pages is left out of every other page's date, and on the index it is the page. */
	it("counts a new page as a change to the docs index, and to no other page", () => {
		const hashesWith = (nav: string): ReadonlyMap<string, string> => {
			const page = { title: "Docs", description: "Docs", html: `<main>Docs<nav>${nav}</nav></main>` };
			appWith(fakeSource(), { "/docs": page, "/docs/setup": page });
			return serveDashboard(new Hono<ApiBindings>(), root).hashes();
		};
		const before = hashesWith("Setup");
		const after = hashesWith("Setup, FAQ");

		expect(after.get("/docs")).not.toBe(before.get("/docs"));
		expect(after.get("/docs/setup")).toBe(before.get("/docs/setup"));
	});

	it("lists every written article on the guides page, by topic, each a link, and leaves the command pages to the command list", async () => {
		const page = await (await appWith(fakeSource()).request("/docs/guides")).text();

		expect(page).toContain("<title>Guides · Docs · Helper</title>");
		expect(page).toContain(
			"<p>Setting up each feature.</p>" +
				'<section><h2>Getting started</h2><ul><li><a href="/docs/guides/add-the-bot">Adding Helper to your server</a></li></ul></section>' +
				'<section><h2>Setting up features</h2><ul><li><a href="/docs/guides/levelling">Levelling</a></li><li><a href="/docs/guides/tickets">Support tickets</a></li></ul></section>' +
				`</article>${NAV}`,
		);
		expect(page).not.toContain("command-play");
	});

	/** A 200 for a guide that is not there tells a search engine the empty page is worth keeping. */
	it("answers an unknown guide with the app, a 404 and noindex", async () => {
		const app = appWith(fakeSource());

		for (const path of ["/docs/guides/nothing-here", "/docs/guides/Add-The-Bot", "/docs/guides/a/b"]) {
			const response = await app.request(path);
			const page = await response.text();

			expect({ path, status: response.status }).toEqual({ path, status: 404 });
			expect(response.headers.get("x-robots-tag")).toBe("noindex");
			expect(page).toContain('<div id="root"></div>');
			expect(page).not.toContain("canonical");
		}
	});

	/** A switched-off feature's guides leave Discord, the dashboard and the docs, so they cannot stay on the website. */
	it("hides an article this copy switched off, and lists it only while it is on", async () => {
		const on = appWith(guidesOf(createMockClient()));
		const music = await on.request("/docs/guides/music");
		const onMap = await (await on.request("/sitemap.xml")).text();

		expect(music.status).toBe(200);
		expect(await music.text()).toContain("<h1>Playing music</h1>");
		expect(onMap).toContain("<loc>https://bot.example/docs/guides/music</loc>");
		expect(onMap).toContain("<loc>https://bot.example/docs/guides/add-the-bot</loc>");

		resetSupportDesk();
		const off = appWith(guidesOf(createMockClient({ featuresOff: new Set(["music"]) })));
		const hidden = await off.request("/docs/guides/music");

		expect(hidden.status).toBe(404);
		expect(hidden.headers.get("x-robots-tag")).toBe("noindex");
		expect(await (await off.request("/docs/guides")).text()).not.toContain("/docs/guides/music");
		expect(await (await off.request("/sitemap.xml")).text()).not.toContain("/docs/guides/music");
	});

	/** An article is a file anybody can propose, so nothing in one may become markup or a script on the page. */
	it("escapes a hostile article, and follows no link the website would not", async () => {
		const hostile: Guide = {
			article: {
				id: "hostile",
				title: "</title><script>alert(1)</script>",
				topic: "setup",
				body: '<img src=x onerror=alert(1)> "quoted" [run](javascript:alert) [away](https://evil.example/)',
			},
			related: [{ id: "x", title: "<b>bold</b>", topic: "setup" }],
		};
		const page = await (await appWith(fakeSource({ hostile })).request("/docs/guides/hostile")).text();
		// The breadcrumb's structured data is the page's one script, and escapes its own `<`.
		const markup = page.replace(/<script type="application\/ld\+json">[^<]*<\/script>/, "");

		expect(markup).not.toMatch(/<script|<img|<b>|javascript:|evil\.example/);
		expect(page).toContain(
			"<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; · Discord bot docs · Helper</title>",
		);
		expect(page).toContain("<p>&lt;img src=x onerror=alert(1)&gt; &quot;quoted&quot; run away</p>");
		expect(page).toContain("&lt;b&gt;bold&lt;/b&gt;");
	});

	it("describes an article by its first paragraph as plain text, cut at a word under 160 characters", async () => {
		const long: Guide = {
			article: {
				id: "long",
				title: "Long",
				topic: "setup",
				body: `### First\n- a list\n\n**Bold** and \`code\` ${"word ".repeat(60)}`,
			},
			related: [],
		};
		const page = await (await appWith(fakeSource({ long })).request("/docs/guides/long")).text();
		const description = /<meta name="description" content="([^"]*)"/.exec(page)?.[1] ?? "";

		expect(description).toMatch(/^Bold and code word word .* word…$/);
		expect(description.length).toBeLessThan(160);
	});

	it("names every listed article in the sitemap after the pages the build wrote", async () => {
		const sitemap = await (await appWith(fakeSource()).request("/sitemap.xml")).text();
		const urls = [...sitemap.matchAll(/<loc>https:\/\/bot\.example([^<]*)<\/loc>/g)].map((match) => match[1]);

		expect(urls).toEqual([
			"/docs/setup",
			"/docs/guides",
			"/docs/guides/add-the-bot",
			"/docs/guides/levelling",
			"/docs/guides/tickets",
		]);
	});

	/** The guides are drawn inside the page the build wrote, so a build without it serves the app as it always did. */
	it("leaves the guides to the app when the build wrote no guides page", async () => {
		const { "/docs/guides": _guides, ...rest } = PAGES;
		const app = appWith(fakeSource(), rest);
		const response = await app.request("/docs/guides/add-the-bot");

		expect(response.status).toBe(200);
		expect(await response.text()).toContain('<div id="root"></div>');
		expect(await (await app.request("/sitemap.xml")).text()).not.toContain("/docs/guides");
	});
});
