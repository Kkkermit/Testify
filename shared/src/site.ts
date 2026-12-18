import { z } from "zod";
import { type BotFeature } from "./botFeatures";

export const SITE_LIMITS = {
	/** GitHub is asked at most this often for one answer, and only because somebody opened a page that shows it. */
	cacheMinutes: 60,
	/** Larger files are listed and linked, never shown, because a browser tab is not the place to read them. */
	maxFileBytes: 512 * 1024,
	filesCached: 200,
	/** Files fetched afresh in an hour, by every visitor together: one full cache, however many addresses ask. */
	freshFilesPerHour: 200,
	/** After GitHub limits the bot, it is not asked again for this long, so reloads cannot add to the limit. */
	pauseMinutes: 5,
	/** GitHub keeps 14 days of traffic, so each day it reports is kept here for this long. */
	trafficDaysKept: 365,
	trafficDaysShown: 90,
	pathMax: 400,
} as const;

/** Who runs this copy of the bot, from its `testify.config.json`, so the privacy notice can say who to ask. */
export interface InstanceOperator {
	name: string;
	contact: string;
}

/** A paid host this copy's home page links to, from its `testify.config.json`; the page labels it an affiliate link. */
export interface HostingPartner {
	name: string;
	url: string;
}

/**
 * Where a link to the hosting partner was followed from: the home page, the dashboard's sidebar, and the bot's own
 * replies. Every link goes through `PARTNER_PATH`, which counts the click with this and nothing about who made it.
 */
export const PARTNER_PLACEMENTS = ["home", "sidebar", "info", "help", "greeting", "mention"] as const;

export type PartnerPlacement = (typeof PARTNER_PLACEMENTS)[number];

export const PARTNER_PATH = "/go/partner";

export const isPartnerPlacement = (value: string | undefined): value is PartnerPlacement =>
	(PARTNER_PLACEMENTS as readonly string[]).includes(value ?? "");

/** The counted way to the partner, from `site` (the website's address) or from the page itself when it is "". */
export function partnerHref(placement: PartnerPlacement, site = ""): string {
	return `${site.replace(/\/+$/, "")}${PARTNER_PATH}?from=${placement}`;
}

export interface SiteInfo {
	dashboard: boolean;
	repository: string;
	version: string;
	/** What `DISABLED_FEATURES` switched off, so the pages leave out what the bot no longer does. */
	featuresOff: BotFeature[];
	/** The prefix a server starts with, which a host may change from the built-in `t?`. */
	defaultPrefix: string;
	operator: InstanceOperator | null;
	hostingPartner: HostingPartner | null;
}

interface LatestRelease {
	tag: string;
	name: string;
	url: string;
	publishedAt: string | null;
}

export interface RepositoryStanding {
	url: string;
	fullName: string;
	description: string | null;
	stars: number;
	forks: number;
	watchers: number;
	openIssues: number;
	/** `custom` is GitHub saying the licence is not one it recognises, which it names "Other". */
	license: { name: string; custom: boolean } | null;
	defaultBranch: string;
	pushedAt: string | null;
	latestRelease: LatestRelease | null;
	/** The tag of the running version when GitHub has it, otherwise the default branch. */
	ref: string;
}

export interface TrafficDay {
	/** `YYYY-MM-DD`, in UTC as GitHub counts it. */
	date: string;
	views: number;
	uniqueViews: number;
	clones: number;
	uniqueClones: number;
}

interface TrafficSource {
	name: string;
	count: number;
	uniques: number;
}

type TrafficUnavailable = "no_token" | "refused";

export type RepositoryTraffic =
	| { available: false; reason: TrafficUnavailable }
	| {
			available: true;
			/** Oldest first, every day kept here as well as the 14 GitHub still holds. */
			days: TrafficDay[];
			referrers: TrafficSource[];
			pages: (TrafficSource & { path: string })[];
	  };

export interface SourceEntry {
	path: string;
	type: "file" | "folder";
	/** Null for a folder. */
	size: number | null;
}

export interface SourceTree {
	ref: string;
	entries: SourceEntry[];
	/** GitHub stops listing a very large tree, and the page says so rather than pretending it is whole. */
	truncated: boolean;
}

type SourceFileWithheld = "binary" | "too_large";

export interface SourceFile {
	path: string;
	ref: string;
	size: number;
	/** Null when the file is not shown here, and `withheld` says why. */
	text: string | null;
	withheld: SourceFileWithheld | null;
	githubUrl: string;
}

/** A path inside the repository, never one that climbs out of it or names the root. */
const sourcePath = z
	.string()
	.min(1)
	.max(SITE_LIMITS.pathMax)
	.refine(
		(path) => !path.startsWith("/") && !path.split("/").some((part) => part === "" || part === "." || part === ".."),
		{
			error: "must be a path inside the repository",
		},
	);

export const sourceFileQuery = z.object({ path: sourcePath }).strict();

/** The part of a repository address the GitHub API is asked about; null for anything that is not one. */
export function repositoryCoordinates(url: string): { owner: string; repo: string } | null {
	const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url);
	if (match === null) return null;

	const [, owner, repo] = match;
	return owner === undefined || repo === undefined ? null : { owner, repo };
}

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** The link a contact opens: an `https` page or an email address, and nothing else, so no scheme can run script. */
export function contactHref(contact: string): string | null {
	if (/^https:\/\/[^\s<>"]+$/.test(contact)) return contact;
	if (EMAIL.test(contact)) return `mailto:${contact}`;
	return null;
}

export function githubFileUrl(repository: string, ref: string, path: string): string {
	const encoded = (value: string): string => value.split("/").map(encodeURIComponent).join("/");
	return `${repository}/blob/${encoded(ref)}/${encoded(path)}`;
}
