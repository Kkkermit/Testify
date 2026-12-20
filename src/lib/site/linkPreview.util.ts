import { type Env } from "@config/env";
import { strings } from "@config/strings";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { botIdentity } from "@lib/bot/botIdentity.util";
import { siteUrl } from "@lib/bot/dashboard.util";
import { inviteUrl } from "@testify/shared";

/** What a link to the website unfurls into: a crawler reads the page's head and runs none of its script. */
export interface LinkPreview {
	name: string;
	description: string;
	imageUrl: string | null;
	/** A banner is drawn across the card; a picture sits beside the text. */
	wide: boolean;
	url: string | null;
	/** The bot's application id, once Discord has said, for the invite link the home page offers. */
	clientId: string | null;
}

/** Long enough for a cached profile, short enough that a slow Discord never holds up the page. */
export const PREVIEW_WAIT_MS = 1_500;

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** The bot's name is whatever its owner typed, so everything written into the page is escaped. */
export function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

/** A card titled with the page it shows, or with the bot's name alone where no page title is given. */
export function previewTags(preview: LinkPreview, title = preview.name): string {
	const tags: [string, string, string][] = [
		["name", "description", preview.description],
		["property", "og:type", "website"],
		["property", "og:site_name", preview.name],
		["property", "og:title", title],
		["property", "og:description", preview.description],
		["name", "twitter:card", preview.wide ? "summary_large_image" : "summary"],
		["name", "twitter:title", title],
		["name", "twitter:description", preview.description],
	];
	if (preview.url !== null) tags.push(["property", "og:url", preview.url]);
	if (preview.imageUrl !== null) {
		tags.push(["property", "og:image", preview.imageUrl], ["name", "twitter:image", preview.imageUrl]);
	}
	return tags.map(([kind, key, value]) => `<meta ${kind}="${key}" content="${escapeHtml(value)}" />`).join("\n\t\t");
}

/** The page shell titled and carrying its preview; a shell without a head is left alone. */
export function withPreview(index: string, preview: LinkPreview, title = preview.name): string {
	if (!index.includes("</head>")) return index;
	// Replaced through functions, so a `$&` in somebody's bot name stays literal.
	const titled = index.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`);
	return titled.replace("</head>", () => `\t${previewTags(preview, title)}\n\t</head>`);
}

function within<T>(task: Promise<T>, ms: number, fallback: T): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<T>((resolve) => {
		timer = setTimeout(() => resolve(fallback), ms);
	});
	return Promise.race([task.catch(() => fallback), late]).finally(() => clearTimeout(timer));
}

/** The address this page is reached at, when the host has said; set as a path, since `//host` resolves to another site. */
function pageUrl(env: Env, path: string): string | null {
	const base = siteUrl(env);
	if (base === null) return null;
	try {
		const url = new URL(base);
		url.pathname = path;
		return url.toString();
	} catch {
		return null;
	}
}

/** The bot's banner as a PNG when it has one, since not every site that unfurls a link reads WebP. */
export async function readLinkPreview(client: TestifyClient, env: Env, path: string): Promise<LinkPreview> {
	const identity = await within(botIdentity(client), PREVIEW_WAIT_MS, null);
	const name = identity?.name ?? botName();
	const user = identity !== null && client.isReady() ? client.user : null;

	const banner =
		user === null ? (identity?.bannerUrl ?? null) : user.bannerURL({ extension: "png", size: 1024, forceStatic: true });
	const picture =
		user === null
			? (identity?.avatarUrl ?? null)
			: user.displayAvatarURL({ extension: "png", size: 512, forceStatic: true });

	return {
		name,
		description: strings.site.preview(name),
		imageUrl: banner ?? picture,
		wide: banner !== null && banner !== undefined,
		url: pageUrl(env, path),
		clientId: identity?.id ?? null,
	};
}

/** A public page as the build wrote it: `{bot}` in any of it is the running bot's name. */
export interface PrerenderedPage {
	title: string;
	description: string | null;
	html: string;
	/** What the page is called in a trail of pages, such as "Setup" for a title of "Setup · Docs · {bot}". */
	name?: string;
	/** The language the page is written in; English when absent. */
	lang?: string;
	/** The path of each language's version of the page, by `hreflang` code, `x-default` included. */
	alternates?: Record<string, string>;
}

/** A page's address under the site's own, as the sitemap, the canonical link and IndexNow all write it. */
export function publicAddress(publicUrl: string, path: string): string {
	return `${publicUrl.replace(/\/+$/, "")}${path}`;
}

/** The one address a search engine should credit, so the same page reached another way is not a duplicate. */
export function withCanonical(index: string, url: string): string {
	if (!index.includes("</head>")) return index;
	return index.replace("</head>", () => `\t<link rel="canonical" href="${escapeHtml(url)}" />\n\t</head>`);
}

/** The page's text inside the app's root, for a reader that runs no script; React replaces it when it mounts. */
export function withContent(index: string, html: string): string {
	return index.replace(/<div id="?root"?><\/div>/, () => `<div id="root">${html}</div>`);
}

/** The language a page is written in, which the shell otherwise gives as English. */
export function withLanguage(index: string, language: string): string {
	return index.replace(/<html lang="[^"]*"/, () => `<html lang="${escapeHtml(language)}"`);
}

export interface LanguageVersion {
	/** An `hreflang` code, or `x-default` for the version shown to a reader of any other language. */
	language: string;
	url: string;
}

/** Every language's version of the page, so a search engine shows each reader the one in their language. */
export function withAlternates(index: string, versions: readonly LanguageVersion[]): string {
	if (!index.includes("</head>") || versions.length === 0) return index;
	const links = versions.map(
		(version) =>
			`<link rel="alternate" hreflang="${escapeHtml(version.language)}" href="${escapeHtml(version.url)}" />`,
	);
	return index.replace("</head>", () => `\t${links.join("\n\t")}\n\t</head>`);
}

/** What only the running bot knows, which the build leaves a place for. */
export interface CopyFacts {
	bot: string;
	prefix: string;
	/** Null until Discord has said which application the bot is, which leaves the invite link out. */
	invite: string | null;
}

const PLACEHOLDER = /\{(bot|prefix)\}/g;
const INVITE_LINK = /<!--invite-->([\s\S]*?)<!--\/invite-->/g;

/** A pre-rendered page's HTML with this copy's name, prefix and invite written in, each escaped. */
export function filledIn(html: string, facts: CopyFacts): string {
	const values: Record<string, string> = { bot: escapeHtml(facts.bot), prefix: escapeHtml(facts.prefix) };
	return html
		.replace(INVITE_LINK, (_link, inner: string) =>
			facts.invite === null ? "" : inner.replaceAll("{invite}", escapeHtml(facts.invite)),
		)
		.replace(PLACEHOLDER, (_placeholder, name: string) => values[name] ?? "");
}

/** A block of structured data, with `<` escaped so no name can close the tag it sits in. */
function jsonLd(data: Record<string, unknown>): string {
	return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function withJsonLd(index: string, data: Record<string, unknown>): string {
	if (!index.includes("</head>")) return index;
	return index.replace("</head>", () => `\t${jsonLd(data)}\n\t</head>`);
}

/** What the home page says about the site beyond the bot's own card. */
export interface SiteFacts {
	/** The public address, without which there is no site to describe and no logo to point at. */
	base: string | null;
	repository: string;
	/** The bot's own pages elsewhere, from `testify.config.json`, so a copy names only its own. */
	profiles: readonly string[];
	/** The running release, or null when it cannot be read. */
	version: string | null;
	/** The language the page describing the software is written in. */
	language: string;
}

/** What the landing page is, in the vocabulary search engines read: the software, the site and who it belongs to. */
export function withStructuredData(index: string, preview: LinkPreview, site: SiteFacts): string {
	const sameAs = [...new Set([site.repository, ...site.profiles])];
	const software = {
		"@type": "SoftwareApplication",
		name: preview.name,
		description: preview.description,
		applicationCategory: "CommunicationApplication",
		operatingSystem: "Windows, macOS, Linux",
		license: "https://opensource.org/licenses/MIT",
		inLanguage: site.language,
		offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
		...(preview.url === null ? {} : { url: preview.url }),
		...(preview.imageUrl === null ? {} : { image: preview.imageUrl }),
		...(site.version === null ? {} : { softwareVersion: site.version }),
		...(preview.clientId === null ? {} : { installUrl: inviteUrl(preview.clientId) }),
		sameAs,
	};
	const home = site.base === null ? null : publicAddress(site.base, "/");
	const about =
		site.base === null
			? []
			: [
					{ "@type": "WebSite", name: preview.name, alternateName: `${preview.name} Bot`, url: home },
					{
						"@type": "Organization",
						name: preview.name,
						url: home,
						logo: publicAddress(site.base, "/icon-512.png"),
						sameAs,
					},
				];
	return withJsonLd(index, { "@context": "https://schema.org", "@graph": [software, ...about] });
}

export interface Crumb {
	name: string;
	url: string;
}

/** Where a page sits in the site, so a search result can show the trail rather than the bare address. */
export function withBreadcrumbs(index: string, crumbs: readonly Crumb[]): string {
	if (crumbs.length < 2) return index;
	return withJsonLd(index, {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: crumbs.map((crumb, at) => ({
			"@type": "ListItem",
			position: at + 1,
			name: crumb.name,
			item: crumb.url,
		})),
	});
}
