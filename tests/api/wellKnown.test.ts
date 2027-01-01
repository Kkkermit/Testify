import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { indexable } from "@api/middleware/security";
import { serveDashboard } from "@api/static";

/** The real files over a stub index.html, since CI's test job never builds `dashboard/dist`. */
const PUBLIC = resolve(__dirname, "../..", "dashboard/public");

/** Linked from public pages and kept out of results by their header, which a crawler has to be let in to read. */
const LINKED = ["/status", "/appearance", "/sign-in", "/guilds", "/source-code"];

const DRAWN_FROM = ["/assets/", "/fonts/", "/api/bot", "/api/site", "/api/support", "/api/support/articles/"];

let root: string;
let app: Hono<ApiBindings>;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), "testify-wellknown-"));
	cpSync(join(PUBLIC, ".well-known"), join(root, ".well-known"), { recursive: true });
	cpSync(join(PUBLIC, "robots.txt"), join(root, "robots.txt"));
	writeFileSync(join(root, "index.html"), "<!doctype html><div id=root></div>");

	app = new Hono<ApiBindings>();
	serveDashboard(app, root);
});

afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("well-known paths", () => {
	/** A leading dot segment must not be normalised away, or the file is served as the SPA shell. */
	it.each(["/.well-known/security.txt", "/robots.txt"])("serves %s as a file, not the SPA shell", async (path) => {
		const response = await app.request(path);
		const body = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/plain");
		expect(body).not.toContain("<!doctype html>");
	});

	it("serves the real security.txt rather than an empty one", async () => {
		expect(await (await app.request("/.well-known/security.txt")).text()).toContain("Contact:");
	});

	/** A favicon a crawler may not fetch is never shown beside a result, and the source browser is an empty shell to one. */
	it("lets a crawler fetch the icons and the pages the noindex header allows, and never the source browser", () => {
		const robots = readFileSync(join(PUBLIC, "robots.txt"), "utf8");
		const allowed = [...robots.matchAll(/^Allow: (\S+?)[$?]?$/gm)].map((match) => match[1] ?? "");
		const readOnly = ["/llms.txt", "/llms-full.txt", "/sitemap.xml", ...LINKED, ...DRAWN_FROM];

		expect(allowed).toEqual(
			expect.arrayContaining(["/favicon.png", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png"]),
		);
		expect(allowed.filter((path) => path.startsWith("/source-code/"))).toEqual([]);
		// Each ends in `$`, or `/guilds` would let a crawler into every server's pages too.
		expect(LINKED.filter((path) => !robots.includes(`\nAllow: ${path}$\n`) || indexable(path))).toEqual([]);
		expect(allowed.filter((path) => !readOnly.includes(path) && !indexable(path))).toEqual([]);
	});

	/** Google runs no script it may not fetch, and draws a public page from these; none of them is a result itself. */
	it("lets a crawler fetch what a public page is drawn from, without keeping any of it", () => {
		const robots = readFileSync(join(PUBLIC, "robots.txt"), "utf8");

		expect(DRAWN_FROM.filter((path) => !new RegExp(`^Allow: ${path}\\$?$`, "m").test(robots))).toEqual([]);
		expect(DRAWN_FROM.filter(indexable)).toEqual([]);
		expect(robots).not.toMatch(/^Allow: \/api\/$/m);
	});

	/** The website's languages are the dashboard's, so a language it adds has a home a crawler may reach and keep. */
	it("lets a crawler fetch and keep the home page in every language the website has, at its own address", () => {
		const languages = readFileSync(resolve(__dirname, "../..", "dashboard/src/i18n/languages.ts"), "utf8");
		const locales = [...(/LOCALES = \[([^\]]*)\]/.exec(languages)?.[1] ?? "").matchAll(/"(\w+)"/g)].map(
			(match) => match[1] ?? "",
		);
		const homes = locales.map((locale) => (locale === "en" ? "/" : `/${locale}`));
		const robots = readFileSync(join(PUBLIC, "robots.txt"), "utf8");

		expect(homes).toHaveLength(8);
		// With a query too: a link from a listing carries one, and the page names its own address without it.
		const ways = homes.flatMap((path) => [`${path}$`, `${path}?`]);
		expect(homes.filter((path) => !indexable(path))).toEqual([]);
		expect(ways.filter((rule) => !robots.includes(`\nAllow: ${rule}\n`))).toEqual([]);
	});
});
