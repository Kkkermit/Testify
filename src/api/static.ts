import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type Context, type Hono } from "hono";
import { accepts } from "hono/accepts";
import { etag } from "hono/etag";
import { type ApiBindings } from "@api/context";
import { NOINDEX } from "@api/middleware/security";
import { signedInOwner } from "@api/middleware/session";
import { MINUTE_MS } from "@config/constants";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { botVersion } from "@lib/bot";
import { TimedCache } from "@lib/infra";
import {
	type Crumb,
	escapeHtml,
	filledIn,
	GUIDES_PATH,
	guideAt,
	guidePaths,
	guidesMarkdown,
	type GuideSource,
	type LanguageVersion,
	type LinkPreview,
	type PrerenderedPage,
	publicAddress,
	type PublishedPages,
	withAlternates,
	withBreadcrumbs,
	withCanonical,
	withContent,
	withLanguage,
	withPreview,
	withStructuredData,
} from "@lib/site";
import { inviteUrl, SCREEN_ROUTES } from "@testify/shared";

const TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
	".md": "text/markdown; charset=utf-8",
	".xml": "application/xml; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".woff2": "font/woff2",
};

/** Not a picture or a font, which are compressed already. */
const SHRINKS = /^(?:text\/|application\/(?!octet-stream)|image\/svg)/;

const gzipped = promisify(gzip);

/** The docs as text, which is read with no page around it to say which site a link like `/docs/setup.md` belongs to. */
const TEXT_COPY = /^(?:llms(?:-full)?\.txt|docs\/[\w-]+\.md)$/;

/** The text copies that list every docs page's own words, to which the server adds the help articles. */
const WITH_GUIDES = new Set(["llms-full.txt", "docs/guides.md"]);

/** Filling in every article takes a tenth of a second, and a new name or a feature switched off should show soon. */
const GUIDES_KEPT_MS = 10 * MINUTE_MS;

/** A link to this site's own pages, in the text or in the list of addresses under it. */
const OWN_LINK = /(\]\(|^\[[^\]\n]+\]:[ \t]*)(?=\/)/gm;

const DOCS_PAGE = /^\/docs\/[\w-]+$/;

/** A reader that asks for Markdown first, as some coding assistants do; a browser and a search engine ask for HTML. */
function prefersMarkdown(context: Context<ApiBindings>): boolean {
	const type = accepts(context, {
		header: "Accept",
		supports: ["text/html", "application/xhtml+xml", "*/*", "text/markdown"],
		default: "text/html",
	});
	return type === "text/markdown";
}

function asGzip(context: Context<ApiBindings>): boolean {
	context.header("Vary", "Accept-Encoding", { append: true });
	if (context.req.header("Accept-Encoding")?.includes("gzip") !== true) return false;
	context.header("Content-Encoding", "gzip");
	return true;
}

async function sendPage(context: Context<ApiBindings>, html: string, status: 200 | 404 = 200): Promise<Response> {
	if (!asGzip(context)) return context.html(html, status);
	context.header("Content-Type", TYPES[".html"]);
	return context.body(new Uint8Array(await gzipped(html)), status);
}

/** Two levels above `__dirname` in both `src/api` and `dist/api`, never the working directory. */
export function dashboardRoot(): string {
	return resolve(__dirname, "..", "..", "dashboard", "dist");
}

export function dashboardBuilt(root = dashboardRoot()): boolean {
	return existsSync(join(root, "index.html"));
}

/** Every file in the build by its exact path, with `/` between folders whatever the platform. */
function builtFiles(root: string): Set<string> {
	return new Set(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")),
	);
}

/**
 * Only a path naming a built file exactly, so nothing outside the build is reachable and no name a filesystem folds
 * together (another case, a trailing dot, a stream) slips a file past the owner and source map checks.
 */
export function resolveAsset(root: string, pathname: string, files = builtFiles(root)): string | null {
	const decoded = safeDecode(pathname);
	if (decoded === null) return null;

	const wanted = posix.normalize(decoded).replace(/^\/+/, "");
	return files.has(wanted) && extname(wanted) !== "" ? join(root, ...wanted.split("/")) : null;
}

function safeDecode(pathname: string): string | null {
	try {
		return decodeURIComponent(pathname);
	} catch {
		return null;
	}
}

/**
 * The owner console's chunk, which Vite names after the lazily imported `OwnerPage`; checked on the resolved file, so
 * no spelling of the address reaches it.
 */
function isOwnerChunk(root: string, asset: string): boolean {
	return relative(root, dirname(asset)) === "assets" && /^OwnerPage-[\w-]+\.(?:js|css)$/.test(basename(asset));
}

/** A preview that cannot be read costs the link its card, never the page. */
async function cardOf(
	path: string,
	preview: ((path: string) => Promise<LinkPreview>) | undefined,
): Promise<LinkPreview | null> {
	if (preview === undefined) return null;
	try {
		return await preview(path);
	} catch {
		return null;
	}
}

/** The running release for the structured data, left out rather than published as a word. */
function releaseVersion(): string | null {
	const version = botVersion();
	return /^\d+\.\d+\.\d+/.test(version) ? version : null;
}

/** Each pre-rendered page on the way down to this one from the home page, which is named after the bot. */
function crumbsOf(
	path: string,
	current: PrerenderedPage,
	pages: ReadonlyMap<string, PrerenderedPage>,
	publicUrl: string,
	bot: string,
): Crumb[] {
	const parts = path.split("/").filter((part) => part !== "");
	const trail = ["/", ...parts.map((_, at) => `/${parts.slice(0, at + 1).join("/")}`)];
	return trail.flatMap((step) => {
		const page = step === path ? current : pages.get(step);
		if (page === undefined) return [];
		const name = step === "/" ? bot : (page.name ?? page.title.split(" · ")[0] ?? page.title);
		return [{ name: name.replaceAll("{bot}", () => bot), url: publicAddress(publicUrl, step) }];
	});
}

/** The home page and each language's version of it, which the home page names as its alternates. */
function isHome(path: string, pages: ReadonlyMap<string, PrerenderedPage>): boolean {
	return path === "/" || Object.values(pages.get("/")?.alternates ?? {}).includes(path);
}

/** The head a page is sent with: its own title on the card, and what it is in structured data. */
function headed(
	index: string,
	path: string,
	card: LinkPreview | null,
	page: PrerenderedPage | undefined,
	pages: ReadonlyMap<string, PrerenderedPage>,
	publicUrl: string | null,
): string {
	if (card === null) return index;
	try {
		if (page === undefined) return withPreview(index, card);

		const described = {
			...card,
			description: page.description?.replaceAll("{bot}", () => card.name) ?? card.description,
		};
		const shown = withPreview(
			index,
			described,
			page.title.replaceAll("{bot}", () => card.name),
		);
		// A language's home is not a page under the English one, so it gets the home page's data rather than a trail.
		if (isHome(path, pages)) {
			const { repository, profiles } = instanceConfig();
			return withStructuredData(shown, described, {
				base: publicUrl,
				repository,
				profiles,
				version: releaseVersion(),
				language: page.lang ?? "en",
			});
		}
		return publicUrl === null ? shown : withBreadcrumbs(shown, crumbsOf(path, page, pages, publicUrl, card.name));
	} catch {
		return index;
	}
}

const isText = (value: unknown): value is string => typeof value === "string";
const isTextRecord = (value: unknown): boolean =>
	typeof value === "object" && value !== null && Object.values(value).every(isText);

/** The public pages the build wrote as HTML, by path; a build without them serves the app alone. */
function readPrerendered(root: string): Map<string, PrerenderedPage> {
	try {
		const pages = JSON.parse(readFileSync(join(root, "prerender", "pages.json"), "utf8")) as Record<string, unknown>;
		return new Map(
			Object.entries(pages).filter((entry): entry is [string, PrerenderedPage] => {
				const page = entry[1] as Partial<PrerenderedPage> | null;
				return (
					isText(page?.title) &&
					isText(page.html) &&
					(page.lang === undefined || isText(page.lang)) &&
					(page.alternates === undefined || isTextRecord(page.alternates))
				);
			}),
		);
	} catch {
		return new Map();
	}
}

function versionsOf(publicUrl: string, page: PrerenderedPage | undefined): LanguageVersion[] {
	return Object.entries(page?.alternates ?? {}).map(([language, path]) => ({
		language,
		url: publicAddress(publicUrl, path),
	}));
}

/** Every pre-rendered page and its other languages, so a search engine finds each one without following links. */
function sitemapOf(
	publicUrl: string,
	paths: Iterable<string>,
	pages: ReadonlyMap<string, PrerenderedPage>,
	changedAt: ReadonlyMap<string, Date>,
): string {
	const entries = [...paths].map((path) => {
		const versions = versionsOf(publicUrl, pages.get(path)).map(
			(version) =>
				`\n\t\t<xhtml:link rel="alternate" hreflang="${escapeHtml(version.language)}" href="${escapeHtml(version.url)}" />`,
		);
		const url = publicAddress(publicUrl, path);
		const changed = changedAt.get(url)?.toISOString();
		const date = changed === undefined ? "" : `<lastmod>${changed}</lastmod>`;
		return `\t<url><loc>${url}</loc>${date}${versions.length === 0 ? "" : `${versions.join("")}\n\t`}</url>`;
	});
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
}

/**
 * What a page says, without the navigation every docs page shares, so adding a page does not change all the others; on
 * the docs index that list is the page.
 */
function hashOf(path: string, page: PrerenderedPage): string {
	const html = path === "/docs" ? page.html : page.html.replace(/<nav[\s\S]*?<\/nav>/g, "");
	const text = [page.title, page.description ?? "", html].join("\n");
	return createHash("sha256").update(text).digest("base64url").slice(0, 16);
}

/** The same for every missing file and every refused one, and never stored, so no cache hands a refusal to the owner. */
function missing(context: Context<ApiBindings>): Response | Promise<Response> {
	context.header("Cache-Control", "private, no-store");
	context.header("Vary", "Cookie");
	return context.notFound();
}

/** An address under `/docs` naming no page; the guides own their own addresses. */
const UNKNOWN_DOC = /^\/docs\/(?!guides$)[^/]+$/;

const firstPart = (path: string): string => path.split("/")[1] ?? "";

/** The first part of every address the app draws and the build writes no page for. */
const APP_PAGES = new Set([...SCREEN_ROUTES.map(firstPart), "appearance", "docs", "sign-in", "source-code", "status"]);

/** Serves the built app and its pages; what it returns is how the sitemap and IndexNow learn which pages changed. */
export function serveDashboard(
	app: Hono<ApiBindings>,
	root = dashboardRoot(),
	preview?: (path: string) => Promise<LinkPreview>,
	publicUrl: string | null = null,
	guides?: GuideSource,
): PublishedPages {
	if (!dashboardBuilt(root)) return { hashes: () => new Map(), date: () => undefined };

	const index = readFileSync(join(root, "index.html"), "utf8");
	const files = builtFiles(root);
	const pages = readPrerendered(root);
	// Each help article is drawn inside the guides page the build wrote, so a build without it serves the app alone.
	const guideShell = pages.get(GUIDES_PATH);
	const guided = guides === undefined || guideShell === undefined ? null : { source: guides, shell: guideShell };
	// Kept for good, since the build does not change while the bot runs.
	const squeezed = new TimedCache<Buffer>(Number.POSITIVE_INFINITY);
	const withGuides = new TimedCache<Buffer>(GUIDES_KEPT_MS);
	// Read on each call, because which guides exist depends on what is on.
	const published = (): string[] => [...pages.keys(), ...(guided === null ? [] : guidePaths(guided.source))];
	const pageAt = (path: string): PrerenderedPage | "missing" | undefined => {
		const guide = guided === null ? null : guideAt(path, guided.source, guided.shell);
		if (guide?.kind === "missing") return "missing";
		return guide?.page ?? pages.get(path);
	};
	let changedAt: ReadonlyMap<string, Date> = new Map();

	const nameOf = (asset: string): string => relative(root, asset).split(sep).join("/");

	const contentOf = async (asset: string): Promise<Buffer> => {
		const name = nameOf(asset);
		const content = await readFile(asset);
		if (!TEXT_COPY.test(name)) return content;

		const text = content.toString("utf8");
		const whole =
			guided !== null && WITH_GUIDES.has(name) ? `${text.trimEnd()}\n\n${guidesMarkdown(guided.source)}\n` : text;
		const site = publicUrl?.replace(/\/+$/, "") ?? "";
		return Buffer.from(whole.replace(OWN_LINK, (before) => `${before}${site}`));
	};

	const sendAsset = async (context: Context<ApiBindings>, asset: string): Promise<Response> => {
		const type = TYPES[extname(asset)] ?? "application/octet-stream";
		context.header("Content-Type", type);
		const filled = guided !== null && WITH_GUIDES.has(nameOf(asset));
		const plain = (): Promise<Buffer> => (filled ? withGuides.get(asset, () => contentOf(asset)) : contentOf(asset));
		const body =
			SHRINKS.test(type) && asGzip(context)
				? await (filled ? withGuides : squeezed).get(`${asset}.gz`, async () => gzipped(await plain()))
				: await plain();
		return context.body(new Uint8Array(body));
	};

	// So a crawler or a browser that holds a page already is told it has not changed, rather than sent it again.
	app.get("*", etag(), async (context) => {
		if (context.req.path.startsWith("/api/")) return context.notFound();

		// Absolute addresses only: a sitemap of `localhost` would tell a search engine where nobody can reach.
		if (context.req.path === "/sitemap.xml") {
			if (publicUrl === null || pages.size === 0) return missing(context);
			context.header("Content-Type", TYPES[".xml"] ?? "application/xml");
			context.header("Cache-Control", "public, max-age=86400");
			return context.body(sitemapOf(publicUrl, published(), pages, changedAt));
		}

		const asset = resolveAsset(root, context.req.path, files);

		// The build's page before the server has filled it in: no name, no preview, and stored for a day.
		if (asset === join(root, "index.html")) return context.redirect("/", 301);

		// The build's own record of the pages, which the pages themselves already serve.
		if (asset !== null && relative(root, asset).split(sep)[0] === "prerender") return missing(context);

		if (asset !== null && context.req.path === "/robots.txt" && publicUrl !== null && pages.size > 0) {
			context.header("Content-Type", TYPES[".txt"] ?? "text/plain");
			context.header("Cache-Control", "public, max-age=86400");
			const rules = await readFile(asset, "utf8");
			return context.body(`${rules.trimEnd()}\n\nSitemap: ${publicUrl.replace(/\/+$/, "")}/sitemap.xml\n`);
		}

		// A source map rebuilds the code it describes, so one left in a build is never handed out, however it is spelt.
		if (asset !== null && extname(asset) === ".map") return missing(context);

		// Answered like any missing file, so somebody else learns neither that it exists nor what the console holds.
		if (asset !== null && isOwnerChunk(root, asset)) {
			if (!(await signedInOwner(context))) return missing(context);
			// Private and never stored, or a cache in front of the bot could hand the owner's copy to anybody.
			context.header("Cache-Control", "private, no-store");
			context.header("Vary", "Cookie");
			context.header("Content-Type", TYPES[extname(asset)] ?? "application/octet-stream");
			return context.body(new Uint8Array(await readFile(asset)));
		}

		if (asset !== null) {
			// Only Vite's hashed names can be cached for a year; an icon keeps its name when its picture changes.
			context.header(
				"Cache-Control",
				context.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=86400",
			);
			return sendAsset(context, asset);
		}

		// A missing file is a 404: answering `/favicon.ico` with the page hands a home-screen icon an HTML document. The
		// source browser's addresses are the repository's own paths, so a `.ts` under it is a page rather than an asset.
		// `extname` finds nothing in `/.env` or `/.git/config`, so a dot file or folder is looked for by itself.
		const isFile = context.req.path.includes("/.") || extname(context.req.path) !== "";
		if (isFile && !context.req.path.startsWith("/source-code/")) return missing(context);

		context.header("Cache-Control", "no-cache");
		const path = context.req.path.length > 1 ? context.req.path.replace(/\/+$/, "") : context.req.path;
		const markdown = DOCS_PAGE.test(path) ? resolveAsset(root, `${path}.md`, files) : null;
		if (markdown !== null) {
			context.header("Vary", "Accept", { append: true });
			if (prefersMarkdown(context)) return sendAsset(context, markdown);
		}

		const found = pageAt(path);
		const page = found === "missing" ? undefined : found;
		const card = await cardOf(path, preview);
		const html = headed(index, path, card, page, pages, publicUrl);

		// The app draws its own not-found here, and a search engine is told the address is not a page: one the app has no
		// screen for, a docs address naming no page, or an article this copy hides or never had.
		const unknown = page === undefined && (UNKNOWN_DOC.test(path) || !APP_PAGES.has(firstPart(path)));
		if (found === "missing" || (unknown && pages.size > 0)) {
			context.header("X-Robots-Tag", NOINDEX);
			return sendPage(context, html, 404);
		}
		if (page === undefined) return sendPage(context, html);

		const placed =
			publicUrl === null
				? html
				: withAlternates(withCanonical(html, publicAddress(publicUrl, path)), versionsOf(publicUrl, page));
		const written = page.lang === undefined ? placed : withLanguage(placed, page.lang);
		const clientId = card?.clientId ?? null;
		const facts = {
			bot: card?.name ?? botName(),
			prefix: instanceConfig().defaultPrefix,
			invite: clientId === null ? null : inviteUrl(clientId),
		};
		return sendPage(context, withContent(written, filledIn(page.html, facts)));
	});

	return {
		hashes: () =>
			new Map(
				published().flatMap((path) => {
					const page = pageAt(path);
					return page === undefined || page === "missing" ? [] : [[path, hashOf(path, page)] as const];
				}),
			),
		date: (dates) => {
			changedAt = dates;
		},
	};
}
